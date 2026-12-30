/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

const MAX_RELEASE_NOTES_LENGTH = 8_000
// V2.0.6 is an unsigned bridge release. The NSIS updater can run on Windows,
// while macOS stays manual because Squirrel.Mac requires a signed application.
const WINDOWS_AUTOMATIC_UPDATE_ENABLED = true
const RETRYABLE_DOWNLOAD_ERROR_PATTERN =
  /ERR_CONNECTION_(?:CLOSED|RESET)|ERR_NETWORK_CHANGED|ERR_TIMED_OUT|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|network error|temporarily unavailable|\b(?:408|429|500|502|503|504)\b/i

export function supportsAutomaticUpdate(isPackaged: boolean, platform: NodeJS.Platform, windowsStore = false): boolean {
  return WINDOWS_AUTOMATIC_UPDATE_ENABLED && isPackaged && platform === 'win32' && !windowsStore
}

export const MICROSOFT_STORE_URL = 'ms-windows-store://pdp/?ProductId=9MVD547V4ZN9'
export const MAC_APP_STORE_URL = 'macappstore://apps.apple.com/app/id6830715482'

export type ManagedStoreKind = 'microsoft' | 'mac'

export interface StoreDestination {
  kind: ManagedStoreKind
  url: string
}

// Only Mac App Store builds are store-managed. Notarized GitHub Releases DMG/ZIP
// builds stay on the manual download/update path instead of opening the App Store.
export function resolveStoreDestination(
  platform: NodeJS.Platform,
  windowsStore: boolean,
  macAppStore = false
): StoreDestination | null {
  if (windowsStore) return { kind: 'microsoft', url: MICROSOFT_STORE_URL }
  if (platform === 'darwin' && macAppStore) return { kind: 'mac', url: MAC_APP_STORE_URL }
  return null
}

export function normalizeReleaseNotes(value: unknown): string | undefined {
  const notes = Array.isArray(value)
    ? value
        .map((item) => {
          if (typeof item === 'string') return item.trim()
          if (!item || typeof item !== 'object') return ''
          const note = Reflect.get(item, 'note')
          return typeof note === 'string' ? note.trim() : ''
        })
        .filter(Boolean)
        .join('\n\n')
    : typeof value === 'string'
      ? value.trim()
      : ''

  if (!notes) return undefined
  return notes.slice(0, MAX_RELEASE_NOTES_LENGTH)
}

export function normalizeDownloadProgress(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10))
}

export function normalizeActiveDownloadProgress(value: number): number {
  return Math.min(99.9, normalizeDownloadProgress(value))
}

export function isRetryableUpdateDownloadError(error: unknown): boolean {
  const message = error instanceof Error
    ? `${error.name}: ${error.message}${error.cause ? ` ${String(error.cause)}` : ''}`
    : String(error ?? '')
  return RETRYABLE_DOWNLOAD_ERROR_PATTERN.test(message)
}
