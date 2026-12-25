/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { WindowBoundsStore, resolveWindowBounds, sanitizeSavedBounds, type DisplayLike, type SavedWindowBounds } from './windowBounds.ts'

const displays: DisplayLike[] = [
  { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 },
  { id: 2, workArea: { x: 1920, y: 0, width: 2560, height: 1440 }, scaleFactor: 1.25 }
]

const constraints = { minWidth: 1100, minHeight: 680, defaultWidth: 1280, defaultHeight: 820 }

test('restores the exact display and coordinates where the window was left, including secondary screens', () => {
  const saved: SavedWindowBounds = {
    x: 2100, y: 90, width: 1400, height: 900, displayId: 2, maximized: false, scaleFactor: 1.25, savedAt: 1
  }
  const restored = resolveWindowBounds(saved, displays, 1, constraints)
  assert.equal(restored.displayId, 2)
  assert.equal(restored.x, 2100)
  assert.equal(restored.y, 90)
  assert.equal(restored.width, 1400)
  assert.equal(restored.height, 900)
})

test('clamps out-of-bounds geometry into the target display work area', () => {
  const saved: SavedWindowBounds = {
    x: 4600, y: 1300, width: 1400, height: 900, displayId: 2, maximized: false, scaleFactor: 1.25, savedAt: 1
  }
  const restored = resolveWindowBounds(saved, displays, 1, constraints)
  assert.equal(restored.displayId, 2)
  assert.equal(restored.x, 1920 + 2560 - 1400)
  assert.equal(restored.y, 1440 - 900)
})

test('falls back to the primary display when the saved monitor is disconnected', () => {
  const saved: SavedWindowBounds = {
    x: 2100, y: 90, width: 1400, height: 900, displayId: 2, maximized: false, scaleFactor: 1.25, savedAt: 1
  }
  const restored = resolveWindowBounds(saved, [displays[0]], 1, constraints)
  assert.equal(restored.displayId, 1)
  assert.equal(restored.x, 1920 - 1400)
  assert.equal(restored.y, 90, 'already-visible y should be preserved')
})

test('WindowBoundsStore round-trips saved bounds and tolerates corrupt files', () => {
  const root = mkdtempSync(join(tmpdir(), 'gllm-window-bounds-'))
  try {
    const file = join(root, 'window-bounds.json')
    const store = new WindowBoundsStore(file)
    assert.equal(store.load(), null)
    store.save({ x: 2100, y: 90, width: 1400, height: 900 }, displays[1], false, 123)
    const loaded = store.load()
    assert.equal(loaded?.displayId, 2)
    assert.equal(loaded?.x, 2100)
    assert.equal(loaded?.savedAt, 123)
    assert.equal(sanitizeSavedBounds({ width: 0, height: 0, displayId: 1 }), null)

    writeFileSync(file, '{ broken json', 'utf8')
    assert.equal(store.load(), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
