/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * Read-only programmatic tool calling (PTC) bridge.
 *
 * The workspace script runner is a separate Electron-as-Node process. It sends
 * `tools.call(name, args)` requests over stdout JSON lines and receives one
 * response per call over stdin. This module is pure (no Electron imports) so the
 * protocol, allowlist and limits can be unit-tested without spawning the app.
 */

export const SCRIPT_READONLY_TOOL_NAMES = [
  'read_file',
  'read_files',
  'read_document',
  'search_text',
  'list_directory',
  'inspect_file',
  'git_read',
  'get_application_configuration',
  'get_assistant_overview'
] as const

export const SCRIPT_READONLY_TOOLS: ReadonlySet<string> = new Set(SCRIPT_READONLY_TOOL_NAMES)

export const SCRIPT_FILE_WRITE_TOOL_NAMES = [
  'write_file',
  'replace_text',
  'create_directory',
  'move_file',
  'delete_file'
] as const

export const SCRIPT_FILE_WRITE_TOOLS: ReadonlySet<string> = new Set(SCRIPT_FILE_WRITE_TOOL_NAMES)

export const SCRIPT_PTC_TOOLS: ReadonlySet<string> = new Set([
  ...SCRIPT_READONLY_TOOL_NAMES,
  ...SCRIPT_FILE_WRITE_TOOL_NAMES
])

export const SCRIPT_TOOL_CALL_LIMIT = 32
export const SCRIPT_TOOL_CONCURRENCY = 8
export const SCRIPT_TOOL_RESULT_CHAR_LIMIT = 400_000
export const SCRIPT_TOOL_ERROR_CHAR_LIMIT = 4_000
export const SCRIPT_TOOL_LINE_LIMIT = 2_000_000

export type ScriptToolErrorCode =
  | 'tool_not_allowed'
  | 'tool_not_loaded'
  | 'unknown_tool'
  | 'tool_failed'
  | 'tool_call_limit'
  | 'tool_output_too_large'
  | 'tool_cancelled'
  | 'approval_denied'
  | 'invalid_request'

export class ScriptToolError extends Error {
  readonly code: ScriptToolErrorCode

  constructor(code: ScriptToolErrorCode, message: string) {
    super(message)
    this.name = 'ScriptToolError'
    this.code = code
  }
}

export interface ScriptToolInvokeResult {
  output: string
  exitCode?: number
}

export type ScriptToolInvoker = (
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal
) => Promise<ScriptToolInvokeResult>

export interface ScriptToolCallRecord {
  name: string
  ok: boolean
  durationMs: number
  error?: string
}

export interface ScriptToolBridgeOptions {
  invoke: ScriptToolInvoker
  signal?: AbortSignal
  allowedTools?: ReadonlySet<string>
  maxCalls?: number
  maxConcurrent?: number
  maxResultCharacters?: number
}

export interface ScriptToolBridge {
  /** Handle one line from the child. Responses are written with `send`. */
  handleLine: (line: string, send: (line: string) => void) => Promise<void>
  readonly calls: ScriptToolCallRecord[]
}

/**
 * Script-facing result contract:
 * - success envelope: { type: 'tool_result', id, ok: true, value }. `value` is the
 *   parsed JSON tool payload (including any ok/data/text/complete/next fields) or
 *   the raw output string when it is not JSON.
 * - failure envelope: { type: 'tool_result', id, ok: false, error: { code, message } }.
 *   `tools.call` throws an Error carrying `.code`; scripts can catch it or use
 *   Promise.allSettled to continue with partial results.
 */
export function parseScriptToolOutput(output: string): unknown {
  const trimmed = output.trim()
  if (!trimmed) return ''
  try {
    return JSON.parse(trimmed)
  } catch {
    return output
  }
}

function errorCode(error: unknown): ScriptToolErrorCode {
  if (error instanceof ScriptToolError) return error.code
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
  if (code === 'AbortError' || code === 'ERR_ABORTED') return 'tool_cancelled'
  return 'tool_failed'
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '工具调用失败')
  return message.slice(0, SCRIPT_TOOL_ERROR_CHAR_LIMIT)
}

function responseError(id: unknown, error: unknown): string {
  return JSON.stringify({
    type: 'tool_result',
    id,
    ok: false,
    error: { code: errorCode(error), message: errorMessage(error) }
  })
}

/**
 * Create per-script bridge state. `handleLine` may be invoked concurrently for
 * requests that the script issued with Promise.all; a semaphore bounds work.
 */
export function createScriptToolBridge(options: ScriptToolBridgeOptions): ScriptToolBridge {
  const allowed = options.allowedTools ?? SCRIPT_READONLY_TOOLS
  const maxCalls = Math.max(1, options.maxCalls ?? SCRIPT_TOOL_CALL_LIMIT)
  const maxConcurrent = Math.max(1, options.maxConcurrent ?? SCRIPT_TOOL_CONCURRENCY)
  const maxResultCharacters = Math.max(1, options.maxResultCharacters ?? SCRIPT_TOOL_RESULT_CHAR_LIMIT)
  const calls: ScriptToolCallRecord[] = []
  let requested = 0
  let active = 0
  const waiters: Array<() => void> = []

  const acquire = async (): Promise<void> => {
    if (active < maxConcurrent) {
      active += 1
      return
    }
    await new Promise<void>((resolve) => waiters.push(resolve))
    // The releasing call transferred its slot; active stays unchanged.
  }

  const release = (): void => {
    const next = waiters.shift()
    if (next) next()
    else active -= 1
  }

  const handleTool = async (message: Record<string, unknown>, send: (line: string) => void): Promise<void> => {
    const id = message.id
    const name = typeof message.name === 'string' ? message.name.trim() : ''
    const rawArgs = message.args
    if (!name || rawArgs === null || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) {
      send(responseError(id, new ScriptToolError('invalid_request', 'tools.call 需要工具名和对象型参数')))
      return
    }
    requested += 1
    if (requested > maxCalls) {
      send(responseError(id, new ScriptToolError('tool_call_limit', `脚本内工具调用超过上限（${maxCalls} 次）；请缩小范围或改用直接工具调用`)))
      return
    }
    if (!allowed.has(name)) {
      const record: ScriptToolCallRecord = {
        name,
        ok: false,
        durationMs: 0,
        error: 'tool_not_allowed'
      }
      calls.push(record)
      send(responseError(id, new ScriptToolError('tool_not_allowed', `脚本不能调用工具 ${name}；脚本只允许只读查询工具，写入/命令/交互请直接调用`)))
      return
    }
    if (options.signal?.aborted) {
      send(responseError(id, new ScriptToolError('tool_cancelled', '任务已取消')))
      return
    }
    const startedAt = Date.now()
    let record: ScriptToolCallRecord
    try {
      await acquire()
      try {
        const result = await options.invoke(name, rawArgs as Record<string, unknown>, options.signal)
        if (result.exitCode !== undefined && result.exitCode !== 0) {
          throw new ScriptToolError('tool_failed', result.output || `工具退出码 ${result.exitCode}`)
        }
        const output = typeof result.output === 'string' ? result.output : String(result.output ?? '')
        if (output.length > maxResultCharacters) {
          throw new ScriptToolError('tool_output_too_large', `工具 ${name} 的结果超过 ${maxResultCharacters} 字符；请缩小查询范围或改用更精确的参数`)
        }
        record = { name, ok: true, durationMs: Date.now() - startedAt }
        calls.push(record)
        send(JSON.stringify({ type: 'tool_result', id, ok: true, value: parseScriptToolOutput(output) }))
      } finally {
        release()
      }
    } catch (error) {
      record = {
        name,
        ok: false,
        durationMs: Date.now() - startedAt,
        error: errorMessage(error)
      }
      calls.push(record)
      send(responseError(id, error))
    }
  }

  return {
    calls,
    async handleLine(line: string, send: (line: string) => void): Promise<void> {
      let message: unknown
      try {
        message = JSON.parse(line)
      } catch {
        return
      }
      if (!message || typeof message !== 'object' || Array.isArray(message)) return
      const payload = message as Record<string, unknown>
      if (payload.type !== 'tool') return
      await handleTool(payload, send)
    }
  }
}
