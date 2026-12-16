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
import { HARNESS_EXTRA_PEERS, manifestPeerMismatches, peerInstallSpecs, peerInstallVersion } from './harnessRuntimePeers.ts'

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

test('the prepared runtime manifest agrees with the install specs', () => {
  const dshVersion = '0.2.2-rc.1'
  const good: Record<string, string> = {}
  for (const name of HARNESS_EXTRA_PEERS) good[name] = peerInstallVersion(name, dshVersion)
  assert.deepEqual(manifestPeerMismatches(good, dshVersion), [])

  // A manifest carrying the dsh version for the 1.x-only plugin group must
  // fail the check — this is the exact mismatch that broke clean builds.
  const bad = { ...good, '@deepseek-ai/cordis-plugin-group': dshVersion }
  const mismatches = manifestPeerMismatches(bad, dshVersion)
  assert.deepEqual(mismatches, ['@deepseek-ai/cordis-plugin-group: expected 1.1.0, got 0.2.2-rc.1'])

  // Missing peers are reported too, not silently accepted.
  const sparse = { ...good }
  delete sparse['@deepseek-ai/dsh-fs']
  assert.ok(manifestPeerMismatches(sparse, dshVersion).some((line) => line.includes('dsh-fs: expected')))
})

test('the runtime preparation script uses the shared peer mapping', async () => {
  const script = await readFile(join(repoRoot, 'scripts', 'prepare-harness-runtime.mjs'), 'utf8')
  assert.match(script, /harnessRuntimePeers\.ts/, 'script must import the shared peer mapping')
  assert.match(script, /peerInstallSpecs\(/, 'script must install peers from the shared mapping')
  assert.doesNotMatch(script, /cordis-plugin-group.*DSH_VERSION/, 'the old inline DSH_VERSION fallback must be gone')
})

test('the preparation script self-checks the generated manifest against the mapping', async () => {
  const script = await readFile(join(repoRoot, 'scripts', 'prepare-harness-runtime.mjs'), 'utf8')
  assert.match(script, /manifestPeerMismatches\(/, 'release builds must verify the written manifest')
  assert.match(script, /readFileSync\(manifestPath/, 'the check must read back the manifest it wrote')
  assert.match(script, /if \(mismatches\.length\)/, 'a mismatch must fail the prepare step')
})
