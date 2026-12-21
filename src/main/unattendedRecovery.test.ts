/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import {
  AUTO_RECOVERY_PER_BLOCKER,
  autoRecoveryPrompt,
  shouldAutoRecover
} from './workspaceAgentPolicy.ts'

const root = fileURLToPath(new URL('../..', import.meta.url))
const read = (relative: string) => readFileSync(`${root}/${relative}`, 'utf8')

test('provider and engine pauses recover up to the budget, then ask the user', () => {
  assert.equal(AUTO_RECOVERY_PER_BLOCKER, 2)

  const used = new Map<string, number>()
  const first = shouldAutoRecover('provider', 'model-provider-failure', used)
  assert.equal(first.recover, true)
  if (first.recover) used.set(first.key, (used.get(first.key) ?? 0) + 1)

  const second = shouldAutoRecover('provider', 'model-provider-failure', used)
  assert.equal(second.recover, true)
  if (second.recover) used.set(second.key, (used.get(second.key) ?? 0) + 1)

  const third = shouldAutoRecover('provider', 'model-provider-failure', used)
  assert.deepEqual(third, { recover: false, reason: 'exhausted' })

  const engine = shouldAutoRecover('engine', 'stalled-no-progress', new Map())
  assert.equal(engine.recover, true)
  if (engine.recover) assert.equal(engine.key, 'auto:stalled-no-progress')
})

test('a smaller budget is honoured', () => {
  const used = new Map<string, number>()
  const first = shouldAutoRecover('engine', 'stalled-no-progress', used, 1)
  assert.equal(first.recover, true)
  if (first.recover) used.set(first.key, 1)
  assert.deepEqual(
    shouldAutoRecover('engine', 'stalled-no-progress', used, 1),
    { recover: false, reason: 'exhausted' }
  )
})

test('missing-info and unconfirmed pauses always belong to the user', () => {
  assert.deepEqual(
    shouldAutoRecover('missing-info', 'git-identity', new Map()),
    { recover: false, reason: 'user-owned' }
  )
  assert.deepEqual(
    shouldAutoRecover('unconfirmed', 'unconfirmed-result', new Map()),
    { recover: false, reason: 'user-owned' }
  )
  assert.deepEqual(
    shouldAutoRecover(undefined, undefined, new Map()),
    { recover: false, reason: 'user-owned' }
  )
})

test('blocker keys are normalised so rewording cannot buy extra recoveries', () => {
  const used = new Map<string, number>()
  const first = shouldAutoRecover('engine', '  Repeated-Failure:Git_Write  ', used)
  assert.equal(first.recover, true)
  if (first.recover) {
    assert.equal(first.key, 'auto:repeated-failure:git_write')
    used.set(first.key, AUTO_RECOVERY_PER_BLOCKER)
  }
  // Same normalised key with the budget spent must be refused.
  assert.deepEqual(
    shouldAutoRecover('engine', 'repeated-failure:git_write', used),
    { recover: false, reason: 'exhausted' }
  )
})

test('auto recovery prompt tells the model to change route instead of waiting', () => {
  const zhProvider = autoRecoveryPrompt('provider', 'zh')
  assert.match(zhProvider, /不要等用户/)
  assert.match(zhProvider, /换一个/)
  const zhEngine = autoRecoveryPrompt('engine', 'zh')
  assert.match(zhEngine, /不要等用户/)
  assert.match(zhEngine, /换一个/)
  const enEngine = autoRecoveryPrompt('engine', 'en')
  assert.match(enEngine, /Do not wait for the user/)
  assert.match(enEngine, /change the tool or approach/)
})

test('ask_user budget exhaustion hands control back to the model instead of pausing', () => {
  const main = read('src/main/workspaceAgent.ts')
  assert.match(main, /admission\.reason === 'exhausted'/)
  // The exhausted branch must not end the run; it throws an error that the tool
  // result loop feeds back to the model, which then picks a viable path itself.
  assert.doesNotMatch(main, /reason === 'exhausted'[\s\S]{0,240}return waiting/)
  assert.match(main, /cannot ask the user any more/)
})

test('pauseForAnswer performs automatic recovery before building a dialog', () => {
  const main = read('src/main/workspaceAgent.ts')
  assert.match(main, /shouldAutoRecover\(/)
  assert.match(main, /autoRecoveryPrompt\(/)
  // Recovery must happen before admitQuestion, otherwise it consumes the
  // three-question budget and defeats the point of not interrupting the user.
  const recoveryIndex = main.indexOf('shouldAutoRecover(')
  const admitIndex = main.indexOf('const admission = admitQuestion(', recoveryIndex)
  assert.ok(recoveryIndex > -1 && admitIndex > recoveryIndex)
})

test('client fuses allow a long unattended run', () => {
  const main = read('src/main/workspaceAgent.ts')
  assert.match(main, /export const MAX_STALLED_WORKSPACE_TURNS = 10\b/)
  assert.match(main, /export const MAX_REPEATED_OPERATION_FAILURES = 4\b/)
  assert.match(main, /export const MAX_DEV_CHECK_ROUNDS = 3\b/)
  assert.match(main, /const MAX_TOOL_CALLS_PER_TURN = 12\b/)
  assert.match(main, /callIndex >= MAX_TOOL_CALLS_PER_TURN/)
})
