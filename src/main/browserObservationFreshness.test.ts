/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const cdp = readFileSync(new URL('./browserCdp.ts', import.meta.url), 'utf8')

const methods = ['listTabs', 'focus', 'newTab', 'stepTab', 'closeTab'] as const

test('tab switching invalidates the previous observation so stale refs cannot be reused', () => {
  for (const name of methods) {
    const body = cdp.match(new RegExp(`private async ${name}\\([^)]*\\)[\\s\\S]*?\\r?\\n  \\}\\r?\\n`))?.[0] ?? ''
    assert.ok(body.length > 0, `${name} must exist`)
    assert.match(body, /this\.latest = undefined/, `${name} must invalidate the cached observation`)
  }
})

test('requireFresh error names the current observation so the model can recover in one step', () => {
  const body = cdp.match(/private requireFresh\([\s\S]*?\r?\n  \}\r?\n/)?.[0] ?? ''
  assert.match(body, /Current observation: \$\{latest\.id\}/)
  assert.match(body, /No snapshot is active/)
  assert.match(body, /action="snapshot"/, 'the error must spell out the exact recovery call')
})
