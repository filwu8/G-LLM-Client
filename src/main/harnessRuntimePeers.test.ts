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
import { HARNESS_EXTRA_PEERS, peerInstallSpecs, peerInstallVersion } from './harnessRuntimePeers.ts'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

test('peers on their own release train never get the dsh version', () => {
  const dsh = '0.2.2-rc.1'
  assert.equal(peerInstallVersion('@deepseek-ai/dsh-fs', dsh), dsh)
  assert.equal(peerInstallVersion('@deepseek-ai/dsh-invariants', dsh), '0.0.1-rc.5')
  assert.equal(peerInstallVersion('@deepseek-ai/cordis', dsh), '4.1.0')
  assert.equal(peerInstallVersion('@deepseek-ai/cordis-plugin-group', dsh), '1.1.0')
})

test('no install spec pins a non-existent plugin-group version', () => {
  const specs = peerInstallSpecs('0.2.2-rc.1')
  const pluginSpec = specs.find((spec) => spec.startsWith('@deepseek-ai/cordis-plugin-group@'))
  assert.equal(pluginSpec, '@deepseek-ai/cordis-plugin-group@1.1.0')
  assert.ok(
    !specs.some((spec) => spec.startsWith('@deepseek-ai/cordis-plugin-group@0.2.')),
    'cordis-plugin-group only publishes 1.x; pinning a dsh version makes clean builds fail with ETARGET'
  )
})

test('the prepared runtime manifest agrees with the install specs', async () => {
  const manifestPath = join(repoRoot, 'resources', 'harness-runtime', 'package.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { dependencies: Record<string, string> }
  const dshVersion = String(manifest.dependencies['@deepseek-ai/dsh']).replace(/^\^/, '')
  const installed = manifest.dependencies
  for (const name of HARNESS_EXTRA_PEERS) {
    const expected = peerInstallVersion(name, dshVersion).replace(/^\^/, '')
    const actual = String(installed[name] ?? '').replace(/^\^/, '')
    assert.equal(actual, expected, `${name}: runtime manifest and installer disagree`)
  }
})

test('the runtime preparation script uses the shared peer mapping', async () => {
  const script = await readFile(join(repoRoot, 'scripts', 'prepare-harness-runtime.mjs'), 'utf8')
  assert.match(script, /harnessRuntimePeers\.ts/, 'script must import the shared peer mapping')
  assert.match(script, /peerInstallSpecs\(/, 'script must install peers from the shared mapping')
  assert.doesNotMatch(script, /cordis-plugin-group.*DSH_VERSION/, 'the old inline DSH_VERSION fallback must be gone')
})
