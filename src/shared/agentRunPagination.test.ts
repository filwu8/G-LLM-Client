/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import { AGENT_RUNS_PER_PAGE, paginateAgentRuns } from './agentRunPagination.ts'

const runs = Array.from({ length: 41 }, (_, index) => `run-${index + 1}`)

test('an empty snapshot still describes one empty page', () => {
  const page = paginateAgentRuns([], 0)
  assert.deepEqual(page.items, [])
  assert.equal(page.page, 0)
  assert.equal(page.pageCount, 1)
  assert.equal(page.total, 0)
  assert.equal(page.start, 0)
  assert.equal(page.end, 0)
})

test('the first page shows the newest runs in their snapshot order', () => {
  const page = paginateAgentRuns(runs, 0)
  assert.equal(page.items.length, AGENT_RUNS_PER_PAGE)
  assert.deepEqual(page.items.slice(0, 2), ['run-1', 'run-2'])
  assert.deepEqual(page.items.slice(-1), ['run-18'])
  assert.equal(page.pageCount, 3)
  assert.deepEqual([page.start, page.end, page.total], [1, 18, 41])
})

test('every later page slices the remaining runs without gaps or repeats', () => {
  const seen = new Set<string>()
  for (let index = 0; index < 3; index += 1) {
    const page = paginateAgentRuns(runs, index)
    for (const run of page.items) {
      assert.ok(!seen.has(run), `${run} must not appear on two pages`)
      seen.add(run)
    }
  }
  assert.deepEqual(paginateAgentRuns(runs, 1).items.slice(0, 2), ['run-19', 'run-20'])
  assert.deepEqual(paginateAgentRuns(runs, 2).items, ['run-37', 'run-38', 'run-39', 'run-40', 'run-41'])
  assert.deepEqual([paginateAgentRuns(runs, 2).start, paginateAgentRuns(runs, 2).end], [37, 41])
})

test('out-of-range and malformed page numbers clamp into the valid range', () => {
  assert.equal(paginateAgentRuns(runs, -4).page, 0)
  assert.equal(paginateAgentRuns(runs, 99).page, 2)
  assert.equal(paginateAgentRuns(runs, Number.NaN).page, 0)
  assert.equal(paginateAgentRuns(runs, 1.8).page, 1)
  assert.deepEqual(paginateAgentRuns(runs, 99).items, ['run-37', 'run-38', 'run-39', 'run-40', 'run-41'])
})

test('a snapshot that fits on one page reports a single page', () => {
  const page = paginateAgentRuns(runs.slice(0, 18), 0)
  assert.equal(page.pageCount, 1)
  assert.equal(page.items.length, 18)
  assert.equal(paginateAgentRuns(runs.slice(0, 18), 7).page, 0)
})

test('an unusable page size falls back to the shared default', () => {
  assert.equal(paginateAgentRuns(runs, 0, 0).items.length, AGENT_RUNS_PER_PAGE)
  assert.equal(paginateAgentRuns(runs, 0, Number.NaN).items.length, AGENT_RUNS_PER_PAGE)
  assert.equal(paginateAgentRuns(runs, 0, 5).pageCount, 9)
})
