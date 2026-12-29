/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_ASSISTANTS, getAssistantById } from './assistants.ts'

test('pinned general assistant is named Weiwo with orchestration duties', () => {
  const general = getAssistantById('general')
  assert.equal(general.id, 'general')
  assert.equal(general.name, '帷幄')
  assert.match(general.title, /调度助手/)
  assert.match(general.systemPrompt, /delegate_assistant/)
  assert.match(general.systemPrompt, /create_assistant/)
  assert.ok(general.starterPrompts.some((prompt) => /创建.*助手|专业助手/.test(prompt)))
  assert.equal(DEFAULT_ASSISTANTS[0].id, 'general')
})
