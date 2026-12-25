/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { CdpClient, type CdpSocket } from './browserCdpClient.ts'
import { BrowserOverlayBridge, type OverlaySocket } from './browserAgentOverlay.ts'

class SilentSocket implements CdpSocket {
  readonly sent: string[] = []
  closed = false
  send(data: string): void { this.sent.push(data) }
  close(): void { this.closed = true }
}

class SilentOverlaySocket implements OverlaySocket {
  private readonly listeners = new Map<string, Set<(event?: unknown) => void>>()
  closed = false
  on(type: string, handler: (event?: unknown) => void): void {
    let set = this.listeners.get(type)
    if (!set) { set = new Set(); this.listeners.set(type, set) }
    set.add(handler)
  }
  once(type: string, handler: (event?: unknown) => void): void { this.on(type, handler) }
  emit(type: string, event?: unknown): void {
    for (const handler of this.listeners.get(type) ?? []) handler(event)
  }
  send(_data: string): void { /* intentionally never replies */ }
  close(): void {
    this.closed = true
    this.emit('close')
  }
}

test('a silent CDP command fails within its timeout instead of hanging the run', async () => {
  const socket = new SilentSocket()
  const client = new CdpClient(socket, { timeoutMs: 40 })
  await assert.rejects(client.send('Runtime.evaluate', { expression: '1+1' }), /timed out: Runtime\.evaluate/)
  // A late reply for the timed-out id must not resolve anything or throw.
  const id = (JSON.parse(socket.sent[0]) as { id: number }).id
  client.handleMessage(JSON.stringify({ id, result: { value: 2 } }))
  assert.equal(client.inFlight, 0)
})

test('closing a CDP client rejects every outstanding command', async () => {
  const socket = new SilentSocket()
  const client = new CdpClient(socket, { timeoutMs: 60_000 })
  const first = client.send('Runtime.enable')
  const second = client.send('Page.enable')
  client.close()
  await assert.rejects(first, /closed/)
  await assert.rejects(second, /closed/)
  assert.equal(socket.closed, true)
  assert.equal(client.inFlight, 0)
})

test('overlay attach fails fast when the control socket never opens', async () => {
  const socket = new SilentOverlaySocket()
  const bridge = new BrowserOverlayBridge('task-1', 'zh-CN', () => {}, {
    socketFactory: () => socket,
    openTimeoutMs: 40,
    commandTimeoutMs: 40
  })
  await assert.rejects(bridge.attach('ws://127.0.0.1:9223/devtools/page/1'), /timed out/)
  assert.equal(socket.closed, true, 'the timed-out socket must be released')
  assert.equal(bridge.installed, false)
})

test('overlay attach fails fast when an unresponsive page never answers CDP commands', async () => {
  const socket = new SilentOverlaySocket()
  const bridge = new BrowserOverlayBridge('task-2', 'zh-CN', () => {}, {
    socketFactory: () => socket,
    openTimeoutMs: 40,
    commandTimeoutMs: 40
  })
  const attached = bridge.attach('ws://127.0.0.1:9223/devtools/page/1')
  socket.emit('open')
  await assert.rejects(attached, /timed out: Runtime\.enable/)
  assert.equal(socket.closed, true, 'the half-attached channel must be released')
  assert.equal(bridge.installed, false)
})

test('detaching during attach interrupts the pending handshake immediately', async () => {
  const socket = new SilentOverlaySocket()
  const bridge = new BrowserOverlayBridge('task-3', 'zh-CN', () => {}, {
    socketFactory: () => socket,
    openTimeoutMs: 60_000,
    commandTimeoutMs: 60_000
  })
  const attached = bridge.attach('ws://127.0.0.1:9223/devtools/page/1')
  const rejection = assert.rejects(attached, /detached/)
  bridge.detach()
  await rejection
  assert.equal(socket.closed, true)
})

test('stopping the agent run aborts an in-flight overlay attach immediately', async () => {
  const socket = new SilentOverlaySocket()
  const bridge = new BrowserOverlayBridge('task-4', 'zh-CN', () => {}, {
    socketFactory: () => socket,
    openTimeoutMs: 60_000,
    commandTimeoutMs: 60_000
  })
  const controller = new AbortController()
  const attached = bridge.attach('ws://127.0.0.1:9223/devtools/page/1', undefined, 'tab-1', controller.signal)
  socket.emit('open')
  await new Promise(resolve => setTimeout(resolve, 0))
  controller.abort()
  await assert.rejects(attached, /aborted/i)
  assert.equal(socket.closed, true)
  assert.equal(bridge.installed, false)
})

test('run abort signal reaches the overlay channel through syncOverlay', () => {
  const cdp = readFileSync(new URL('./browserCdp.ts', import.meta.url), 'utf8')
  assert.match(cdp, /async syncOverlay\(tabRef\?: string, refreshActive = false, signal\?: AbortSignal\)/)
  assert.match(cdp, /this\.overlay\.attach\(tab\.wsUrl, this\.runtime\.authHeaders\(\), tab\.id, signal\)/)
  const prepare = cdp.match(/prepare\(args: Record<string, unknown>\)[\s\S]*?\r?\n  \}\r?\n/)?.[0] ?? ''
  assert.match(prepare, /await this\.syncOverlay\(tabRef, false, signal\)/, 'the first attach in prepare must honour abort')
  assert.match(prepare, /await this\.syncOverlay\(followPopup \? undefined : tabRef, true, signal\)/, 'the post-action resync must honour abort')
})
