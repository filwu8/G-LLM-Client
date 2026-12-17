/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  SCRIPT_PTC_TOOLS,
  SCRIPT_READONLY_TOOLS,
  ScriptToolError,
  createScriptToolBridge,
  parseScriptToolOutput
} from './workspaceScriptPtc.ts'

const toolRequest = (id: number, name: string, args: Record<string, unknown> = {}) =>
  JSON.stringify({ type: 'tool', id, name, args })

test('tool output parses JSON objects/arrays and preserves plain text', () => {
  assert.deepEqual(parseScriptToolOutput('{"records":["a.ts"]}'), { records: ['a.ts'] })
  assert.equal(parseScriptToolOutput('plain text'), 'plain text')
  assert.equal(parseScriptToolOutput(''), '')
  assert.deepEqual(parseScriptToolOutput('["x","y"]'), ['x', 'y'])
})

test('script tool results preserve structured contract fields and text fallback', async () => {
  const responses: Array<Record<string, unknown>> = []
  const send = (line: string) => responses.push(JSON.parse(line) as Record<string, unknown>)
  const bridge = createScriptToolBridge({
    invoke: async (name) => {
      if (name === 'read_file') {
        return { output: JSON.stringify({ ok: true, data: { path: 'a.ts' }, complete: false, next: { startLine: 21 } }) }
      }
      if (name === 'search_text') return { output: 'plain search summary' }
      throw new Error('disk read failed')
    }
  })

  await bridge.handleLine(toolRequest(1, 'read_file'), send)
  await bridge.handleLine(toolRequest(2, 'search_text'), send)
  await bridge.handleLine(toolRequest(3, 'read_document'), send)

  assert.deepEqual(responses[0], {
    type: 'tool_result',
    id: 1,
    ok: true,
    value: { ok: true, data: { path: 'a.ts' }, complete: false, next: { startLine: 21 } }
  })
  assert.deepEqual(responses[1], { type: 'tool_result', id: 2, ok: true, value: 'plain search summary' })
  assert.deepEqual(responses[2], {
    type: 'tool_result',
    id: 3,
    ok: false,
    error: { code: 'tool_failed', message: 'disk read failed' }
  })
})

test('only read-only tools can be called from scripts', async () => {
  let invoked = 0
  const bridge = createScriptToolBridge({
    invoke: async () => {
      invoked += 1
      return { output: '"ok"' }
    }
  })
  const responses: Array<Record<string, unknown>> = []
  const send = (line: string) => responses.push(JSON.parse(line) as Record<string, unknown>)

  await bridge.handleLine(toolRequest(1, 'search_text', { query: 'x' }), send)
  await bridge.handleLine(toolRequest(2, 'write_file', { path: 'x', content: 'y' }), send)

  assert.equal(SCRIPT_READONLY_TOOLS.has('search_text'), true)
  assert.equal(SCRIPT_READONLY_TOOLS.has('write_file'), false)
  assert.equal(SCRIPT_PTC_TOOLS.has('write_file'), true, 'file writes are enabled only when the caller passes the PTC set')
  assert.equal(invoked, 1, 'blocked tools never reach the executor')
  assert.equal(responses[0].ok, true)
  assert.match(JSON.stringify(responses[0]), /"value":"ok"/)
  assert.equal(responses[1].ok, false)
  assert.equal((responses[1].error as { code: string }).code, 'tool_not_allowed')
  assert.equal(bridge.calls.length, 2)
})

test('bridge preserves structured tool errors and exit failures', async () => {
  const responses: Array<Record<string, unknown>> = []
  const send = (line: string) => responses.push(JSON.parse(line) as Record<string, unknown>)
  const bridge = createScriptToolBridge({
    invoke: async (name) => {
      if (name === 'read_files') throw new ScriptToolError('tool_not_loaded', 'load_tools first')
      return { output: 'failed command', exitCode: 2 }
    }
  })

  await bridge.handleLine(toolRequest(1, 'read_files'), send)
  await bridge.handleLine(toolRequest(2, 'read_file'), send)

  assert.equal(responses[0].ok, false)
  assert.equal((responses[0].error as { code: string }).code, 'tool_not_loaded')
  assert.match(JSON.stringify(responses[0]), /load_tools first/)
  assert.equal(responses[1].ok, false)
  assert.equal((responses[1].error as { code: string }).code, 'tool_failed')
  assert.match(JSON.stringify(responses[1]), /failed command/)
  assert.equal(bridge.calls.filter((call) => !call.ok).length, 2)
})

test('bridge caps calls per script and rejects oversized output', async () => {
  const responses: Array<Record<string, unknown>> = []
  const send = (line: string) => responses.push(JSON.parse(line) as Record<string, unknown>)
  const bridge = createScriptToolBridge({
    invoke: async () => ({ output: 'x'.repeat(50) }),
    maxCalls: 2,
    maxResultCharacters: 20
  })

  await bridge.handleLine(toolRequest(1, 'read_file'), send)
  await bridge.handleLine(toolRequest(2, 'read_file'), send)
  await bridge.handleLine(toolRequest(3, 'read_file'), send)

  assert.equal(responses[1].ok, false)
  assert.equal((responses[1].error as { code: string }).code, 'tool_output_too_large')
  assert.equal(responses[2].ok, false)
  assert.equal((responses[2].error as { code: string }).code, 'tool_call_limit')
})

test('bridge bounds concurrent tool execution and resolves matching ids', async () => {
  let active = 0
  let maxActive = 0
  const bridge = createScriptToolBridge({
    maxConcurrent: 2,
    invoke: async (name, args) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 15))
      active -= 1
      return { output: JSON.stringify({ name, index: args.index }) }
    }
  })
  const responses: Array<Record<string, unknown>> = []
  const send = (line: string) => responses.push(JSON.parse(line) as Record<string, unknown>)

  await Promise.all(
    [1, 2, 3, 4].map((id) => bridge.handleLine(toolRequest(id, 'read_file', { index: id }), send))
  )

  assert.equal(maxActive, 2, 'concurrency semaphore limits simultaneous tool calls')
  assert.equal(responses.length, 4)
  for (const response of responses) {
    assert.equal(response.ok, true)
    assert.equal((response.value as { index: number }).index, response.id)
  }
  assert.equal(bridge.calls.length, 4)
})

test('invalid requests and malformed lines get no response or a clear error', async () => {
  const responses: Array<Record<string, unknown>> = []
  const send = (line: string) => responses.push(JSON.parse(line) as Record<string, unknown>)
  const bridge = createScriptToolBridge({ invoke: async () => ({ output: '' }) })

  await bridge.handleLine('not json', send)
  await bridge.handleLine(JSON.stringify({ type: 'tool_result' }), send)
  await bridge.handleLine(JSON.stringify({ type: 'tool', id: 7, name: 'read_file', args: [] }), send)

  assert.equal(responses.length, 1)
  assert.equal((responses[0].error as { code: string }).code, 'invalid_request')
})
