/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { Assistant } from './types.ts'

/** Number of authorized assistants listed inline in the system prompt. */
export const PROMPT_DELEGATE_PREVIEW_LIMIT = 8
/** Default page size for on-demand assistant discovery. */
export const MAX_ASSISTANT_OVERVIEW_RESULTS = 12
const HARD_OVERVIEW_RESULT_LIMIT = 50

export interface AssistantOverviewEntry {
  id: string
  name: string
  title: string
  tone: string
  skills: string[]
}

export interface AssistantOverviewResult {
  offset: number
  total: number
  matched: number
  hasMore: boolean
  assistants: AssistantOverviewEntry[]
}

export interface AssistantOverviewInput {
  source: Assistant
  assistants: Assistant[]
  skillNames?: Map<string, string>
  query?: unknown
  limit?: unknown
  offset?: unknown
}

export interface DelegationPromptContextOptions {
  previewLimit?: number
  overviewToolName?: string
}

function clampLimit(value: unknown, fallback: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(1, Math.round(value)))
}

function clampOffset(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.max(0, Math.floor(value))
}

/**
 * Only assistants explicitly authorized by `source` and currently active can be
 * discovered. Unauthorized, paused and self-referencing assistants are invisible.
 */
export function authorizedDelegates(source: Assistant, assistants: Assistant[]): Assistant[] {
  const allowed = new Set(source.delegateAssistantIds ?? [])
  return assistants.filter((assistant) =>
    assistant.id !== source.id
    && allowed.has(assistant.id)
    && (assistant.status ?? 'active') === 'active'
  )
}

function matchesQuery(assistant: Assistant, skillNames: Map<string, string>, terms: string[]): boolean {
  if (terms.length === 0) return true
  const haystack = [
    assistant.id,
    assistant.name,
    assistant.title,
    assistant.tone,
    ...(assistant.skillIds ?? []).map((id) => skillNames.get(id) ?? '')
  ].join(' ').toLowerCase()
  return terms.every((term) => haystack.includes(term))
}

/**
 * Read-only, paged directory of the current assistant's authorized delegates.
 * Exposes only display metadata (no system prompts, endpoints or credentials).
 */
export function getAssistantOverview(input: AssistantOverviewInput): AssistantOverviewResult {
  const delegates = authorizedDelegates(input.source, input.assistants)
  const query = typeof input.query === 'string' ? input.query.trim().toLowerCase() : ''
  const terms = query.split(/\s+/).filter(Boolean)
  const skillNames = input.skillNames ?? new Map<string, string>()
  const matched = delegates.filter((assistant) => matchesQuery(assistant, skillNames, terms))
  const limit = clampLimit(input.limit, MAX_ASSISTANT_OVERVIEW_RESULTS, HARD_OVERVIEW_RESULT_LIMIT)
  const offset = clampOffset(input.offset)
  const page = matched.slice(offset, offset + limit)
  return {
    offset,
    total: delegates.length,
    matched: matched.length,
    hasMore: offset + page.length < matched.length,
    assistants: page.map((assistant) => ({
      id: assistant.id,
      name: assistant.name,
      title: assistant.title,
      tone: assistant.tone,
      skills: (assistant.skillIds ?? [])
        .map((id) => skillNames.get(id))
        .filter((name): name is string => Boolean(name))
    }))
  }
}

/**
 * Keep the system prompt O(1) in the number of authorized assistants: show a
 * short preview and point the model to `get_assistant_overview` for the rest.
 */
export function buildDelegationPromptContext(
  delegates: Assistant[],
  options: DelegationPromptContextOptions = {}
): string {
  if (delegates.length === 0) return ''
  const previewLimit = clampLimit(options.previewLimit, PROMPT_DELEGATE_PREVIEW_LIMIT, PROMPT_DELEGATE_PREVIEW_LIMIT)
  const overviewToolName = options.overviewToolName ?? 'get_assistant_overview'
  const preview = delegates.slice(0, previewLimit)
  const lines = preview.map((assistant) => `- ${assistant.name}（assistantId: ${assistant.id}）：${assistant.title}`)
  const hidden = delegates.length - preview.length
  const discovery = hidden > 0
    ? `\n另有 ${hidden} 位已授权助手未列出；需要时先调用 ${overviewToolName} 按关键词查询完整目录与职责，再使用 delegate_assistant / delegate_assistants。`
    : `\n可用 ${overviewToolName} 查询已授权助手的职责与绑定技能。`
  const guidance = '\n仅当子任务适合独立处理时使用 delegate_assistant；多份互不依赖的子任务可一次用 delegate_assistants 并行派单。每个子助手都在自己的独立会话中执行并保留可追溯的会话记录。'
  return `\n\n[可调用的协作助手]\n${lines.join('\n')}${discovery}${guidance}`
}
