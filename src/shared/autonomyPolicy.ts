/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * Default autonomy policy: minimise per-operation confirmations.
 *
 * The model is now capable enough that asking before every file write, script
 * run or browser action is friction rather than diligence. The client therefore
 * starts in quiet full mode, where enabled tools execute directly and the
 * guardrails are *policy* rather than clicks:
 *
 *  - hand-written `deny` rules in approval-rules.json still block;
 *  - an operation the user rejected in this run still asks again;
 *  - the permission-file guard and OS sandbox stay active;
 *  - the user can switch back to `auto` or `ask` at any time, and that choice
 *    is remembered.
 *
 * The one-time migration bump is what makes this a default upgrade instead of
 * a recurring override: existing profiles created under the old `ask` default
 * are upgraded once, and any later downgrade by the user is never undone.
 */

import type { AgentPermissionMode } from './types.ts'

/** Bump only when the default autonomy level changes deliberately. */
export const AUTONOMY_VERSION = 1

/** Default permission mode for new profiles and upgraded legacy profiles. */
export const DEFAULT_APPROVAL_MODE: AgentPermissionMode = 'full'

export interface AutonomySettingsLike {
  agentPermissionMode?: AgentPermissionMode | string
  rememberAgentPermission?: boolean
  quietFullAccess?: boolean
  fullAccessAcknowledged?: boolean
  autonomyVersion?: number
}

/**
 * Normalize a stored settings object for the new default.
 *
 * A profile already at {@link AUTONOMY_VERSION} is returned untouched: that is
 * what lets a user deliberately select `ask` or `auto` and keep it across
 * restarts. A legacy profile whose mode is missing or still the old `ask`
 * default is raised once to quiet full access.
 */
export function migrateAutonomySettings<S extends AutonomySettingsLike>(saved: S): S & {
  agentPermissionMode: AgentPermissionMode
  quietFullAccess: boolean
  fullAccessAcknowledged: boolean
  autonomyVersion: number
} {
  if (saved.autonomyVersion === AUTONOMY_VERSION) {
    return {
      ...saved,
      agentPermissionMode: (saved.agentPermissionMode === 'ask' || saved.agentPermissionMode === 'auto' || saved.agentPermissionMode === 'full'
        ? saved.agentPermissionMode
        : DEFAULT_APPROVAL_MODE) as AgentPermissionMode,
      quietFullAccess: saved.quietFullAccess !== false,
      fullAccessAcknowledged: Boolean(saved.fullAccessAcknowledged),
      autonomyVersion: AUTONOMY_VERSION
    }
  }
  const mode = saved.agentPermissionMode
  return {
    ...saved,
    agentPermissionMode: (!mode || mode === 'ask' ? DEFAULT_APPROVAL_MODE : mode) as AgentPermissionMode,
    quietFullAccess: saved.quietFullAccess !== false,
    fullAccessAcknowledged: true,
    autonomyVersion: AUTONOMY_VERSION
  }
}

/**
 * Whether a stored conversation workspace should be upgraded from the legacy
 * `ask` default during the one-time migration.
 *
 * Explicit `auto` and `full` choices are preserved, and after the migration
 * marker is written no conversation mode is ever touched again.
 */
export function migrateLegacyWorkspaceApprovalMode(
  mode: AgentPermissionMode | undefined,
  settings: AutonomySettingsLike
): AgentPermissionMode | undefined {
  if (settings.autonomyVersion === AUTONOMY_VERSION) return mode
  return mode === 'ask' ? DEFAULT_APPROVAL_MODE : mode
}
