/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { browserCdpActions, browserCdpDefinition, browserCdpKey, browserCdpKeyEvent, browserCdpUploadPath } from './browserCdpPolicy.ts'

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

test('browser keys support navigation keys and safe Ctrl/Alt/Shift chords', () => {
  assert.equal(browserCdpKey('enter'), 'ENTER')
  assert.equal(browserCdpKey('Tab'), 'TAB')
  assert.equal(browserCdpKey(' ctrl+l '), 'CTRL+L')
  assert.equal(browserCdpKey('Shift+Enter'), 'SHIFT+ENTER')
  assert.deepEqual(browserCdpKeyEvent('Ctrl+A'), {
    key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65, modifiers: 2
  })
  assert.deepEqual(browserCdpKeyEvent('Shift+Enter'), {
    key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, modifiers: 8
  })
  assert.deepEqual(browserCdpKeyEvent('F5'), {
    key: 'F5', code: 'F5', windowsVirtualKeyCode: 0x75, nativeVirtualKeyCode: 0x75, modifiers: 0
  })
  assert.throws(() => browserCdpKey('A'), /supported key/)
  assert.throws(() => browserCdpKey('Meta+A'), /Ctrl, Alt or Shift/)
  assert.throws(() => browserCdpKey('Ctrl+Ctrl'), /supported key/)
  assert.throws(() => browserCdpKey('Ctrl+'), /supported key/)
  assert.throws(() => browserCdpKey(''), /supported key/)
  assert.throws(() => browserCdpKey(123), /supported key/)
})

test('browser control exposes hover, double_click and manual handoff guidance', () => {
  assert.ok(browserCdpActions.includes('hover'))
  assert.ok(browserCdpActions.includes('double_click'))
  const definition = browserCdpDefinition(true)
  assert.match(definition.function.description, /hover moves the pointer/)
  assert.match(definition.function.description, /double_click activates with two clicks/)
  assert.match(definition.function.description, /Ctrl\/Alt\/Shift chord/)
  assert.match(definition.function.description, /without calling ask_user/)
  const agent = readFileSync(new URL('./workspaceAgent.ts', import.meta.url), 'utf8')
  assert.match(agent, /do not call ask_user, do not repeat snapshot checks/)
})

test('non-vision models are told not to attempt screenshots or coordinate clicks', () => {
  const definition = browserCdpDefinition(false)
  const props = definition.function.parameters.properties as Record<string, { enum?: string[] }>
  assert.equal(props.action.enum?.includes('screenshot'), false)
  assert.equal('x' in props, false)
  assert.equal('y' in props, false)
  assert.match(definition.function.description, /Screenshots and x\/y coordinate input are unavailable/)
  assert.match(definition.function.description, /control ref from its snapshot/)
  assert.doesNotMatch(definition.function.description, /or integer x\/y image pixels after a screenshot/)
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
