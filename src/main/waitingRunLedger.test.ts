/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8')

test('a waiting run is recorded as waiting, never as a failed goal', () => {
  const types = read('../shared/types.ts')
  assert.match(types, /\| 'waiting'\r?\n/, 'AgentRunStatus must include waiting')
  assert.match(types, /\| 'run_waiting'\r?\n/, 'AgentRunEventType must include run_waiting')

  const ledger = read('./agentRunLedger.ts')
  assert.match(ledger, /terminalStatuses = new Set<AgentRunStatus>\(\[[^\]]*'waiting'/, 'waiting is terminal for the current run')

  const main = read('./index.ts')
  const start = main.indexOf("if (result.plan.status === 'succeeded')")
  const end = main.indexOf('return saved', start)
  const completion = main.slice(start, end)
  assert.match(completion, /if \(result\.plan\.status === 'waiting'\)[\s\S]*?runLedger\.record\(run\.id, 'run_waiting', 'waiting'/)
  const waitingBranch = completion.slice(completion.indexOf("} else if (result.plan.status === 'waiting')"), completion.lastIndexOf('} else {'))
  assert.ok(!/runLedger\.record\(run\.id, 'run_failed'/.test(waitingBranch), 'the waiting branch must not also write run_failed')
  assert.ok(!/errorCategory: 'goal_incomplete'/.test(waitingBranch), 'waiting must not be stamped as goal_incomplete')

  const zh = JSON.parse(read('../shared/locales/zh-CN.json'))
  const en = JSON.parse(read('../shared/locales/en-US.json'))
  assert.equal(zh.agentRuns.status.waiting, '等待补充')
  assert.equal(en.agentRuns.status.waiting, 'Waiting for input')
})
