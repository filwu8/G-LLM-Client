/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import type { ChatMessage } from '../shared/types.ts'
import { decideWebSearch } from '../shared/webSearchMode.ts'
import {
  buildWebSearchTriggerPrompt,
  parseWebSearchTriggerDecision,
  shouldAskModelForWebSearch
} from './webSearchTrigger.ts'

const userMessage = (content: string): ChatMessage => ({ id: 'u1', role: 'user', content, createdAt: 1 })

test('auto mode defers entity-fact questions to the model instead of regex rejection', () => {
  const text = '格界软件是一家什么公司'
  assert.equal(decideWebSearch('auto', text).reason, 'model-knowledge')
  assert.equal(shouldAskModelForWebSearch('auto', [userMessage(text)]), true)
})

test('forced modes, acknowledgements and explicit disables never ask the model', () => {
  const text = '格界软件是一家什么公司'
  assert.equal(shouldAskModelForWebSearch('on', [userMessage(text)]), false)
  assert.equal(shouldAskModelForWebSearch('off', [userMessage(text)]), false)
  assert.equal(shouldAskModelForWebSearch('auto', [userMessage('不要联网搜索')]), false)
  assert.equal(shouldAskModelForWebSearch('auto', [userMessage('谢谢')]), false)
  assert.equal(shouldAskModelForWebSearch(undefined, [userMessage(text)]), false)
})

test('parses model trigger decisions and rejects malformed output', () => {
  assert.deepEqual(
    parseWebSearchTriggerDecision('```json\n{"needsWebSearch":true,"reason":"陌生实体"}\n```'),
    { needsWebSearch: true, reason: '陌生实体' }
  )
  assert.deepEqual(parseWebSearchTriggerDecision('{"needsWebSearch":"no"}'), { needsWebSearch: false, reason: undefined })
  assert.deepEqual(parseWebSearchTriggerDecision('需要联网搜索，因为这是陌生实体'), { needsWebSearch: true, reason: '因为这是陌生实体' })
  assert.deepEqual(parseWebSearchTriggerDecision('不需要，这属于通用常识'), { needsWebSearch: false, reason: '这属于通用常识' })
  assert.equal(parseWebSearchTriggerDecision('我建议联网'), null)
})

test('trigger prompt asks about evidence need rather than keyword presence', () => {
  const prompt = buildWebSearchTriggerPrompt('用户：格界软件是一家什么公司')
  assert.match(prompt, /needsWebSearch/)
  assert.match(prompt, /外部资料/)
  assert.match(prompt, /JSON/)
})

test('chat stream applies the model trigger and reports the decision', () => {
  const source = readFileSync(new URL('./gllmClient.ts', import.meta.url), 'utf8')
  assert.match(source, /shouldAskModelForWebSearch\(/)
  assert.match(source, /parseWebSearchTriggerDecision\(/)
  assert.match(source, /stage: 'web_trigger'/)
})
