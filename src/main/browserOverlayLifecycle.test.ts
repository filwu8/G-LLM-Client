/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { browserAgentOverlayScript } from './browserAgentOverlayScript.ts'
import { BrowserOverlayBridge } from './browserAgentOverlay.ts'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

class FakeSocket {
  readonly sent: string[] = []
  private readonly listeners = new Map<string, Set<(event?: unknown) => void>>()
  on(type: string, handler: (event?: unknown) => void): void {
    let set = this.listeners.get(type)
    if (!set) { set = new Set(); this.listeners.set(type, set) }
    set.add(handler)
  }
  once(type: string, handler: (event?: unknown) => void): void { this.on(type, handler) }
  emit(type: string, event?: unknown): void {
    for (const handler of this.listeners.get(type) ?? []) handler(event)
  }
  send(data: string): void {
    this.sent.push(data)
    const message = JSON.parse(data) as { id?: number }
    if (message.id !== undefined) queueMicrotask(() => this.emit('message', JSON.stringify({ id: message.id, result: {} })))
  }
  close(): void { this.emit('close') }
  messages(): Array<{ id?: number; method?: string; params?: Record<string, unknown> }> {
    return this.sent.map(raw => JSON.parse(raw))
  }
}

test('injected overlay self-destructs when the host app stops sending heartbeats', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  assert.match(script, /lastHeartbeat/)
  assert.match(script, /heartbeat: function \(\) \{ lastHeartbeat = Date\.now\(\)/)
  assert.match(script, /Date\.now\(\) - lastHeartbeat > \d+/)
  assert.match(script, /api\.destroy\(\)/)
  assert.ok(!script.includes('setInterval'), 'no decorative animation may pretend an action happened')
})

test('bridge keeps a liveness lease alive and stops heartbeats on detach', async () => {
  const socket = new FakeSocket()
  const bridge = new BrowserOverlayBridge('task-hb', 'zh-CN', () => {}, {
    socketFactory: () => socket,
    heartbeatIntervalMs: 20
  })
  const attached = bridge.attach('ws://127.0.0.1:9222/devtools/page/hb')
  socket.emit('open')
  assert.equal(await attached, true)
  await new Promise(resolve => setTimeout(resolve, 65))
  const heartbeats = socket.messages().filter(message =>
    message.method === 'Runtime.evaluate' && String(message.params?.expression ?? '').includes('__gllmAgentOverlay.heartbeat()'))
  assert.ok(heartbeats.length > 0, 'bridge must keep the page-side liveness lease alive')
  const beforeDetach = socket.messages().length
  bridge.detach()
  await new Promise(resolve => setTimeout(resolve, 65))
  assert.equal(socket.messages().length, beforeDetach, 'heartbeats must stop after detach')
})

test('bridge.destroy removes the injected overlay before closing the channel', async () => {
  const socket = new FakeSocket()
  const bridge = new BrowserOverlayBridge('task-destroy', 'zh-CN', () => {}, {
    socketFactory: () => socket,
    heartbeatIntervalMs: 1000
  })
  const attached = bridge.attach('ws://127.0.0.1:9222/devtools/page/destroy')
  socket.emit('open')
  assert.equal(await attached, true)
  await bridge.destroy()
  const evaluates = socket.messages().filter(message => message.method === 'Runtime.evaluate')
  assert.ok(evaluates.some(message => String(message.params?.expression ?? '').includes('__gllmAgentOverlay.destroy()')),
    'destroy must remove the injected overlay DOM before detaching')
})

test('app exit disposes all browser CDP sessions and clears their overlays', async () => {
  const cdp = await readFile(`${repoRoot}/src/main/browserCdp.ts`, 'utf8')
  assert.match(cdp, /export function disposeAllBrowserCdpSessions/)
  assert.match(cdp, /this\.overlay\.destroy\(\)/)
  const index = await readFile(`${repoRoot}/src/main/index.ts`, 'utf8')
  assert.match(index, /before-quit[\s\S]{0,400}disposeAllBrowserCdpSessions\(\)/)
})
