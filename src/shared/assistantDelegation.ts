/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { Assistant, AssistantDelegationContext } from './types'

export const DEFAULT_MAX_PARALLEL_DELEGATIONS = 4
export const HARD_MAX_PARALLEL_DELEGATIONS = 8
export const DEFAULT_MAX_DELEGATION_CALLS_PER_RUN = 4
export const DEFAULT_MAX_DELEGATION_DEPTH = 2

export interface DelegationCandidateGroup {
  key: 'builtIn' | 'custom'
  assistants: Assistant[]
}

export interface DelegationDecision {
  target: Assistant
  nextContext: AssistantDelegationContext
}

export interface DelegationAssignment {
  assistantId: string
  task: string
}

export interface BatchDelegationDecision extends DelegationAssignment {
  decision: DelegationDecision
  childContext: AssistantDelegationContext
}

export function removeAssistantDelegationReferences(
  assistants: Assistant[],
  removedAssistantId: string,
  projectId?: string
): Assistant[] {
  return assistants
    .filter((assistant) => !(assistant.id === removedAssistantId && assistant.projectId === projectId))
    .map((assistant) => assistant.projectId === projectId && assistant.delegateAssistantIds?.includes(removedAssistantId)
      ? {
          ...assistant,
          delegateAssistantIds: assistant.delegateAssistantIds.filter((id) => id !== removedAssistantId)
        }
      : assistant)
}

export function filterAvailableAssistantDelegations(assistants: Assistant[]): Assistant[] {
  const availableIds = new Set(assistants.map((assistant) => assistant.id))
  return assistants.map((assistant) => ({
    ...assistant,
    delegateAssistantIds: (assistant.delegateAssistantIds ?? []).filter((id) => id !== assistant.id && availableIds.has(id))
  }))
}

/**
 * Normalize a positive integer budget. There is no arbitrary ceiling: every
 * authorization strictly decrements remainingCalls, and path-based cycle
 * detection bounds a chain by the number of distinct assistants, so the run
 * always terminates.
 */
export function normalizeDelegationCallBudget(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return DEFAULT_MAX_DELEGATION_CALLS_PER_RUN
  return Math.max(1, value)
}

export function normalizeDelegationDepth(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return DEFAULT_MAX_DELEGATION_DEPTH
  return Math.max(1, value)
}

export function normalizeParallelDelegationLimit(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MAX_PARALLEL_DELEGATIONS
  return Math.min(HARD_MAX_PARALLEL_DELEGATIONS, Math.max(1, Math.round(value)))
}

/** A parallel batch can never spend more than the remaining per-run call budget. */
export function effectiveParallelDelegationLimit(settings: {
  maxDelegationCallsPerRun?: unknown
  maxParallelDelegations?: unknown
}): number {
  return Math.min(
    normalizeDelegationCallBudget(settings.maxDelegationCallsPerRun),
    normalizeParallelDelegationLimit(settings.maxParallelDelegations)
  )
}

export function createDelegationContext(
  assistantId: string,
  maxCalls: unknown = DEFAULT_MAX_DELEGATION_CALLS_PER_RUN,
  maxDepth: unknown = DEFAULT_MAX_DELEGATION_DEPTH
): AssistantDelegationContext {
  return {
    path: [assistantId],
    depth: 0,
    maxDepth: normalizeDelegationDepth(maxDepth),
    remainingCalls: normalizeDelegationCallBudget(maxCalls)
  }
}

/** Search by name, title, tone or id; every whitespace-separated term must match. */
export function filterDelegationCandidates(assistants: Assistant[], query: string): Assistant[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return assistants
  return assistants.filter((assistant) => {
    const haystack = [assistant.id, assistant.name, assistant.title, assistant.tone].join(' ').toLowerCase()
    return terms.every((term) => haystack.includes(term))
  })
}

export function groupDelegationCandidates(assistants: Assistant[]): DelegationCandidateGroup[] {
  const groups: DelegationCandidateGroup[] = [
    { key: 'builtIn', assistants: [] },
    { key: 'custom', assistants: [] }
  ]
  for (const assistant of assistants) {
    groups[assistant.builtIn ? 0 : 1].assistants.push(assistant)
  }
  return groups.filter((group) => group.assistants.length > 0)
}

/** Add all visible candidates at once without an arbitrary authorization count cap. */
export function selectVisibleDelegates(selectedIds: string[], visibleIds: string[]): string[] {
  return Array.from(new Set([...selectedIds, ...visibleIds]))
}

/** Authorize a newly created assistant without silently evicting an existing delegate. */
export function authorizeCreatedAssistant(delegateIds: string[], createdId: string): string[] {
  return Array.from(new Set([...(delegateIds ?? []), createdId]))
}

export function authorizeAssistantDelegation(
  source: Assistant,
  targetId: string,
  assistants: Assistant[],
  context: AssistantDelegationContext = createDelegationContext(source.id)
): DelegationDecision {
  if (!(source.delegateAssistantIds ?? []).includes(targetId)) throw new Error('当前助手未获授权调用该助手')
  const target = assistants.find((assistant) => assistant.id === targetId && (assistant.status ?? 'active') === 'active')
  if (!target) throw new Error('目标助手不存在或已暂停')
  if (context.remainingCalls <= 0) throw new Error('助手协作已达到本轮调用次数上限')
  if (context.depth >= context.maxDepth) throw new Error('助手协作已达到最大调用深度')
  if (context.path.includes(target.id)) throw new Error('检测到助手循环调用，已停止协作')
  return {
    target,
    nextContext: {
      ...context,
      path: [...context.path, target.id],
      depth: context.depth + 1,
      remainingCalls: context.remainingCalls - 1
    }
  }
}

/**
 * Authorize a parallel fan-out in one shot. Every assignment is checked against
 * the *same* parent context — never against a context mutated by a sibling — so
 * the call budget cannot be overspent by a race and sibling targets are not
 * mistaken for cycles. Each child context carries only its own target on the
 * path, while the parent context records the whole batch.
 */
export function authorizeAssistantDelegationBatch(
  source: Assistant,
  assignments: DelegationAssignment[],
  assistants: Assistant[],
  context: AssistantDelegationContext = createDelegationContext(source.id),
  maxParallel = DEFAULT_MAX_PARALLEL_DELEGATIONS
): { decisions: BatchDelegationDecision[]; nextContext: AssistantDelegationContext } {
  if (!Array.isArray(assignments) || assignments.length === 0) throw new Error('并行委派需要至少一项任务')
  const limit = normalizeParallelDelegationLimit(maxParallel)
  if (assignments.length > limit) throw new Error(`并行委派一次最多 ${limit} 项任务`)
  if (context.remainingCalls < assignments.length) throw new Error('助手协作已达到本轮调用次数上限')
  if (context.depth >= context.maxDepth) throw new Error('助手协作已达到最大调用深度')
  const seen = new Set<string>()
  const decisions: BatchDelegationDecision[] = []
  for (const assignment of assignments) {
    const assistantId = String(assignment?.assistantId ?? '').trim()
    const task = String(assignment?.task ?? '').trim().slice(0, 8000)
    if (!assistantId || !task) throw new Error('并行委派的每一项都需要 assistantId 和 task')
    if (seen.has(assistantId)) throw new Error('并行委派中同一个助手不能重复出现')
    seen.add(assistantId)
    const decision = authorizeAssistantDelegation(source, assistantId, assistants, context)
    decisions.push({
      assistantId,
      task,
      decision,
      childContext: {
        ...context,
        path: [...context.path, assistantId],
        depth: context.depth + 1,
        remainingCalls: context.remainingCalls - assignments.length
      }
    })
  }
  return {
    decisions,
    nextContext: {
      ...context,
      path: [...context.path, ...decisions.map((item) => item.assistantId)],
      depth: context.depth + 1,
      remainingCalls: context.remainingCalls - assignments.length
    }
  }
}
