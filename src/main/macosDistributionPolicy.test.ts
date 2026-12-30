/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { MAC_APP_STORE_URL, resolveStoreDestination } from './updatePolicy.ts'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

async function readRepoFile(relativePath: string): Promise<string> {
  return readFile(join(repoRoot, relativePath), 'utf8')
}

test('GitHub release workflow builds, signs, notarizes and Gatekeeper-verifies macOS DMG/ZIP', async () => {
  const workflow = await readRepoFile('.github/workflows/release.yml')
  assert.match(workflow, /id:\s*macos/u)
  assert.match(workflow, /os:\s*macos-15-intel/u)
  assert.match(workflow, /package_script:\s*package:mac/u)
  assert.match(workflow, /scripts\/verify-macos-notarization\.mjs/u)
  assert.match(workflow, /secrets\.MAC_CSC_LINK/u)
  assert.match(workflow, /secrets\.APPLE_API_KEY/u)
  assert.match(workflow, /Require Apple signing and notarization credentials/u)
})

test('release asset collector accepts whitelisted macOS DMG/ZIP assets and rejects unexpected files', async () => {
  const source = await readRepoFile('scripts/collect-release-assets.mjs')
  assert.match(source, /^\s*macos:\s*\{/mu)
  assert.match(source, /latest-mac\.yml/u)
  assert.match(source, /requiredExtensions:\s*\['\.dmg',\s*'\.zip'\]/u)

  const version = String((JSON.parse(await readRepoFile('package.json')) as { version: string }).version)
  const directory = await mkdtemp(join(tmpdir(), 'gllm-macos-assets-'))
  try {
    const dist = join(directory, 'dist')
    const out = join(directory, 'out')
    await mkdir(dist, { recursive: true })
    await writeFile(join(dist, 'latest-mac.yml'), `version: ${version}\n`, 'utf8')
    await writeFile(join(dist, `G-LLM-Client-Setup-${version}-arm64.dmg`), 'notarized dmg', 'utf8')
    await writeFile(join(dist, `G-LLM-Client-Setup-${version}-x64.zip`), 'notarized zip', 'utf8')
    await writeFile(join(dist, `G-LLM-Client-Setup-${version}-x64.evil`), 'unexpected', 'utf8')

    const ok = spawnSync(process.execPath, [join(repoRoot, 'scripts/collect-release-assets.mjs'), 'macos', dist, out], {
      encoding: 'utf8',
      cwd: repoRoot
    })
    assert.equal(ok.status, 0, `${ok.stdout ?? ''}${ok.stderr ?? ''}`)
    const copied = (await import('node:fs/promises')).readdir(out)
    assert.ok(!(await copied).some((name) => name.includes('.evil')), 'unexpected file must be excluded')
    assert.ok((await copied).includes('SHA256SUMS-macos.txt'))

    const badDist = join(directory, 'bad-dist')
    await mkdir(badDist, { recursive: true })
    await writeFile(join(badDist, 'latest-mac.yml'), `version: ${version}\n`, 'utf8')
    await writeFile(join(badDist, `G-LLM-Client-Setup-${version}-x64.exe`), 'not a mac package', 'utf8')
    const bad = spawnSync(process.execPath, [join(repoRoot, 'scripts/collect-release-assets.mjs'), 'macos', badDist, join(directory, 'bad-out')], {
      encoding: 'utf8',
      cwd: repoRoot
    })
    assert.notEqual(bad.status, 0, 'missing required .dmg/.zip must fail closed')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('package.json pins Developer ID signing, hardened runtime and notarization for macOS', async () => {
  const pkg = JSON.parse(await readRepoFile('package.json')) as {
    build: { mac: Record<string, unknown> }
  }
  const mac = pkg.build.mac
  // electron-builder/@electron/osx-sign expects the qualifier without the
  // "Developer ID Application:" prefix; it adds the certificate-type prefix itself.
  assert.equal(mac.identity, 'GPROPHET LIMITED (AYSK9XHCD8)')
  assert.equal(mac.forceCodeSigning, true)
  assert.equal(mac.hardenedRuntime, true)
  assert.notEqual(mac.notarize, false, 'notarization must never be disabled')
  assert.deepEqual(mac.target, ['dmg', 'zip'])
})

test('Gatekeeper verification script fails closed without Developer ID, stapled ticket and accepted assessment', async () => {
  const script = await readRepoFile('scripts/verify-macos-notarization.mjs')
  for (const token of [
    "'codesign', ['-dv'",
    'Developer ID Application:',
    "'codesign', ['--verify', '--deep', '--strict'",
    "'xcrun', ['stapler', 'validate'",
    "'spctl', ['--assess', '--type', 'execute'",
    "'--type', 'open', '--context', 'context:primary-signature'",
    'accepted',
    'com.apple.quarantine'
  ]) {
    assert.ok(script.includes(token), `missing Gatekeeper check: ${token}`)
  }
})

test('macOS update status distinguishes notarized GitHub builds from Mac App Store builds', async () => {
  assert.equal(resolveStoreDestination('darwin', false, false), null)
  assert.deepEqual(resolveStoreDestination('darwin', false, true), { kind: 'mac', url: MAC_APP_STORE_URL })
  assert.equal(new URL(MAC_APP_STORE_URL).protocol, 'macappstore:')
  assert.equal(resolveStoreDestination('win32', false, false), null)
  assert.deepEqual(resolveStoreDestination('win32', true, false), { kind: 'microsoft', url: expectMicrosoftStoreUrl() })

  const manager = await readRepoFile('src/main/autoUpdateManager.ts')
  assert.match(manager, /resolveStoreDestination\(process\.platform,\s*process\.windowsStore === true,\s*process\.mas === true\)/u)

  const app = await readRepoFile('src/renderer/src/App.tsx')
  assert.ok(app.includes("storeKind === 'mac' ? 'about.openMacAppStore'"), 'MAS builds must still offer Mac App Store')
  assert.ok(app.includes("storeKind === 'mac' ? 'about.macStoreUpdates'"), 'MAS builds must explain Mac App Store updates')

  const zh = await readRepoFile('src/shared/locales/zh-CN.json')
  const en = await readRepoFile('src/shared/locales/en-US.json')
  for (const key of ['openMacAppStore', 'macStoreUpdates', 'macStoreManaged']) {
    assert.ok(zh.includes(`"${key}"`) && en.includes(`"${key}"`), `missing bilingual key: ${key}`)
  }
})

function expectMicrosoftStoreUrl(): string {
  return 'ms-windows-store://pdp/?ProductId=9MVD547V4ZN9'
}

test('current distribution docs describe signed and notarized macOS GitHub downloads plus Mac App Store', async () => {
  const updateDoc = await readRepoFile('docs/secure-auto-update.md')
  assert.match(updateDoc, /Developer ID Application/u)
  assert.match(updateDoc, /公证|notariz/u)
  assert.match(updateDoc, /spctl/u)
  assert.match(updateDoc, /Mac App Store/u)

  const readme = await readRepoFile('README.md')
  const readmeEn = await readRepoFile('README.en-US.md')
  assert.match(readme, /Mac App Store/u)
  assert.match(readmeEn, /Mac App Store/u)
  assert.match(readme, /GitHub Releases/u)
  assert.match(readmeEn, /GitHub Releases/u)
  assert.match(readme, /公证|notariz/u)
  assert.match(readmeEn, /notariz/u)
})
