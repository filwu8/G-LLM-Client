/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (name: string): string => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

// The message action buttons used to brighten whenever the mouse hovered ANY
// part of the message bubble. Moving the cursor across the answer text — to
// read it, select it, or just pass over — flipped the whole button row between
// 0.72 and 1, which reads as flicker even though the pointer never approached
// the buttons. Hover feedback must be scoped to the button row itself, so it
// only changes when the pointer is actually near the buttons.
const css = read('styles.css').replace(/\r\n/g, '\n')

test('message action buttons are not toggled by hovering the whole message', () => {
  assert.ok(
    !/\.message:hover\s+\.message-actions/.test(css),
    'the button row must not react to hovering the message body'
  )
  assert.ok(
    !/\.quick-message:hover\s+\.quick-message-actions/.test(css),
    'the quick-chat button row must not react to hovering the message body'
  )
})

test('hover feedback is scoped to the action row itself', () => {
  assert.match(
    css,
    /\.message-actions:hover\s*\{[^}]*opacity:\s*1/,
    'main chat button row must brighten on its own hover only'
  )
  assert.match(
    css,
    /\.quick-message-actions:hover\s*\{[^}]*opacity:\s*1/,
    'quick chat button row must brighten on its own hover only'
  )
})
