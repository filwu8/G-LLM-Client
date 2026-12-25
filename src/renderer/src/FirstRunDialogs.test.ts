/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..', '..')
const read = (relative: string): string => readFileSync(join(root, relative), 'utf8')

test('first-run sign-in dialog offers both sign-in and continue-without-signing-in', () => {
  const dialogs = read('src/renderer/src/FirstRunDialogs.tsx')
  assert.match(dialogs, /export function FirstRunSignInDialog\(/)
  assert.match(dialogs, /t\('account\.signIn'\)/)
  assert.match(dialogs, /t\('account\.skipSignIn'\)/)
  assert.match(dialogs, /t\('account\.skipHint'\)/)
  assert.match(dialogs, /export function GoldThemeOfferDialog\(/)
  assert.match(dialogs, /t\('account\.switchGold'\)/)
  assert.match(dialogs, /t\('account\.notNow'\)/)
})

test('app shows the first-run prompt once and offers gold theme after login', () => {
  const app = read('src/renderer/src/App.tsx')
  assert.match(app, /!state\.settings\.loginPromptDismissed && isManagedGllmProvider\(provider\) && !provider\.apiKey/)
  assert.match(app, /!saved\.loginPromptDismissed && isManagedGllmProvider\(provider\) && !provider\.apiKey/)
  assert.match(app, /setFirstRunSignInOpen\(true\)/)
  assert.match(app, /<FirstRunSignInDialog[\s\S]*?onSignIn=\{\(\) => void respondFirstRunSignIn\(true\)\}[\s\S]*?onSkip=\{\(\) => void respondFirstRunSignIn\(false\)\}/)
  assert.match(app, /await saveSettings\(\{ \.\.\.settings, loginPromptDismissed: true \}\)/)
  assert.match(app, /if \(signIn\) \{\s*void window\.gllm\.connectGllm\(\)/)
  assert.match(app, /if \(status === 'success'\) \{[\s\S]*?void checkThemeEntitlement\(\)\.then\(\(entitlement\) =>/)
  assert.match(app, /shouldOfferGoldThemeAfterLogin\(state\.settings, entitlement\.eligible\)/)
  assert.match(app, /<GoldThemeOfferDialog[\s\S]*?onAccept=\{\(\) => void respondGoldThemeOffer\(true\)\}[\s\S]*?onDecline=\{\(\) => void respondGoldThemeOffer\(false\)\}/)
  assert.match(app, /await saveSettings\(\{ \.\.\.settings, theme: 'gold', goldThemeOfferDismissed: true \}\)/)
  assert.match(app, /await saveSettings\(\{ \.\.\.settings, goldThemeOfferDismissed: true \}\)/)
})

test('settings persist first-run flags and keep them outside assistant-mutable keys', () => {
  const storage = read('src/main/storage.ts')
  const policy = read('src/main/applicationConfigPolicy.ts')
  assert.match(storage, /loginPromptDismissed: false,\s*goldThemeOfferDismissed: false/)
  assert.match(storage, /loginPromptDismissed: Boolean\(saved\.loginPromptDismissed\),\s*goldThemeOfferDismissed: Boolean\(saved\.goldThemeOfferDismissed\)/)
  assert.match(storage, /loginPromptDismissed: Boolean\(settings\.loginPromptDismissed\),\s*goldThemeOfferDismissed: Boolean\(settings\.goldThemeOfferDismissed\)/)
  assert.match(storage, /const accountConnected = Boolean\(officialProvider\?\.apiKey && !officialProvider\.credentialUnavailable\)/)
  assert.match(storage, /evaluateGoldThemeEligibility\(usage\.totalRequests, usage\.officialRequests, accountConnected\)/)
  assert.doesNotMatch(policy, /loginPromptDismissed|goldThemeOfferDismissed/)
})

test('both locales provide the new first-run and theme labels', () => {
  const zh = JSON.parse(read('src/shared/locales/zh-CN.json'))
  const en = JSON.parse(read('src/shared/locales/en-US.json'))
  for (const key of ['skipSignIn', 'skipHint', 'goldOfferTitle', 'goldOfferBody', 'switchGold', 'notNow']) {
    assert.equal(typeof zh.account[key], 'string', `zh-CN account.${key}`)
    assert.equal(typeof en.account[key], 'string', `en-US account.${key}`)
    assert.ok(zh.account[key].trim().length > 0 && en.account[key].trim().length > 0)
  }
  assert.match(zh.account.skipSignIn, /不登录/)
  assert.equal(typeof zh.main.theme.accountUnlocked, 'string')
  assert.equal(typeof en.main.theme.accountUnlocked, 'string')
})
