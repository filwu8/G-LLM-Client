/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  assistantGrantScope,
  configureApprovalGrantStorage,
  evaluateApprovalRules,
  forgetApprovalGrant,
  forgetApprovalGrants,
  listAllApprovalGrants,
  rememberApprovalGrant
} from './approvalGrantStore.ts'

const readSource = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

function withStore(run: (directory: string) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'gllm-grant-management-'))
  try {
    configureApprovalGrantStorage(() => directory)
    forgetApprovalGrants()
    run(directory)
  } finally {
    configureApprovalGrantStorage(null)
    forgetApprovalGrants()
    rmSync(directory, { recursive: true, force: true })
  }
}

test('listAllApprovalGrants exposes every workspace and scope without leaking internal arrays', () => {
  withStore(() => {
    rememberApprovalGrant('/work-a', { action: 'write', resource: 'a.txt', effect: 'allow' })
    rememberApprovalGrant('/work-a', { action: 'write', resource: 'b.txt', effect: 'allow' }, assistantGrantScope('helper'))
    rememberApprovalGrant('/work-b', { action: 'write', resource: 'c.txt', effect: 'allow' })
    const listed = listAllApprovalGrants()
    assert.equal(listed.length, 2)
    const a = listed.find((entry) => entry.root === '/work-a')
    assert.ok(a)
    assert.deepEqual(a.rules.map((rule) => `${rule.resource}|${rule.scope ?? 'workspace'}`), [
      'a.txt|workspace',
      'b.txt|assistant:helper'
    ])
    a.rules.pop()
    assert.equal(listAllApprovalGrants().find((entry) => entry.root === '/work-a')?.rules.length, 2)
  })
})

test('forgetApprovalGrant revokes exactly one rule and the revocation survives reload and evaluation', () => {
  withStore((directory) => {
    const workspaceRule = { action: 'write', resource: 'shared.txt', effect: 'allow' as const }
    const scopedSharedRule = { action: 'write', resource: 'shared.txt', effect: 'allow' as const, scope: assistantGrantScope('helper') }
    const helperRule = { action: 'write', resource: 'helper.txt', effect: 'allow' as const, scope: assistantGrantScope('helper') }
    const otherRule = { action: 'write', resource: 'other.txt', effect: 'allow' as const, scope: assistantGrantScope('helper') }
    rememberApprovalGrant('/work', workspaceRule)
    rememberApprovalGrant('/work', scopedSharedRule, scopedSharedRule.scope)
    rememberApprovalGrant('/work', helperRule, helperRule.scope)
    rememberApprovalGrant('/work', otherRule, otherRule.scope)
    const helperRequest = { action: 'write', resources: ['helper.txt'] }
    const sharedRequest = { action: 'write', resources: ['shared.txt'] }
    assert.equal(evaluateApprovalRules({ root: '/work', request: helperRequest, configured: [], scope: 'assistant:helper' }), 'allow')
    assert.equal(evaluateApprovalRules({ root: '/work', request: helperRequest, configured: [], scope: 'assistant:other' }), undefined)

    assert.equal(forgetApprovalGrant('/work', helperRule), true)
    assert.equal(forgetApprovalGrant('/work', helperRule), false, 'revoking an already removed rule is a no-op')
    assert.equal(evaluateApprovalRules({ root: '/work', request: helperRequest, configured: [], scope: 'assistant:helper' }), undefined)
    assert.equal(evaluateApprovalRules({ root: '/work', request: sharedRequest, configured: [], scope: 'assistant:other' }), 'allow')
    assert.equal(evaluateApprovalRules({ root: '/work', request: { action: 'write', resources: ['other.txt'] }, configured: [], scope: 'assistant:helper' }), 'allow')
    // Revoking the assistant-scoped twin must leave the workspace grant intact.
    assert.equal(forgetApprovalGrant('/work', scopedSharedRule), true)
    assert.equal(evaluateApprovalRules({ root: '/work', request: sharedRequest, configured: [], scope: 'assistant:other' }), 'allow')
    assert.deepEqual(listAllApprovalGrants()[0]?.rules.map((rule) => `${rule.resource}|${rule.scope ?? 'workspace'}`), [
      'shared.txt|workspace',
      'other.txt|assistant:helper'
    ])

    // Simulate a restart: the store reloads from disk and must not resurrect the rule.
    configureApprovalGrantStorage(null)
    configureApprovalGrantStorage(() => directory)
    assert.deepEqual(listAllApprovalGrants()[0]?.rules.map((rule) => `${rule.resource}|${rule.scope ?? 'workspace'}`), [
      'shared.txt|workspace',
      'other.txt|assistant:helper'
    ])
    const disk = JSON.parse(readFileSync(join(directory, 'approval-grants.json'), 'utf8')) as {
      workspaces: Record<string, Array<{ action: string; resource: string; scope?: string }>>
    }
    assert.deepEqual(
      disk.workspaces['/work'].map((entry) => `${entry.resource}|${entry.scope ?? 'workspace'}`),
      ['shared.txt|workspace', 'other.txt|assistant:helper']
    )
  })
})

test('grant management is wired from IPC through preload to the settings UI and locales', () => {
  const main = readSource('index.ts')
  assert.match(main, /ipcMain\.handle\('approval-grants:list'/)
  assert.match(main, /ipcMain\.handle\('approval-grants:revoke'/)
  assert.match(main, /ipcMain\.handle\('approval-grants:clear'/)
  assert.match(main, /forgetApprovalGrant\(/)
  const preload = readSource('../preload/index.ts')
  assert.match(preload, /listApprovalGrants:\s*\(\):\s*Promise</)
  assert.match(preload, /revokeApprovalGrant:\s*\(/)
  assert.match(preload, /clearApprovalGrants:\s*\(\):\s*Promise<void>/)
  const app = readSource('../renderer/src/App.tsx')
  assert.match(app, /approval-grants-section/)
  assert.match(app, /window\.gllm\.listApprovalGrants\(\)/)
  assert.match(app, /window\.gllm\.revokeApprovalGrant\(/)
  assert.match(app, /window\.gllm\.clearApprovalGrants\(\)/)
  const zh = JSON.parse(readFileSync(new URL('../shared/locales/zh-CN.json', import.meta.url), 'utf8'))
  const en = JSON.parse(readFileSync(new URL('../shared/locales/en-US.json', import.meta.url), 'utf8'))
  assert.ok(zh.settings.approvalGrants.title)
  assert.ok(en.settings.approvalGrants.title)
  assert.ok(zh.settings.approvalGrants.revoke)
  assert.ok(en.settings.approvalGrants.revoke)
})
