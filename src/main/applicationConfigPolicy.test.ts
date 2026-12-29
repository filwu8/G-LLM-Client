/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { validateAssistantSettings } from './applicationConfigPolicy.ts'

test('only supported non-credential configuration is accepted', () => {
  assert.deepEqual(validateAssistantSettings({ theme: 'dark', language: 'en-US', webSearchMode: 'on', messageSendShortcut: 'ctrl-enter' }), { theme: 'dark', language: 'en-US', webSearchMode: 'on', messageSendShortcut: 'ctrl-enter' })
  for (const patch of [{ apiKey: 'secret' }, { nativeExecution: true }, { telemetryEnabled: true }, { theme: 'gold' }, { maxTokens: -1 }, { temperature: NaN }, { language: 'invalid' }, { floatingMascotVisible: 'false' }, { timeZone: 'invalid' }, {}]) {
    assert.throws(() => validateAssistantSettings(patch))
  }
})

test('per-run delegation call budget is a positive integer with no arbitrary ceiling', () => {
  assert.deepEqual(validateAssistantSettings({ maxDelegationCallsPerRun: 1 }), { maxDelegationCallsPerRun: 1 })
  assert.deepEqual(validateAssistantSettings({ maxDelegationCallsPerRun: 20 }), { maxDelegationCallsPerRun: 20 })
  for (const value of [0, 2.5, '8', NaN, Infinity, null]) {
    assert.throws(() => validateAssistantSettings({ maxDelegationCallsPerRun: value }))
  }
})

test('delegation depth is a positive integer with no arbitrary ceiling', () => {
  assert.deepEqual(validateAssistantSettings({ maxDelegationDepth: 1 }), { maxDelegationDepth: 1 })
  assert.deepEqual(validateAssistantSettings({ maxDelegationDepth: 4 }), { maxDelegationDepth: 4 })
  for (const value of [0, 2.5, '4', NaN, Infinity, null]) {
    assert.throws(() => validateAssistantSettings({ maxDelegationDepth: value }))
  }
})

test('parallel delegation limit is bounded and integer', () => {
  assert.deepEqual(validateAssistantSettings({ maxParallelDelegations: 1 }), { maxParallelDelegations: 1 })
  assert.deepEqual(validateAssistantSettings({ maxParallelDelegations: 8 }), { maxParallelDelegations: 8 })
  for (const value of [0, 9, 2.5, '4', NaN, null]) {
    assert.throws(() => validateAssistantSettings({ maxParallelDelegations: value }))
  }
})
