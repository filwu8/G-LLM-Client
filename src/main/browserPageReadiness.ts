/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
// Client-side readiness checks for browser snapshots. A single-page app can
// report document.readyState === 'complete' long before its main view renders,
// so waiting on readyState alone hands the model an empty page and invites it to
// conclude the site is broken or its session expired. Re-check locally at fixed
// intervals, bounded so a genuinely empty page cannot stall the run.

export interface BrowserPageSnapshot {
  url?: string
  title?: string
  readyState?: string
  text?: string
  controls?: unknown[]
}

export const PAGE_READY_POLL_INTERVAL_MS = 800
export const PAGE_READY_POLL_ATTEMPTS = 6

export function isPageLoading(snapshot: BrowserPageSnapshot): boolean {
  if (snapshot.readyState && snapshot.readyState !== 'complete') return true
  const url = String(snapshot.url ?? '')
  // about:blank and file/data pages are legitimately empty; only an HTTP(S)
  // document with neither visible text nor controls looks like an unrendered SPA.
  if (!/^https?:/i.test(url)) return false
  const text = String(snapshot.text ?? '').trim()
  return text.length === 0 && (snapshot.controls?.length ?? 0) === 0
}

export interface PageReadinessResult<T extends BrowserPageSnapshot> {
  snapshot: T
  polls: number
  stillLoading: boolean
}

export async function pollSnapshotUntilReady<T extends BrowserPageSnapshot>(
  capture: () => Promise<T>,
  signal?: AbortSignal,
  options: {
    intervalMs?: number
    attempts?: number
    sleep?: (ms: number) => Promise<void>
  } = {}
): Promise<PageReadinessResult<T>> {
  const intervalMs = options.intervalMs ?? PAGE_READY_POLL_INTERVAL_MS
  const attempts = Math.max(1, options.attempts ?? PAGE_READY_POLL_ATTEMPTS)
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)))
  let last: T | undefined
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    signal?.throwIfAborted()
    last = await capture()
    signal?.throwIfAborted()
    if (!isPageLoading(last)) return { snapshot: last, polls: attempt, stillLoading: false }
    if (attempt < attempts) await sleep(intervalMs)
  }
  return { snapshot: last as T, polls: attempts, stillLoading: true }
}

/** Extra fields attached to a snapshot observation so the model gets a fact, not a guess. */
export function pageReadinessNotice(polls: number, stillLoading: boolean): Record<string, unknown> {
  if (!stillLoading) return polls > 1 ? { polls } : {}
  return {
    pageStatus: 'still-loading',
    polls,
    notice: `The page is still loading after ${polls} automatic checks. Do not conclude that the site is broken or that you need to sign in; wait, take another snapshot, refresh, or try a different entry point.`
  }
}
