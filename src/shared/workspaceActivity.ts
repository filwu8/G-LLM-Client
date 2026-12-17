/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { WorkspaceToolActivity } from './types'

/**
 * Tool id used by the workspace agent for model-request retries. Both the
 * in-request retry loop and the continuation reconnect ladder write this id, so
 * the renderer can collapse them into one visible notice instead of a wall of
 * identical rows.
 */
export const MODEL_RETRY_TOOL = 'model_request_retry'

export function isModelRetryActivity(activity: WorkspaceToolActivity): boolean {
  return activity.tool === MODEL_RETRY_TOOL
}

export interface ModelRetrySummary {
  /** How many retry attempts were recorded for this run. */
  count: number
  /** The attempt currently in flight, when the run is still retrying. */
  running?: WorkspaceToolActivity
  /** The most recent attempt, running or finished. */
  latest: WorkspaceToolActivity
  status: 'running' | 'completed' | 'failed'
  /** Remote endpoint the request is aimed at, e.g. `llm.gprophet.com`. */
  endpoint?: string
  /** When the first retry of this run started, so the UI can show the wait. */
  since?: number
  /** Distinct failure reasons, newest first, without duplicates. */
  reasons: string[]
}

/**
 * Collapse the retry activities of one run into a single summary.
 *
 * A dead upstream produces one activity per attempt — 32 identical "自动重试
 * 模型请求" rows in the observed outage — which buries the rest of the log. The
 * summary keeps the count and the endpoint so the UI can show one line and
 * reveal the detail on demand.
 */
export function summarizeModelRetries(
  activities: readonly WorkspaceToolActivity[]
): ModelRetrySummary | undefined {
  const retries = activities.filter(isModelRetryActivity)
  if (retries.length === 0) return undefined

  const latest = retries[retries.length - 1]
  const running = retries.find((activity) => activity.status === 'running')
  const reasons: string[] = []
  for (const activity of retries) {
    const reason = activity.detail?.trim()
    if (reason && !reasons.includes(reason)) reasons.unshift(reason)
  }

  const starts = retries.map((activity) => activity.startedAt).filter((value): value is number => typeof value === 'number')
  return {
    count: retries.length,
    running,
    latest,
    since: starts.length > 0 ? Math.min(...starts) : undefined,
    status: running ? 'running' : latest.status === 'failed' ? 'failed' : 'completed',
    endpoint: retries.map((activity) => activity.endpoint?.trim()).filter(Boolean)[0] || undefined,
    reasons
  }
}

/** Count how many activities belong to each parallel read batch (only ids present remain). */
export function activityBatchSizes(activities: readonly WorkspaceToolActivity[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const activity of activities) {
    const batchId = activity.batchId?.trim()
    if (batchId) counts.set(batchId, (counts.get(batchId) ?? 0) + 1)
  }
  return counts
}

/**
 * Keep only the fields the app understands, so a hand-edited or older store
 * cannot smuggle junk into the renderer. Shared by both places that persist
 * activities (live messages and retry snapshots).
 */
export function sanitizeWorkspaceActivity(
  activity: WorkspaceToolActivity,
  fallbackId = 'activity'
): WorkspaceToolActivity {
  const endpoint = activity.endpoint ? String(activity.endpoint).trim().slice(0, 120) : ''
  const batchId = activity.batchId ? String(activity.batchId).trim().slice(0, 120) : ''
  const scriptCalls = Array.isArray(activity.scriptCalls)
    ? activity.scriptCalls.slice(0, 40).map((call) => ({
        tool: String(call?.tool ?? '').trim().slice(0, 80) || 'tool',
        status: call?.status === 'failed' ? 'failed' as const : 'completed' as const,
        ...(typeof call?.durationMs === 'number' && Number.isFinite(call.durationMs) ? { durationMs: Math.max(0, Math.round(call.durationMs)) } : {}),
        ...(call?.error ? { error: String(call.error).slice(0, 200) } : {})
      }))
    : []
  return {
    id: String(activity.id ?? '').trim() || `${fallbackId}_${Date.now()}`,
    tool: String(activity.tool ?? '').trim(),
    label: String(activity.label ?? '').trim() || '工作区操作',
    status: activity.status === 'running' || activity.status === 'failed' ? activity.status : 'completed',
    detail: activity.detail ? String(activity.detail).slice(0, 500) : undefined,
    endpoint: endpoint || undefined,
    batchId: batchId || undefined,
    scriptCalls: scriptCalls.length ? scriptCalls : undefined
  }
}

/** Read-only lookups repeat many times in one task and say nothing new. */
export const QUIET_ACTIVITY_TOOLS = new Set([
  'read_files', 'search_text', 'list_directory', 'inspect_file', 'read_tool_output', 'snapshot_workspace'
])

export interface CompactActivities {
  visible: WorkspaceToolActivity[]
  quietCount: number
  duplicateCount: number
}

/**
 * The compact panel only needs to prove the agent is still working. Repeated
 * reads and searches are counted, not listed; consecutive identical rows are
 * collapsed into one. Expanding the panel still shows the full timeline.
 */
export function compactActivities(activities: readonly WorkspaceToolActivity[], limit = 2): CompactActivities {
  let quietCount = 0, duplicateCount = 0
  const major: WorkspaceToolActivity[] = []
  let previous = ''
  for (const activity of activities) {
    if (QUIET_ACTIVITY_TOOLS.has(activity.tool) && activity.status === 'completed') { quietCount++; continue }
    const signature = `${activity.tool}|${activity.label}|${activity.detail ?? ''}`
    if (signature === previous) { duplicateCount++; continue }
    previous = signature
    major.push(activity)
  }
  return { visible: major.slice(-Math.max(1, limit)), quietCount, duplicateCount }
}
