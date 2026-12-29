/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  authorizeAssistantDelegation,
  authorizeAssistantDelegationBatch,
  authorizeCreatedAssistant,
  createDelegationContext,
  effectiveParallelDelegationLimit,
  HARD_MAX_PARALLEL_DELEGATIONS,
  normalizeDelegationCallBudget,
  normalizeDelegationDepth,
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

test('delegation depth is configurable and cycle protection still holds', () => {
  assert.equal(normalizeDelegationDepth(undefined), 2)
  assert.equal(normalizeDelegationDepth(4), 4)
  assert.equal(normalizeDelegationDepth(0), 1)
  assert.equal(normalizeDelegationDepth(999), 999)
  assert.equal(normalizeDelegationDepth('bad'), 2)
  assert.equal(createDelegationContext('general').maxDepth, 2)
  assert.equal(createDelegationContext('general', 20, 4).maxDepth, 4)
  assert.equal(createDelegationContext('general', 20, 99).remainingCalls, 20)

  const chain = ['general', 'chain_a', 'chain_b', 'chain_c'].map((id, index) =>
    assistant(id, index === 0 ? ['chain_a'] : index === 3 ? ['chain_a'] : [`chain_${String.fromCharCode(97 + index)}`]))
  const all = chain
  const deep = createDelegationContext('general', 20, 3)
  const first = authorizeAssistantDelegation(chain[0], 'chain_a', all, deep)
  const second = authorizeAssistantDelegation(first.target, 'chain_b', all, first.nextContext)
  const third = authorizeAssistantDelegation(second.target, 'chain_c', all, second.nextContext)
  assert.equal(third.nextContext.depth, 3)
  assert.equal(third.nextContext.remainingCalls, 17)
  assert.equal(third.nextContext.maxDepth, 3)
  assert.throws(() => authorizeAssistantDelegation(third.target, 'chain_a', all, { ...third.nextContext, maxDepth: 6 }), /循环/)
  const defaultDepth = createDelegationContext('general', 20)
  const d1 = authorizeAssistantDelegation(chain[0], 'chain_a', all, defaultDepth)
  assert.equal(d1.nextContext.maxDepth, 2)
  const d2 = authorizeAssistantDelegation(d1.target, 'chain_b', all, d1.nextContext)
  assert.equal(d2.nextContext.depth, 2)
  assert.throws(() => authorizeAssistantDelegation(d2.target, 'chain_c', all, d2.nextContext), /深度/)

  const shallow = createDelegationContext('general', 20, 1)
  const one = authorizeAssistantDelegation(chain[0], 'chain_a', all, shallow)
  assert.throws(() => authorizeAssistantDelegation(one.target, 'chain_b', all, one.nextContext), /深度/)
  assert.throws(() => authorizeAssistantDelegation(chain[0], 'chain_a', all, { ...deep, remainingCalls: 0 }), /次数上限/)
})

test('per-run call budget has no arbitrary 12-call ceiling', () => {
  assert.equal(normalizeDelegationCallBudget(20), 20)
  assert.equal(normalizeDelegationCallBudget(999), 999)
  assert.equal(normalizeDelegationCallBudget(undefined), 4)
  assert.equal(normalizeDelegationCallBudget('bad'), 4)
  assert.equal(createDelegationContext('general', 20).remainingCalls, 20)

  const targets = Array.from({ length: 6 }, (_, index) => assistant(`helper_${index + 1}`))
  const source = assistant('general', targets.map((item) => item.id))
  const context = createDelegationContext('general', 20, 4)
  const batch = authorizeAssistantDelegationBatch(source, targets.slice(0, 5).map(item => ({ assistantId: item.id, task: `处理 ${item.id}` })), [source, ...targets], context, 5)
  assert.equal(batch.nextContext.remainingCalls, 15)
  const followUp = authorizeAssistantDelegation(source, 'helper_6', [source, ...targets], batch.nextContext)
  assert.equal(followUp.nextContext.remainingCalls, 14)
  assert.throws(() => authorizeAssistantDelegation(source, 'helper_1', [source, ...targets], { ...context, remainingCalls: 0 }), /次数上限/)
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

test('delegated approvals default always-allow to the child assistant only', async () => {
  const origin: DelegatedApprovalOrigin = {
    conversationId: 'delegated_run_2',
    assistantId: 'contract_helper',
    assistantName: '合同助手',
    parentConversationId: 'parent_conv_2'
  }
  const seen: DelegatableApprovalRequest[] = []
  const handler = scopeDelegatedApprovalHandler(async (approval) => {
    seen.push(approval)
    return { approved: true, remember: true, grantScope: 'assistant' }
  }, origin)
  await handler({ tool: 'write_file', purpose: 'write draft.txt', allowAlwaysScope: 'workspace' } as DelegatableApprovalRequest)
  assert.equal(seen[0].allowAlwaysScope, 'assistant')
  assert.equal(seen[0].allowAlwaysAssistantName, '合同助手')

  const prompt: WorkspaceApprovalPrompt = {
    id: 'approval_2', conversationId: 'parent_conv_2', purpose: seen[0].purpose,
    workspaceName: '项目', canWrite: true, isScript: false, tool: 'write_file',
    allowAlways: 'edit:draft.txt', allowAlwaysScope: seen[0].allowAlwaysScope,
    allowAlwaysAssistantName: seen[0].allowAlwaysAssistantName
  }
  const scoped = buildDelegationApprovalPrompt(prompt, seen[0])
  assert.equal(scoped.allowAlwaysScope, 'assistant')
  assert.equal(scoped.allowAlwaysAssistantName, '合同助手')
})

test('all delegation scaling layers are wired into runtime, UI and locales', () => {
  const delegation = readSource('./assistantDelegation.ts')
  assert.match(delegation, /normalizeParallelDelegationLimit/)
  assert.match(delegation, /effectiveParallelDelegationLimit/)
  assert.match(delegation, /normalizeDelegationDepth/)
  assert.doesNotMatch(delegation, /HARD_MAX_DELEGATION_CALLS_PER_RUN/)
  const agent = readSource('../main/workspaceAgent.ts')
  assert.match(agent, /scopeDelegatedApprovalHandler/)
  assert.match(agent, /effectiveParallelDelegationLimit/)
  assert.match(agent, /request\.settings\.maxDelegationDepth/)
  assert.match(agent, /grantScope/)
  assert.match(readSource('../main/index.ts'), /buildDelegationApprovalPrompt/)
  assert.match(readSource('../main/index.ts'), /grantScope/)
  assert.match(readSource('../preload/index.ts'), /respondWorkspaceApproval/)
  assert.match(readSource('../renderer/src/WorkspaceBar.tsx'), /allowAlwaysScope/)
  assert.match(readSource('../main/storage.ts'), /maxParallelDelegations/)
  assert.match(readSource('../main/storage.ts'), /maxDelegationDepth/)
  assert.match(readSource('../main/applicationConfigPolicy.ts'), /maxParallelDelegations/)
  assert.match(readSource('../main/applicationConfigPolicy.ts'), /maxDelegationDepth/)
  assert.match(readSource('../renderer/src/App.tsx'), /maxParallelDelegations/)
  assert.match(readSource('../renderer/src/App.tsx'), /maxDelegationDepth/)
  assert.match(readSource('../renderer/src/WorkspaceBar.tsx'), /delegatedAssistantName/)
  for (const locale of ['zh-CN', 'en-US']) {
    const catalog = JSON.parse(readSource(`../shared/locales/${locale}.json`))
    assert.ok(catalog.settings.delegationParallel.title, `${locale} needs parallel setting`)
    assert.ok(catalog.settings.delegationDepth.title, `${locale} needs depth setting`)
    assert.doesNotMatch(catalog.settings.delegationBudget.description, /1–12|1-12/)
    assert.ok(catalog.workspace.delegatedApprovalSource, `${locale} needs delegated approval source`)
  }
})
