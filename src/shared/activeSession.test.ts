/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveActiveSession } from './activeSession.ts'

const assistants = [
  { id: 'general', hidden: false, pinnedAt: 200 },
  { id: 'invest', hidden: false, pinnedAt: 100 },
  { id: 'retired', hidden: true, pinnedAt: 300 }
]

const conversations = [
  { id: 'pinned-chat', assistantId: 'general', pinnedAt: 300, updatedAt: 10 },
  { id: 'recent-chat', assistantId: 'general', pinnedAt: undefined, updatedAt: 90 },
  { id: 'invest-chat', assistantId: 'invest', pinnedAt: 50, updatedAt: 20 }
]

test('saved session wins over pinned assistant and pinned conversation', () => {
  assert.deepEqual(
    resolveActiveSession(
      { assistantId: 'invest', conversationId: 'invest-chat', projectId: 'project_default' },
      assistants,
      conversations,
      'project_default'
    ),
    { assistantId: 'invest', conversationId: 'invest-chat', projectId: 'project_default' }
  )
})

test('saved assistant with no conversation stays on that assistant', () => {
  assert.deepEqual(
    resolveActiveSession(
      { assistantId: 'invest', conversationId: null, projectId: 'project_default' },
      assistants,
      conversations,
      'project_default'
    ),
    { assistantId: 'invest', conversationId: null, projectId: 'project_default' }
  )
})

test('deleting the saved conversation clears only the conversation id', () => {
  assert.deepEqual(
    resolveActiveSession(
      { assistantId: 'invest', conversationId: 'gone', projectId: 'project_default' },
      assistants,
      conversations,
      'project_default'
    ),
    { assistantId: 'invest', conversationId: null, projectId: 'project_default' }
  )
})

test('saved session from another space is ignored and falls back to pinned items', () => {
  assert.deepEqual(
    resolveActiveSession(
      { assistantId: 'invest', conversationId: 'invest-chat', projectId: 'other_space' },
      assistants,
      conversations,
      'project_default'
    ),
    { assistantId: 'general', conversationId: 'pinned-chat', projectId: 'project_default' }
  )
})

test('hidden or deleted assistant falls back to the first visible assistant', () => {
  assert.deepEqual(
    resolveActiveSession(
      { assistantId: 'retired', conversationId: 'pinned-chat', projectId: 'project_default' },
      assistants,
      conversations,
      'project_default'
    ),
    { assistantId: 'general', conversationId: 'pinned-chat', projectId: 'project_default' }
  )
  assert.deepEqual(
    resolveActiveSession(null, assistants, [], 'project_default'),
    { assistantId: 'general', conversationId: null, projectId: 'project_default' }
  )
})
