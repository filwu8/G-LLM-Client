/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { browserCdpActions, browserCdpDefinition, browserCdpKey, browserCdpUploadPath } from './browserCdpPolicy.ts'

test('browser control is a cross-platform superset, with screenshot gated by vision', () => {
  assert.ok(browserCdpActions.includes('upload'))
  assert.ok(browserCdpActions.includes('list_tabs'))
  assert.ok(browserCdpActions.includes('new_tab'))
  assert.ok(!(browserCdpActions as readonly string[]).includes('type'))
  for (const vision of [false, true]) {
    const definition = browserCdpDefinition(vision)
    assert.equal(definition.function.name, 'browser_window')
    const action = (definition.function.parameters.properties as { action: { enum: string[] } }).action
    assert.equal(action.enum.includes('screenshot'), vision)
    assert.ok(action.enum.includes('upload'))
  }
})

test('browser keys are a fixed navigation set', () => {
  assert.equal(browserCdpKey('enter'), 'ENTER')
  assert.equal(browserCdpKey('Tab'), 'TAB')
  assert.throws(() => browserCdpKey('Ctrl+L'), /supported key/)
  assert.throws(() => browserCdpKey(''), /supported key/)
  assert.throws(() => browserCdpKey(123), /supported key/)
})

test('upload accepts only a regular file strictly inside the workspace', () => {
  const root = mkdtempSync(join(tmpdir(), 'gllm-browser-upload-'))
  const escape = join(tmpdir(), `gllm-browser-escape-${Date.now()}.txt`)
  writeFileSync(escape, 'x')
  try {
    const inside = join(root, 'video.mp4')
    writeFileSync(inside, 'x')
    mkdirSync(join(root, 'sub'))
    writeFileSync(join(root, '.env'), 'KEY=1')
    // The policy returns a realpath so symlinked parents cannot escape the
    // workspace. On macOS tmpdir() is /var/folders, a symlink to /private/var,
    // so the expectation must be normalised the same way; otherwise this test
    // passes on Windows/Linux and fails only on the macOS release runner.
    assert.equal(browserCdpUploadPath(root, 'video.mp4'), realpathSync(inside))
    assert.equal(browserCdpUploadPath(root, inside), realpathSync(inside))
    assert.throws(() => browserCdpUploadPath(root, 'missing.mp4'))
    assert.throws(() => browserCdpUploadPath(root, 'sub'), /regular file/)
    assert.throws(() => browserCdpUploadPath(root, '.env'), /Protected credentials/)
    assert.throws(() => browserCdpUploadPath(root, `../${basename(escape)}`), /inside the workspace/)
    assert.throws(() => browserCdpUploadPath(root, escape), /inside the workspace/)
    assert.throws(() => browserCdpUploadPath(root, ''), /workspace file/)
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(escape, { force: true })
  }
})
