/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { enqueueMessage, type MessageQueues } from '../../shared/messageQueue.ts'
import type { ChatMessage, Conversation } from '../../shared/types.ts'
import { createQueuedMessagePump, mergeConversationTranscripts } from './queuedMessageDelivery.ts'

const message = (id: string, role: ChatMessage['role'], content: string): ChatMessage => ({
  id,
  role,
  content,
  createdAt: Number(id.replace(/\D/g, '')) || 1
})

const conversation = (id: string, messages: ChatMessage[], updatedAt = 100): Conversation => ({
  id,
  assistantId: 'assistant-1',
  title: 'test',
  messages,
  createdAt: 1,
  updatedAt
})

test('merging transcripts keeps both the persisted reply and unsaved local tail', () => {
  const authoritative = conversation('c1', [
    message('u1', 'user', 'first'),
    message('a1', 'assistant', 'reply on disk')
  ], 200)
  const local = conversation('c1', [
    message('u1', 'user', 'first'),
    message('a1', 'assistant', 'reply on disk'),
    message('a2', 'assistant', 'streamed locally')
  ], 210)

  const merged = mergeConversationTranscripts(authoritative, local)
  assert.deepEqual(merged?.messages.map(item => item.id), ['u1', 'a1', 'a2'])
  assert.equal(merged?.updatedAt, 210)
})

test('merging transcripts preserves messages that only exist on disk', () => {
  const authoritative = conversation('c1', [
    message('u1', 'user', 'first'),
    message('a1', 'assistant', 'reply on disk')
  ], 200)
  const staleLocal = conversation('c1', [message('u1', 'user', 'first')], 100)

  const merged = mergeConversationTranscripts(authoritative, staleLocal)
  assert.deepEqual(merged?.messages.map(item => item.id), ['u1', 'a1'])
  assert.equal(merged?.updatedAt, 200)
})

test('queued messages are delivered one at a time after each run finishes', async () => {
  let queues: MessageQueues<undefined> = {}
  queues = enqueueMessage(queues, 'c1', { id: 'q1', text: 'queued one' })
  queues = enqueueMessage(queues, 'c1', { id: 'q2', text: 'queued two' })
  let running = false
  let authoritative = conversation('c1', [
    message('u1', 'user', 'original'),
    message('a1', 'assistant', 'first reply')
  ], 200)
  const deliveries: Array<{ text: string; baseIds: string[] }> = []
  let inFlight = 0
  let maxInFlight = 0

  const pump = createQueuedMessagePump<undefined>({
    getQueues: () => queues,
    setQueues: next => { queues = next },
    getKey: () => 'c1',
    isRunning: () => running,
    loadAuthoritative: async () => authoritative,
    localConversation: () => authoritative,
    send: async (text, _payload, base) => {
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      deliveries.push({ text, baseIds: base?.messages.map(item => item.id) ?? [] })
      // The new turn appends its user message and starts a new run.
      authoritative = conversation('c1', [
        ...(base?.messages ?? []),
        message(deliveries.length === 1 ? 'u2' : 'u3', 'user', text)
      ], 300 + deliveries.length)
      running = true
      inFlight -= 1
    }
  })

  const first = await pump()
  assert.equal(maxInFlight, 1)
  assert.equal(deliveries.length, 1)
  assert.equal(deliveries[0].text, 'queued one')
  assert.deepEqual(deliveries[0].baseIds, ['u1', 'a1'])
  assert.equal(queues.c1?.length, 1)
  // A duplicate completion event while the next run is active must not dequeue.
  await pump()
  assert.equal(queues.c1?.length, 1)

  running = false
  await first
  const second = await pump()
  assert.equal(maxInFlight, 1)
  assert.deepEqual(deliveries.map(item => item.text), ['queued one', 'queued two'])
  assert.deepEqual(deliveries[1].baseIds, ['u1', 'a1', 'u2'])
  assert.equal(queues.c1, undefined)
  await second
})

test('a run that is still active blocks queued delivery until completion', async () => {
  let queues: MessageQueues<undefined> = enqueueMessage({}, 'c1', { id: 'q1', text: 'later' })
  let running = true
  const sent: string[] = []
  const pump = createQueuedMessagePump<undefined>({
    getQueues: () => queues,
    setQueues: next => { queues = next },
    getKey: () => 'c1',
    isRunning: () => running,
    loadAuthoritative: async () => conversation('c1', []),
    localConversation: () => undefined,
    send: async text => { sent.push(text); running = true }
  })

  await pump()
  assert.deepEqual(sent, [])
  assert.equal(queues.c1?.length, 1)

  running = false
  await pump()
  assert.deepEqual(sent, ['later'])
  assert.equal(queues.c1, undefined)
})

test('both composers deliver queued turns through a live send reference and disk state', () => {
  const repoRoot = new URL('../../', import.meta.url)
  const app = readFileSync(new URL('renderer/src/App.tsx', repoRoot), 'utf8')
  const quick = readFileSync(new URL('renderer/src/QuickChat.tsx', repoRoot), 'utf8')
  for (const source of [app, quick]) {
    assert.doesNotMatch(
      source,
      /setTimeout\(\(\) => void sendMessage\(queued\.message!\.text/,
      'an IPC completion callback must not call the mount-time sendMessage closure'
    )
    assert.match(source, /createQueuedMessagePump/, 'queued delivery must use the serial pump')
    assert.match(source, /if \(!queuedPumpRef\.current\)/, 'the pump must stay stable across renders to keep its single-flight lock')
    assert.match(source, /sendMessageRef\.current = sendMessage/, 'the pump must invoke the latest render sendMessage')
    assert.match(source, /window\.gllm\.getState\(\)/, 'queued delivery must read the authoritative conversation')
  }
})
