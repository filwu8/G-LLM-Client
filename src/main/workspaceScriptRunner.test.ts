/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'

const runner = resolve(process.cwd(), 'resources/workspace-script-runner.cjs')

async function runScript(source: string): Promise<{ status: number | null; stderr: string; root: string }> {
  const root = await mkdtemp(resolve(tmpdir(), 'gllm-runner-test-'))
  const script = resolve(root, 'task.js')
  await writeFile(script, source, 'utf8')
  const result = spawnSync(process.execPath, [runner, root, script], { encoding: 'utf8' })
  return { status: result.status, stderr: result.stderr, root }
}

test('isolated scripts cannot disguise UTF-8 text as a Word document', async () => {
  const result = await runScript("await workspace.writeText('invalid.docx', '# text')")
  try {
    assert.equal(result.status, 1)
    assert.match(result.stderr, /不能把 UTF-8 文本写入 \.docx/)
    assert.equal(existsSync(resolve(result.root, 'invalid.docx')), false)
  } finally {
    await rm(result.root, { recursive: true, force: true })
  }
})

test('isolated scripts keep ordinary text output available', async () => {
  const result = await runScript("await workspace.writeText('notes.md', '# valid'); return 'done'")
  try {
    assert.equal(result.status, 0)
    assert.equal(await readFile(resolve(result.root, 'notes.md'), 'utf8'), '# valid')
  } finally {
    await rm(result.root, { recursive: true, force: true })
  }
})

test('workspace API denies credentials even through a differently named symlink', async (t) => {
  const root = await mkdtemp(resolve(tmpdir(), 'gllm-runner-secrets-'))
  try {
    await writeFile(resolve(root, '.env'), 'TOKEN=private-fixture-token')
    try { await symlink(resolve(root, '.env'), resolve(root, 'innocent.txt')) }
    catch (error) {
      if (process.platform !== 'win32' || (error as NodeJS.ErrnoException).code !== 'EPERM') throw error
      t.skip('Windows symlink creation requires Developer Mode or elevated privileges')
      return
    }
    for (const file of ['.env', 'innocent.txt']) {
      await writeFile(resolve(root, 'task.js'), `return await workspace.readText(${JSON.stringify(file)})`)
      const result = spawnSync(process.execPath, [runner, root, resolve(root, 'task.js')], { encoding: 'utf8' })
      assert.equal(result.status, 1)
      assert.match(result.stderr, /Protected/)
      assert.doesNotMatch(result.stdout + result.stderr, /private-fixture-token/)
    }
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('workspace API rejects writes and recursive mkdir through escaping symlinks', async (t) => {
  const root = await mkdtemp(resolve(tmpdir(), 'gllm-runner-links-'))
  const outside = await mkdtemp(resolve(tmpdir(), 'gllm-runner-outside-'))
  try {
    await writeFile(resolve(outside, 'keep.txt'), 'keep')
    try {
      await symlink(resolve(outside, 'keep.txt'), resolve(root, 'link.txt'))
      await symlink(outside, resolve(root, 'directory'))
    } catch (error) {
      if (process.platform !== 'win32' || (error as NodeJS.ErrnoException).code !== 'EPERM') throw error
      t.skip('Windows symlink creation requires Developer Mode or elevated privileges')
      return
    }
    for (const code of ["await workspace.writeText('link.txt','bad')", "await workspace.mkdir('directory/new/nested')"]) {
      await writeFile(resolve(root, 'task.js'), code)
      const result = spawnSync(process.execPath, [runner, root, resolve(root, 'task.js')], { encoding: 'utf8' })
      assert.equal(result.status, 1)
    }
    assert.equal(await readFile(resolve(outside, 'keep.txt'), 'utf8'), 'keep')
    assert.equal(existsSync(resolve(outside, 'new')), false)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

interface PtcMessage {
  type?: string
  id?: number
  name?: string
  args?: Record<string, unknown>
  ok?: boolean
  result?: unknown
  logs?: string[]
  value?: unknown
  error?: { code?: string; message?: string } | string
}

async function runPtcScript(
  source: string,
  respond: (message: PtcMessage) => PtcMessage | Promise<PtcMessage>
): Promise<{ code: number | null; result?: PtcMessage; messages: PtcMessage[]; stderr: string }> {
  const root = await mkdtemp(resolve(tmpdir(), 'gllm-runner-ptc-'))
  const script = resolve(root, 'task.js')
  await writeFile(script, source, 'utf8')
  try {
    return await new Promise((resolvePromise, reject) => {
      const child = spawn(process.execPath, [runner, root, script, '--ptc'], { stdio: ['pipe', 'pipe', 'pipe'] })
      const messages: PtcMessage[] = []
      let stderr = ''
      let result: PtcMessage | undefined
      let settled = false
      const timer = setTimeout(() => {
        child.kill()
        if (!settled) reject(new Error('PTC child timed out'))
      }, 10_000)
      child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
      const lines = createInterface({ input: child.stdout! })
      lines.on('line', (line) => {
        let message: PtcMessage
        try { message = JSON.parse(line) as PtcMessage } catch { return }
        if (message.type === 'tool') {
          messages.push(message)
          void Promise.resolve(respond(message)).then((response) => {
            child.stdin?.write(`${JSON.stringify(response)}\n`)
          }).catch((error) => {
            child.kill()
            if (!settled) {
              settled = true
              clearTimeout(timer)
              reject(error)
            }
          })
          return
        }
        if (message.type === 'result') result = message
      })
      child.once('error', (error) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(error)
        }
      })
      child.once('close', (code) => {
        settled = true
        clearTimeout(timer)
        lines.close()
        resolvePromise({ code, result, messages, stderr })
      })
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('PTC mode resolves concurrent tools.call results inside the sandbox', async () => {
  const execution = await runPtcScript(
    `const [source, hits] = await Promise.all([
      tools.call('read_files', { files: [{ path: 'a.ts' }] }),
      tools.call('search_text', { query: 'needle', mode: 'files' })
    ])
    console.log('scanned', source.records.length)
    return {
      intersection: source.records.filter((file) => hits.records.includes(file)),
      total: source.records.length + hits.records.length
    }`,
    (message) => {
      if (message.name === 'read_files') return { type: 'tool_result', id: message.id, ok: true, value: { records: ['a.ts', 'b.ts'] } }
      if (message.name === 'search_text') return { type: 'tool_result', id: message.id, ok: true, value: { records: ['b.ts', 'c.ts'] } }
      return { type: 'tool_result', id: message.id, ok: false, error: { code: 'unknown_tool', message: String(message.name) } }
    }
  )
  assert.equal(execution.code, 0)
  assert.equal(execution.result?.ok, true)
  assert.deepEqual(execution.result?.result, { intersection: ['b.ts'], total: 4 })
  assert.deepEqual(execution.result?.logs, ['scanned 2'])
  assert.equal(execution.messages.length, 2)
})

test('PTC mode filters parallel search results inside the sandbox', async () => {
  const execution = await runPtcScript(
    `const queries = ['alpha', 'beta']
    const results = await Promise.all(queries.map((query) => tools.call('search_text', { query, mode: 'files' })))
    const matches = results.flatMap((result) => result.records).filter((file) => file.endsWith('.ts'))
    return { matches: [...new Set(matches)].sort(), searches: results.length }`,
    (message) => ({
      type: 'tool_result',
      id: message.id,
      ok: true,
      value: { records: message.args?.query === 'alpha' ? ['a.ts', 'b.ts'] : ['b.ts', 'c.ts', 'README.md'] }
    })
  )
  assert.equal(execution.code, 0)
  assert.equal(execution.result?.ok, true)
  assert.deepEqual(execution.result?.result, { matches: ['a.ts', 'b.ts', 'c.ts'], searches: 2 })
})

test('PTC mode lets scripts continue after a tool failure with allSettled', async () => {
  const execution = await runPtcScript(
    `const outcomes = await Promise.allSettled([
      tools.call('read_file', { path: 'missing.txt' }),
      tools.call('read_file', { path: 'ok.txt' })
    ])
    return {
      first: outcomes[0].status === 'rejected' ? outcomes[0].reason.code : 'unexpected-success',
      second: outcomes[1].status === 'fulfilled' ? outcomes[1].value.content : 'unexpected-failure'
    }`,
    (message) => message.args?.path === 'missing.txt'
      ? { type: 'tool_result', id: message.id, ok: false, error: { code: 'tool_failed', message: 'missing file' } }
      : { type: 'tool_result', id: message.id, ok: true, value: { content: 'ok' } }
  )
  assert.equal(execution.code, 0)
  assert.equal(execution.result?.ok, true)
  assert.deepEqual(execution.result?.result, { first: 'tool_failed', second: 'ok' })
})

test('PTC mode reports unserializable script results as failures', async () => {
  const execution = await runPtcScript(
    `const cycle = {}; cycle.self = cycle; return cycle`,
    () => ({ type: 'tool_result', id: 0, ok: true, value: null })
  )
  assert.equal(execution.code, 1)
  assert.equal(execution.result?.ok, false)
  assert.match(execution.stderr, /circular/i)
})

test('PTC mode rejects tool calls with structured error codes the script can catch', async () => {
  const execution = await runPtcScript(
    `try {
      await tools.call('read_files', { files: [] })
      return { ok: false }
    } catch (error) {
      return { code: error.code, message: error.message, name: error.name }
    }`,
    (message) => ({ type: 'tool_result', id: message.id, ok: false, error: { code: 'tool_not_loaded', message: 'call load_tools first' } })
  )
  assert.equal(execution.code, 0)
  assert.equal(execution.result?.ok, true)
  assert.deepEqual(execution.result?.result, { code: 'tool_not_loaded', message: 'call load_tools first', name: 'ToolError' })
})

test('PTC mode reports uncaught script/tool failures without hanging the process', async () => {
  const execution = await runPtcScript(
    `await tools.call('read_file', { path: 'missing.txt' })`,
    (message) => ({ type: 'tool_result', id: message.id, ok: false, error: { code: 'tool_not_loaded', message: 'not loaded' } })
  )
  assert.equal(execution.code, 1)
  assert.equal(execution.result?.ok, false)
  assert.match(String(typeof execution.result?.error === 'string' ? execution.result.error : ''), /not loaded/)
  assert.match(execution.stderr, /not loaded/)
})
