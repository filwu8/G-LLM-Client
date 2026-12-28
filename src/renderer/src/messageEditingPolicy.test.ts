/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  canEditTranscriptMessage,
  canResendEditedMessage,
  interactionAnswerMessageId
} from '../../shared/interactionTranscript.ts'
import {
  moveQueuedMessage,
  removeQueuedMessage,
  updateQueuedMessage,
  type MessageQueues
} from '../../shared/messageQueue.ts'
import { replaceUserMessageBranch } from './conversationEditing.ts'
import type { ChatMessage, Conversation } from '../../shared/types.ts'

function user(id: string, content: string): ChatMessage {
  return { id, role: 'user', content, createdAt: 1, inputTokens: 0, outputTokens: 0 }
}

function assistant(id: string, content: string): ChatMessage {
  return { id, role: 'assistant', content, createdAt: 2, inputTokens: 0, outputTokens: 0 }
}

const first = user('u1', 'first question')
const answer = user(interactionAnswerMessageId('q1'), '选择：确认')
const second = user('u2', 'second question')
const reply = assistant('a2', 'second reply')

test('only the newest user request can be edited and resent', () => {
  assert.equal(canEditTranscriptMessage(first), true)
  assert.equal(canEditTranscriptMessage(answer), false)
  assert.equal(canResendEditedMessage([first, reply, second], 'u2'), true)
  assert.equal(canResendEditedMessage([first, reply, second, answer], 'u2'), true)
  assert.equal(canResendEditedMessage([first, reply, second], 'u1'), false)
  assert.equal(canResendEditedMessage([first, reply, second], answer.id), false)
  assert.equal(canResendEditedMessage([first, reply, second, assistant('a3', 'third')], 'u2'), false)
  assert.equal(canResendEditedMessage([first, second, assistant('draft', 'in flight')], 'u2'), false)
  assert.equal(canResendEditedMessage([first], 'missing'), false)
})

test('replaceUserMessageBranch refuses to erase later user turns', () => {
  const conversation = {
    id: 'c1',
    assistantId: 'a1',
    title: 'test',
    messages: [first, reply, second],
    createdAt: 1,
    updatedAt: 1
  } as unknown as Conversation
  const edited = user('edited', 'revised')

  assert.equal(replaceUserMessageBranch(conversation, 'u1', edited), null)
  const allowed = replaceUserMessageBranch(conversation, 'u2', edited)
  assert.deepEqual(allowed?.messages, [first, reply, edited])
})

test('queued messages can be edited, deleted and reordered in place', () => {
  let queues: MessageQueues<{ id: string; text: string }> = { c1: [
    { id: '1', text: 'one' },
    { id: '2', text: 'two' },
    { id: '3', text: 'three' }
  ] }

  queues = updateQueuedMessage(queues, 'c1', '2', 'TWO')
  assert.deepEqual(queues.c1.map(item => item.text), ['one', 'TWO', 'three'])

  queues = moveQueuedMessage(queues, 'c1', '3', -1)
  assert.deepEqual(queues.c1.map(item => item.id), ['1', '3', '2'])

  queues = moveQueuedMessage(queues, 'c1', '1', -1)
  assert.deepEqual(queues.c1.map(item => item.id), ['1', '3', '2'])

  queues = removeQueuedMessage(queues, 'c1', '3')
  assert.deepEqual(queues.c1.map(item => item.id), ['1', '2'])
  assert.deepEqual(updateQueuedMessage(queues, 'c1', 'missing', 'x'), queues)
  assert.deepEqual(removeQueuedMessage(queues, 'c2', '1'), queues)
  assert.deepEqual(moveQueuedMessage(queues, 'c1', 'missing', 1), queues)
})

test('both composers gate resend on the newest turn and expose copy-to-draft plus queue management', () => {
  const repoRoot = new URL('../../../', import.meta.url)
  const app = readFileSync(new URL('src/renderer/src/App.tsx', repoRoot), 'utf8')
  const quick = readFileSync(new URL('src/renderer/src/QuickChat.tsx', repoRoot), 'utf8')
  const zh = readFileSync(new URL('src/shared/locales/zh-CN.json', repoRoot), 'utf8')
  const en = readFileSync(new URL('src/shared/locales/en-US.json', repoRoot), 'utf8')
  const panel = readFileSync(new URL('src/renderer/src/QueuedMessagesPanel.tsx', repoRoot), 'utf8')

  for (const source of [app, quick]) {
    assert.match(source, /canResendEditedMessage/, 'editing must be gated by newest-turn policy')
    assert.match(source, /app\.copyToDraft/, 'earlier user turns must offer copy-to-draft')
    assert.match(source, /QueuedMessagesPanel/, 'queued drafts must be visible and manageable')
    assert.match(source, /updateQueuedMessages\(/, 'queue state and pump ref must stay in sync')
    assert.match(source, /updateQueuedMessage\(/)
    assert.match(source, /removeQueuedMessage\(/)
    assert.match(source, /moveQueuedMessage\(/)
  }
  assert.match(panel, /onEdit/)
  assert.match(panel, /onRemove/)
  assert.match(panel, /onMove/)
  for (const locale of [zh, en]) {
    assert.match(locale, /"copyToDraft"/)
    assert.match(locale, /"copyToDraftNotice"/)
    assert.match(locale, /"queuedMessages"/)
  }
})
