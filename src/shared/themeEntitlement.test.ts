/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  GOLD_THEME_REVIEW_REQUEST_COUNT,
  evaluateGoldThemeEligibility,
  shouldOfferGoldThemeAfterLogin
} from './themeEntitlement.ts'

test('keeps the gold theme available during the new-user observation period', () => {
  assert.equal(evaluateGoldThemeEligibility(0, 0).eligible, true)
  assert.equal(evaluateGoldThemeEligibility(GOLD_THEME_REVIEW_REQUEST_COUNT - 1, 0).eligible, true)
  assert.equal(evaluateGoldThemeEligibility(0, 0).reviewComplete, false)
})

test('enforces the official usage ratio after the observation period', () => {
  assert.equal(evaluateGoldThemeEligibility(10, 5).eligible, false)
  assert.equal(evaluateGoldThemeEligibility(10, 6).eligible, true)
  assert.equal(evaluateGoldThemeEligibility(20, 10).eligible, false)
  assert.equal(evaluateGoldThemeEligibility(20, 11).eligible, true)
  assert.equal(evaluateGoldThemeEligibility(10, 6).reviewComplete, true)
})

test('unlocks the gold theme for connected G-LLM accounts regardless of request ratio', () => {
  assert.equal(evaluateGoldThemeEligibility(20, 0, true).eligible, true)
  assert.equal(evaluateGoldThemeEligibility(20, 0, true).reviewComplete, true)
  assert.equal(evaluateGoldThemeEligibility(20, 0, false).eligible, false)
})

test('offers the gold theme after login only when eligible and not already settled', () => {
  assert.equal(shouldOfferGoldThemeAfterLogin({ theme: 'light', goldThemeOfferDismissed: false }, true), true)
  assert.equal(shouldOfferGoldThemeAfterLogin({ theme: 'light', goldThemeOfferDismissed: true }, true), false)
  assert.equal(shouldOfferGoldThemeAfterLogin({ theme: 'gold', goldThemeOfferDismissed: false }, true), false)
  assert.equal(shouldOfferGoldThemeAfterLogin({ theme: 'light', goldThemeOfferDismissed: false }, false), false)
})
