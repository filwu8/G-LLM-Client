/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

export const AGENT_RUNS_PER_PAGE = 18

export interface AgentRunPage<T> {
  items: T[]
  /** Zero-based page index after clamping to the available range. */
  page: number
  /** Always at least one, so an empty ledger still renders a valid page. */
  pageCount: number
  total: number
  /** One-based position of the first visible run, or 0 when empty. */
  start: number
  /** One-based position of the last visible run, or 0 when empty. */
  end: number
}

export function paginateAgentRuns<T>(
  runs: readonly T[],
  requestedPage: number,
  pageSize: number = AGENT_RUNS_PER_PAGE
): AgentRunPage<T> {
  const safeSize = Number.isFinite(pageSize) && pageSize >= 1
    ? Math.floor(pageSize)
    : AGENT_RUNS_PER_PAGE
  const total = runs.length
  const pageCount = Math.max(1, Math.ceil(total / safeSize))
  const requested = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 0
  const page = Math.min(Math.max(requested, 0), pageCount - 1)
  const startIndex = page * safeSize
  const items = runs.slice(startIndex, startIndex + safeSize)

  return {
    items,
    page,
    pageCount,
    total,
    start: items.length > 0 ? startIndex + 1 : 0,
    end: items.length > 0 ? startIndex + items.length : 0
  }
}
