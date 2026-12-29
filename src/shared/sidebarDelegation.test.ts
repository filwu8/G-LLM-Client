/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import { groupDelegatedConversations, isDelegatedConversation } from './sidebarDelegation.ts'
import type { Conversation } from './types.ts'

const conversation = (id: string, overrides: Partial<Conversation> = {}): Conversation => ({
  id,
  projectId: 'project',
  assistantId: 'general',
  title: id,
  messages: [],
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides
})

test('delegated children are grouped under their parent in chronological order', () => {
  const parent = conversation('parent')
  const late = conversation('late', {
    assistantId: 'research',
    createdAt: 2000,
    delegation: { parentConversationId: 'parent', parentAssistantId: 'general' }
  })
  const early = conversation('early', {
    assistantId: 'code',
    createdAt: 1500,
    delegation: { parentConversationId: 'parent', parentAssistantId: 'general' }
  })
  const unrelated = conversation('unrelated')
  const grouped = groupDelegatedConversations([parent, late, unrelated, early])
  assert.deepEqual([...grouped.keys()], ['parent'])
  assert.deepEqual(grouped.get('parent')?.map((item) => item.id), ['early', 'late'])
})

test('orphan and self-parent delegation links are ignored', () => {
  const parent = conversation('parent')
  const orphan = conversation('orphan', {
    delegation: { parentConversationId: 'missing', parentAssistantId: 'general' }
  })
  const self = conversation('self', {
    delegation: { parentConversationId: 'self', parentAssistantId: 'general' }
  })
  const grouped = groupDelegatedConversations([parent, orphan, self])
  assert.equal(grouped.size, 0)
})

test('a delegated conversation needs both a parent conversation and parent assistant', () => {
  assert.equal(isDelegatedConversation(conversation('plain')), false)
  assert.equal(isDelegatedConversation(conversation('half', {
    delegation: { parentConversationId: 'parent' } as Conversation['delegation']
  })), false)
  assert.equal(isDelegatedConversation(conversation('child', {
    delegation: { parentConversationId: 'parent', parentAssistantId: 'general' }
  })), true)
})
