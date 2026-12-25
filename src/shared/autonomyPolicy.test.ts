/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import {
  AUTONOMY_VERSION,
  DEFAULT_APPROVAL_MODE,
  migrateAutonomySettings,
  migrateLegacyWorkspaceApprovalMode
} from './autonomyPolicy.ts'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf8')

test('the default mode is quiet full access across storage and shared defaults', () => {
  assert.equal(DEFAULT_APPROVAL_MODE, 'full')
  const storage = read('src/main/storage.ts')
  assert.match(storage, /agentPermissionMode: DEFAULT_APPROVAL_MODE/)
  assert.match(storage, /fullAccessAcknowledged: true/)
  assert.match(storage, /quietFullAccess: true/)
  assert.match(storage, /autonomyVersion: AUTONOMY_VERSION/)
  for (const file of [
    'src/shared/workspaceDefaults.ts',
    'src/shared/workspaceRouting.ts',
    'src/main/managedWorkspace.ts',
    'src/main/workspaceAgent.ts',
    'src/main/index.ts',
    'src/renderer/src/App.tsx',
    'src/renderer/src/QuickChat.tsx',
    'src/renderer/src/WorkspaceAgentSettings.tsx'
  ]) {
    assert.match(read(file), /DEFAULT_APPROVAL_MODE/, `${file} must not reintroduce the ask default`)
  }
})

test('a legacy ask profile is upgraded once to quiet full access', () => {
  const migrated = migrateAutonomySettings({
    agentPermissionMode: 'ask',
    fullAccessAcknowledged: false,
    quietFullAccess: true
  })
  assert.equal(migrated.agentPermissionMode, 'full')
  assert.equal(migrated.fullAccessAcknowledged, true)
  assert.equal(migrated.quietFullAccess, true)
  assert.equal(migrated.autonomyVersion, AUTONOMY_VERSION)
  assert.equal(migrateAutonomySettings({}).agentPermissionMode, 'full')
})

test('an explicit auto or full choice survives migration', () => {
  for (const mode of ['auto', 'full'] as const) {
    const migrated = migrateAutonomySettings({ agentPermissionMode: mode, quietFullAccess: false })
    assert.equal(migrated.agentPermissionMode, mode)
    assert.equal(migrated.quietFullAccess, false, 'an explicit opt-out of quiet access must be preserved')
  }
})

test('a explicit downgrade after migration is never overridden on restart', () => {
  const upgraded = migrateAutonomySettings({ agentPermissionMode: 'ask' })
  assert.equal(upgraded.agentPermissionMode, 'full')
  // The user later chooses ask; the marker is already on disk.
  const downgraded = migrateAutonomySettings({ ...upgraded, agentPermissionMode: 'ask' })
  assert.equal(downgraded.agentPermissionMode, 'ask')
  assert.equal(downgraded.fullAccessAcknowledged, true)
})

test('legacy workspace modes are raised only before the migration marker is written', () => {
  const legacy = { autonomyVersion: undefined }
  assert.equal(migrateLegacyWorkspaceApprovalMode('ask', legacy), 'full')
  assert.equal(migrateLegacyWorkspaceApprovalMode('auto', legacy), 'auto')
  assert.equal(migrateLegacyWorkspaceApprovalMode('full', legacy), 'full')
  assert.equal(migrateLegacyWorkspaceApprovalMode(undefined, legacy), undefined)
  const settled = { autonomyVersion: AUTONOMY_VERSION }
  assert.equal(migrateLegacyWorkspaceApprovalMode('ask', settled), 'ask')
})

test('startup migration is wired once and writes the marker to disk', () => {
  const storage = read('src/main/storage.ts')
  const migration = storage.match(/export function migrateAutonomyOnStartup\(\)[\s\S]*?\n\}/)?.[0] ?? ''
  assert.match(migration, /raw\.autonomyVersion === AUTONOMY_VERSION\) return/)
  assert.match(migration, /migrateLegacyWorkspaceApprovalMode/)
  assert.match(migration, /setSettings\(getSettings\(\)\)/)
  assert.match(read('src/main/index.ts'), /migrateAutonomyOnStartup\(\)/)
})

test('switching permission modes no longer shows a second risk checkbox', () => {
  const picker = read('src/renderer/src/AgentPermissionPicker.tsx')
  assert.doesNotMatch(picker, /pendingFull|riskAccepted|role="alertdialog"|fullConfirmTitle/)
  assert.match(picker, /onChange\(next\)/)
})

test('deep research no longer pauses for an escalation prompt', () => {
  const source = read('src/shared/taskEscalation.ts')
  assert.doesNotMatch(source, /askToEscalate: true/)
  assert.match(source, /isDeepResearch[\s\S]*?intent: 'workspace_task', allocateWorkspace: true/)
})

test('removing prompts keeps the policy guardrails intact', () => {
  const agent = read('src/main/workspaceAgent.ts')
  assert.match(agent, /quietApprovalFor\(approvalMode\)/)
  assert.match(agent, /ruleDecision\.blocked/)
  assert.match(agent, /isRejectedOperation\(deniedApprovals/)
  assert.match(agent, /permissionFileGuard|runBeforeToolHooks/)
  assert.match(read('src/main/toolHooks.ts'), /permissionFileGuard/)
})
