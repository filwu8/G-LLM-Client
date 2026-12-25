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

test('dedicated browser uses a fixed debug port so Chrome does not set navigator.webdriver=true', () => {
  const cdp = read('./browserCdp.ts')
  const declared = cdp.match(/export const DEDICATED_BROWSER_DEBUG_PORT = (\d+)/)
  assert.ok(declared, 'a dedicated debug port constant must be declared')
  const port = Number(declared[1])
  assert.notEqual(port, 9222, 'the dedicated port must not collide with the dev / user-browser port 9222')
  assert.ok(port > 1024 && port <= 65535, 'the dedicated port must be a valid unprivileged TCP port')

  const start = cdp.slice(cdp.indexOf('private async start('), cdp.indexOf('private async version('))
  assert.ok(!start.includes("'--remote-debugging-port=0'"), 'port 0 makes Chrome set navigator.webdriver=true')
  assert.match(start, /`--remote-debugging-port=\$\{DEDICATED_BROWSER_DEBUG_PORT\}`/)
  assert.match(start, /await waitForDebugPort\(DEDICATED_BROWSER_DEBUG_PORT, signal\)/)
})

test('fixed debug port readiness is probed over HTTP, not via DevToolsActivePort', () => {
  const cdp = read('./browserCdp.ts')
  assert.match(cdp, /async function waitForDebugPort\(/)
  assert.match(cdp, /await probe\(port, signal\)/)

  const status = cdp.slice(cdp.indexOf('export async function browserConnectionStatus'), cdp.indexOf('export function launchUserBrowser'))
  assert.match(status, /DEDICATED_BROWSER_DEBUG_PORT/, 'connection status must report the fixed dedicated port')
  assert.ok(!status.includes('readActivePort(join(profileDir'), 'Chrome does not write DevToolsActivePort for a fixed port')
})

test('reusing or migrating a debug port verifies profile ownership first', () => {
  const cdp = read('./browserCdp.ts')
  assert.match(cdp, /async function browserOwnsProfile\(/)
  assert.match(cdp, /gllm-agent-debug-port\.json/, 'fixed-port ownership is tracked by a per-profile marker')
  assert.match(cdp, /browserWsPath\(port, signal\) === marker/, 'the live browser WS path must match the marker')
  const start = cdp.slice(cdp.indexOf('private async start('), cdp.indexOf('private async version('))
  assert.match(start, /!readDedicatedMarker\(profileDir\)/, 'only a legacy port-0 instance without a marker is migrated')
  assert.match(start, /await closeBrowserOnPort\(legacyPort\)/, 'the legacy instance must be closed gracefully before relaunch')
  assert.match(cdp, /Browser\.close/, 'closing uses the graceful CDP browser command')
  assert.match(cdp, /端口 \$\{DEDICATED_BROWSER_DEBUG_PORT\} 被其他程序占用/, 'an occupied port must fail with an actionable message')
})
