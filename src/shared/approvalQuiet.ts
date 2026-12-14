/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */

/**
 * Whether "full access" should stop asking for per-operation approval.
 *
 * Full access is the user's explicit decision to let the agent work without
 * interruption. When the opt-out is not explicitly disabled, a run in `full`
 * mode executes enabled tools directly. Two boundaries remain intact and are
 * enforced elsewhere: a configured `deny` still blocks the operation, and an
 * operation the user rejected in this run still asks again instead of being
 * silently retried.
 */
export function isQuietFullApproval(
  mode: string | undefined,
  quietFullAccess: boolean | undefined
): boolean {
  return mode === 'full' && quietFullAccess !== false
}
