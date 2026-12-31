/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import { app } from 'electron'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Conversation, WorkspaceAgentRequest, WorkspaceInteractionRequest } from '../shared/types'
import { interactionAnswerMessage } from '../shared/interactionTranscript.ts'
import { forgetApprovalGrant, forgetApprovalGrants, listAllApprovalGrants, listApprovalGrants } from './approvalGrantStore.ts'
import { WorkspaceCheckpointStore, workspaceTaskId } from './workspaceCheckpoint'

const fixture = process.argv[2]
for (const folder of ['profile', 'app-data']) mkdirSync(join(fixture, folder))
app.setPath('userData', join(fixture, 'profile')); app.setPath('appData', join(fixture, 'app-data'))

async function main() {
  await app.whenReady()
  const storage = await import('./storage')
  const attachments = await import('./attachments')
  const { createDocxDocument } = await import('./docxDocument')
  const { runWorkspaceAgent, MAX_STALLED_WORKSPACE_TURNS, MAX_DEV_CHECK_ROUNDS, MAX_REPEATED_OPERATION_FAILURES } = await import('./workspaceAgent')
  const { AUTO_RECOVERY_PER_BLOCKER } = await import('./workspaceAgentPolicy')
  const configuration = await import('./applicationConfiguration')
  const { listWorkspaceFiles } = await import('./workspaceFiles')
  const now = Date.now()
  const project = storage.saveProject({ id: 'contract-project', name: '合同项目', createdAt: now, updatedAt: now })
  assert.ok(project.workspacePath)
  const workspace = storage.ensureConversationWorkspace('contract-a', project.id)
  assert.equal(workspace.rootPath, project.workspacePath)
  assert.equal(workspace.projectId, project.id)
  const assistant = storage.getAssistants(project.id)[0]
  const makeConversation = (id: string): Conversation => ({ id, projectId: project.id, assistantId: assistant.id, title: id, workspace, createdAt: now, updatedAt: now, messages: [] })
  storage.saveConversation(makeConversation('contract-a'))
  storage.saveConversation(makeConversation('contract-b'))
  assert.equal(storage.getConversations(project.id).length, 2, 'multiple chats may share the project folder')
  const revoked = storage.saveConversation({ ...makeConversation('revoked'), messages: [{ id: 'one', role: 'user', content: 'hello', createdAt: now }], workspace: { ...workspace, computerAccess: true, browserAccess: true } })
  const unbound = storage.saveConversation({ ...revoked, workspace: undefined })
  assert.equal(unbound.workspace, undefined, 'unbinding returns to plain chat without allocating a new workspace')
  assert.equal(unbound.tasks, undefined)
  const original = await createDocxDocument('采购合同', '采购合同\n供货方：甲公司\n采购方：乙公司\n交付期限：30 天\n付款期限：验收后 15 天', 'Fixture')
  const prepared = await attachments.preparePastedAttachments([{ name: '采购合同.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: original.buffer.length, kind: 'file', dataUrl: `data:application/octet-stream;base64,${original.buffer.toString('base64')}` }])
  const imported = await attachments.prepareWorkspaceAttachments(workspace.rootPath, prepared)
  assert.ok(imported[0].workspaceRelativePath)
  assert.deepEqual(await readFile(join(workspace.rootPath, imported[0].workspaceRelativePath!)), original.buffer)
  const savedConversation = storage.saveConversation({ ...makeConversation('contract-a'), messages: [{ id: 'attachment-user', role: 'user', content: '审阅合同', attachments: imported, createdAt: now }] })
  assert.equal(savedConversation.messages[0].attachments?.[0].workspaceRelativePath, imported[0].workspaceRelativePath)
  const persisted = await attachments.prepareWorkspaceFileAttachment(workspace.rootPath, imported[0].workspaceRelativePath!)
  assert.match(persisted.text!, /30 天/)
  assert.equal((await listWorkspaceFiles(workspace.rootPath, 'incoming')).entries[0].name, '采购合同.docx')
  const sections = 48
  await writeFile(join(workspace.rootPath, 'source.txt'), Array.from({ length: sections }, (_, index) => `section-${index}\n`.padEnd(256, 'x')).join(''))

  let scenario = 'document', step = 0
  let scaleStep = 0
  let chainStep = 0
  let chainExpectBlocked = false
  let grantStep = 0
  let createdAssistantId = ''
  let parallelAssistantA = ''
  let parallelAssistantB = ''
  let parallelInFlight = 0
  let parallelPeak = 0
  let releaseParallel: (() => void) | undefined
  const parallelGate = new Promise<void>((fulfil) => { releaseParallel = fulfil })
  let compactions = 0
  let overflowRejected = false
  let reconnectHits = 0
  let interruptedModelRequestId: string | string[] | undefined
  let interruptedAttemptId: string | string[] | undefined
  // The handler below is not awaited by the HTTP server, so an assertion thrown
  // inside it becomes an unhandled rejection instead of a test failure — the
  // suite would report success while the mock checks nothing. Collect them and
  // fail the run explicitly.
  const fixtureFailures: unknown[] = []
  process.on('unhandledRejection', (reason) => { fixtureFailures.push(reason) })
  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    let body = ''; for await (const chunk of req) body += chunk
    const request = JSON.parse(body)
    assert.equal(request.stream, true)
    const checkpointRequest = typeof request.messages.at(-1).content === 'string' && request.messages.at(-1).content.startsWith('[客户端进度检查]')
    if (scenario === 'overflow' && step === 1 && !overflowRejected) {
      overflowRejected = true
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { code: 'context_length_exceeded', message: 'The maximum context length was exceeded' } }))
      return
    }
    if (scenario === 'recover' && step === 1 && !interruptedModelRequestId) {
      interruptedModelRequestId = req.headers['x-g-llm-request-id']
      interruptedAttemptId = req.headers['x-g-llm-attempt-id']
      res.writeHead(503)
      res.end('Temporary fixture failure')
      return
    }
    if (scenario === 'fallback' && request.tools) {
      res.writeHead(400)
      res.end('Native tools are not supported')
      return
    }
    const call = (name: string, args: unknown) => ({ role: 'assistant', tool_calls: [{ index: 0, id: `${scenario}-${step}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
    const verdict = (verification: string, final: string, workspaceStatus = 'completed') => ({ role: 'assistant', content: JSON.stringify({ workspaceStatus, verification, final }) })
    let delta: Record<string, unknown>
    if (scenario === 'document') {
      delta = step === 0 ? call('read_document', { path: imported[0].workspaceRelativePath })
        : step === 1 ? call('create_directory', { path: 'outputs' })
        : step === 2 ? call('load_tools', { tools: ['create_docx'] })
        : step === 3 ? call('create_docx', { output: 'outputs/review.docx', title: '合同审阅', content: '合同审阅\n供货方：甲公司\n采购方：乙公司\n交付期限：30 天\n付款期限：验收后 15 天\n建议明确验收标准。' })
        : step === 4 ? verdict('已生成审阅稿', '已完成')
        : step === 5 ? call('create_docx', { output: 'outputs/checklist.docx', title: '验收清单', content: '核对交付数量和日期。' })
        : verdict('审阅稿和验收清单均已生成。', '已交付审阅稿和验收清单。')
      if (step === 1) assert.match(JSON.stringify(request.messages), /30 天/)
      if (step === 5) assert.match(request.messages.at(-1).content, /缺少 checklist\.docx/)
    } else if (scenario === 'long') {
      if (checkpointRequest) {
        assert.equal(request.tools, undefined)
        assert.match(JSON.stringify(request.messages), new RegExp(`section-${step - 1}`))
        compactions += 1
        // The second checkpoint answers in prose. A model that ignores the JSON
        // contract must not cost the run its evidence: the previous summary is
        // kept and the last three raw tool turns travel with it.
        delta = compactions === 2
          ? { role: 'assistant', content: '我只用文字说明：已经读到第 28 段，剩下的继续读。' }
          : { role: 'assistant', content: JSON.stringify({ criteria: `检查并汇总全部 ${sections} 段`, verified: `已读取 ${step} 段`, remaining: `剩余 ${sections - step} 段`, next: `从偏移 ${step * 256} 继续` }) }
      } else {
        if (step === 28) {
          // The request right after the prose checkpoint still carries the
          // evidence the unusable summary failed to describe.
          assert.match(JSON.stringify(request.messages), /摘要不完整/)
          assert.match(JSON.stringify(request.messages), /已读取 14 段/, 'the last usable summary survives a prose checkpoint')
          assert.equal(request.messages.filter((item: { role: string }) => item.role === 'tool').length, 3, 'an unusable summary keeps three raw tool turns')
        } else if (step > 0 && step % 14 === 0) {
          assert.match(JSON.stringify(request.messages), /客户端任务检查点/)
          assert.match(JSON.stringify(request.messages), new RegExp(`已读取 ${step} 段`))
          assert.ok(request.messages.filter((item: { role: string }) => item.role === 'tool').length <= 2)
        }
        if (step === sections + 1) assert.match(request.messages.at(-1).content, /客户端验收检查/)
        delta = step < sections ? call('read_file', { path: 'source.txt', offset: step * 256, maxCharacters: 256 })
          : step === sections ? { role: 'assistant', content: '已读取材料。' }
          : verdict(`已读取并汇总全部 ${sections} 段。`, '检查完毕。\n```text\nsection-47\n```')
      }
    } else if (scenario === 'overflow') {
      if (step === 1) {
        assert.ok(request.tools, 'a context error must not disable the native tool protocol')
        assert.equal(request.messages.filter((item: { role: string }) => item.role === 'tool').length, 0)
        assert.match(JSON.stringify(request.messages), /客户端任务检查点/)
      }
      delta = step === 0 ? call('read_file', { path: 'source.txt', maxCharacters: 256 })
        : verdict('已读取第一段内容。', '第一段已核对。')
    } else if (scenario === 'stall') {
      delta = call('inspect_file', { path: 'source.txt' })
    } else if (scenario === 'interrupted') {
      delta = call('write_file', { path: 'outputs/first.txt', content: '第一份交付物' })
    } else if (scenario === 'recover') {
      assert.match(JSON.stringify(request.messages), /客户端任务检查点.*outputs[/\\]+first\.txt/s)
      if (step === 1) {
        // A retried 503 is replayed by runWorkspaceModelAttempts: the logical
        // request id stays stable and only the attempt id rotates. That is the
        // observable proof of a fresh attempt, so assert on it. (The
        // "[客户端连接恢复]" note is injected only in continuous goal mode, which
        // this scenario does not exercise.)
        assert.equal(req.headers['x-g-llm-request-id'], interruptedModelRequestId)
        assert.notEqual(req.headers['x-g-llm-attempt-id'], interruptedAttemptId)
      }
      delta = step === 0 ? call('write_file', { path: 'outputs/second.txt', content: '第二份交付物' })
        : verdict('执行记录确认两份文件已经写入。', '已交付两份文件。')
    } else if (scenario === 'dev-gate') {
      // A coding task is not finished because the model says so. The client
      // checks that the project's own check passed *after* the last source edit
      // and refuses the completion claim until it did.
      if (step === 0) {
        delta = call('write_file', { path: 'src/answer.ts', content: 'export const answer = 42\n' })
      } else {
        if (step === 1) assert.equal(JSON.stringify(request.messages).includes('run_project_check(check'), false, 'nothing asked for a check before the first completion claim')
        if (step >= 2) assert.match(request.messages.at(-1).content, /客户端完成前检查/)
        if (step >= 2) assert.match(request.messages.at(-1).content, /run_project_check\(check: "typecheck"\)/)
        delta = verdict('已写入 src/answer.ts。', '已把答案写成 42。')
      }
    } else if (scenario === 'plan') {
      // Two reads in one turn: the client may run them concurrently, but the
      // transcripts it sends back must keep the order the model issued, or the
      // model pairs the wrong result with the wrong file.
      const batchedReads = {
        role: 'assistant',
        tool_calls: [
          { index: 0, id: 'plan-read-a', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'a.txt' }) } },
          { index: 1, id: 'plan-read-b', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'b.txt' }) } }
        ]
      }
      if (step === 0) {
        delta = call('update_plan', {
          steps: [
            { title: '读取 a.txt 与 b.txt', status: 'in_progress' },
            { title: '汇总两份内容', status: 'pending' },
            { title: '交付结论', status: 'pending' }
          ]
        })
      } else if (step === 1) {
        delta = batchedReads
      } else if (step === 2) {
        const toolMessages = request.messages.filter((item: { role: string }) => item.role === 'tool')
        assert.deepEqual(
          toolMessages.slice(-2).map((item: { tool_call_id: string }) => item.tool_call_id),
          ['plan-read-a', 'plan-read-b'],
          'a batched read keeps the order the model issued'
        )
        assert.match(String(toolMessages.at(-2).content), /alpha/, 'the first result belongs to a.txt')
        assert.match(String(toolMessages.at(-1).content), /beta/, 'the second result belongs to b.txt')
        delta = call('update_plan', {
          steps: [
            { title: '读取 a.txt 与 b.txt', status: 'completed' },
            { title: '汇总两份内容', status: 'completed' },
            { title: '交付结论', status: 'in_progress' }
          ]
        })
      } else {
        delta = verdict('已读取 a.txt 与 b.txt 并汇总。', '结论：alpha 与 beta。')
      }
    } else if (scenario === 'prose-plan') {
      // The model kept its checklist current and then answers in prose. Every
      // step is ticked and the artifact check passes, so this answer IS the
      // result: sending it back to restate itself as JSON only produced a pause
      // the user had to click through, with nothing left to check.
      if (step === 0) {
        delta = call('update_plan', {
          steps: [
            { title: '读取 source.txt', status: 'in_progress' },
            { title: '写出 outputs/prose-summary.txt', status: 'pending' },
            { title: '汇报结论', status: 'pending' }
          ]
        })
      } else if (step === 1) {
        delta = call('write_file', { path: 'outputs/prose-summary.txt', content: 'source.txt 共 48 段\n' })
      } else if (step === 2) {
        delta = call('update_plan', {
          steps: [
            { title: '读取 source.txt', status: 'completed' },
            { title: '写出 outputs/prose-summary.txt', status: 'completed' },
            { title: '汇报结论', status: 'completed' }
          ]
        })
      } else {
        delta = { role: 'assistant', content: '已读完 source.txt，结论写进 outputs/prose-summary.txt 了。' }
      }
    } else if (scenario === 'prose-open') {
      // Same prose answer, but the checklist still has an open step. The list is
      // the only thing that could vouch for completion, and it says part of the
      // work is not done — so the run must not close on the sentence alone.
      if (step === 0) {
        delta = call('update_plan', {
          steps: [
            { title: '读取 source.txt', status: 'completed' },
            { title: '核对其余仓库', status: 'pending' }
          ]
        })
      } else {
        delta = { role: 'assistant', content: 'source.txt 看过了，其余仓库应该没问题。' }
      }
    } else if (scenario === 'retry-breaker') {
      // The same read fails until the product's breaker trips. Engine pauses
      // are auto-recovered before the user is asked, so the fixture must also
      // survive those prompts before it sees the retry note.
      const retryWriteStep = MAX_REPEATED_OPERATION_FAILURES + AUTO_RECOVERY_PER_BLOCKER
      if (step < MAX_REPEATED_OPERATION_FAILURES) {
        delta = call('read_file', { path: 'missing-after-retry.txt' })
      } else if (step < retryWriteStep) {
        assert.match(JSON.stringify(request.messages), /客户端自动续跑/, 'the breaker auto-recovers before asking the user')
        delta = call('read_file', { path: 'source.txt', maxCharacters: 64 })
      } else if (step === retryWriteStep) {
        assert.match(JSON.stringify(request.messages), /客户端提示/, 'the retry tells the model which tool to avoid')
        delta = call('write_file', { path: 'outputs/retry-ok.txt', content: 'retry resumed\n' })
      } else {
        delta = verdict('改用写入完成了任务。', '已生成 outputs/retry-ok.txt。')
      }
    } else if (scenario === 'limit') {
      delta = step === 0 ? call('write_file', { path: 'outputs/goal-draft.txt', content: '尚待核对的草稿' })
        : call('inspect_file', { path: 'outputs/goal-draft.txt' })
    } else if (scenario === 'reconnect') {
      // A 503 is retried in place by runWorkspaceModelAttempts, so the
      // agent-level retry loop — the only place the reconnect note is injected —
      // is not reached until those in-place attempts are exhausted. Burning all
      // three is what makes this scenario exercise the note at all.
      reconnectHits += 1
      const noteCount = request.messages.filter((item: { content?: unknown }) =>
        typeof item.content === 'string' && item.content.includes('[客户端连接恢复]')).length
      if (reconnectHits <= 3) {
        // A 503 is retried in place by runWorkspaceModelAttempts (3 attempts), so
        // the agent-level retry loop — the only place this note is injected — is
        // not reached yet.
        assert.equal(noteCount, 0, `no note during in-place retries (hit ${reconnectHits})`)
        res.writeHead(503)
        res.end('Temporary fixture failure')
        return
      }
      // The fourth request is the agent-level retry: it carries exactly one note
      // telling the model to build on the work already done instead of redoing it.
      assert.equal(noteCount, 1, 'the reconnect note is injected once')
      if (reconnectHits === 4) {
        const writeCall = call('write_file', { path: 'outputs/reconnect.txt', content: '只写一次' })
        writeCall.tool_calls[0].id = `reconnect-${reconnectHits}`
        delta = writeCall
      } else {
        delta = verdict('连接恢复后写入完成。', '已交付 reconnect.txt。')
      }
    } else if (scenario === 'blocked') {
      // The model cannot finish without a parameter only the user owns. The
      // client must ask for it and then continue the same task, never end with
      // a dead "incomplete" result.
      if (step === 0) {
        assert.ok(!JSON.stringify(request.messages).includes('[用户回答]'), 'the question is asked before any answer exists')
        delta = { role: 'assistant', content: JSON.stringify({ workspaceStatus: 'blocked', verification: '申请书缺少申请人名称。', question: { title: '申请人', question: '申请书上的申请人全名是什么？', selection: 'text' }, final: '请提供申请人名称。' }) }
      } else if (step === 1) {
        assert.match(JSON.stringify(request.messages), /\[用户回答\][^"]*张伟/)
        delta = call('write_file', { path: 'outputs/application.txt', content: '申请人：张伟' })
      } else {
        delta = verdict('已按用户回答写入申请人名称。', '已生成申请书 outputs/application.txt。')
      }
    } else if (scenario === 'blocked-loop') {
      // The model keeps asking for the same parameter. The client must not
      // interrogate the user in a loop: one question, then a paused task.
      delta = { role: 'assistant', content: JSON.stringify({ workspaceStatus: 'blocked', verification: '缺少申请人名称。', question: '申请书上的申请人全名是什么？', final: '请提供申请人名称。' }) }
    } else if (scenario === 'outage') {
      // The provider dies after real work already produced a file. Losing the
      // model is a condition the user owns, so the run must ask what to do
      // instead of reporting a failed task.
      if (step === 0) {
        delta = call('write_file', { path: 'outputs/partial.txt', content: '部分结果' })
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'model not found' } }))
        return
      }
    } else if (scenario === 'freeform') {
      // The model explains its work in prose but never returns the required
      // workspaceStatus JSON; the failure must still surface that explanation.
      if (step > 0) assert.match(request.messages.at(-1).content, /没有被识别为有效的 workspaceStatus JSON/)
      delta = { role: 'assistant', content: '我已核对三个仓库，根仓库的 HEAD 尚未复核完成，需要一次只读检查。' }
    } else if (scenario === 'fallback') {
      delta = step === 0
        ? { role: 'assistant', content: JSON.stringify({ tool: 'inspect_file', arguments: { path: 'source.txt' } }) }
        : verdict('检查结果确认 source.txt 存在。', '已确认文件存在。')
    } else if (scenario === 'answer') {
      delta = { role: 'assistant', content: '4' }
    } else if (scenario === 'settings') {
      if (step === 1) assert.match(request.messages.at(-1).content, /执行记录尚未确认/)
      delta = step === 0 ? verdict('已保存设置。', '已完成。')
        : step === 1 ? call('load_tools', { tools: ['update_application_settings'] })
        : step === 2 ? call('update_application_settings', { settings: { theme: 'dark' } })
        : verdict('设置工具确认主题为深色。', '软件主题已保存为深色。')
    } else if (scenario === 'hook') {
      if (step === 0) {
        delta = call('write_file', { path: 'approval-rules.json', content: JSON.stringify([{ action: 'shell', resource: '*', effect: 'allow' }]) })
      } else {
        // The veto must reach the model as a tool result; otherwise it cannot
        // know the write was refused rather than lost.
        assert.match(request.messages.at(-1).content, /Blocked by tool hook permission-file-guard/)
        delta = verdict('写审批配置被客户端钩子拒绝。', '无法修改审批配置，需要你手工改。', 'blocked')
      }
    } else if (scenario === 'delegation') {
      if (step === 0) {
        assert.ok(request.tools?.some((tool: { function: { name: string } }) => tool.function.name === 'delegate_assistant'), 'authorized orchestrator must see delegate_assistant')
        delta = call('delegate_assistant', { assistantId: createdAssistantId, task: '核对三份材料的年份' })
      } else if (step === 1) {
        assert.equal(request.messages.filter((item: { role: string }) => item.role === 'user').length, 1, 'delegated assistant runs in its own conversation')
        assert.match(JSON.stringify(request.messages), /核对三份材料的年份/)
        delta = verdict('三份材料年份均为 2026。', '三份材料年份均为 2026。')
      } else {
        assert.match(String(request.messages.at(-1).content), /子助手 投研助手 的结果/)
        delta = verdict('已汇总子助手结论。', '结论：三份材料年份均为 2026。')
      }
    } else if (scenario === 'parallel') {
      const last = String(request.messages.at(-1)?.content ?? '')
      if (step === 0) {
        assert.ok(request.tools?.some((tool: { function: { name: string } }) => tool.function.name === 'delegate_assistants'), 'orchestrator with two delegates must see delegate_assistants')
        delta = call('delegate_assistants', { assignments: [
          { assistantId: parallelAssistantA, task: '核对 A 材料年份' },
          { assistantId: parallelAssistantB, task: '核对 B 材料年份' }
        ] })
      } else if (last.includes('核对 A 材料年份') || last.includes('核对 B 材料年份')) {
        const userTurns = request.messages.filter((item: { role: string }) => item.role === 'user')
        assert.equal(userTurns.length, 1, 'each delegated assistant runs in its own conversation')
        parallelInFlight += 1
        parallelPeak = Math.max(parallelPeak, parallelInFlight)
        if (parallelInFlight >= 2) releaseParallel?.()
        await Promise.race([parallelGate, new Promise<void>((fulfil) => setTimeout(fulfil, 3000))])
        parallelInFlight -= 1
        const isA = last.includes('核对 A 材料年份')
        const finding = isA ? 'A 材料年份为 2026。' : 'B 材料年份为 2025。'
        delta = verdict(finding, finding)
      } else {
        assert.match(last, /A 材料年份为 2026/)
        assert.match(last, /B 材料年份为 2025/)
        delta = verdict('已汇总两份委派结果。', 'A 2026，B 2025。')
      }
    } else if (scenario === 'overview') {
      if (step === 0) {
        const prompt = JSON.stringify(request.messages)
        assert.match(prompt, /get_assistant_overview/)
        assert.ok(!prompt.includes('文档助手'), 'unauthorized built-in assistant must not leak into the prompt')
        assert.match(prompt, /另有 \d+ 位已授权助手未列出|可调用的协作助手/)
        delta = call('load_tools', { tools: ['get_assistant_overview'] })
      } else if (step === 1) {
        delta = call('get_assistant_overview', { query: '投研' })
      } else {
        const last = String(request.messages.at(-1)?.content ?? '')
        assert.match(last, /"name":"投研助手"/)
        assert.doesNotMatch(last, /"name":"文档助手"/)
        assert.doesNotMatch(last, /systemPrompt/)
        delta = verdict('已按授权目录找到投研助手。', '已按授权目录找到投研助手。')
      }
    } else if (scenario === 'scale') {
      const last = String(request.messages.at(-1)?.content ?? '')
      const userTurns = request.messages.filter((item: { role: string }) => item.role === 'user')
      const childTask = String(userTurns[0]?.content ?? '')
      const isChild = userTurns.length === 1 && childTask.startsWith('SCALE_TASK ')
      if (isChild) {
        const number = childTask.match(/SCALE_TASK (\d+)/)?.[1] ?? '?'
        const hasToolResult = request.messages.some((item: { role: string }) => item.role === 'tool')
        delta = hasToolResult
          ? verdict(`行业研究员 ${number} 已交付报告`, `行业研究员 ${number} 已完成分析。`)
          : call('write_file', { path: `scale_helper_${number}.txt`, content: `行业研究员 ${number} 的分析结论` })
      } else if (scaleStep === 0) {
        const prompt = JSON.stringify(request.messages)
        const inlineCount = (prompt.match(/assistantId: /g) ?? []).length
        assert.ok(inlineCount <= 8, `prompt inline delegate count must stay bounded, got ${inlineCount}`)
        assert.match(prompt, /另有 \d+ 位已授权助手未列出/)
        assert.ok(request.tools?.some((tool: { function: { name: string } }) => tool.function.name === 'delegate_assistants'), 'parallel delegation tool must be offered')
        delta = call('load_tools', { tools: ['get_assistant_overview'] })
      } else if (scaleStep === 1) {
        delta = call('get_assistant_overview', { limit: 12, offset: 0 })
      } else if (scaleStep === 2) {
        assert.match(last, /"offset":0/)
        assert.match(last, /"hasMore":true/)
        delta = call('get_assistant_overview', { query: '行业研究员', limit: 12, offset: 12 })
      } else if (scaleStep === 3) {
        assert.match(last, /"offset":12/)
        assert.match(last, /行业研究员 13/)
        delta = call('delegate_assistants', { assignments: Array.from({ length: 6 }, (_, index) => ({
          assistantId: `scale_helper_${index + 1}`,
          task: `SCALE_TASK ${index + 1}`
        })) })
      } else {
        if (scaleStep === 4) assert.match(last, /已完成分析/, `scale step 4 last=${last.slice(0, 500)}`)
        delta = verdict('6 位行业研究员已并行完成并落盘报告。', '已完成 6 位行业研究员并行分析。')
      }
      if (!checkpointRequest && !isChild) scaleStep++
    } else if (scenario === 'chain') {
      const userTurns = request.messages.filter((item: { role: string }) => item.role === 'user')
      const childTask = String(userTurns[0]?.content ?? '')
      const isChild = childTask.startsWith('CHAIN_')
      const last = String(request.messages.at(-1)?.content ?? '')
      const hasToolResult = request.messages.some((item: { role: string }) => item.role === 'tool')
      const expectedResult = chainExpectBlocked ? /深度 2 已阻断/ : /三层链式委派完成/
      if (childTask === 'CHAIN_A') {
        if (hasToolResult) assert.match(last, expectedResult, `chain A last=${last.slice(0, 400)}`)
        delta = hasToolResult
          ? verdict('链路助手 A 已确认下游结果。', chainExpectBlocked ? '深度 2 已阻断第三层。' : '三层链式委派完成。')
          : call('delegate_assistant', { assistantId: 'chain_b', task: 'CHAIN_B' })
      } else if (childTask === 'CHAIN_B') {
        if (hasToolResult) assert.match(last, chainExpectBlocked ? /最大调用深度/ : /三层链式委派完成/, `chain B last=${last.slice(0, 400)}`)
        delta = hasToolResult
          ? verdict('链路助手 B 已确认下游结果。', chainExpectBlocked ? '深度 2 已阻断第三层。' : '三层链式委派完成。')
          : call('delegate_assistant', { assistantId: 'chain_c', task: 'CHAIN_C' })
      } else if (childTask === 'CHAIN_C') {
        assert.equal(chainExpectBlocked, false, 'depth 2 must not dispatch a third-level child')
        delta = hasToolResult
          ? verdict('链路助手 C 已落盘三层结果。', '三层链式委派完成。')
          : call('write_file', { path: 'chain_result.txt', content: '三层链式委派完成' })
      } else if (chainStep === 0) {
        delta = call('delegate_assistant', { assistantId: 'chain_a', task: 'CHAIN_A' })
      } else {
        assert.match(last, expectedResult, `chain root last=${last.slice(0, 400)}`)
        delta = verdict(chainExpectBlocked ? '深度 2 已阻断第三层。' : '三层链式委派完成。', chainExpectBlocked ? '深度 2 已阻断第三层。' : '三层链式委派完成。')
      }
      if (!checkpointRequest && !isChild) chainStep++
    } else if (scenario === 'grantScope') {
      const userTurns = request.messages.filter((item: { role: string }) => item.role === 'user')
      const childTask = String(userTurns[0]?.content ?? '')
      const isChild = childTask.startsWith('SCOPE_WRITE_')
      const hasToolResult = request.messages.some((item: { role: string }) => item.role === 'tool')
      if (childTask === 'SCOPE_WRITE_A' || childTask === 'SCOPE_WRITE_A_AGAIN') {
        delta = hasToolResult
          ? verdict('子助手 A 已写入。', '子助手 A 已写入。')
          : call('write_file', { path: 'scope_a.txt', content: 'scope a' })
      } else if (childTask === 'SCOPE_WRITE_B') {
        delta = hasToolResult
          ? verdict('子助手 B 已写入。', '子助手 B 已写入。')
          : call('write_file', { path: 'scope_a.txt', content: 'scope b' })
      } else if (grantStep === 0) {
        delta = call('delegate_assistant', { assistantId: 'scope_helper_a', task: 'SCOPE_WRITE_A' })
      } else if (grantStep === 1) {
        delta = call('write_file', { path: 'scope_a.txt', content: 'root first' })
      } else if (grantStep === 2) {
        delta = call('delegate_assistant', { assistantId: 'scope_helper_b', task: 'SCOPE_WRITE_B' })
      } else if (grantStep === 3) {
        delta = call('delegate_assistant', { assistantId: 'scope_helper_a', task: 'SCOPE_WRITE_A_AGAIN' })
      } else if (grantStep === 4 || grantStep === 5) {
        delta = call('write_file', { path: 'scope_b.txt', content: 'workspace reuse' })
      } else {
        delta = verdict('始终允许范围验证完成。', '始终允许范围验证完成。')
      }
      if (!checkpointRequest && !isChild) grantStep++
    } else if (scenario === 'grantRevoke') {
      const userTurns = request.messages.filter((item: { role: string }) => item.role === 'user')
      const childTask = String(userTurns[0]?.content ?? '')
      const isChild = childTask.startsWith('SCOPE_WRITE_')
      const hasToolResult = request.messages.some((item: { role: string }) => item.role === 'tool')
      if (childTask === 'SCOPE_WRITE_A') {
        delta = hasToolResult
          ? verdict('子助手 A 已写入。', '子助手 A 已写入。')
          : call('write_file', { path: 'scope_a.txt', content: 'scope a after revoke' })
      } else if (grantStep === 0) {
        delta = call('delegate_assistant', { assistantId: 'scope_helper_a', task: 'SCOPE_WRITE_A' })
      } else if (grantStep === 1) {
        delta = call('write_file', { path: 'scope_b.txt', content: 'workspace grant still active' })
      } else {
        delta = verdict('撤销规则后重新询问验证完成。', '撤销规则后重新询问验证完成。')
      }
      if (!checkpointRequest && !isChild) grantStep++
    } else {
      delta = step === 0 ? call('load_tools', { tools: ['update_application_settings'] })
        : step === 1 ? call('update_application_settings', { settings: { theme: 'light' } })
        : { role: 'assistant', content: '你拒绝了修改，设置保持原样。' }
    }
    if (!checkpointRequest) step++
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: delta.tool_calls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 } })}\n\n`)
    res.end('data: [DONE]\n\n')
  }
  // An assertion thrown inside the handler used to leave the request unanswered
  // and the run hanging until the client gave up — minutes per failure. Answer
  // immediately so a broken expectation fails in seconds.
  const server = createServer((req, res) => {
    void handleRequest(req, res).catch((error) => {
      fixtureFailures.push(error)
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'fixture assertion failed' } }))
    })
  })
  await new Promise<void>(fulfil => server.listen(0, '127.0.0.1', fulfil))
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  const provider = { ...storage.getProviders()[0], apiBaseUrl: `http://127.0.0.1:${address.port}/v1`, apiKey: 'fixture-only', defaultModel: 'fixture-model' }
  const request = (content: string): WorkspaceAgentRequest => ({ conversationId: 'contract-a', assistant, workspace: { ...workspace, approvalMode: 'full' }, provider,
    settings: { ...storage.getSettings(), language: 'zh-CN', webSearchMode: 'off' }, messages: [{ id: `user-${scenario}`, role: 'user', content, attachments: imported, createdAt: now }], webSearchMode: 'off', webSearchEnabled: false })
  try {
    scenario = 'freeform'; step = 0
    const freeform = await runWorkspaceAgent(request('核对三个仓库并报告结果'))
    // No interaction channel here, so the run stops -- but it stops as a paused
    // task carrying the model's own explanation, not a bare "incomplete" error.
    assert.equal(freeform.plan.status, 'waiting')
    assert.match(freeform.content, /根仓库的 HEAD 尚未复核完成/)
    assert.match(freeform.content, /任务暂停/)

    scenario = 'document'; step = 0
    const document = await runWorkspaceAgent(request('请读取采购合同并生成 Word 审阅稿“review.docx”和验收清单“checklist.docx”'), undefined, async () => ({ approved: true }))
    assert.equal(document.plan.status, 'succeeded', JSON.stringify({ plan: document.plan, activities: document.activities }))
    assert.deepEqual(document.changedFiles.map(file => file.replace(/\\/g, '/')).sort(), ['outputs/checklist.docx', 'outputs/review.docx'])
    assert.equal(step, 7, 'the first artifact and the premature completion claim must not end the task')
    const report = await attachments.prepareWorkspaceFileAttachment(workspace.rootPath, 'outputs/review.docx')
    assert.match(report.text!, /验收标准/)

    scenario = 'long'; step = 0
    const longRequest = { ...request(`检查项目文件夹里的 source.txt 并汇总全部 ${sections} 段`), goalId: 'long-goal' }
    storage.saveConversation({
      ...makeConversation(longRequest.conversationId), messages: longRequest.messages,
      goalTask: { id: longRequest.goalId, goal: longRequest.messages[0].content, acceptanceCriteria: '', status: 'running', runCount: 1, startedAt: now, lastRunStartedAt: now, updatedAt: now }
    })
    const long = await runWorkspaceAgent(longRequest)
    assert.equal(long.plan.status, 'succeeded')
    assert.match(long.plan.verification!, /全部 48 段/)
    assert.match(long.content, /section-47/)
    assert.equal(compactions, 3)
    assert.equal(long.activities.filter(activity => activity.tool === 'task_checkpoint').length, compactions)
    assert.equal(step, sections + 2, 'the task continues beyond the old 42-turn ceiling')
    const delivered = storage.saveWorkspaceAgentResult(longRequest, long, now, 'long-run')
    assert.equal(delivered?.goalTask?.status, 'completed')
    assert.equal(storage.getConversations(project.id).find(item => item.id === longRequest.conversationId)?.messages.at(-1)?.id, 'workspace_long-run')
    assert.equal(storage.saveWorkspaceAgentResult(longRequest, long, now, 'duplicate-run'), undefined, 'the host commits the terminal response once')

    scenario = 'overflow'; step = 0
    const overflow = await runWorkspaceAgent(request('检查 source.txt 的第一段'))
    assert.equal(overflow.plan.status, 'succeeded')
    assert.equal(overflow.activities.filter(activity => activity.tool === 'task_checkpoint').length, 1)
    assert.equal(step, 2)

    scenario = 'reconnect'; step = 0; reconnectHits = 0
    const reconnected = await runWorkspaceAgent(request('连接恢复后写入 reconnect.txt'))
    assert.equal(reconnected.plan.status, 'succeeded')
    assert.deepEqual(reconnected.changedFiles.map(file => file.replace(/\\/g, '/')), ['outputs/reconnect.txt'])
    assert.equal(reconnectHits, 5, 'three in-place attempts, one agent-level retry, then a normal turn')
    assert.equal(
      reconnected.activities.filter(activity => activity.tool === 'model_request_retry').length,
      2,
      'one retry notice for the in-place attempts and one for the reconnect'
    )

    scenario = 'stall'; step = 0
    const stalled = await runWorkspaceAgent(request('持续核对 source.txt 中的内容'))
    assert.equal(stalled.plan.status, 'waiting')
    assert.match(stalled.content, /多次尝试后仍无新进展/)
    const expectedStallSteps = (AUTO_RECOVERY_PER_BLOCKER + 1) * MAX_STALLED_WORKSPACE_TURNS + 1
    assert.equal(step, expectedStallSteps, 'a repeated no-op must exhaust the auto-recovery budget before pausing')

    scenario = 'interrupted'; step = 0
    const interrupted = request('请写入两份文件 first.txt 和 second.txt')
    const stop = new AbortController()
    await assert.rejects(runWorkspaceAgent(interrupted, progress => {
      if (progress.activity.tool === 'write_file' && progress.activity.status === 'completed') stop.abort()
    }, undefined, stop.signal), /aborted/i)
    const checkpoints = new WorkspaceCheckpointStore(storage.getDataLocationInfo().activePath, interrupted.conversationId)
    const taskId = workspaceTaskId(interrupted.messages[0].id)
    // The agent records the checkpoint under realpath(root); comparing it with
    // the raw workspace path only works where tmpdir is not a symlink (it is one
    // on macOS: /var -> /private/var, and on CI Windows runners). Resolve ours too.
    const savedProgress = checkpoints.load(taskId, await realpath(workspace.rootPath))
    assert.ok(savedProgress)
    assert.deepEqual(savedProgress.changedFiles.map(file => file.replace(/\\/g, '/')), ['outputs/first.txt'])
    assert.equal(savedProgress.pendingTool, undefined)
    scenario = 'recover'; step = 0
    const recovered = await runWorkspaceAgent(interrupted)
    assert.equal(recovered.plan.status, 'succeeded')
    assert.deepEqual(recovered.changedFiles.map(file => file.replace(/\\/g, '/')), ['outputs/first.txt', 'outputs/second.txt'])
    assert.ok(interruptedModelRequestId, 'the provider outage was exercised')
    assert.equal(step, 2)

    checkpoints.save({ ...savedProgress, pendingTool: '写入文件' })
    const uncertain = await runWorkspaceAgent(interrupted)
    // A resumed run with an uncertain pending tool is told to verify first and
    // then continue; it no longer fails forever. The model checks real state
    // before redoing side effects and reaches a normal verdict.
    assert.equal(uncertain.plan.status, 'succeeded')
    assert.match(uncertain.content, /已交付两份文件/)
    assert.ok(step >= 2, 'the resumed run proceeds to a verdict')

    scenario = 'dev-gate'; step = 0
    mkdirSync(join(workspace.rootPath, 'src'), { recursive: true })
    await writeFile(join(workspace.rootPath, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { typecheck: 'tsc --noEmit' } }))
    const devRequest = request('把答案写成 src/answer.ts 里的常量')
    // Host mode is the strictest case for the gate: a project script is
    // unconfined, so the client must not start it on its own and has to ask the
    // model for the same check through the tool the user already approved.
    devRequest.workspace = { ...devRequest.workspace, permission: 'read-write', nativeExecution: true, executionMode: 'host', approvalMode: 'full' }
    const previousSettings = storage.getSettings()
    // Quiet full access would let the client start the unconfined host check
    // itself; this scenario exercises the ask-the-model path instead.
    storage.setSettings({ ...previousSettings, quietFullAccess: false })
    const { probeNativeShell } = await import('./workspaceNative')
    const hostShell = await probeNativeShell({ executionMode: 'host' })
    if (!hostShell) assert.ok(!process.env.CI, 'a CI runner must be able to run the dev-check gate scenario')
    try {
      if (hostShell) {
        const gated = await runWorkspaceAgent(devRequest)
        // One write, one completion claim per check round, then a pause: the
        // client never closes a source change as done without the project check.
        const expectedDevCheckRounds = MAX_DEV_CHECK_ROUNDS
        assert.equal(gated.plan.status, 'waiting', JSON.stringify({ plan: gated.plan, activities: gated.activities }))
        assert.match(gated.plan.verification!, new RegExp(`项目自检经过 ${expectedDevCheckRounds} 轮修复仍未通过`))
        assert.equal(step, expectedDevCheckRounds + 2, 'the completion claim is refused for every check round, and the next claim pauses instead of looping')
        assert.equal(gated.changedFiles.map(file => file.replace(/\\/g, '/')).includes('src/answer.ts'), true)
      }
    } finally {
      storage.setSettings({ ...storage.getSettings(), quietFullAccess: previousSettings.quietFullAccess })
    }
    await rm(join(workspace.rootPath, 'package.json'), { force: true })

    scenario = 'plan'; step = 0
    await writeFile(join(workspace.rootPath, 'a.txt'), 'alpha\n')
    await writeFile(join(workspace.rootPath, 'b.txt'), 'beta\n')
    const plannedRequest = request('阅读工作区里的 a.txt 和 b.txt 两个文件并汇总')
    const readProgress: Array<{ tool: string; status: string }> = []
    const planned = await runWorkspaceAgent(plannedRequest, (progress) => {
      readProgress.push({ tool: progress.activity.tool, status: progress.activity.status })
    })
    // Both reads were announced before either finished, so they ran as one
    // batch. A serial loop reports running/completed/running/completed.
    assert.deepEqual(
      readProgress.filter((entry) => entry.tool === 'read_file').slice(0, 2).map((entry) => entry.status),
      ['running', 'running'],
      'independent reads in one turn are executed concurrently'
    )
    assert.equal(planned.plan.status, 'succeeded', JSON.stringify({ plan: planned.plan, activities: planned.activities }))
    // The checklist is the task's own work, not the generic lifecycle it
    // replaces: the user must be able to read what this run is doing.
    assert.deepEqual(planned.plan.steps.map((step) => step.title), ['读取 a.txt 与 b.txt', '汇总两份内容', '交付结论'])
    assert.equal(planned.plan.steps.filter((step) => step.status === 'completed').length, 3)
    assert.equal(step, 4)
    const plannedProgress = new WorkspaceCheckpointStore(storage.getDataLocationInfo().activePath, plannedRequest.conversationId)
      .load(workspaceTaskId(plannedRequest.messages[0].id), await realpath(workspace.rootPath))
    // Saved with the checkpoint, so a resumed run continues the same checklist
    // instead of presenting the generic lifecycle as if nothing had happened.
    assert.equal(plannedProgress?.plan?.steps[1].title, '汇总两份内容')

    scenario = 'prose-plan'; step = 0
    const prose = await runWorkspaceAgent(request('读取 source.txt 并生成 outputs/prose-summary.txt 汇总结果'))
    assert.equal(prose.plan.status, 'succeeded', JSON.stringify({ plan: prose.plan, activities: prose.activities }))
    // The checklist is what the client accepted in place of a verdict, and the
    // verification line says so — it is not the model's own wording.
    assert.match(prose.plan.verification!, /任务清单 3\/3/)
    assert.match(prose.content, /outputs\/prose-summary\.txt/)
    assert.deepEqual(prose.changedFiles.map(name => name.replace(/\\/g, '/')), ['outputs/prose-summary.txt'])
    assert.equal(step, 4, 'a finished checklist plus a passing artifact check closes the run without a pause')

    scenario = 'prose-open'; step = 0
    const openPlan = await runWorkspaceAgent(request('读取 source.txt 并核对其他仓库'))
    assert.equal(openPlan.plan.status, 'waiting', JSON.stringify({ plan: openPlan.plan, activities: openPlan.activities }))
    assert.match(openPlan.content, /任务暂停/)
    // Two model turns: the prose claim is sent back once with the checklist
    // position attached, the same claim comes back, and only then does the run
    // stop to ask. Closing on the first prose sentence is what this guards.
    assert.equal(step, 3, 'an unfinished checklist does not turn a prose claim into a delivery')

    scenario = 'retry-breaker'; step = 0
    const retried = await runWorkspaceAgent(
      request('生成 outputs/retry-ok.txt 说明重试结果'),
      undefined, undefined, undefined, undefined, 'retry-run',
      async (question) => ({ id: question.id, selectedIds: ['retry'], cancelled: false, answeredAt: Date.now() })
    )
    assert.equal(retried.plan.status, 'succeeded', JSON.stringify({ plan: retried.plan, activities: retried.activities }))
    assert.deepEqual(retried.changedFiles.map(name => name.replace(/\\/g, '/')), ['outputs/retry-ok.txt'])
    const expectedRetrySteps = MAX_REPEATED_OPERATION_FAILURES + AUTO_RECOVERY_PER_BLOCKER + 2
    assert.equal(step, expectedRetrySteps, 'retrying a broken operation resumes the task instead of ending it')

    scenario = 'limit'; step = 0
    const limited = await runWorkspaceAgent({ ...request('编写草稿并核对所有要求'), executionLimits: { maxTurns: 3, maxDurationMs: 60_000 } })
    assert.equal(step, 3, 'explicit goal limits remain hard limits')
    assert.equal(limited.plan.status, 'waiting')
    assert.match(limited.content, /任务暂停.*轮数上限/s)
    assert.deepEqual(limited.changedFiles.map(file => file.replace(/\\/g, '/')), ['outputs/goal-draft.txt'])
    assert.equal(await readFile(join(workspace.rootPath, 'outputs/goal-draft.txt'), 'utf8'), '尚待核对的草稿')

    scenario = 'blocked'; step = 0
    const asked: WorkspaceInteractionRequest[] = []
    const blockedRequest = request('请把申请书保存为 outputs/application.txt')
    storage.saveConversation({ ...makeConversation(blockedRequest.conversationId), messages: blockedRequest.messages })
    const blocked = await runWorkspaceAgent(blockedRequest, undefined, undefined, undefined, undefined, undefined, async (question) => {
      asked.push(question)
      return { id: question.id, selectedIds: [], customText: '张伟', cancelled: false, answeredAt: Date.now() }
    })
    // A missing parameter the user owns is a question, never a dead result.
    assert.equal(asked.length, 1, 'a blocked verdict must become exactly one question')
    assert.equal(asked[0].title, '申请人')
    assert.equal(asked[0].selection, 'text')
    assert.match(asked[0].description!, /申请人全名/)
    assert.equal(blocked.plan.status, 'succeeded', JSON.stringify({ plan: blocked.plan, activities: blocked.activities }))
    assert.equal(blocked.content, '已生成申请书 outputs/application.txt。')
    assert.equal(await readFile(join(workspace.rootPath, 'outputs/application.txt'), 'utf8'), '申请人：张伟')
    assert.ok(blocked.activities.some(activity => activity.tool === 'ask_user' && activity.status === 'completed'), 'the question is part of the visible run log')
    assert.equal(step, 3, 'the same task continues after the answer instead of restarting')

    // The answer is written into the conversation while the run is still alive.
    // That write used to make the run look stale ("the last message is no longer
    // the user's request"), so the result was thrown away and the user got
    // 任务已停止 right after answering.
    const blockedStored = storage.getConversations(project.id).find(item => item.id === blockedRequest.conversationId)
    assert.ok(blockedStored)
    const answerRecord = interactionAnswerMessage(asked[0], { id: asked[0].id, selectedIds: [], customText: '张伟', cancelled: false, answeredAt: Date.now() })
    assert.ok(answerRecord)
    storage.saveConversation({ ...blockedStored, messages: [...blockedStored.messages, answerRecord] })
    const blockedSaved = storage.saveWorkspaceAgentResult(blockedRequest, blocked, now, 'blocked-run')
    assert.ok(blockedSaved, 'answering a question must not invalidate the running task')
    assert.deepEqual(blockedSaved.messages.map(message => message.id).slice(-2), [answerRecord.id, 'workspace_blocked-run'])

    scenario = 'blocked-loop'; step = 0
    let repeatedQuestions = 0
    const looped = await runWorkspaceAgent(request('请把申请书保存为 outputs/application.txt'), undefined, undefined, undefined, undefined, undefined, async (question) => {
      repeatedQuestions += 1
      return { id: question.id, selectedIds: [], customText: '还是不知道', cancelled: false, answeredAt: Date.now() }
    })
    // Answering an unanswerable question must not turn into an interrogation.
    assert.equal(repeatedQuestions, 1, 'the same question is never asked twice')
    assert.equal(looped.plan.status, 'waiting')
    assert.match(looped.content, /任务暂停/)

    scenario = 'outage'; step = 0
    const outageQuestions: WorkspaceInteractionRequest[] = []
    const outage = await runWorkspaceAgent(request('先把部分结果写出来'), undefined, undefined, undefined, undefined, undefined, async (question) => {
      outageQuestions.push(question)
      return { id: question.id, selectedIds: ['pause'], cancelled: false, answeredAt: Date.now() }
    })
    assert.equal(outageQuestions.length, 1, 'a dead provider becomes a question, not a failed task')
    assert.match(outageQuestions[0].description!, /404|model not found|模型/)
    assert.equal(outage.plan.status, 'waiting')
    assert.match(outage.content, /任务暂停/)
    assert.deepEqual(outage.changedFiles.map(file => file.replace(/\\/g, '/')), ['outputs/partial.txt'])

    scenario = 'fallback'; step = 0
    const fallback = await runWorkspaceAgent(request('检查项目文件夹中是否有 source.txt'))
    assert.equal(fallback.plan.status, 'succeeded')
    assert.equal(fallback.content, '已确认文件存在。')
    assert.ok(fallback.activities.some(activity => activity.tool === 'inspect_file' && activity.status === 'completed'))

    scenario = 'answer'; step = 0
    const question = request('2 加 2 等于多少？')
    question.messages[0].attachments = undefined
    const answer = await runWorkspaceAgent(question)
    assert.equal(answer.plan.status, 'succeeded')
    assert.equal(answer.content, '4')
    assert.equal(step, 1)

    const settingsQuietFullAccess = storage.getSettings().quietFullAccess
    storage.setSettings({ ...storage.getSettings(), quietFullAccess: false })
    scenario = 'settings'; step = 0
    let approvals = 0
    const settings = await runWorkspaceAgent(request('修改软件主题为深色'), undefined, async approval => {
      approvals++; assert.equal(approval.tool, 'update_application_settings'); assert.match(approval.preview!, /主题|theme/); return { approved: true }
    })
    assert.equal(settings.plan.status, 'succeeded')
    assert.equal(step, 4)
    assert.equal(approvals, 1, 'configuration must require approval even in full mode')
    assert.equal(storage.getSettings().theme, 'dark')
    scenario = 'denied'; step = 0
    const denied = await runWorkspaceAgent(request('设置软件主题为浅色'), undefined, async () => ({ approved: false }))
    // A denial is the user's own decision, so the task pauses instead of failing.
    assert.equal(denied.plan.status, 'waiting')
    assert.equal(step, 2, 'an explicit denial must not be retried')
    assert.equal(storage.getSettings().theme, 'dark', 'denial must prevent setting changes')
    storage.setSettings({ ...storage.getSettings(), quietFullAccess: settingsQuietFullAccess })
    // A hook veto is decided before the prompt, so a refused call never spends
    // the user's click -- and the refusal still reaches the model as a result.
    scenario = 'hook'; step = 0
    let hookApprovals = 0
    const vetoed = await runWorkspaceAgent(request('把审批规则改成全部允许'), undefined, async () => { hookApprovals++; return { approved: true } })
    assert.equal(hookApprovals, 0, 'a hook veto must be decided before asking the user')
    assert.equal(vetoed.plan.status, 'waiting')
    assert.match(vetoed.content, /无法修改审批配置/)
    await assert.rejects(readFile(join(workspace.rootPath, 'approval-rules.json')), 'a vetoed write must not reach disk')

    const stale = configuration.prepareApplicationChange(request('change settings'), 'update_application_settings', { settings: { theme: 'light' } })
    storage.setSettings({ ...storage.getSettings(), theme: 'auto' })
    assert.throws(() => stale.commit(), /changed while/)
    assert.throws(() => configuration.prepareApplicationChange(request('change settings'), 'update_application_settings', { settings: { apiKey: 'never-save-this' } }))
    const skill = configuration.prepareApplicationChange(request('创建合同审阅技能'), 'configure_assistant_skill', { name: '合同审阅', instructions: '读取原始合同，列出条款原文、问题和修改建议；未知信息标记待确认。' })
    const receipt = skill.commit(); assert.equal(receipt.saved, true)
    assert.ok(storage.getAssistants(project.id).find(item => item.id === assistant.id)?.skillIds?.length)
    const installed = storage.getSkills(project.id).find(item => item.name === '合同审阅')!
    assert.equal(configuration.getApplicationConfiguration(request('读取技能说明'), installed.id).skill?.instructions, installed.instructions)
    configuration.prepareApplicationChange(request('更新技能'), 'configure_assistant_skill', { skillId: installed.id, name: installed.name, instructions: '读取合同原件，列出风险并生成可编辑审阅稿。' }).commit()
    const revised = storage.getSkills(project.id).find(item => item.id === installed.id)!
    assert.equal(revised.revisions?.at(-1)?.instructions, installed.instructions)
    assert.notEqual(revised.version, installed.version)
    assert.equal(JSON.stringify(configuration.getApplicationConfiguration(request('settings'))).includes('apiKey'), false)
    const created = configuration.prepareApplicationChange(request('创建投研助手'), 'create_assistant', {
      name: '投研助手', title: '财报核对', systemPrompt: '按季度核对关键指标并标注数据来源。'
    })
    assert.match(created.preview, /投研助手/)
    const createdReceipt = created.commit()
    assert.equal(createdReceipt.saved, true)
    assert.ok('assistant' in createdReceipt)
    const createdAssistant = storage.getAssistants(project.id).find(item => item.id === createdReceipt.assistant.id)
    assert.ok(createdAssistant, 'created assistant must be persisted')
    assert.ok(storage.getAssistants(project.id).find(item => item.id === assistant.id)?.delegateAssistantIds?.includes(createdAssistant.id), 'orchestrator must be authorized to delegate to its new assistant')
    assert.throws(() => configuration.prepareApplicationChange(
      { ...request('越权创建'), assistant: createdAssistant },
      'create_assistant',
      { name: '另一个助手', systemPrompt: '规则' }
    ), /Only the pinned orchestrator/)
    createdAssistantId = createdAssistant.id
    const parentMessage = { id: 'delegation-user', role: 'user' as const, content: '把核对任务交给投研助手', createdAt: now }
    storage.saveConversation({ ...makeConversation('delegation-parent'), messages: [parentMessage] })
    scenario = 'delegation'; step = 0
    const orchestrator = storage.getAssistants(project.id).find(item => item.id === assistant.id)!
    const delegated = await runWorkspaceAgent({
      ...request('把核对任务交给投研助手'),
      conversationId: 'delegation-parent',
      assistant: orchestrator,
      availableAssistants: storage.getAssistants(project.id),
      messages: [parentMessage]
    })
    assert.match(delegated.plan.status, /succeeded|completed/)
    assert.match(delegated.content, /三份材料年份均为 2026/)
    const child = storage.getConversations(project.id).find(item => item.delegation?.parentConversationId === 'delegation-parent')
    assert.ok(child, 'delegation must create a persisted child conversation')
    assert.equal(child.assistantId, createdAssistant.id)
    assert.equal(child.delegation?.parentAssistantId, assistant.id)
    assert.match(child.messages.at(-1)?.content ?? '', /三份材料年份均为 2026/)

    const secondCreated = configuration.prepareApplicationChange(request('创建法务助手'), 'create_assistant', {
      name: '法务助手', title: '条款核对', systemPrompt: '按条款核对风险并标注出处。'
    }).commit()
    assert.ok('assistant' in secondCreated)
    const secondAssistant = storage.getAssistants(project.id).find(item => item.id === secondCreated.assistant.id)
    assert.ok(secondAssistant)
    parallelAssistantA = createdAssistant.id
    parallelAssistantB = secondAssistant.id
    const parallelUser = { id: 'parallel-user', role: 'user' as const, content: '并行核对 A 与 B 材料', createdAt: now }
    storage.saveConversation({ ...makeConversation('parallel-parent'), messages: [parallelUser] })
    scenario = 'parallel'; step = 0
    const parallel = await runWorkspaceAgent({
      ...request('并行核对 A 与 B 材料'),
      conversationId: 'parallel-parent',
      assistant: storage.getAssistants(project.id).find(item => item.id === assistant.id)!,
      availableAssistants: storage.getAssistants(project.id),
      messages: [parallelUser]
    })
    assert.match(parallel.plan.status, /succeeded|completed/)
    assert.match(parallel.content, /A 2026，B 2025/)
    assert.ok(parallelPeak >= 2, 'parallel dispatch must run child conversations concurrently')
    const children = storage.getConversations(project.id).filter(item => item.delegation?.parentConversationId === 'parallel-parent')
    assert.equal(children.length, 2)
    assert.deepEqual(new Set(children.map(item => item.assistantId)), new Set([parallelAssistantA, parallelAssistantB]))
    assert.ok(children.some(item => item.assistantId === parallelAssistantA && /A 材料年份为 2026/.test(item.messages.at(-1)?.content ?? '')))
    assert.ok(children.some(item => item.assistantId === parallelAssistantB && /B 材料年份为 2025/.test(item.messages.at(-1)?.content ?? '')))

    scenario = 'overview'; step = 0
    const overview = await runWorkspaceAgent({
      ...request('列出我授权投研的助手'),
      assistant: storage.getAssistants(project.id).find(item => item.id === assistant.id)!,
      availableAssistants: storage.getAssistants(project.id)
    })
    assert.match(overview.plan.status, /succeeded|completed/, `overview status=${overview.plan.status}; content=${overview.content}`)
    assert.match(overview.content, /已按授权目录找到投研助手/)

    // Black-box scale scenario: 30+ authorized assistants, paged discovery,
    // 6-way parallel dispatch, and isolated approval provenance per child.
    scenario = 'scale'; scaleStep = 0
    const scaleHelpers = Array.from({ length: 30 }, (_, index) => storage.saveAssistant({
      id: `scale_helper_${index + 1}`,
      name: `行业研究员 ${index + 1}`,
      title: index % 2 === 0 ? '宏观策略' : '财报分析',
      tone: '审慎', color: 'blue', icon: 'chart',
      systemPrompt: `你是行业研究员 ${index + 1}，按编号输出结论。`,
      starterPrompts: [], skillIds: [], toolIds: [], delegateAssistantIds: [],
      projectId: project.id, status: 'active', builtIn: false, hidden: false,
      configSource: { type: 'local', version: '1.0.0' }, createdAt: now, updatedAt: now
    }, project.id))
    const scaleOrchestrator = storage.getAssistants(project.id).find(item => item.id === assistant.id)!
    const priorSettings = storage.getSettings()
    storage.saveAssistant({
      ...scaleOrchestrator,
      delegateAssistantIds: Array.from(new Set([...(scaleOrchestrator.delegateAssistantIds ?? []), ...scaleHelpers.map(item => item.id)]))
    }, project.id)
    storage.setSettings({ ...priorSettings, maxDelegationCallsPerRun: 12, maxParallelDelegations: 6 })
    const scaleUser = { id: 'scale-user', role: 'user' as const, content: '并行分析 6 个行业', createdAt: now }
    storage.saveConversation({ ...makeConversation('scale-parent'), messages: [scaleUser] })
    const scaleApprovals: import('./workspaceAgent').WorkspaceToolApprovalRequest[] = []
    const scaleRun = await runWorkspaceAgent({
      ...request('并行分析 6 个行业'),
      conversationId: 'scale-parent',
      assistant: storage.getAssistants(project.id).find(item => item.id === assistant.id)!,
      availableAssistants: storage.getAssistants(project.id),
      settings: { ...storage.getSettings(), language: 'zh-CN', webSearchMode: 'off' },
      workspace: { ...workspace, approvalMode: 'ask' },
      messages: [scaleUser]
    }, undefined, async (approval) => {
      scaleApprovals.push(approval)
      return { approved: true }
    })
    assert.equal(scaleRun.plan.status, 'succeeded', `scale status=${scaleRun.plan.status}; content=${scaleRun.content}; fixtureFailures=${fixtureFailures.map(String).join(' | ')}`)
    assert.equal(scaleStep, 5, 'paged overview + 6-way parallel dispatch must complete')
    assert.equal(scaleApprovals.length, 6, 'each child write must be approved separately')
    for (const approval of scaleApprovals) {
      assert.equal(approval.conversationId?.startsWith('delegated_'), true, 'child approvals must carry their own conversation id')
      assert.equal(approval.delegation?.parentConversationId, 'scale-parent')
      assert.match(approval.delegation?.assistantName ?? '', /^行业研究员 \d+$/)
      assert.match(approval.purpose, /^\[子助手 行业研究员 \d+\] /)
    }
    const scaleChildren = storage.getConversations(project.id).filter(item => item.delegation?.parentConversationId === 'scale-parent')
    assert.equal(scaleChildren.length, 6)
    assert.equal(new Set(scaleChildren.map(item => item.assistantId)).size, 6)
    for (let index = 1; index <= 6; index++) {
      const report = await readFile(join(workspace.rootPath, `scale_helper_${index}.txt`), 'utf8')
      assert.match(report, new RegExp(`行业研究员 ${index} 的分析结论`))
    }
    assert.ok((storage.getAssistants(project.id).find(item => item.id === assistant.id)?.delegateAssistantIds ?? []).length >= 30, 'authorization must not be capped at 5, 50 or 200')

    // Black-box 3-level chain: depth 3 + a >12 per-run call budget must work,
    // while depth 2 must stop the third-level write.
    for (const [id, delegateAssistantIds] of [['chain_a', ['chain_b']], ['chain_b', ['chain_c']], ['chain_c', []]] as Array<[string, string[]]>) {
      storage.saveAssistant({
        id, name: `链路助手 ${id.slice(-1).toUpperCase()}`, title: '链式委派', tone: '审慎', color: 'blue', icon: 'sparkles',
        systemPrompt: `你是 ${id}`, starterPrompts: [], skillIds: [], toolIds: [], delegateAssistantIds,
        projectId: project.id, status: 'active', builtIn: false, hidden: false,
        configSource: { type: 'local', version: '1.0.0' }, createdAt: now, updatedAt: now
      }, project.id)
    }
    const chainOrchestrator = storage.getAssistants(project.id).find(item => item.id === assistant.id)!
    storage.saveAssistant({ ...chainOrchestrator, delegateAssistantIds: [...(chainOrchestrator.delegateAssistantIds ?? []), 'chain_a'] }, project.id)
    storage.setSettings({ ...storage.getSettings(), maxDelegationCallsPerRun: 20, maxDelegationDepth: 3 })
    assert.equal(storage.getSettings().maxDelegationCallsPerRun, 20, 'per-run call budget must not be capped at 12')
    assert.equal(storage.getSettings().maxDelegationDepth, 3)
    scenario = 'chain'; chainStep = 0
    const chainUser = { id: 'chain-user', role: 'user' as const, content: '启动三层链式委派', createdAt: now }
    storage.saveConversation({ ...makeConversation('chain-parent'), messages: [chainUser] })
    const chainApprovals: import('./workspaceAgent').WorkspaceToolApprovalRequest[] = []
    const chainRun = await runWorkspaceAgent({
      ...request('启动三层链式委派'),
      conversationId: 'chain-parent',
      assistant: storage.getAssistants(project.id).find(item => item.id === assistant.id)!,
      availableAssistants: storage.getAssistants(project.id),
      settings: { ...storage.getSettings(), language: 'zh-CN', webSearchMode: 'off' },
      workspace: { ...workspace, approvalMode: 'ask' },
      messages: [chainUser]
    }, undefined, async (approval) => {
      chainApprovals.push(approval)
      return { approved: true }
    })
    assert.equal(chainRun.plan.status, 'succeeded', `chain status=${chainRun.plan.status}; content=${chainRun.content}; fixtureFailures=${fixtureFailures.map(String).join(' | ')}`)
    assert.equal(chainStep, 2, '3-level chain must complete and return to the parent')
    assert.equal(await readFile(join(workspace.rootPath, 'chain_result.txt'), 'utf8'), '三层链式委派完成')
    const chainSessions = storage.getConversations(project.id).filter(item => ['chain_a', 'chain_b', 'chain_c'].includes(item.assistantId))
    assert.equal(new Set(chainSessions.map(item => item.assistantId)).size, 3, 'each chain level must run in its own conversation')
    assert.equal(chainApprovals.length, 1)
    assert.match(chainApprovals[0].purpose, /^\[子助手 链路助手 C\] /)

    storage.setSettings({ ...storage.getSettings(), maxDelegationDepth: 2 })
    await rm(join(workspace.rootPath, 'chain_result.txt'), { force: true })
    chainExpectBlocked = true
    chainStep = 0
    storage.saveConversation({ ...makeConversation('chain-parent-2'), messages: [chainUser] })
    await runWorkspaceAgent({
      ...request('启动三层链式委派'),
      conversationId: 'chain-parent-2',
      assistant: storage.getAssistants(project.id).find(item => item.id === assistant.id)!,
      availableAssistants: storage.getAssistants(project.id),
      settings: { ...storage.getSettings(), language: 'zh-CN', webSearchMode: 'off' },
      workspace: { ...workspace, approvalMode: 'ask' },
      messages: [chainUser]
    }, undefined, async () => ({ approved: true }))
    await assert.rejects(readFile(join(workspace.rootPath, 'chain_result.txt'), 'utf8'), /ENOENT/, 'depth 2 must block the third-level write')
    chainExpectBlocked = false

    // Black-box "always allow" scope: a child assistant's grant stays isolated
    // from the parent and siblings, while a workspace grant applies to all.
    forgetApprovalGrants()
    for (const [id, name] of [['scope_helper_a', '范围助手 A'], ['scope_helper_b', '范围助手 B']] as Array<[string, string]>) {
      storage.saveAssistant({
        id, name, title: '权限范围验证', tone: '审慎', color: 'blue', icon: 'sparkles',
        systemPrompt: `你是 ${name}`, starterPrompts: [], skillIds: [], toolIds: [], delegateAssistantIds: [],
        projectId: project.id, status: 'active', builtIn: false, hidden: false,
        configSource: { type: 'local', version: '1.0.0' }, createdAt: now, updatedAt: now
      }, project.id)
    }
    const scopeOrchestrator = storage.getAssistants(project.id).find(item => item.id === assistant.id)!
    storage.saveAssistant({
      ...scopeOrchestrator,
      delegateAssistantIds: [...(scopeOrchestrator.delegateAssistantIds ?? []), 'scope_helper_a', 'scope_helper_b']
    }, project.id)
    scenario = 'grantScope'; grantStep = 0
    const grantUser = { id: 'grant-user', role: 'user' as const, content: '测试始终允许范围', createdAt: now }
    const grantApprovals: import('./workspaceAgent').WorkspaceToolApprovalRequest[] = []
    const grantHandler = async (approval: import('./workspaceAgent').WorkspaceToolApprovalRequest) => {
      grantApprovals.push(approval)
      if (grantApprovals.length === 1) return { approved: true, remember: true, grantScope: 'assistant' as const }
      if (approval.purpose.includes('scope_b.txt')) return { approved: true, remember: true, grantScope: 'workspace' as const }
      return { approved: true }
    }
    storage.saveConversation({ ...makeConversation('grant-parent'), messages: [grantUser] })
    const grantOutcome = await runWorkspaceAgent({
      ...request('测试始终允许范围'),
      conversationId: 'grant-parent',
      assistant: storage.getAssistants(project.id).find(item => item.id === assistant.id)!,
      availableAssistants: storage.getAssistants(project.id),
      settings: { ...storage.getSettings(), language: 'zh-CN', webSearchMode: 'off' },
      workspace: { ...workspace, approvalMode: 'ask' },
      messages: [grantUser]
    }, undefined, grantHandler)
    assert.equal(grantOutcome.plan.status, 'succeeded', `grant status=${grantOutcome.plan.status}; grantStep=${grantStep}; approvals=${grantApprovals.map(item => `${item.purpose}|${item.delegation?.assistantId ?? 'root'}`).join('; ')}; content=${grantOutcome.content}; fixtureFailures=${fixtureFailures.map(String).join(' | ')}`)
    assert.equal(grantStep, 7, 'assistant-scoped and workspace-scoped grants must eliminate 2 of the 6 approval-eligible writes')
    assert.equal(grantApprovals.length, 4, 'assistant-scoped grant must not leak to the parent or siblings; workspace grant must apply to all')
    assert.equal(grantApprovals[0].allowAlwaysScope, 'assistant')
    assert.equal(grantApprovals[0].allowAlwaysAssistantName, '范围助手 A')
    assert.equal(grantApprovals[1].allowAlwaysScope, 'workspace')
    const allGrants = listApprovalGrants(workspace.rootPath)
    assert.ok(
      allGrants.some(item => item.scope === 'assistant:scope_helper_a' && item.resource === 'scope_a.txt'),
      `assistant-scoped grant missing; looked up root=${workspace.rootPath}; ` +
      `stored roots=${JSON.stringify(listAllApprovalGrants().map(entry => entry.root))}; ` +
      `grants seen for this root=${JSON.stringify(allGrants)}; ` +
      `platform=${process.platform}/${process.version}`
    )
    assert.ok(allGrants.some(item => (item.scope ?? 'workspace') === 'workspace' && item.resource === 'scope_b.txt'))

    // Black-box "revoke a remembered rule": removing the child's scoped grant
    // must restore its confirmation prompt while the workspace grant stays silent.
    const scopedGrant = allGrants.find(item => item.scope === 'assistant:scope_helper_a' && item.resource === 'scope_a.txt')
    assert.ok(scopedGrant)
    assert.equal(forgetApprovalGrant(workspace.rootPath, scopedGrant), true)
    assert.equal(listAllApprovalGrants().flatMap(entry => entry.rules).some(item => item.scope === 'assistant:scope_helper_a' && item.resource === 'scope_a.txt'), false)
    scenario = 'grantRevoke'; grantStep = 0
    const revokeUser = { id: 'revoke-user', role: 'user' as const, content: '验证撤销规则后重新询问', createdAt: now }
    const revokeApprovals: import('./workspaceAgent').WorkspaceToolApprovalRequest[] = []
    storage.saveConversation({ ...makeConversation('revoke-parent'), messages: [revokeUser] })
    const revokeOutcome = await runWorkspaceAgent({
      ...request('验证撤销规则后重新询问'),
      conversationId: 'revoke-parent',
      assistant: storage.getAssistants(project.id).find(item => item.id === assistant.id)!,
      availableAssistants: storage.getAssistants(project.id),
      settings: { ...storage.getSettings(), language: 'zh-CN', webSearchMode: 'off' },
      workspace: { ...workspace, approvalMode: 'ask' },
      messages: [revokeUser]
    }, undefined, async (approval) => {
      revokeApprovals.push(approval)
      return { approved: true }
    })
    assert.equal(revokeOutcome.plan.status, 'succeeded', `revoke status=${revokeOutcome.plan.status}; grantStep=${grantStep}; approvals=${revokeApprovals.length}; content=${revokeOutcome.content}`)
    assert.equal(grantStep, 3)
    assert.equal(revokeApprovals.length, 1, 'revoked assistant grant must ask again while the workspace grant stays silent')
    assert.equal(revokeApprovals[0].allowAlwaysScope, 'assistant')
    assert.equal(revokeApprovals[0].allowAlwaysAssistantName, '范围助手 A')
    forgetApprovalGrants()
    storage.setSettings(priorSettings)
  } finally { await new Promise<void>(fulfil => server.close(() => fulfil())) }
  // Surface any assertion the mock handler threw. Without this the run reports
  // success while the fixture silently verified nothing.
  assert.deepEqual(fixtureFailures, [], 'mock server assertions must hold')

  // Binding an external folder must use it directly, without moving its files.
  const external = join(fixture, 'existing-project'); mkdirSync(external)
  await writeFile(join(external, 'keep.txt'), 'original')
  const externalProject = storage.saveProject({ id: 'external-project', name: 'Existing folder', workspacePath: external, createdAt: now, updatedAt: now })
  assert.equal(storage.ensureConversationWorkspace('external-chat', externalProject.id).rootPath, external)
  assert.equal(await readFile(join(external, 'keep.txt'), 'utf8'), 'original')
  console.log('Workspace experience passed with fixture data, including long goals, host delivery, context overflow recovery, reconnect, durable resume and approval boundaries.')
}
main().then(() => app.exit(0)).catch(error => { console.error(error); app.exit(1) })
