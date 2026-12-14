/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import type { AgentPermissionMode, AppSettings, Assistant, ConversationWorkspace, Project, WorkspaceCapabilityDefaults } from './types'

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
 * Resolve which folder a new conversation starts in.
 *
 * Precedence: an explicit conversation binding wins; then the assistant's
 * default folder; then the space folder; finally undefined, which tells the
 * caller to auto-create a managed workspace. An assistant default is a starting
 * point, never a lock — a conversation can still rebind its own folder later.
 */
export function resolveWorkspaceFolder(
  conversationWorkspace: ConversationWorkspace | undefined | null,
  assistant: Pick<Assistant, 'workspacePath' | 'name'> | undefined | null,
  project: Pick<Project, 'workspacePath' | 'name' | 'id' | 'createdAt' | 'updatedAt'> | undefined | null,
  approvalMode: AgentPermissionMode = 'ask',
  now = Date.now()
): ConversationWorkspace | undefined {
  if (conversationWorkspace) return conversationWorkspace
  if (assistant?.workspacePath) {
    return {
      rootPath: assistant.workspacePath,
      displayName: folderName(assistant.workspacePath) || assistant.name,
      permission: 'read-write',
      kind: 'external',
      approvalMode,
      grantedAt: now,
      lastVerifiedAt: now
    }
  }
  if (project?.workspacePath) {
    return {
      rootPath: project.workspacePath,
      displayName: project.name,
      permission: 'read-write',
      kind: 'external',
      projectId: project.id,
      approvalMode,
      grantedAt: project.createdAt,
      lastVerifiedAt: project.updatedAt
    }
  }
  return undefined
}
