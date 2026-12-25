/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { AppSettings, ConversationWorkspace } from './types'
import {
  allWorkspaceCapabilities,
  bulkWorkspaceAgentSettings,
  capabilitiesForNewWorkspace,
  capabilitiesOf,
  EMPTY_WORKSPACE_CAPABILITIES,
  mergeLinkedFolders,
  rememberCapabilities,
  resolveWorkspaceFolder,
  sanitizeWorkspaceAgentSettings,
  unlinkFolder,
  withAssistantWorkspaceDefaults,
  withLinkedFolderCopy,
  withNewWorkspaceCapabilities,
  workspaceGrantSubject
} from './workspaceDefaults.ts'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const workspace = (overrides: Partial<ConversationWorkspace> = {}): ConversationWorkspace => ({
  rootPath: '/work', displayName: 'work', permission: 'read-write', grantedAt: 1, lastVerifiedAt: 1, ...overrides
})
const settings = (overrides: Partial<AppSettings> = {}): AppSettings => ({
  rememberWorkspaceCapabilities: false, lastWorkspaceCapabilities: undefined, ...overrides
} as AppSettings)

test('new workspaces start with every desktop capability off', () => {
  assert.deepEqual(capabilitiesForNewWorkspace(null), EMPTY_WORKSPACE_CAPABILITIES)
  assert.deepEqual(capabilitiesForNewWorkspace(settings()), EMPTY_WORKSPACE_CAPABILITIES)
  assert.deepEqual(capabilitiesForNewWorkspace(settings({ rememberWorkspaceCapabilities: true })), EMPTY_WORKSPACE_CAPABILITIES)
})

test('remembered capabilities are used only when the opt-in is on', () => {
  const saved = { computerAccess: true, browserAccess: false, computerWindowAccess: false, browserWindowAccess: true }
  assert.deepEqual(capabilitiesForNewWorkspace(settings({ lastWorkspaceCapabilities: saved })), EMPTY_WORKSPACE_CAPABILITIES)
  assert.deepEqual(
    capabilitiesForNewWorkspace(settings({ rememberWorkspaceCapabilities: true, lastWorkspaceCapabilities: saved })),
    saved
  )
})

test('rememberCapabilities keeps the original settings when the opt-in is off', () => {
  const current = settings()
  const result = rememberCapabilities(current, workspace({ computerAccess: true }))
  assert.equal(result, current)
  assert.equal(result.lastWorkspaceCapabilities, undefined)
})

test('rememberCapabilities stores exactly the four capability flags', () => {
  const saved = rememberCapabilities(settings({ rememberWorkspaceCapabilities: true }), workspace({
    computerAccess: true,
    browserAccess: false,
    computerWindowAccess: true,
    browserWindowAccess: false,
    nativeExecution: true,
    executionMode: 'host'
  }))
  assert.deepEqual(saved.lastWorkspaceCapabilities, {
    computerAccess: true, browserAccess: false, computerWindowAccess: true, browserWindowAccess: false
  })
})

test('rememberCapabilities avoids a redundant write', () => {
  const same = settings({ rememberWorkspaceCapabilities: true, lastWorkspaceCapabilities: capabilitiesOf(workspace({ computerAccess: true })) })
  assert.equal(rememberCapabilities(same, workspace({ computerAccess: true })), same)
})

test('select all and clear only touch capabilities', () => {
  const base = workspace({ approvalMode: 'auto', nativeExecution: true, permission: 'read' })
  const all = withNewWorkspaceCapabilities(base, settings({ rememberWorkspaceCapabilities: true, lastWorkspaceCapabilities: allWorkspaceCapabilities(true) }))
  assert.deepEqual(capabilitiesOf(all), { computerAccess: true, browserAccess: true, computerWindowAccess: true, browserWindowAccess: true })
  assert.equal(all.approvalMode, 'auto')
  assert.equal(all.nativeExecution, true)
  assert.equal(all.permission, 'read')
  const none = { ...base, ...allWorkspaceCapabilities(false) }
  assert.deepEqual(capabilitiesOf(none), EMPTY_WORKSPACE_CAPABILITIES)
})

test('explicit conversation binding wins over assistant and space defaults', () => {
  const explicit = workspace({ rootPath: '/chosen' })
  assert.equal(resolveWorkspaceFolder(explicit, { workspacePath: '/assistant', name: 'A' }, { id: 'p', name: 'S', workspacePath: '/space', createdAt: 1, updatedAt: 2 }), explicit)
})

test('assistant default folder wins over the space folder without claiming the space', () => {
  const resolved = resolveWorkspaceFolder(undefined, { workspacePath: '/assistant/reports', name: 'Report writer' }, { id: 'p', name: 'Space', workspacePath: '/space', createdAt: 1, updatedAt: 2 }, 'ask', 9)
  assert.ok(resolved)
  assert.equal(resolved.rootPath, '/assistant/reports')
  assert.equal(resolved.displayName, 'reports')
  assert.equal(resolved.kind, 'external')
  assert.equal(resolved.projectId, undefined)
  assert.equal(resolved.approvalMode, 'ask')
  assert.equal(resolved.grantedAt, 9)
})

test('space folder is used when the assistant has no default', () => {
  const resolved = resolveWorkspaceFolder(undefined, { name: 'Chat' }, { id: 'p', name: 'Space', workspacePath: '/space', createdAt: 1, updatedAt: 2 })
  assert.ok(resolved)
  assert.equal(resolved.rootPath, '/space')
  assert.equal(resolved.projectId, 'p')
})

test('no folder anywhere leaves the caller to create a managed workspace', () => {
  assert.equal(resolveWorkspaceFolder(undefined, { name: 'Chat' }, { id: 'p', name: 'Space', createdAt: 1, updatedAt: 2 }), undefined)
})

test('the renderer uses the shared resolver instead of the old space-only projection', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const quick = await readFile(join(repoRoot, 'src/renderer/src/QuickChat.tsx'), 'utf8')
  const storage = await readFile(join(repoRoot, 'src/main/storage.ts'), 'utf8')
  for (const [name, source] of [['App', app], ['QuickChat', quick], ['storage', storage]] as const) {
    assert.match(source, /resolveWorkspaceFolder/, `${name} must resolve assistant defaults through the shared rule`)
  }
})

test('assistant settings expose a default folder and the dialog saves it', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  assert.match(app, /assistantSettings\.workspacePath/)
  assert.match(app, /assistantSettings\.chooseWorkspace/)
  assert.match(app, /workspacePath: workspacePath \|\| undefined/)
  assert.match(app, /\(workspacePath \|\| undefined\) !== \(assistant\.workspacePath \|\| undefined\)/)
})

test('select all covers every checkbox, including variable injection', () => {
  const current = { executionMode: 'host' as const, harness: { sandboxMode: 'read-only' as const, delegateAll: false, enabled: false } }
  const all = bulkWorkspaceAgentSettings(true, ['ERP_KEY', 'ERP_KEY', ''], current)
  assert.deepEqual(
    { ...all, envNames: undefined, harness: undefined },
    {
      nativeExecution: true, loadAgentsMd: true, envNames: undefined, executionMode: 'host', sandboxNetwork: true,
      computerAccess: true, browserAccess: true, computerWindowAccess: true, browserWindowAccess: true, harness: undefined
    }
  )
  assert.deepEqual(all.envNames, ['ERP_KEY'])
  assert.deepEqual(all.harness, { sandboxMode: 'read-only', delegateAll: true, enabled: true })
  const none = bulkWorkspaceAgentSettings(false, ['ERP_KEY'], current)
  assert.deepEqual(none.envNames, [])
  assert.equal(none.nativeExecution, false)
  assert.equal(none.loadAgentsMd, false)
  assert.equal(none.sandboxNetwork, false)
  assert.equal(none.computerAccess, false)
  assert.equal(none.browserAccess, false)
  assert.equal(none.computerWindowAccess, false)
  assert.equal(none.browserWindowAccess, false)
  assert.equal(none.harness?.delegateAll, false)
  assert.equal(none.executionMode, 'host')
})

test('assistant defaults apply to derived workspaces but never to an explicit grant', () => {
  const defaults = bulkWorkspaceAgentSettings(true, ['ERP_KEY'])
  const assistant = { name: 'Analyst', workspacePath: '/assistant', workspaceAgentDefaults: defaults }
  const derived = resolveWorkspaceFolder(undefined, assistant, undefined, 'ask', 9)
  assert.ok(derived)
  assert.equal(derived.nativeExecution, true)
  assert.equal(derived.loadAgentsMd, true)
  assert.deepEqual(derived.envNames, ['ERP_KEY'])
  assert.equal(derived.sandboxNetwork, true)
  assert.equal(derived.harness?.delegateAll, true)
  const explicit = workspace({ rootPath: '/chosen', nativeExecution: false })
  assert.equal(resolveWorkspaceFolder(explicit, assistant, undefined), explicit)
  const managed = withAssistantWorkspaceDefaults(workspace({ rootPath: '/managed' }), assistant)
  assert.equal(managed.computerAccess, true)
})

test('assistant defaults are sanitized instead of trusting persisted values', () => {
  assert.equal(sanitizeWorkspaceAgentSettings(null), undefined)
  assert.equal(sanitizeWorkspaceAgentSettings({ nativeExecution: 'yes' }), undefined)
  const saved = sanitizeWorkspaceAgentSettings({
    nativeExecution: true,
    envNames: ['GOOD', '1BAD', 'GOOD'],
    executionMode: 'host',
    harness: { enabled: true, delegateAll: true, sandboxMode: 'danger-full-access', provider: 'x' }
  })
  assert.ok(saved)
  assert.deepEqual(saved.envNames, ['GOOD'])
  assert.equal(saved.executionMode, 'host')
  assert.deepEqual(saved.harness, { enabled: true, delegateAll: true, sandboxMode: 'danger-full-access', provider: 'x' })
  const invalidMode = sanitizeWorkspaceAgentSettings({ harness: { sandboxMode: 'anything' } })
  assert.equal(invalidMode?.harness?.sandboxMode, undefined)
})

test('capability dialog has select-all/clear and settings are saved to the assistant', async () => {
  const dialog = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceAgentSettings.tsx'), 'utf8')
  const panel = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceFilesPanel.tsx'), 'utf8')
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  assert.match(dialog, /capabilitiesSelectAll/)
  assert.match(dialog, /capabilitiesClearAll/)
  assert.match(dialog, /bulkWorkspaceAgentSettings\(true/)
  assert.match(dialog, /bulkWorkspaceAgentSettings\(false/)
  assert.match(dialog, /setRows\(current => current\.map\(row => \(\{ \.\.\.row, enabled: all\.envNames\.includes\(row\.name\) \}\)\)\)/)
  assert.match(dialog, /agentSettingsAssistantScope/)
  assert.match(panel, /assistantName=\{assistantName\}/)
  assert.match(app, /workspaceAgentDefaults: settings/)
  assert.match(app, /changeConversationWorkspaceApproval\(currentWorkspace\?\.approvalMode \?\? DEFAULT_APPROVAL_MODE, settings, false\)/)
  assert.match(app, /withAssistantWorkspaceDefaults\(withNewWorkspaceCapabilities/)
  const storage = await readFile(join(repoRoot, 'src/main/storage.ts'), 'utf8')
  assert.match(storage, /workspaceAgentDefaults: sanitizeWorkspaceAgentSettings/)
})

test('an assistant default folder is attributed to the assistant in the access confirmation', () => {
  const assistantWorkspace = workspace({ rootPath: '/assistant-default', kind: 'external' })
  const assistant = { name: 'Analyst', workspacePath: '/assistant-default' }

  assert.deepEqual(
    workspaceGrantSubject(assistantWorkspace, assistant),
    { kind: 'assistant', name: 'Analyst' }
  )
})

test('a conversation or managed workspace is attributed to the current conversation', () => {
  const conversationWorkspace = workspace({ rootPath: '/conversation-folder', kind: 'external' })
  const managedWorkspace = workspace({ rootPath: '/managed', kind: 'managed' })
  const assistant = { name: 'Analyst', workspacePath: '/assistant-default' }

  assert.deepEqual(workspaceGrantSubject(conversationWorkspace, assistant), { kind: 'conversation', name: '' })
  assert.deepEqual(workspaceGrantSubject(managedWorkspace, assistant), { kind: 'conversation', name: '' })
  assert.deepEqual(workspaceGrantSubject(undefined, assistant), { kind: 'conversation', name: '' })
})

test('mergeLinkedFolders adds new folders in front and keeps original paths', () => {
  assert.deepEqual(
    mergeLinkedFolders(['C:\\old\\a'], ['C:\\new\\b', 'C:\\new\\c']),
    ['C:\\new\\b', 'C:\\new\\c', 'C:\\old\\a']
  )
})

test('mergeLinkedFolders dedupes by canonical key and drops empty values', () => {
  // trailing separator / slash direction / case differences must not create
  // duplicates; the newest (incoming) path wins and stays at the front.
  assert.deepEqual(
    mergeLinkedFolders(['C:\\Data\\Proj'], ['c:/data/proj/', '', '   ', 'D:\\Work']),
    ['c:/data/proj/', 'D:\\Work']
  )
})

test('mergeLinkedFolders accepts a single string and caps the list', () => {
  assert.deepEqual(mergeLinkedFolders(undefined, 'C:\\Only'), ['C:\\Only'])
  const many = Array.from({ length: 150 }, (_, index) => `C:\\f${index}`)
  assert.equal(mergeLinkedFolders(undefined, many).length, 100)
})

test('withLinkedFolderCopy records where an imported folder lives, using canonical keys', () => {
  const first = withLinkedFolderCopy(workspace(), 'C:\\Data\\Proj', 'incoming/Proj')
  const second = withLinkedFolderCopy(first, 'c:/data/proj/', 'incoming/Proj (1)')
  assert.equal(second.linkedFolderCopies?.['c:/data/proj'], 'incoming/Proj (1)')
  assert.equal(Object.keys(second.linkedFolderCopies ?? {}).length, 1)
  // In-place references have no copy and must not add a mapping.
  assert.equal(withLinkedFolderCopy(second, 'C:\\Other', ''), second)
})

test('unlinkFolder removes only the requested folder and its copy', () => {
  const linked = withLinkedFolderCopy(
    withLinkedFolderCopy(workspace({ linkedFolders: ['C:\\A', 'C:\\B'] }), 'C:\\A', 'incoming/A'),
    'C:\\B', 'incoming/B'
  )
  const result = unlinkFolder(linked, 'c:/a/')
  assert.deepEqual(result.workspace.linkedFolders, ['C:\\B'])
  assert.equal(result.copyRelativePath, 'incoming/A')
  assert.deepEqual(result.workspace.linkedFolderCopies, { 'c:/b': 'incoming/B' })
  // Removing a folder that is not linked is a no-op for the rest.
  assert.deepEqual(unlinkFolder(result.workspace, 'C:\\Missing').workspace.linkedFolders, ['C:\\B'])
})

test('the shared defaults are registered in the test suite', async () => {
  const pkg = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
  assert.match(pkg.scripts.test, /src\/shared\/workspaceDefaults\.test\.ts/)
})
