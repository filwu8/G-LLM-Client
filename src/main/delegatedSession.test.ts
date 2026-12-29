/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { buildDelegatedSession, type DelegatedSessionInput } from './delegatedSession.ts'
import type { ApiProvider, Assistant, SkillConfig, ToolConfig, WorkspaceAgentRequest } from '../shared/types.ts'

const now = 1_700_000_000_000
const workspace = { rootPath: 'D:/workspace', permission: 'read-write' as const }

const general: Assistant = {
  id: 'general', name: '帷幄', title: '统筹全局、调度助手', tone: '', color: 'ink', icon: 'sparkles',
  systemPrompt: 'orchestrate', starterPrompts: [], status: 'active', delegateAssistantIds: ['researcher']
}

const researcher: Assistant = {
  id: 'researcher', name: '研究员', title: '独立调研', tone: '', color: 'blue', icon: 'code',
  systemPrompt: 'research carefully', starterPrompts: [], status: 'active',
  skillIds: ['skill_a'], toolIds: ['tool_a'], modelProviderId: 'provider_b', modelId: 'model-x'
}

const providerA: ApiProvider = { id: 'provider_a', name: 'A', defaultModel: 'model-a', apiKey: 'key-a' } as ApiProvider
const providerB: ApiProvider = { id: 'provider_b', name: 'B', defaultModel: 'model-b', apiKey: 'key-b' } as ApiProvider

const skills: SkillConfig[] = [
  { id: 'skill_a', name: 'A', description: '', instructions: 'rules', version: '1.0.0', status: 'active', sourceType: 'local', toolIds: [], createdAt: now, updatedAt: now },
  { id: 'skill_b', name: 'B', description: '', instructions: 'rules', version: '1.0.0', status: 'active', sourceType: 'local', toolIds: [], createdAt: now, updatedAt: now }
] as SkillConfig[]

const tools: ToolConfig[] = [
  { id: 'tool_a', name: 'A', type: 'function', enabled: true, createdAt: now, updatedAt: now },
  { id: 'tool_b', name: 'B', type: 'function', enabled: true, createdAt: now, updatedAt: now }
] as ToolConfig[]

function input(overrides: Partial<DelegatedSessionInput> = {}): DelegatedSessionInput {
  const parent = {
    conversationId: 'conv_parent', assistant: general, availableAssistants: [general, researcher],
    workspace, provider: providerA, settings: { language: 'zh-CN' }, messages: []
  } as unknown as WorkspaceAgentRequest
  return {
    parent, targetId: 'researcher', task: '  核对三份材料并给出结论  ',
    context: { path: ['general'], depth: 0, maxDepth: 2, remainingCalls: 4 },
    runId: 'run-1', projectId: 'project-1', allSkills: skills, allTools: tools,
    providers: [providerA, providerB], now, ...overrides
  }
}

test('delegation creates an independent conversation with the target assistant capabilities', () => {
  const session = buildDelegatedSession(input())
  assert.notEqual(session.conversation.id, 'conv_parent')
  assert.match(session.conversation.id, /^delegated_/)
  assert.equal(session.conversation.assistantId, 'researcher')
  assert.equal(session.conversation.projectId, 'project-1')
  assert.deepEqual(session.conversation.delegation, {
    parentConversationId: 'conv_parent', parentAssistantId: 'general'
  })
  assert.equal(session.conversation.messages.length, 1)
  assert.equal(session.conversation.messages[0].role, 'user')
  assert.equal(session.conversation.messages[0].content, '核对三份材料并给出结论')
  assert.equal(session.request.conversationId, session.conversation.id)
  assert.equal(session.request.assistant.id, 'researcher')
  assert.equal(session.request.messages, session.conversation.messages)
  assert.deepEqual(session.request.delegationContext, {
    path: ['general', 'researcher'], depth: 1, maxDepth: 2, remainingCalls: 3
  })
  assert.deepEqual(session.request.assistantSkills?.map((skill) => skill.id), ['skill_a'])
  assert.deepEqual(session.request.assistantTools?.map((tool) => tool.id), ['tool_a'])
  assert.equal(session.request.provider.id, 'provider_b')
  assert.equal(session.request.provider.defaultModel, 'model-x')
  assert.equal(session.request.provider.apiKey, 'key-b')
})

test('delegation falls back to parent provider when target has no configured provider', () => {
  const bare: Assistant = { ...researcher, modelProviderId: undefined, modelId: undefined }
  const session = buildDelegatedSession(input({
    parent: { ...input().parent, availableAssistants: [general, bare] } as WorkspaceAgentRequest
  }))
  assert.equal(session.request.provider.id, 'provider_a')
  assert.equal(session.request.provider.defaultModel, 'model-a')
})

test('delegation preserves authorization, depth and cycle guardrails', () => {
  assert.throws(() => buildDelegatedSession(input({ targetId: 'unknown' })), /未获授权/)
  assert.throws(() => buildDelegatedSession(input({
    context: { path: ['general', 'researcher'], depth: 1, maxDepth: 2, remainingCalls: 2 }
  })), /循环/)
  assert.throws(() => buildDelegatedSession(input({
    context: { path: ['general'], depth: 2, maxDepth: 2, remainingCalls: 2 }
  })), /最大调用深度/)
  assert.throws(() => buildDelegatedSession(input({ task: '   ' })), /assistantId 和 task/)
})
