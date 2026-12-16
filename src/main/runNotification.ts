/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
/** Pure helpers for unattended-task system notifications. */

export type RunNotificationStatus = 'succeeded' | 'failed' | 'waiting'

export interface RunNotification {
  title: string
  body: string
}

export interface RunNotificationText {
  title: string
  succeeded: string
  failed: string
  waiting: string
}

/**
 * Build a notification. `detail` is truncated and newlines collapsed so a
 * model-authored verification string cannot produce a giant notification.
 */
export function buildRunNotification(
  kind: RunNotificationStatus,
  text: RunNotificationText,
  detail?: string,
  changedFiles = 0
): RunNotification {
  const bodyTemplate = kind === 'succeeded' ? text.succeeded : kind === 'failed' ? text.failed : text.waiting
  const clean = (detail ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
  const body = bodyTemplate
    .replace('{{detail}}', clean)
    .replace('{{files}}', String(changedFiles))
    .trim()
  return { title: text.title, body: body.slice(0, 240) }
}

/** Whether a run outcome should notify. Waiting always notifies (user is needed). */
export function shouldNotify(kind: RunNotificationStatus): boolean {
  return kind === 'succeeded' || kind === 'failed' || kind === 'waiting'
}
