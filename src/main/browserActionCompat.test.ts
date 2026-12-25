/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function read(relative: string): string {
  return readFileSync(new URL(relative, import.meta.url), 'utf8')
}

test('browser_action runs on the real Chromium CDP session with the takeover overlay', () => {
  const agent = read('./workspaceAgent.ts')
  assert.match(agent, /call\.function\.name === 'browser_action' \? windowControls\.browser_window\.prepareLegacy\(args\)/)
  assert.ok(!agent.includes('runBrowserAction'), 'bare Electron browser backend must not be dispatched')
  assert.ok(!agent.includes('browserApprovalPreview'), 'approval preview comes from the CDP prepared action')

  const cdp = read('./browserCdp.ts')
  assert.match(cdp, /export class BrowserCdpSession \{/)
  const legacy = cdp.match(/prepareLegacy\(args: Record<string, unknown>\)[\s\S]*?\r?\n  \}\r?\n\r?\n  private prepareRaw/)?.[0] ?? ''
  assert.ok(legacy.length > 0, 'prepareLegacy must exist on BrowserCdpSession')
  assert.match(legacy, /await this\.syncOverlay\(tabRef, false, signal\)/)
  assert.match(legacy, /setBrowserAgentPhase\(this\.conversationId, 'active'/)
  assert.match(legacy, /await this\.pushState\(active\)/)
  assert.match(legacy, /const settle = async \(phase: 'waiting' \| 'error'/)
  assert.match(legacy, /await this\.syncOverlay\(followPopup \? undefined : tabRef, true, signal\)/)
  assert.match(legacy, /LEGACY_BROWSER_HEADER/)
  assert.match(cdp, /const LEGACY_BROWSER_HEADER = '\[Browser page/)
})

test('browser_action tool description tells the model a real browser with address bar is used', () => {
  const policy = read('./desktopToolPolicy.ts')
  const def = policy.match(/name: 'browser_action',[\s\S]*?parameters:/)?.[0] ?? ''
  assert.match(def, /visible, dedicated Chromium browser \(with address bar/)
  assert.match(def, /golden Agent takeover overlay/)
})
