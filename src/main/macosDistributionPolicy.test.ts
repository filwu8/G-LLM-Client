/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

async function readRepoFile(relativePath: string): Promise<string> {
  return readFile(join(repoRoot, relativePath), 'utf8')
}

test('GitHub release workflow never builds or publishes a macOS DMG/ZIP', async () => {
  const workflow = await readRepoFile('.github/workflows/release.yml')
  assert.ok(
    !/macos-latest|package:mac|latest-mac\.yml|id:\s*macos/u.test(workflow),
    'macOS is distributed exclusively through Mac App Store, not GitHub Releases'
  )
  assert.match(workflow, /id:\s*windows/u)
  assert.match(workflow, /id:\s*linux/u)
})

test('release asset collector only accepts Windows and Linux platforms', async () => {
  const source = await readRepoFile('scripts/collect-release-assets.mjs')
  assert.ok(
    !/^\s*macos:\s*\{/mu.test(source),
    'the collector must not whitelist macOS release assets'
  )
  assert.ok(
    /Mac App Store/u.test(source),
    'a macOS request must fail with an explicit Mac App Store explanation'
  )

  const emptyDirectory = await mkdtemp(join(tmpdir(), 'gllm-macos-assets-'))
  try {
    const result = spawnSync(
      process.execPath,
      [join(repoRoot, 'scripts/collect-release-assets.mjs'), 'macos', emptyDirectory, join(emptyDirectory, 'out')],
      { encoding: 'utf8' }
    )
    assert.notEqual(result.status, 0, 'collecting macOS assets must fail closed')
    assert.match(`${result.stdout ?? ''}${result.stderr ?? ''}`, /Mac App Store/u)
  } finally {
    await rm(emptyDirectory, { recursive: true, force: true })
  }
})

test('macOS update status and about dialog use Mac App Store messaging', async () => {
  const manager = await readRepoFile('src/main/autoUpdateManager.ts')
  assert.ok(
    manager.includes("'main.update.macStoreManaged'") && manager.includes('resolveStoreDestination'),
    'macOS update checks must report Mac App Store management and resolve the store URL'
  )

  const app = await readRepoFile('src/renderer/src/App.tsx')
  assert.ok(app.includes("storeKind === 'mac' ? 'about.openMacAppStore'"), 'about dialog must offer Mac App Store')
  assert.ok(app.includes("storeKind === 'mac' ? 'about.macStoreUpdates'"), 'about dialog must explain Mac App Store updates')

  const zh = await readRepoFile('src/shared/locales/zh-CN.json')
  const en = await readRepoFile('src/shared/locales/en-US.json')
  for (const key of ['openMacAppStore', 'macStoreUpdates', 'macStoreManaged']) {
    assert.ok(zh.includes(`"${key}"`) && en.includes(`"${key}"`), `missing bilingual key: ${key}`)
  }
})

test('current distribution docs direct Mac users to Mac App Store', async () => {
  const updateDoc = await readRepoFile('docs/secure-auto-update.md')
  assert.match(updateDoc, /Mac App Store/u)
  assert.doesNotMatch(updateDoc, /macOS 生成 DMG 与 ZIP/u)

  const readme = await readRepoFile('README.md')
  const readmeEn = await readRepoFile('README.en-US.md')
  assert.match(readme, /Mac App Store/u)
  assert.match(readmeEn, /Mac App Store/u)
  assert.match(readme, /apps\.apple\.com\/app\/id6830715482/u)
  assert.match(readmeEn, /apps\.apple\.com\/app\/id6830715482/u)
})
