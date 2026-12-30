/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MAC_APP_STORE_URL,
  MICROSOFT_STORE_URL,
  isRetryableUpdateDownloadError,
  normalizeActiveDownloadProgress,
  normalizeDownloadProgress,
  normalizeReleaseNotes,
  resolveStoreDestination,
  supportsAutomaticUpdate
} from './updatePolicy.ts'

test('Store update links open the native product page, including private products', () => {
  const target = new URL(MICROSOFT_STORE_URL)
  assert.equal(target.protocol, 'ms-windows-store:')
  assert.equal(target.hostname, 'pdp')
  assert.equal(target.searchParams.get('ProductId'), '9MVD547V4ZN9')
})

test('notarized GitHub macOS builds stay on manual updates while MAS builds open Mac App Store', () => {
  assert.equal(resolveStoreDestination('darwin', false, false), null)
  const mac = resolveStoreDestination('darwin', false, true)
  assert.deepEqual(mac, { kind: 'mac', url: MAC_APP_STORE_URL })
  assert.equal(new URL(MAC_APP_STORE_URL).protocol, 'macappstore:')
  assert.match(MAC_APP_STORE_URL, /\/app\/id6830715482$/u)

  assert.equal(resolveStoreDestination('win32', false), null)
  assert.equal(resolveStoreDestination('linux', false), null)
  assert.deepEqual(resolveStoreDestination('win32', true), { kind: 'microsoft', url: MICROSOFT_STORE_URL })
})

test('unsigned automatic installation is enabled only for packaged Windows builds', () => {
  assert.equal(supportsAutomaticUpdate(true, 'win32'), true)
  assert.equal(supportsAutomaticUpdate(true, 'darwin'), false)
  assert.equal(supportsAutomaticUpdate(true, 'linux'), false)
  assert.equal(supportsAutomaticUpdate(false, 'win32'), false)
  assert.equal(supportsAutomaticUpdate(false, 'darwin'), false)
  assert.equal(supportsAutomaticUpdate(true, 'win32', true), false)
})

test('release notes accept updater strings and note arrays without exposing arbitrary objects', () => {
  assert.equal(normalizeReleaseNotes('  Fixed updates.  '), 'Fixed updates.')
  assert.equal(
    normalizeReleaseNotes([{ version: '2.0.4', note: 'First fix' }, { note: 'Second fix' }]),
    'First fix\n\nSecond fix'
  )
  assert.equal(normalizeReleaseNotes({ note: 'ignored' }), undefined)
})

test('download progress is finite and clamped', () => {
  assert.equal(normalizeDownloadProgress(42.26), 42.3)
  assert.equal(normalizeDownloadProgress(-1), 0)
  assert.equal(normalizeDownloadProgress(101), 100)
  assert.equal(normalizeDownloadProgress(Number.NaN), 0)
  assert.equal(normalizeActiveDownloadProgress(42.26), 42.3)
  assert.equal(normalizeActiveDownloadProgress(100), 99.9)
  assert.equal(normalizeActiveDownloadProgress(101), 99.9)
})

test('only transient update download failures are retried', () => {
  assert.equal(isRetryableUpdateDownloadError(new Error('net::ERR_CONNECTION_CLOSED')), true)
  assert.equal(isRetryableUpdateDownloadError(new Error('read ECONNRESET')), true)
  assert.equal(isRetryableUpdateDownloadError(new Error('HTTP 503 Service Unavailable')), true)
  assert.equal(isRetryableUpdateDownloadError(new Error('sha512 checksum mismatch')), false)
  assert.equal(isRetryableUpdateDownloadError(new Error('Update is not signed')), false)
})
