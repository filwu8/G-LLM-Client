/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  authorizeAssistantDelegation,
  authorizeAssistantDelegationBatch,
  filterAvailableAssistantDelegations,
  removeAssistantDelegationReferences
} from './assistantDelegation.ts'
import type { Assistant } from './types.ts'

const assistant = (id: string, delegates: string[] = []): Assistant => ({
  id, name: id, title: id, tone: '', color: 'ink', icon: 'sparkles', systemPrompt: id,
  starterPrompts: [], status: 'active', delegateAssistantIds: delegates
})

test('delegation requires an explicit edge and returns a bounded child context', () => {
  const source = assistant('source', ['target'])
  const result = authorizeAssistantDelegation(source, 'target', [source, assistant('target')])
  assert.equal(result.target.id, 'target')
  assert.deepEqual(result.nextContext.path, ['source', 'target'])
  assert.equal(result.nextContext.remainingCalls, 3)
})

test('delegation rejects unapproved, cyclic, exhausted, and too-deep calls', () => {
  const source = assistant('source', ['target'])
  const target = assistant('target')
  assert.throws(() => authorizeAssistantDelegation(source, 'other', [source, target]), /未获授权/)
  assert.throws(() => authorizeAssistantDelegation(source, 'target', [source, target], { path: ['source', 'target'], depth: 1, maxDepth: 2, remainingCalls: 2 }), /循环/)
  assert.throws(() => authorizeAssistantDelegation(source, 'target', [source, target], { path: ['source'], depth: 0, maxDepth: 2, remainingCalls: 0 }), /次数上限/)
  assert.throws(() => authorizeAssistantDelegation(source, 'target', [source, target], { path: ['source'], depth: 2, maxDepth: 2, remainingCalls: 2 }), /最大调用深度/)
})

test('parallel delegation authorizes the whole batch atomically against the same context', () => {
  const source = assistant('source', ['alpha', 'beta'])
  const alpha = assistant('alpha')
  const beta = assistant('beta')
  const result = authorizeAssistantDelegationBatch(
    source,
    [{ assistantId: 'alpha', task: '查 A' }, { assistantId: 'beta', task: '查 B' }],
    [source, alpha, beta]
  )
  assert.deepEqual(result.decisions.map((item) => item.decision.target.id), ['alpha', 'beta'])
  assert.deepEqual(result.decisions.map((item) => item.task), ['查 A', '查 B'])
  for (const item of result.decisions) {
    assert.deepEqual(item.childContext.path, ['source', item.assistantId])
    assert.equal(item.childContext.depth, 1)
    assert.equal(item.childContext.remainingCalls, 2)
  }
  assert.deepEqual(result.nextContext.path, ['source', 'alpha', 'beta'])
  assert.equal(result.nextContext.depth, 1)
  assert.equal(result.nextContext.remainingCalls, 2)
})

test('parallel delegation rejects oversized, duplicate, malformed and over-budget batches', () => {
  const source = assistant('source', ['a', 'b', 'c', 'd', 'e'])
  const assistants = [source, ...['a', 'b', 'c', 'd', 'e'].map((id) => assistant(id))]
  const base = { path: ['source'], depth: 0, maxDepth: 2, remainingCalls: 4 }
  assert.throws(() => authorizeAssistantDelegationBatch(source, [], assistants, base), /至少/)
  assert.throws(() => authorizeAssistantDelegationBatch(source, ['a', 'b', 'c', 'd', 'e'].map((id) => ({ assistantId: id, task: 't' })), assistants, base), /最多/)
  assert.throws(() => authorizeAssistantDelegationBatch(source, [{ assistantId: 'a', task: 't' }, { assistantId: 'a', task: 't2' }], assistants, base), /重复/)
  assert.throws(() => authorizeAssistantDelegationBatch(source, [{ assistantId: 'a', task: '   ' }], assistants, base), /task/)
  assert.throws(() => authorizeAssistantDelegationBatch(source, [{ assistantId: 'a', task: 't' }, { assistantId: 'missing', task: 't' }], assistants, base), /未获授权/)
  assert.throws(() => authorizeAssistantDelegationBatch(source, [{ assistantId: 'a', task: 't' }, { assistantId: 'b', task: 't' }], assistants, { ...base, remainingCalls: 1 }), /次数上限/)
  assert.throws(() => authorizeAssistantDelegationBatch(source, [{ assistantId: 'a', task: 't' }], assistants, { ...base, depth: 2 }), /最大调用深度/)
  assert.throws(() => authorizeAssistantDelegationBatch(source, [{ assistantId: 'a', task: 't' }], assistants, { path: ['source', 'a'], depth: 1, maxDepth: 2, remainingCalls: 4 }), /循环/)
})

test('deleting an assistant removes same-workspace delegation references without touching other workspaces', () => {
  const source = { ...assistant('source', ['target', 'other']), projectId: 'workspace-a' }
  const target = { ...assistant('target'), projectId: 'workspace-a' }
  const otherWorkspace = { ...assistant('remote', ['target']), projectId: 'workspace-b' }
  const result = removeAssistantDelegationReferences([source, target, otherWorkspace], 'target', 'workspace-a')

  assert.deepEqual(result.map((item) => item.id), ['source', 'remote'])
  assert.deepEqual(result[0].delegateAssistantIds, ['other'])
  assert.deepEqual(result[1].delegateAssistantIds, ['target'])
})

test('loading assistants filters missing and self-referencing delegation ids', () => {
  const result = filterAvailableAssistantDelegations([
    assistant('source', ['source', 'target', 'missing']),
    assistant('target')
  ])
  assert.deepEqual(result[0].delegateAssistantIds, ['target'])
})
