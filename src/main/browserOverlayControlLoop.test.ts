/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BrowserOverlayBridge } from './browserAgentOverlay.ts'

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
}

const WS_URL = 'ws://127.0.0.1:9223/devtools/page/loop-test'

test('onConnecting re-entering attach cannot recurse or open a second control channel', async () => {
  const sockets: FakeSocket[] = []
  const reentries: Array<Promise<boolean>> = []
  let connecting = 0
  const bridge = new BrowserOverlayBridge('loop-1', 'zh-CN', () => {}, {
    socketFactory: (_url, _headers) => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket
    },
    onConnecting: () => {
      connecting++
      // Mirrors setBrowserAgentStatus('connecting') -> control-change bridge -> syncOverlay -> attach.
      reentries.push(bridge.attach(WS_URL))
    }
  })
  const attached = bridge.attach(WS_URL)
  sockets[0]?.emit('open')
  assert.equal(await attached, true)
  for (const reentry of reentries) assert.equal(await reentry, true)
  assert.equal(connecting, 1, 'connecting must be emitted once for one attachment')
  assert.equal(sockets.length, 1, 'a re-entrant attach must reuse the in-flight channel')
  bridge.detach()
})

test('concurrent attaches to the same target share one socket', async () => {
  const sockets: FakeSocket[] = []
  const bridge = new BrowserOverlayBridge('loop-2', 'zh-CN', () => {}, {
    socketFactory: (_url, _headers) => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket
    }
  })
  const first = bridge.attach(WS_URL)
  const second = bridge.attach(WS_URL)
  sockets[0]?.emit('open')
  assert.equal(await first, true)
  assert.equal(await second, true)
  assert.equal(sockets.length, 1)
  bridge.detach()
})

test('the control-change bridge does not resync on connecting, which the overlay emits itself', () => {
  const cdp = readFileSync(new URL('./browserCdp.ts', import.meta.url), 'utf8')
  const bridge = cdp.match(/function ensureOverlayControlBridge\(\): void \{([\s\S]*?)\r?\n\}/)?.[1] ?? ''
  assert.ok(bridge, 'ensureOverlayControlBridge must exist')
  assert.match(bridge, /state\.status === 'connecting'/, 'connecting must be excluded before resyncing')
  assert.ok(bridge.indexOf("state.status === 'connecting'") < bridge.indexOf('session.syncOverlay'), 'the guard must precede syncOverlay')
})
