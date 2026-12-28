/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dequeueMessage, enqueueMessage } from './messageQueue.ts'

test('queued messages keep their order and are dequeued once', () => {
  let queues = enqueueMessage({}, 'c1', { id: '1', text: 'first' })
  queues = enqueueMessage(queues, 'c1', { id: '2', text: 'second' })
  queues = enqueueMessage(queues, 'c2', { id: '3', text: 'other' })
  const first = dequeueMessage(queues, 'c1')
  assert.equal(first.message?.text, 'first')
  const second = dequeueMessage(first.queues, 'c1')
  assert.equal(second.message?.text, 'second')
  assert.equal(dequeueMessage(second.queues, 'c1').message, undefined)
  assert.equal(dequeueMessage(second.queues, 'c2').message?.text, 'other')
})

test('a draft-conversation queue is flushed after the run is saved under a real id', () => {
  const queues = enqueueMessage({}, 'draft', { id: '1', text: 'next' })
  const flushed = dequeueMessage(queues, 'conversation-1', 'draft')
  assert.equal(flushed.message?.text, 'next')
  assert.equal(dequeueMessage(flushed.queues, 'conversation-1', 'draft').message, undefined)
})

test('both composers keep typing while a run is active and expose a queue button', () => {
  const repoRoot = new URL('../', import.meta.url)
  const app = readFileSync(new URL('renderer/src/App.tsx', repoRoot), 'utf8')
  const quick = readFileSync(new URL('renderer/src/QuickChat.tsx', repoRoot), 'utf8')
  const zh = readFileSync(new URL('shared/locales/zh-CN.json', repoRoot), 'utf8')
  const en = readFileSync(new URL('shared/locales/en-US.json', repoRoot), 'utf8')
  const delivery = readFileSync(new URL('renderer/src/queuedMessageDelivery.ts', repoRoot), 'utf8')
  for (const source of [app, quick]) {
    assert.match(source, /enqueueMessage\(queuedMessagesRef/)
    assert.match(source, /createQueuedMessagePump/)
    assert.match(source, /queue-send-button/)
    assert.match(source, /app\.queuedMessagePlaceholder/)
  }
  assert.match(delivery, /dequeueMessage\(deps\.getQueues\(\)/)
  assert.doesNotMatch(app, /<textarea[^>]*disabled=\{isStreaming\}/)
  for (const locale of [zh, en]) {
    assert.match(locale, /"messageQueued"/)
    assert.match(locale, /"queuedMessagePlaceholder"/)
    assert.match(locale, /"queueSend"/)
  }
})
