/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { randomUUID } from 'node:crypto'
import { authorizeAssistantDelegation, type DelegationDecision } from '../shared/assistantDelegation.ts'
import { resolveAssistantSkills, resolveAssistantTools } from '../shared/assistantCapabilities.ts'
import type {
  ApiProvider,
  AssistantDelegationContext,
  ChatMessage,
  Conversation,
  SkillConfig,
  ToolConfig,
  WorkspaceAgentRequest
} from '../shared/types.ts'

export interface DelegatedSessionInput {
  parent: WorkspaceAgentRequest
  targetId: string
  task: string
  context: AssistantDelegationContext
  decision?: DelegationDecision
  childContext?: AssistantDelegationContext
  runId: string
  projectId: string
  allSkills: SkillConfig[]
  allTools: ToolConfig[]
  providers: ApiProvider[]
  now?: number
}

export interface DelegatedSession {
  conversation: Conversation
  request: WorkspaceAgentRequest
  targetName: string
  nextContext: AssistantDelegationContext
}

function resolveTargetProvider(
  parent: ApiProvider,
  providers: ApiProvider[],
  targetModelProviderId: string | undefined,
  targetModelId: string | undefined
): ApiProvider {
  const configured = targetModelProviderId ? providers.find((item) => item.id === targetModelProviderId) : undefined
  if (configured) return targetModelId ? { ...configured, defaultModel: targetModelId } : configured
  if (targetModelId) return { ...parent, defaultModel: targetModelId }
  return parent
}

/**
 * Build a real, persisted conversation owned by the delegated assistant.
 * Authorization, depth, call-budget and cycle limits are inherited from
 * `authorizeAssistantDelegation`; the child run receives the target's own
 * skills, tools and model instead of merely borrowing its system prompt.
 */
export function buildDelegatedSession(input: DelegatedSessionInput): DelegatedSession {
  const task = input.task.trim().slice(0, 8000)
  if (!task) throw new Error('调用其他助手需要 assistantId 和 task')
  const decision = input.decision ?? authorizeAssistantDelegation(
    input.parent.assistant,
    input.targetId,
    input.parent.availableAssistants ?? [],
    input.context
  )
  const target = decision.target
  const now = input.now ?? Date.now()
  const conversationId = `delegated_${input.runId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}_${randomUUID().slice(0, 8)}`
  const userMessage: ChatMessage = {
    id: `msg_${conversationId}_user`,
    role: 'user',
    content: task,
    createdAt: now
  }
  const conversation: Conversation = {
    id: conversationId,
    projectId: input.projectId,
    assistantId: target.id,
    title: task.replace(/\s+/g, ' ').slice(0, 80) || '委派任务',
    messages: [userMessage],
    workspace: input.parent.workspace,
    delegation: {
      parentConversationId: input.parent.conversationId,
      parentAssistantId: input.parent.assistant.id
    },
    createdAt: now,
    updatedAt: now
  }
  const provider = resolveTargetProvider(
    input.parent.provider,
    input.providers,
    target.modelProviderId,
    target.modelId
  )
  const request: WorkspaceAgentRequest = {
    ...input.parent,
    conversationId,
    assistant: target,
    assistantSkills: resolveAssistantSkills(target, input.allSkills),
    assistantTools: resolveAssistantTools(target, input.allTools),
    delegationContext: input.childContext ?? decision.nextContext,
    provider,
    messages: conversation.messages,
    projectMemory: undefined,
    goalId: undefined,
    retryAttempts: undefined
  }
  return {
    conversation,
    request,
    targetName: target.name,
    nextContext: decision.nextContext
  }
}
