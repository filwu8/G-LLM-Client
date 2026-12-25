/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { clearCrashedSessionFlag, SUPPRESS_CRASH_RESTORE_ARGS } from './browserCrashRestore.ts'

test('clears the Chrome crash marker while preserving other profile preferences', () => {
  const root = mkdtempSync(join(tmpdir(), 'gllm-crash-restore-'))
  try {
    const defaults = join(root, 'Default')
    mkdirSync(defaults, { recursive: true })
    const prefs = join(defaults, 'Preferences')
    const original = {
      session: { exit_type: 'Crashed', restore_on_startup: 5, startup_urls: ['https://example.com'] },
      profile: { exited_cleanly: false, name: 'Agent' },
      browser: { show_home_button: false }
    }
    writeFileSync(prefs, JSON.stringify(original))

    clearCrashedSessionFlag(root)
    const next = JSON.parse(readFileSync(prefs, 'utf8'))
    assert.equal(next.session.exit_type, 'Normal')
    assert.equal(next.profile.exited_cleanly, true)
    assert.deepEqual(next.session.startup_urls, ['https://example.com'])
    assert.equal(next.session.restore_on_startup, 5)
    assert.equal(next.profile.name, 'Agent')
    assert.equal(next.browser.show_home_button, false)

    const serialized = readFileSync(prefs, 'utf8')
    clearCrashedSessionFlag(root)
    assert.equal(readFileSync(prefs, 'utf8'), serialized, 'clean profiles must not be rewritten')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('tolerates missing or corrupted Chrome preferences', () => {
  const root = mkdtempSync(join(tmpdir(), 'gllm-crash-restore-'))
  try {
    clearCrashedSessionFlag(root)
    mkdirSync(join(root, 'Default'))
    writeFileSync(join(root, 'Default', 'Preferences'), '{not valid json')
    assert.doesNotThrow(() => clearCrashedSessionFlag(root))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('both managed browser launches suppress the crash-restore bubble', () => {
  assert.ok(SUPPRESS_CRASH_RESTORE_ARGS.includes('--disable-session-crashed-bubble'))
  assert.ok(SUPPRESS_CRASH_RESTORE_ARGS.includes('--hide-crash-restore-bubble'))
  const cdp = readFileSync(new URL('./browserCdp.ts', import.meta.url), 'utf8')
  assert.match(cdp, /import \{ clearCrashedSessionFlag, SUPPRESS_CRASH_RESTORE_ARGS \}/)
  assert.equal(cdp.split('...SUPPRESS_CRASH_RESTORE_ARGS,').length - 1, 2, 'dedicated and user browser launches')
  assert.equal(cdp.split('clearCrashedSessionFlag(profileDir)').length - 1, 2, 'normalize preferences before each launch')
  const start = cdp.slice(cdp.indexOf('private async start('), cdp.indexOf('private async version('))
  const user = cdp.slice(cdp.indexOf('export function launchUserBrowser'), cdp.indexOf('export function openChromeRemoteDebugging'))
  for (const section of [start, user]) {
    assert.match(section, /clearCrashedSessionFlag\(profileDir\)/)
    assert.match(section, /\.\.\.SUPPRESS_CRASH_RESTORE_ARGS,/)
    assert.ok(section.indexOf('clearCrashedSessionFlag(profileDir)') < section.indexOf('spawn(executable,'))
  }
})
