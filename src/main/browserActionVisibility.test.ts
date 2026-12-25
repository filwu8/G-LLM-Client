/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const script = readFileSync(new URL('./agentBrowserScript.ts', import.meta.url), 'utf8')

test('snapshot skips visually hidden accessibility controls so clickPoint never targets them', () => {
  assert.match(script, /const visible = \(element: HTMLElement\): boolean =>/, 'a shared visibility helper must exist')
  assert.match(script, /style\.clip !== 'auto'/, 'clip-rect accessibility-only links must be detected')
  assert.match(script, /style\.clipPath !== 'none'/, 'clip-path hidden controls must be detected')
  assert.match(script, /rect\.width >= 6 && rect\.height >= 6/, '1x1 skip links must be excluded')
  assert.match(script, /!visible\(element\)\) continue/, 'snapshot must filter out hidden controls')
  assert.match(script, /!visible\(element\)\) throw new Error\('Stale or hidden control/, 'clickPoint must reject hidden controls with a clear message')
  assert.match(script, /aria-hidden="true"/, 'aria-hidden subtrees must not be offered as clickable controls')
})
