/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { interactionAnswerMessageId } from './interactionTranscript.ts'
import { usesWorkspaceAgent, shouldRegenerateWithWorkspace, goalTaskForWorkspaceRetry, hasUnfinishedWorkspaceTask, relocateWorkspaceLocation, projectWorkspace } from './workspaceRouting.ts'
import type { AgentExecutionPlan, ConversationWorkspace, ChatMessage, GoalTask } from './types'

const workspace: ConversationWorkspace = { rootPath: '/app/data/agent-workspaces/one', displayName: 'Workspace', kind: 'managed', permission: 'read-write', grantedAt: 0, lastVerifiedAt: 0 }
const message = (content: string): ChatMessage => ({ id: 'one', role: 'user', content, createdAt: 1 })
test('automatic workspace allocation preserves regular Q&A while file tasks use Agent tools', () => {
  for (const content of ['你好', '5%的年收益，20年后的收益多少？', '帮我写一句生日祝福', 'Generate an image of a cat', '如何创建 PDF 文件？', '你有哪些生成文件的能力', 'Explain how to create a report']) assert.equal(usesWorkspaceAgent({ workspace, messages: [message(content)] }), false, content)
  for (const content of ['帮我生成一个 Word 报告', '把报告保存为 PDF', '读取工作区的文件', 'Create a spreadsheet', '请修改这个项目代码']) assert.equal(usesWorkspaceAgent({ workspace, messages: [message(content)] }), true, content)
  assert.equal(usesWorkspaceAgent({ workspace: { ...workspace, browserAccess: true }, messages: [message('打开网页')] }), true)
  assert.equal(usesWorkspaceAgent({ workspace: { ...workspace, browserWindowAccess: true }, messages: [message('在 Edge 里打开已有标签页')] }), true)
  assert.equal(usesWorkspaceAgent({ workspace: { ...workspace, computerWindowAccess: true }, messages: [message('帮我操作记事本')] }), true)
  assert.equal(usesWorkspaceAgent({ workspace: { ...workspace, kind: 'external' }, messages: [message('你好')] }), true)
  assert.equal(usesWorkspaceAgent({ workspace, messages: [{ ...message('Produced'), workspaceChangedFiles: ['report.pdf'] }, message('继续修改')] }), true)
  assert.equal(usesWorkspaceAgent({ workspace, messages: [{ ...message('请审阅'), attachments: [{ id: 'contract', name: '合同.docx', size: 100, kind: 'file', mimeType: 'application/octet-stream', workspaceRelativePath: 'incoming/合同.docx' }] }] }), true)
  assert.equal(usesWorkspaceAgent({ workspace, messages: [message('把软件主题改成深色')] }), true)
  assert.equal(usesWorkspaceAgent({ workspace, messages: [message('如何修改软件配置？')] }), false)
  const project = projectWorkspace({ id: 'project', name: 'Contracts', workspacePath: '/contracts', createdAt: 1, updatedAt: 2 })!
  assert.equal(project.rootPath, '/contracts')
  assert.equal(project.projectId, 'project')
  assert.equal(usesWorkspaceAgent({ workspace: { ...project, kind: 'managed' }, messages: [message('审阅')] }), true)
})
test('open window draft paths follow relocation without rewriting external folders', () => {
  assert.equal(relocateWorkspaceLocation('C:\\Data\\agent-workspaces\\a', 'c:\\data', 'D:\\Moved', true), 'D:\\Moved\\agent-workspaces\\a')
  assert.equal(relocateWorkspaceLocation('C:\\Data-other\\a', 'C:\\Data', 'D:\\Moved', true), 'C:\\Data-other\\a')
  assert.equal(relocateWorkspaceLocation('/Data/a', '/data', '/new', false), '/Data/a')
})
test('project workspace carries the selected permission mode and defaults to autonomous', () => {
  const project = { id: 'project', name: 'Contracts', workspacePath: '/contracts', createdAt: 1, updatedAt: 2 }
  assert.equal(projectWorkspace(project)?.approvalMode, 'full')
  assert.equal(projectWorkspace(project, 'full')?.approvalMode, 'full')
  assert.equal(projectWorkspace(project, 'auto')?.approvalMode, 'auto')
})
test('a paused run keeps the resume notice, a delivered run does not', () => {
  const plan = (status: AgentExecutionPlan['status']): AgentExecutionPlan => ({
    goal: 'task', status, steps: [], startedAt: 1
  })
  const conversation = (status: AgentExecutionPlan['status']) => ({
    id: 'c', projectId: 'p', assistantId: 'a', title: 't', createdAt: 1, updatedAt: 2,
    workspace: { ...workspace, kind: 'external' as const },
    messages: [{ id: 'm', role: 'assistant' as const, content: 'x', createdAt: 1, agentPlan: plan(status) }]
  })
  // `waiting` is only stopped, never finished: the user must still be able to
  // resume it after a restart instead of being told the task is dead.
  assert.equal(hasUnfinishedWorkspaceTask(conversation('waiting')), true)
  assert.equal(hasUnfinishedWorkspaceTask(conversation('failed')), true)
  assert.equal(hasUnfinishedWorkspaceTask(conversation('succeeded')), false)
})

test('regenerating a chat answer never switches to the workspace agent', () => {
  const request: ChatMessage = {
    ...message('她和妈妈呆在一起的时间最多，妈妈们全职照顾她，爸爸外出工作'),
    id: 'msg_user'
  }
  const draft: ChatMessage = { ...message(''), id: 'msg_draft', role: 'assistant', responseStartedAt: 1 }
  const chatError: ChatMessage = { ...message(''), id: 'msg_error', role: 'assistant', error: 'Model stream was idle for 120 seconds' }
  const conversation = { workspace, messages: [request, draft, chatError], goalTask: undefined }
  // This is the exact shape that used to fail: the conversation HAS a managed
  // workspace, but the failed turn was plain chat, not a workspace task.
  assert.equal(Boolean(conversation.workspace), true)
  assert.equal(usesWorkspaceAgent({ workspace, messages: [request, draft] }), false)
  assert.equal(shouldRegenerateWithWorkspace(conversation, chatError), false)
  // The old mis-routing stamped an artifact root onto chat errors too. That
  // leftover must not keep an already-broken conversation on the wrong path.
  const stampedChatError: ChatMessage = { ...chatError, workspaceArtifactRoot: workspace.rootPath }
  assert.equal(shouldRegenerateWithWorkspace(conversation, stampedChatError), false)
  // A failure that actually ran tools (or produced files) is a workspace run.
  assert.equal(shouldRegenerateWithWorkspace(conversation, {
    ...chatError,
    workspaceActivities: [{ id: 'a', tool: 'read_file', label: 'read file', status: 'completed' }]
  }), true)
  assert.equal(shouldRegenerateWithWorkspace(conversation, { ...chatError, workspaceChangedFiles: ['report.pdf'] }), true)
  assert.equal(shouldRegenerateWithWorkspace(conversation, { ...chatError, agentPlan: { goal: 'g', status: 'failed', steps: [], startedAt: 1 } }), true)
  assert.equal(shouldRegenerateWithWorkspace({ ...conversation, workspace: undefined }, chatError), false)
})

test('an answer receipt after a file task cannot turn the retry into plain chat', () => {
  const request: ChatMessage = { ...message('帮我生成一个 Word 报告'), id: 'msg_request' }
  const receipt: ChatMessage = { ...message(''), id: interactionAnswerMessageId('q1'), role: 'user' }
  assert.equal(usesWorkspaceAgent({ workspace, messages: [request, receipt] }), true)
  assert.equal(usesWorkspaceAgent({ workspace, messages: [request, receipt, message('谢谢')] }), false)
})

test('a failed goal is revived for its retry so the checkpoint key survives', () => {
  const task: GoalTask = {
    id: 'goal_1', goal: 'build', acceptanceCriteria: 'done', status: 'failed',
    runCount: 1, startedAt: 1, lastRunStartedAt: 1, updatedAt: 1
  }
  assert.equal(goalTaskForWorkspaceRetry(undefined), undefined)
  assert.equal(goalTaskForWorkspaceRetry({ ...task, status: 'completed' }), undefined)
  for (const status of ['failed', 'paused', 'stopped'] as const) {
    const revived = goalTaskForWorkspaceRetry({ ...task, status })
    assert.equal(revived?.id, 'goal_1')
    assert.equal(revived?.status, 'running')
  }
})

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `${name} must exist in the renderer source`)
  let depth = 0
  let opened = false
  for (let index = source.indexOf('{', start); index < source.length; index += 1) {
    if (source[index] === '{') { depth += 1; opened = true }
    else if (source[index] === '}' && opened) {
      depth -= 1
      if (depth === 0) return source.slice(start, index + 1)
    }
  }
  assert.fail(`unterminated ${name} body`)
}

test('both retry entry points use the shared routing and transcript rules', () => {
  const app = readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8')
  const quickChat = readFileSync(new URL('../renderer/src/QuickChat.tsx', import.meta.url), 'utf8')
  for (const [name, source] of [['regenerateMessage', app], ['retryMessage', quickChat]] as const) {
    const body = functionBody(source, name)
    // The old main-window rule was `if (activeConversation.workspace)`, which
    // sent chat errors into the workspace runner and produced a permanent
    // "conversation or workspace has changed" failure.
    assert.match(body, /messagesForRegeneration\(/, `${name} must drop unfinished stream drafts`)
    assert.match(body, /shouldRegenerateWithWorkspace\(/, `${name} must route by the failed message, not by workspace presence`)
    assert.doesNotMatch(body, /if\s*\(\s*activeConversation\.workspace\s*\)/, `${name} still uses the old bare workspace check`)
  }
})
