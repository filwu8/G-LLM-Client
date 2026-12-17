/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

'use strict'

const { copyFile, lstat, mkdir, readFile, readdir, realpath, rename, stat, writeFile } = require('node:fs/promises')
const { extname, isAbsolute, relative, resolve } = require('node:path')
const vm = require('node:vm')

const rootInput = process.argv[2]
const scriptPath = process.argv[3]
const rpc = process.argv[4] === '--ptc'
const MAX_TEXT_BYTES = 10 * 1024 * 1024
const MAX_BINARY_BYTES = 25 * 1024 * 1024
const NON_TEXT_EXTENSIONS = new Set([
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.pdf', '.zip', '.7z', '.rar',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.mp3', '.wav', '.mp4', '.mov',
  '.dmg', '.exe', '.dll', '.bin'
])
const STRUCTURED_DOCUMENT_EXTENSIONS = new Set(['.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.pdf'])

if (!rootInput || !scriptPath) throw new Error('缺少工作区或脚本路径')

function isInside(child, root) {
  const diff = relative(root, child)
  return diff === '' || (!diff.startsWith('..') && !isAbsolute(diff))
}

function assertTextTarget(path) {
  const extension = extname(String(path || '')).toLowerCase()
  if (NON_TEXT_EXTENSIONS.has(extension)) {
    throw new Error(`不能把 UTF-8 文本写入 ${extension} 文件；请使用客户端提供的专用文档工具`)
  }
}

function assertGenericBinaryTarget(path) {
  const extension = extname(String(path || '')).toLowerCase()
  if (STRUCTURED_DOCUMENT_EXTENSIONS.has(extension)) {
    throw new Error(`不能用通用 Base64 脚本生成或修改 ${extension} 文件；请使用客户端提供的专用文档工具`)
  }
}

function assertAllowed(root, path) {
  const parts = relative(root, resolve(root, String(path))).split(/[\\/]/)
  if (parts.some((part) => /^(?:\.env(?:\..*)?|\.ssh|\.aws|\.gnupg|\.git|id_rsa|id_ed25519)$/i.test(part) && !/^\.env\.(?:example|sample|template)$/i.test(part))) {
    throw new Error('Protected credentials or repository metadata cannot be accessed by workspace scripts')
  }
}

async function existingPath(root, input = '.') {
  assertAllowed(root, input || '.')
  const target = await realpath(resolve(root, String(input || '.')))
  assertAllowed(root, target)
  if (!isInside(target, root)) throw new Error(`路径超出工作区：${input}`)
  return target
}

async function writablePath(root, input) {
  const target = resolve(root, String(input || ''))
  assertAllowed(root, target)
  const parent = await realpath(resolve(target, '..'))
  assertAllowed(root, parent)
  try {
    if ((await lstat(target)).isSymbolicLink()) throw new Error('Cannot write to a symbolic link')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (!isInside(target, root) || !isInside(parent, root)) throw new Error(`路径超出工作区：${input}`)
  return target
}

async function walk(root, start, recursive, limit = 2000) {
  const pending = [start]
  const result = []
  while (pending.length && result.length < limit) {
    const current = pending.shift()
    for (const entry of await readdir(current, { withFileTypes: true })) {
      if (entry.name === '.gllm') continue
      const full = resolve(current, entry.name)
      try { assertAllowed(root, full) } catch { continue }
      result.push({
        path: relative(root, full),
        type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other'
      })
      if (recursive && entry.isDirectory()) pending.push(full)
      if (result.length >= limit) break
    }
    if (!recursive) break
  }
  return result
}

async function main() {
  const root = await realpath(rootInput)
  const source = await readFile(scriptPath, 'utf8')
  const logs = []
  const log = (...values) => {
    if (logs.length < 200) logs.push(values.map((value) => typeof value === 'string' ? value : JSON.stringify(value)).join(' ').slice(0, 2000))
  }
  const workspace = Object.freeze({
    platform: process.platform,
    list: async (path = '.', options = {}) => walk(root, await existingPath(root, path), Boolean(options.recursive), Math.min(5000, Math.max(1, Number(options.limit) || 2000))),
    stat: async (path) => {
      const target = await existingPath(root, path)
      const info = await stat(target)
      return { path: relative(root, target) || '.', type: info.isDirectory() ? 'directory' : 'file', size: info.size, modifiedAt: info.mtime.toISOString() }
    },
    readText: async (path) => {
      const target = await existingPath(root, path)
      const info = await stat(target)
      if (info.size > MAX_TEXT_BYTES) throw new Error(`文本文件超过 ${MAX_TEXT_BYTES} 字节：${path}`)
      return readFile(target, 'utf8')
    },
    writeText: async (path, content) => {
      assertTextTarget(path)
      const text = String(content)
      if (Buffer.byteLength(text) > MAX_TEXT_BYTES) throw new Error(`写入内容超过 ${MAX_TEXT_BYTES} 字节：${path}`)
      const target = await writablePath(root, path)
      await writeFile(target, text, { encoding: 'utf8', flag: 'w' })
      return { path: relative(root, target), size: Buffer.byteLength(text) }
    },
    readBase64: async (path) => {
      const target = await existingPath(root, path)
      const info = await stat(target)
      if (info.size > MAX_BINARY_BYTES) throw new Error(`二进制文件超过 ${MAX_BINARY_BYTES} 字节：${path}`)
      return (await readFile(target)).toString('base64')
    },
    writeBase64: async (path, content) => {
      assertGenericBinaryTarget(path)
      const data = Buffer.from(String(content), 'base64')
      if (data.length > MAX_BINARY_BYTES) throw new Error(`写入内容超过 ${MAX_BINARY_BYTES} 字节：${path}`)
      const target = await writablePath(root, path)
      await writeFile(target, data, { flag: 'w' })
      return { path: relative(root, target), size: data.length }
    },
    mkdir: async (path) => {
      const target = resolve(root, String(path || ''))
      assertAllowed(root, target)
      // Validate each existing ancestor before recursive mkdir follows it.
      let ancestor = target
      while (true) {
        try {
          const canonical = await realpath(ancestor)
          if (!isInside(canonical, root)) throw new Error('Directory escapes workspace')
          assertAllowed(root, canonical)
          break
        } catch (error) {
          if (error.code !== 'ENOENT') throw error
          const parent = resolve(ancestor, '..')
          if (parent === ancestor) throw error
          ancestor = parent
        }
      }
      if (!isInside(target, root)) throw new Error(`路径超出工作区：${path}`)
      await mkdir(target, { recursive: true })
      return relative(root, target)
    },
    copy: async (from, to) => {
      const sourcePath = await existingPath(root, from)
      const targetPath = await writablePath(root, to)
      await copyFile(sourcePath, targetPath)
      return relative(root, targetPath)
    },
    move: async (from, to) => {
      const sourcePath = await existingPath(root, from)
      const targetPath = await writablePath(root, to)
      await rename(sourcePath, targetPath)
      return relative(root, targetPath)
    }
  })
  const sandbox = vm.createContext({
    workspace,
    console: Object.freeze({ log, info: log, warn: log, error: log }),
    atob: (value) => Buffer.from(String(value), 'base64').toString('binary'),
    btoa: (value) => Buffer.from(String(value), 'binary').toString('base64'),
    Blob,
    CompressionStream,
    DecompressionStream,
    JSON,
    Math,
    Date,
    RegExp,
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout
  }, { codeGeneration: { strings: false, wasm: false } })
  let nextToolCallId = 0
  const pendingToolCalls = new Map()
  const writeProtocol = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)
  const tools = Object.freeze({
    call: (name, args = {}) => {
      if (!rpc) return Promise.reject(new Error('tools.call 仅在 PTC 模式可用'))
      if (typeof name !== 'string' || !name.trim()) return Promise.reject(new Error('tools.call 需要工具名'))
      if (args === null || typeof args !== 'object' || Array.isArray(args)) return Promise.reject(new Error('tools.call 的 args 必须是对象'))
      let payload
      try { payload = JSON.parse(JSON.stringify(args)) } catch { return Promise.reject(new Error('tools.call 参数必须可序列化为 JSON')) }
      const id = ++nextToolCallId
      return new Promise((resolve, reject) => {
        pendingToolCalls.set(id, { resolve, reject })
        try { writeProtocol({ type: 'tool', id, name: name.trim(), args: payload }) }
        catch (error) { pendingToolCalls.delete(id); reject(error) }
      })
    }
  })
  sandbox.tools = tools
  if (rpc) {
    const readline = require('node:readline')
    const input = readline.createInterface({ input: process.stdin })
    input.on('line', (line) => {
      let message
      try { message = JSON.parse(line) } catch { return }
      if (!message || message.type !== 'tool_result') return
      const pending = pendingToolCalls.get(message.id)
      if (!pending) return
      pendingToolCalls.delete(message.id)
      if (message.ok) {
        pending.resolve(message.value)
        return
      }
      const error = new Error(String(message.error && message.error.message ? message.error.message : '工具调用失败'))
      error.name = 'ToolError'
      if (message.error && message.error.code) error.code = String(message.error.code)
      pending.reject(error)
    })
  }
  const wrapped = `(async () => {\n${source}\n})()`
  const result = await new vm.Script(wrapped, { filename: 'gllm-workspace-script.js' }).runInContext(sandbox, { timeout: 10_000 })
  if (rpc) {
    process.stdout.write(`${JSON.stringify({ type: 'result', ok: true, result: result === undefined ? null : result, logs })}\n`, () => process.exit(0))
    return
  }
  process.stdout.write(`${JSON.stringify({ ok: true, result: result === undefined ? null : result, logs })}\n`)
}

main().catch((error) => {
  const message = error && error.stack ? error.stack : String(error)
  if (rpc) {
    process.stdout.write(`${JSON.stringify({ type: 'result', ok: false, error: message })}\n`, () => {
      process.stderr.write(`${message}\n`, () => process.exit(1))
    })
    return
  }
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
})
