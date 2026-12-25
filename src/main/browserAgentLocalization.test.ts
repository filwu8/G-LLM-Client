/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import { browserAgentOverlayLabels, browserActionLabel, browserStatusLabel } from '../shared/browserAgentEvents.ts'
import { browserAgentOverlayScript } from './browserAgentOverlayScript.ts'
import { BrowserOverlayBridge } from './browserAgentOverlay.ts'
import { browserCdpActions } from './browserCdpPolicy.ts'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const zh = JSON.parse(read('../shared/locales/zh-CN.json')) as Record<string, any>
const en = JSON.parse(read('../shared/locales/en-US.json')) as Record<string, any>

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

test('overlay labels come from the shared locale catalogs in both languages', () => {
  const zhLabels = browserAgentOverlayLabels('zh-CN')
  const enLabels = browserAgentOverlayLabels('en-US')
  const zhOverlay = zh.browserAgent.overlay
  const enOverlay = en.browserAgent.overlay
  assert.equal(zhLabels.brand, zhOverlay.brand)
  assert.equal(enLabels.brand, enOverlay.brand)
  assert.equal(zhLabels.pause, zhOverlay.pause)
  assert.equal(enLabels.pause, enOverlay.pause)
  assert.equal(zhLabels.pagesTitle, zhOverlay.pagesTitle)
  assert.equal(enLabels.pagesTitle, enOverlay.pagesTitle)
  assert.equal(zhLabels.awayHint, zhOverlay.awayHint)
  assert.equal(enLabels.awayHint, enOverlay.awayHint)
  assert.equal(zhLabels.toggleDetails, zhOverlay.toggleDetails)
  assert.equal(enLabels.toggleDetails, enOverlay.toggleDetails)
  assert.equal(zhLabels.actions.click, zhOverlay.actions.click)
  assert.equal(enLabels.actions.fill, enOverlay.actions.fill)
  assert.equal(zhLabels.trailStatus.running, zhOverlay.trailStatus.running)
  assert.equal(enLabels.trailStatus.failed, enOverlay.trailStatus.failed)
  assert.equal(browserActionLabel('fill', 'en-US'), enOverlay.actions.fill)
  assert.equal(browserStatusLabel('active', 'zh-CN'), zhOverlay.statuses.active)
  assert.notEqual(zhLabels.pause, enLabels.pause)
})

test('injected overlay has no hardcoded English UI text and applies language directives', () => {
  const enScript = browserAgentOverlayScript({ conversationId: 'c1', language: 'en-US' })
  const zhScript = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  new Function(enScript)
  assert.ok(!enScript.includes('aria-label="Toggle details"'), 'the toggle aria-label must be localized')
  assert.match(enScript, /aria-label="'\s*\+\s*LABELS\.toggleDetails/)
  assert.match(enScript, /event\.type === 'language'/)
  assert.match(zhScript, /"brand":"知言 · Agent"/)
  assert.match(enScript, /"brand":"Zhiyan · Agent"/)
})

test('bridge can switch language live without dropping the control channel', async () => {
  const socket = new FakeSocket()
  const bridge = new BrowserOverlayBridge('task-lang', 'zh-CN', () => {}, {
    socketFactory: () => socket
  })
  try {
    const attached = bridge.attach('ws://127.0.0.1:9222/devtools/page/1', undefined, 'tab-1')
    socket.emit('open')
    assert.equal(await attached, true)
    const before = socket.messages().length
    await bridge.setLanguage('en-US')
    assert.equal(socket.messages().length, before + 1, 'switching language must not reconnect the page')
    const evaluate = socket.messages().at(-1)
    assert.equal(evaluate?.method, 'Runtime.evaluate')
    const expression = String((evaluate?.params as { expression?: string } | undefined)?.expression)
    assert.match(expression, /"type":"language"/)
    assert.match(expression, /"brand":"Zhiyan · Agent"/)
    assert.match(expression, /"pause":"Pause"/)
  } finally {
    bridge.detach()
  }
})

test('every browser action has an overlay label in both locales', () => {
  for (const action of browserCdpActions) {
    assert.ok(zh.browserAgent.overlay.actions[action], `missing zh-CN label for ${action}`)
    assert.ok(en.browserAgent.overlay.actions[action], `missing en-US label for ${action}`)
    assert.equal(browserActionLabel(action, 'zh-CN'), zh.browserAgent.overlay.actions[action])
    assert.equal(browserActionLabel(action, 'en-US'), en.browserAgent.overlay.actions[action])
  }
})

test('overlay language follows the application language setting', () => {
  const cdp = read('./browserCdp.ts')
  const main = read('./index.ts')
  assert.ok(!/const language = app\.getLocale\(\)\.toLowerCase\(\)\.startsWith\('zh'\)/.test(cdp), 'overlay must not ignore the app language setting')
  assert.match(cdp, /overlayLanguage\(\)/)
  assert.match(cdp, /resolveAppLocale\(getSettings\(\)\.language, app\.getLocale\(\)\)/)
  assert.match(main, /syncBrowserOverlayLanguage\(settings\.language\)/, 'live language changes must reach attached overlays')
})

test('locale JSON is imported with consistent ESM import attributes', () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const sources: string[] = []
  const walk = (relative: string): void => {
    for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
      const path = relative ? `${relative}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(path)
      else if (/\.tsx?$/.test(entry.name)) sources.push(path)
    }
  }
  walk('')
  const importPattern = /^import\s+[^\r\n]*?\blocales\/(?:zh-CN|en-US)\.json['"]([^\r\n]*)/gm
  const mismatches: string[] = []
  for (const path of sources) {
    const content = readFileSync(join(root, path), 'utf8')
    for (const match of content.matchAll(importPattern)) {
      if (!/with\s*\{\s*type:\s*'json'\s*\}/.test(match[1] ?? '')) mismatches.push(path)
    }
  }
  assert.deepEqual(mismatches, [], 'every locale JSON import needs `with { type: "json" }` so Vite and Node agree')
})
