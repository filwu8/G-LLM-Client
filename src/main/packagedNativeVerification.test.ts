/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { nativeRequirements, verifyNativeFiles } from '../../scripts/verify-packaged-native.mjs'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

const canonicalFiles = (root: string) => [
  { path: `${root}/node_modules/@napi-rs/canvas-darwin-x64/skia.darwin-x64.node`, fileOutput: 'Mach-O 64-bit dynamically linked shared library x86_64' },
  { path: `${root}/node_modules/@napi-rs/canvas-darwin-arm64/skia.darwin-arm64.node`, fileOutput: 'Mach-O 64-bit dynamically linked shared library arm64' }
]

test('each release platform declares the native files it must ship', () => {
  assert.deepEqual(
    nativeRequirements('windows').map(item => item.file),
    ['skia.win32-x64-msvc.node']
  )
  assert.deepEqual(
    nativeRequirements('linux').map(item => item.file),
    ['skia.linux-x64-gnu.node']
  )
  assert.deepEqual(
    nativeRequirements('macos').map(item => item.file),
    ['skia.darwin-x64.node', 'skia.darwin-arm64.node']
  )
  assert.throws(() => nativeRequirements('plan9'), /Unsupported release platform/)
})

test('a correctly packaged bundle passes on every platform', () => {
  assert.deepEqual(verifyNativeFiles('windows', [{ path: 'dist/win-unpacked/resources/app.asar.unpacked/node_modules/@napi-rs/canvas-win32-x64-msvc/skia.win32-x64-msvc.node' }]), [])
  assert.deepEqual(verifyNativeFiles('linux', [{ path: 'dist/linux-unpacked/resources/app.asar.unpacked/node_modules/@napi-rs/canvas-linux-x64-gnu/skia.linux-x64-gnu.node' }]), [])
  assert.deepEqual(verifyNativeFiles('macos', canonicalFiles('dist/mac/G-LLM Client.app/Contents/Resources/app.asar.unpacked')), [])
})

test('a renamed app bundle no longer looks like a missing native dependency', () => {
  // Newer app-builder-lib versions sanitize the product filename. The old
  // `test -f "dist/mac/G-LLM Client.app/..."` assertion would fail on a healthy
  // package with a differently named bundle; discovery must not care.
  const files = canonicalFiles('dist/mac/G-LLM-Client.app/Contents/Resources/app.asar.unpacked')
  assert.deepEqual(verifyNativeFiles('macos', files), [])
})

test('a missing architecture is reported with the missing filename', () => {
  const issues = verifyNativeFiles('macos', canonicalFiles('dist/mac/G-LLM Client.app/Contents/Resources/app.asar.unpacked').slice(0, 1))
  assert.equal(issues.length, 1)
  assert.match(issues[0], /skia\.darwin-arm64\.node not found/)
})

test('a wrong architecture is reported with the path and inspection output', () => {
  const files = canonicalFiles('dist/mac/G-LLM Client.app/Contents/Resources/app.asar.unpacked')
  files[1].fileOutput = 'Mach-O 64-bit dynamically linked shared library x86_64'
  const issues = verifyNativeFiles('macos', files)
  assert.equal(issues.length, 1)
  assert.match(issues[0], /skia\.darwin-arm64\.node/)
  assert.match(issues[0], /G-LLM Client\.app/)
  assert.match(issues[0], /x86_64/)
})

test('macOS requires both slices even when one file matches twice', () => {
  const files = canonicalFiles('dist/mac/G-LLM Client.app/Contents/Resources/app.asar.unpacked')
  files.push({ path: 'dist/mac-arm64/G-LLM Client.app/Contents/Resources/app.asar.unpacked/skia.darwin-x64.node', fileOutput: 'Mach-O 64-bit dynamically linked shared library x86_64' })
  assert.deepEqual(verifyNativeFiles('macos', files), [])
  files.pop()
  files.push({ path: 'dist/mac-arm64/G-LLM Client.app/Contents/Resources/app.asar.unpacked/skia.darwin-arm64.node', fileOutput: 'Mach-O 64-bit dynamically linked shared library arm64' })
  assert.deepEqual(verifyNativeFiles('macos', files), [])
})

test('the release workflow uses the discovery verifier and emits diagnostics', async () => {
  const workflow = await readFile(join(repoRoot, '.github/workflows/release.yml'), 'utf8')
  assert.match(workflow, /node scripts\/verify-packaged-native\.mjs --platform \$\{\{ matrix\.id \}\}/)
  assert.match(workflow, /::error::|verify-packaged-native\.mjs/)
  assert.doesNotMatch(workflow, /skia\.darwin-x64\.node/)
  assert.doesNotMatch(workflow, /skia\.darwin-arm64\.node/)
  assert.doesNotMatch(workflow, /\*\/G-LLM Client\.app\/Contents\/Resources\/app-update\.yml/)
})
