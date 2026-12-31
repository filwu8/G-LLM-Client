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

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

// Release builds run `pnpm audit --audit-level low` and fail on any advisory.
// Build-time advisories are not reachable from the shipped app, but they still
// block the release workflow, so the known-affected transitive packages must
// stay pinned to patched versions in pnpm-workspace.yaml (where pnpm 10 keeps
// overrides). Without a mechanical check a stale pin silently turns every
// future release red.
const REQUIRED_OVERRIDES: Record<string, string> = {
  tar: '8.',
  'cross-spawn': '7.1.',
  dompurify: '3.5.',
  minimatch: '11.0.',
  // 15.0.14 clears all four current @electron/asar glob advisories
  // (GHSA-c2rc-mfgr-7g6v, GHSA-hp5p-9wvv-f553, GHSA-ph72-6qx5-m2gq,
  // GHSA-w4g8-mp59-hhc3) plus the older GHSA-c6wh-w8c3-cv3g.
  glob: '15.0.',
  // GHSA-2xrw-5p2q-h55j (high): uncontrolled resource consumption on hostile
  // YAML aliases; 4.3.3 is the patched release.
  'js-yaml': '4.3.'
}

function workspaceOverrides(text: string): Record<string, string> {
  const start = text.indexOf('\noverrides:')
  assert.ok(start >= 0, 'pnpm-workspace.yaml has no overrides block')
  const result: Record<string, string> = {}
  for (const line of text.slice(start + 1).split('\n').slice(1)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    if (/^\S/.test(line)) break
    const match = line.match(/^\s+['"]?([^:'"]+)['"]?:\s*['"]?([^'"]+)['"]?\s*$/)
    if (match) result[match[1]] = match[2]
  }
  return result
}

test('workspace overrides pin every package with a known release-blocking advisory', async () => {
  const yaml = await readFile(join(repoRoot, 'pnpm-workspace.yaml'), 'utf8')
  const overrides = workspaceOverrides(yaml)
  for (const [name, minVersion] of Object.entries(REQUIRED_OVERRIDES)) {
    const pinned = overrides[name]
    assert.ok(pinned, `${name} is not pinned; its advisory blocks every release build`)
    assert.ok(pinned.startsWith(minVersion), `${name}: expected >= ${minVersion}, got ${pinned}`)
  }
})

test('the release workflow keeps auditing at every severity', async () => {
  const workflow = await readFile(join(repoRoot, '.github', 'workflows', 'release.yml'), 'utf8')
  assert.match(workflow, /pnpm audit --audit-level low/, 'release must not silently skip dependency advisories')
})

test('CI and release both install from a frozen lockfile', async () => {
  for (const name of ['ci.yml', 'release.yml']) {
    const workflow = await readFile(join(repoRoot, '.github', 'workflows', name), 'utf8')
    assert.match(workflow, /pnpm install --frozen-lockfile/, `${name} must install from the committed lockfile`)
    assert.doesNotMatch(workflow, /--no-frozen-lockfile/, `${name} must not silently resolve different versions than CI audited`)
  }
})
