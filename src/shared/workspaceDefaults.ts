/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import { DEFAULT_APPROVAL_MODE } from './autonomyPolicy.ts'
import type { AgentPermissionMode, AppSettings, Assistant, ConversationWorkspace, Project, WorkspaceAgentSettings, WorkspaceCapabilityDefaults, WorkspaceHarnessConfig } from './types'

export const WORKSPACE_CAPABILITY_KEYS = [
  'computerAccess',
  'browserAccess',
  'computerWindowAccess',
  'browserWindowAccess'
] as const satisfies readonly (keyof WorkspaceCapabilityDefaults)[]

/** Capability toggles are deliberately all off unless the user opts in. */
export const EMPTY_WORKSPACE_CAPABILITIES: WorkspaceCapabilityDefaults = {
  computerAccess: false,
  browserAccess: false,
  computerWindowAccess: false,
  browserWindowAccess: false
}

export function allWorkspaceCapabilities(enabled: boolean): Required<WorkspaceCapabilityDefaults> {
  return {
    computerAccess: enabled,
    browserAccess: enabled,
    computerWindowAccess: enabled,
    browserWindowAccess: enabled
  }
}

/** Read only the four capability flags, ignoring unrelated workspace settings. */
export function capabilitiesOf(workspace?: Pick<ConversationWorkspace, keyof WorkspaceCapabilityDefaults> | null): WorkspaceCapabilityDefaults {
  if (!workspace) return { ...EMPTY_WORKSPACE_CAPABILITIES }
  return {
    computerAccess: workspace.computerAccess === true,
    browserAccess: workspace.browserAccess === true,
    computerWindowAccess: workspace.computerWindowAccess === true,
    browserWindowAccess: workspace.browserWindowAccess === true
  }
}

/** Setting off always falls back to the safe all-off baseline. */
export function capabilitiesForNewWorkspace(
  settings: Pick<AppSettings, 'rememberWorkspaceCapabilities' | 'lastWorkspaceCapabilities'> | null | undefined
): WorkspaceCapabilityDefaults {
  if (!settings?.rememberWorkspaceCapabilities) return { ...EMPTY_WORKSPACE_CAPABILITIES }
  const saved = settings.lastWorkspaceCapabilities
  if (!saved) return { ...EMPTY_WORKSPACE_CAPABILITIES }
  return capabilitiesOf(saved)
}

/** Apply remembered defaults to a freshly derived workspace, never to an existing grant. */
export function withNewWorkspaceCapabilities(
  workspace: ConversationWorkspace,
  settings: Pick<AppSettings, 'rememberWorkspaceCapabilities' | 'lastWorkspaceCapabilities'> | null | undefined
): ConversationWorkspace {
  return { ...workspace, ...capabilitiesForNewWorkspace(settings) }
}

const AGENT_ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/

/**
 * One value for every checkbox in the workspace Agent settings dialog. Variable
 * rows are included: the user explicitly asked select-all to cover them too.
 * Selects (execution mode, Harness sandbox mode) are intentionally unchanged.
 */
export function bulkWorkspaceAgentSettings(
  enabled: boolean,
  variableNames: string[],
  current?: Pick<WorkspaceAgentSettings, 'executionMode' | 'harness'>
): WorkspaceAgentSettings {
  return {
    nativeExecution: enabled,
    loadAgentsMd: enabled,
    envNames: enabled ? [...new Set(variableNames.filter(name => AGENT_ENV_NAME.test(name)))] : [],
    executionMode: current?.executionMode ?? 'sandbox',
    sandboxNetwork: enabled,
    computerAccess: enabled,
    browserAccess: enabled,
    computerWindowAccess: enabled,
    browserWindowAccess: enabled,
    harness: {
      ...current?.harness,
      enabled,
      delegateAll: enabled,
      sandboxMode: current?.harness?.sandboxMode ?? 'workspace-write'
    }
  }
}

/** Normalize assistant-level defaults read from persisted storage. */
export function sanitizeWorkspaceAgentSettings(value: unknown): WorkspaceAgentSettings | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const booleanKeys = ['nativeExecution', 'loadAgentsMd', 'sandboxNetwork', 'computerAccess', 'browserAccess', 'computerWindowAccess', 'browserWindowAccess'] as const
  const defaults = bulkWorkspaceAgentSettings(false, [])
  let found = false
  for (const key of booleanKeys) {
    if (typeof record[key] === 'boolean') { defaults[key] = record[key] as boolean; found = true }
  }
  if (record.executionMode === 'sandbox' || record.executionMode === 'host') { defaults.executionMode = record.executionMode; found = true }
  if (Array.isArray(record.envNames)) {
    defaults.envNames = [...new Set(record.envNames.filter((name): name is string => typeof name === 'string' && AGENT_ENV_NAME.test(name)))].slice(0, 32)
    found = true
  }
  if (record.harness && typeof record.harness === 'object' && !Array.isArray(record.harness)) {
    const source = record.harness as Record<string, unknown>
    const harness: WorkspaceHarnessConfig = {}
    if (typeof source.enabled === 'boolean') harness.enabled = source.enabled
    if (typeof source.delegateAll === 'boolean') harness.delegateAll = source.delegateAll
    if (source.sandboxMode === 'read-only' || source.sandboxMode === 'workspace-write' || source.sandboxMode === 'danger-full-access') harness.sandboxMode = source.sandboxMode
    for (const key of ['provider', 'model', 'profile', 'runtimePath'] as const) {
      if (typeof source[key] === 'string' && source[key].trim()) harness[key] = source[key].trim().slice(0, 1000)
    }
    if (Object.keys(harness).length > 0) { defaults.harness = harness; found = true }
  }
  return found ? defaults : undefined
}

/**
 * Apply an assistant's remembered settings to a freshly derived workspace.
 * Existing conversation grants are never rewritten: callers only use this on
 * workspaces that did not exist before this run.
 */
export function withAssistantWorkspaceDefaults(
  workspace: ConversationWorkspace,
  assistant: Pick<Assistant, 'workspaceAgentDefaults'> | null | undefined
): ConversationWorkspace {
  const defaults = sanitizeWorkspaceAgentSettings(assistant?.workspaceAgentDefaults)
  if (!defaults) return workspace
  return {
    ...workspace,
    ...defaults,
    harness: defaults.harness ? { ...workspace.harness, ...defaults.harness } : workspace.harness
  }
}

/**
 * New settings snapshot after saving a workspace's capability choices. Returns
 * the original object when nothing needs to change, so callers can avoid an
 * unnecessary settings write.
 */
export function rememberCapabilities(
  settings: AppSettings,
  workspace: ConversationWorkspace
): AppSettings {
  if (!settings.rememberWorkspaceCapabilities) return settings
  const next = capabilitiesOf(workspace)
  const previous = settings.lastWorkspaceCapabilities
  const unchanged = WORKSPACE_CAPABILITY_KEYS.every(key => Boolean(previous?.[key]) === next[key])
  if (unchanged) return settings
  return { ...settings, lastWorkspaceCapabilities: next }
}

export function folderName(path: string): string {
  return path.replace(/[\\/]+$/, '').split(/[\\/]/).filter(Boolean).at(-1) ?? ''
}

/**
 * Normalize a path for comparison only: trim trailing separators and fold case.
 * This runs in both main and renderer (no Node globals available in the
 * renderer), so the key is deterministic everywhere. It is used purely for
 * deduplication; the original path is kept untouched for display.
 */
export function canonicalFolderKey(path: string): string {
  return path.trim().replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase()
}

/**
 * Merge newly linked folders into the existing list, deduplicating by canonical
 * key and keeping the newest entry at the front. Non-strings and empties are
 * dropped and the result is capped so a stale/corrupt conversation cannot grow
 * the list without bound.
 */
export function mergeLinkedFolders(existing: string[] | undefined, incoming: string[] | string | undefined): string[] {
  const additions = typeof incoming === 'string' ? [incoming] : (incoming ?? [])
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of [...additions, ...(existing ?? [])]) {
    if (typeof raw !== 'string') continue
    const value = raw.trim()
    if (!value) continue
    const key = canonicalFolderKey(value)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(value)
    if (result.length >= 100) break
  }
  return result
}

/**
 * Revoke a single linked folder without touching the others. Returns the
 * workspace with that folder removed and the relative path of its in-workspace
 * copy (when known), so the caller can delete only that copy.
 */
export function unlinkFolder(
  workspace: ConversationWorkspace,
  sourcePath: string
): { workspace: ConversationWorkspace; copyRelativePath: string | undefined } {
  const key = canonicalFolderKey(sourcePath)
  const copies = { ...(workspace.linkedFolderCopies ?? {}) }
  const copyRelativePath = copies[key]
  delete copies[key]
  return {
    workspace: {
      ...workspace,
      linkedFolders: (workspace.linkedFolders ?? []).filter((folder) => canonicalFolderKey(folder) !== key),
      linkedFolderCopies: copies
    },
    copyRelativePath
  }
}

/**
 * Record the copy location for an imported folder so it can be revoked later.
 */
export function withLinkedFolderCopy(
  workspace: ConversationWorkspace,
  sourcePath: string,
  relativePath: string
): ConversationWorkspace {
  if (!sourcePath || !relativePath) return workspace
  return {
    ...workspace,
    linkedFolderCopies: {
      ...(workspace.linkedFolderCopies ?? {}),
      [canonicalFolderKey(sourcePath)]: relativePath
    }
  }
}

/**
 * Who owns the access grant for a workspace, for the post-import confirmation.
 * An assistant default folder is attributed to the assistant; explicit
 * conversation bindings (and managed workspaces) are attributed to the
 * current conversation. The caller turns the returned kind into a label.
 */
export function workspaceGrantSubject(
  workspace: ConversationWorkspace | undefined | null,
  assistant: Pick<Assistant, 'workspacePath' | 'name'> | undefined | null
): { kind: 'assistant' | 'conversation'; name: string } {
  if (workspace && assistant?.workspacePath && assistant.workspacePath === workspace.rootPath) {
    return { kind: 'assistant', name: assistant.name }
  }
  return { kind: 'conversation', name: '' }
}

/**
 * Resolve which folder a new conversation starts in.
 *
 * Precedence: an explicit conversation binding wins; then the assistant's
 * default folder; then the space folder; finally undefined, which tells the
 * caller to auto-create a managed workspace. An assistant default is a starting
 * point, never a lock — a conversation can still rebind its own folder later.
 */
export function resolveWorkspaceFolder(
  conversationWorkspace: ConversationWorkspace | undefined | null,
  assistant: Pick<Assistant, 'workspacePath' | 'name' | 'workspaceAgentDefaults'> | undefined | null,
  project: Pick<Project, 'workspacePath' | 'name' | 'id' | 'createdAt' | 'updatedAt'> | undefined | null,
  approvalMode: AgentPermissionMode = DEFAULT_APPROVAL_MODE,
  now = Date.now()
): ConversationWorkspace | undefined {
  if (conversationWorkspace) return conversationWorkspace
  if (assistant?.workspacePath) {
    return withAssistantWorkspaceDefaults({
      rootPath: assistant.workspacePath,
      displayName: folderName(assistant.workspacePath) || assistant.name,
      permission: 'read-write',
      kind: 'external',
      approvalMode,
      grantedAt: now,
      lastVerifiedAt: now
    }, assistant)
  }
  if (project?.workspacePath) {
    return withAssistantWorkspaceDefaults({
      rootPath: project.workspacePath,
      displayName: project.name,
      permission: 'read-write',
      kind: 'external',
      projectId: project.id,
      approvalMode,
      grantedAt: project.createdAt,
      lastVerifiedAt: project.updatedAt
    }, assistant)
  }
  return undefined
}
