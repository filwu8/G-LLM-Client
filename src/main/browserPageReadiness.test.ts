/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  PAGE_READY_POLL_ATTEMPTS,
  isPageLoading,
  pageReadinessNotice,
  pollSnapshotUntilReady
} from './browserPageReadiness.ts'

const read = (relative: string) => readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8')

test('a slow SPA with an unfinished document or an unrendered content area is detected as loading', () => {
  assert.equal(isPageLoading({ url: 'https://partner.microsoft.com/dashboard', readyState: 'loading', text: '', controls: [] }), true)
  assert.equal(isPageLoading({ url: 'https://partner.microsoft.com/dashboard', readyState: 'complete', text: '', controls: [] }), true)
  assert.equal(isPageLoading({ url: 'https://partner.microsoft.com/dashboard', readyState: 'complete', text: 'Application overview', controls: [] }), false)
  assert.equal(isPageLoading({ url: 'about:blank', readyState: 'complete', text: '', controls: [] }), false)
  assert.equal(isPageLoading({ url: 'https://example.com', readyState: 'complete', text: '', controls: [{ ref: 'r1' }] }), false)
})

test('snapshot polling re-checks a slow page at intervals without spending a model turn', async () => {
  const captured: Array<{ url: string; readyState: string; text: string; controls: unknown[] }> = []
  const sleeps: number[] = []
  const result = await pollSnapshotUntilReady(
    async () => {
      const attempt = captured.length + 1
      const snap = {
        url: 'https://partner.microsoft.com/dashboard',
        readyState: 'complete',
        text: attempt < 3 ? '' : 'Application overview',
        controls: []
      }
      captured.push(snap)
      return snap
    },
    undefined,
    { sleep: async ms => { sleeps.push(ms) }, attempts: 6, intervalMs: 800 }
  )
  assert.equal(captured.length, 3)
  assert.deepEqual(sleeps, [800, 800])
  assert.equal(result.polls, 3)
  assert.equal(result.stillLoading, false)
  assert.equal(result.snapshot.text, 'Application overview')
})

test('polling stops after the bounded attempt count and tells the model the page is still loading', async () => {
  let calls = 0
  const result = await pollSnapshotUntilReady(
    async () => {
      calls += 1
      return { url: 'https://partner.microsoft.com/dashboard', readyState: 'complete', text: '', controls: [] }
    },
    undefined,
    { sleep: async () => {}, attempts: PAGE_READY_POLL_ATTEMPTS, intervalMs: 100 }
  )
  assert.equal(calls, PAGE_READY_POLL_ATTEMPTS)
  assert.equal(result.stillLoading, true)
  const notice = pageReadinessNotice(result.polls, result.stillLoading) as { pageStatus: string; notice: string }
  assert.equal(notice.pageStatus, 'still-loading')
  assert.match(notice.notice, /still loading/i)
  assert.match(notice.notice, /Do not conclude/i)
})

test('abort interrupts snapshot polling immediately', async () => {
  const controller = new AbortController()
  const pending = pollSnapshotUntilReady(
    async () => ({ url: 'https://partner.microsoft.com/dashboard', readyState: 'loading', text: '', controls: [] }),
    controller.signal,
    { sleep: async () => { controller.abort() }, attempts: 6 }
  )
  await assert.rejects(pending, /abort/i)
})

test('browser snapshot wires the readiness poller and reports readyState from the DOM', () => {
  const cdp = read('src/main/browserCdp.ts')
  assert.match(cdp, /pollSnapshotUntilReady\(/)
  assert.match(cdp, /pageReadinessNotice\(/)
  const dom = read('src/main/agentBrowserScript.ts')
  assert.match(dom, /readyState:\s*document\.readyState/)
})
