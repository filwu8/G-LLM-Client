/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldRefreshTitleBarOverlay, type TitleBarDisplayState } from './titleBarDisplay.ts'

test('no refresh on the first observation', () => {
  assert.equal(shouldRefreshTitleBarOverlay(null, { displayId: 1, scaleFactor: 1.25 }), false)
})

test('no refresh for an ordinary move within the same display', () => {
  const previous: TitleBarDisplayState = { displayId: 1, scaleFactor: 1.25 }
  assert.equal(shouldRefreshTitleBarOverlay(previous, { displayId: 1, scaleFactor: 1.25 }), false)
})

test('refresh when the window moves to a display with a different id', () => {
  const previous: TitleBarDisplayState = { displayId: 1, scaleFactor: 1.25 }
  assert.equal(shouldRefreshTitleBarOverlay(previous, { displayId: 2, scaleFactor: 1.25 }), true)
})

test('refresh when the same display changes its scale factor', () => {
  const previous: TitleBarDisplayState = { displayId: 1, scaleFactor: 1.0 }
  assert.equal(shouldRefreshTitleBarOverlay(previous, { displayId: 1, scaleFactor: 1.5 }), true)
})

test('ignore sub-threshold scale jitter', () => {
  const previous: TitleBarDisplayState = { displayId: 1, scaleFactor: 1.25 }
  assert.equal(shouldRefreshTitleBarOverlay(previous, { displayId: 1, scaleFactor: 1.2505 }), false)
})
