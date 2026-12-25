/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Chrome shows a "Restore pages?" bubble when the prior session ended with
 * session.exit_type=Crashed (e.g. dev restart, forced kill or OS shutdown).
 * The browser managed by the app is relaunched programmatically, so that
 * crash-recovery prompt is never useful. Both switches are kept for coverage
 * across Chromium versions.
 */
export const SUPPRESS_CRASH_RESTORE_ARGS = ['--disable-session-crashed-bubble', '--hide-crash-restore-bubble'] as const

/** Clear the persisted crash marker before launching a managed Chrome profile. */
export function clearCrashedSessionFlag(profileDir: string): void {
  const prefsPath = join(profileDir, 'Default', 'Preferences')
  try {
    if (!existsSync(prefsPath)) return
    const prefs = JSON.parse(readFileSync(prefsPath, 'utf8')) as Record<string, unknown>
    const session = prefs.session && typeof prefs.session === 'object' && !Array.isArray(prefs.session)
      ? prefs.session as Record<string, unknown> : {}
    const profile = prefs.profile && typeof prefs.profile === 'object' && !Array.isArray(prefs.profile)
      ? prefs.profile as Record<string, unknown> : {}
    if (session.exit_type === 'Normal' && profile.exited_cleanly === true) return
    prefs.session = { ...session, exit_type: 'Normal' }
    prefs.profile = { ...profile, exited_cleanly: true }
    writeFileSync(prefsPath, JSON.stringify(prefs))
  } catch {
    // Chrome may still hold the preferences file; launch flags remain the primary guard.
  }
}
