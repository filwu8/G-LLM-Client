/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  authorizeAssistantDelegationBatch,
  authorizeCreatedAssistant,
  createDelegationContext,
  effectiveParallelDelegationLimit,
  HARD_MAX_PARALLEL_DELEGATIONS,
  normalizeParallelDelegationLimit,
  selectVisibleDelegates
} from './assistantDelegation.ts'
import {
  buildDelegationApprovalPrompt,
  scopeDelegatedApprovalHandler,
  type DelegatableApprovalRequest,
  type DelegatedApprovalOrigin
} from './delegationApproval.ts'
import type { Assistant, WorkspaceApprovalPrompt } from './types.ts'

const readSource = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const assistant = (id: string, delegates: string[] = []): Assistant => ({
  id, name: id, title: `${id} 职责`, tone: '', color: 'ink', icon: 'sparkles', systemPrompt: id,
  starterPrompts: [], status: 'active', delegateAssistantIds: delegates
})

test('authorization has no arbitrary assistant count cap', () => {
  const many = Array.from({ length: 250 }, (_, index) => `assistant_${index + 1}`)
  assert.deepEqual(selectVisibleDelegates(many.slice(0, 249), many.slice(249)), many)
  assert.deepEqual(authorizeCreatedAssistant(many, 'assistant_251'), [...many, 'assistant_251'])
  assert.doesNotMatch(readSource('../main/storage.ts'), /\.slice\(0, MAX_DELEGATE_ASSISTANTS\)/)
  assert.doesNotMatch(readSource('../renderer/src/App.tsx'), /MAX_DELEGATE_ASSISTANTS/)
})

test('parallel dispatch limit is configurable and bounded by the per-run budget', () => {
  assert.equal(HARD_MAX_PARALLEL_DELEGATIONS, 8)
  assert.equal(normalizeParallelDelegationLimit(undefined), 4)
  assert.equal(normalizeParallelDelegationLimit(6), 6)
  assert.equal(normalizeParallelDelegationLimit(0), 1)
  assert.equal(normalizeParallelDelegationLimit(99), 8)
  assert.equal(normalizeParallelDelegationLimit('bad'), 4)
  assert.equal(effectiveParallelDelegationLimit({ maxDelegationCallsPerRun: 3, maxParallelDelegations: 8 }), 3)
  assert.equal(effectiveParallelDelegationLimit({ maxDelegationCallsPerRun: 12, maxParallelDelegations: 6 }), 6)

  const targets = Array.from({ length: 6 }, (_, index) => assistant(`helper_${index + 1}`))
  const source = assistant('general', targets.map((item) => item.id))
  const assignments = targets.map((item) => ({ assistantId: item.id, task: `处理 ${item.id}` }))
  const context = createDelegationContext('general', 12)
  assert.equal(authorizeAssistantDelegationBatch(source, assignments, [source, ...targets], context, 6).decisions.length, 6)
  assert.equal(authorizeAssistantDelegationBatch(source, assignments, [source, ...targets], context, 12).decisions.length, 6)
  assert.throws(() => authorizeAssistantDelegationBatch(source, assignments, [source, ...targets], context, 4), /最多/)
  const nine = [...targets, assistant('helper_7'), assistant('helper_8'), assistant('helper_9')]
  const nineAssignments = nine.map((item) => ({ assistantId: item.id, task: `处理 ${item.id}` }))
  const source9 = assistant('general', nine.map((item) => item.id))
  assert.throws(() => authorizeAssistantDelegationBatch(source9, nineAssignments, [source9, ...nine], createDelegationContext('general', 12), 99), /最多 8 项/)
})

test('delegated approvals carry isolated child-session provenance', async () => {
  const origin: DelegatedApprovalOrigin = {
    conversationId: 'delegated_run_1',
    assistantId: 'contract_helper',
    assistantName: '合同助手',
    parentConversationId: 'parent_conv_1'
  }
  const seen: DelegatableApprovalRequest[] = []
  const parentHandler = async (approval: DelegatableApprovalRequest) => {
    seen.push(approval)
    return { approved: true, remember: false }
  }
  const handler = scopeDelegatedApprovalHandler(parentHandler, origin)
  const request: DelegatableApprovalRequest & Record<string, unknown> = {
    tool: 'write_file', purpose: 'write draft.txt', workspaceName: '项目', canWrite: true, isScript: false
  }
  const outcome = await handler(request)
  assert.deepEqual(outcome, { approved: true, remember: false })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].conversationId, origin.conversationId)
  assert.deepEqual(seen[0].delegation, origin)
  assert.match(seen[0].purpose, /合同助手/)
  assert.match(seen[0].purpose, /write draft\.txt/)

  const prompt: WorkspaceApprovalPrompt = {
    id: 'approval_1', conversationId: 'parent_conv_1', purpose: seen[0].purpose,
    workspaceName: '项目', canWrite: true, isScript: false, tool: 'write_file'
  }
  const scoped = buildDelegationApprovalPrompt(prompt, seen[0])
  assert.equal(scoped.conversationId, 'parent_conv_1', 'parent UI still owns the approval card')
  assert.equal(scoped.delegatedConversationId, origin.conversationId)
  assert.equal(scoped.delegatedAssistantName, origin.assistantName)
})

test('all delegation scaling layers are wired into runtime, UI and locales', () => {
  const delegation = readSource('./assistantDelegation.ts')
  assert.match(delegation, /normalizeParallelDelegationLimit/)
  assert.match(delegation, /effectiveParallelDelegationLimit/)
  const agent = readSource('../main/workspaceAgent.ts')
  assert.match(agent, /scopeDelegatedApprovalHandler/)
  assert.match(agent, /effectiveParallelDelegationLimit/)
  assert.match(readSource('../main/index.ts'), /buildDelegationApprovalPrompt/)
  assert.match(readSource('../main/storage.ts'), /maxParallelDelegations/)
  assert.match(readSource('../main/applicationConfigPolicy.ts'), /maxParallelDelegations/)
  assert.match(readSource('../renderer/src/App.tsx'), /maxParallelDelegations/)
  assert.match(readSource('../renderer/src/WorkspaceBar.tsx'), /delegatedAssistantName/)
  for (const locale of ['zh-CN', 'en-US']) {
    const catalog = JSON.parse(readSource(`../shared/locales/${locale}.json`))
    assert.ok(catalog.settings.delegationParallel.title, `${locale} needs parallel setting`)
    assert.ok(catalog.workspace.delegatedApprovalSource, `${locale} needs delegated approval source`)
  }
})
