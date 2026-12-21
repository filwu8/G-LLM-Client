/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * Versions for the peer packages that dsh@<DSH_VERSION> imports but does not
 * declare. Most of them are published under the same version as dsh itself,
 * but a few follow their own release train. Installing the dsh version for
 * every peer is not harmless: `npm install @deepseek-ai/cordis-plugin-group@0.2.2-rc.1`
 * fails with ETARGET because that package only ever published 1.x, which made
 * every clean `prepare-harness-runtime` run — and therefore every release
 * build — fail.
 *
 * Kept here, outside the script, so the mapping is testable without running a
 * 600 MB install.
 */
export const DEFAULT_DSH_VERSION = '0.2.2-rc.1'
export const DEFAULT_NODE_VERSION = '24.22.3'

export const HARNESS_EXTRA_PEERS = [
  '@deepseek-ai/dsh-sdk-protocol',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-invariants',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-sdk-client',
  '@deepseek-ai/dsh-scope',
  '@deepseek-ai/cordis-plugin-group',
  '@deepseek-ai/dsh-attachment',
  '@deepseek-ai/dsh-llm-deepseek',
  '@deepseek-ai/dsh-anonymous-user-id',
  '@deepseek-ai/dsh-sandbox',
  '@deepseek-ai/dsh-fs',
  '@deepseek-ai/dsh-compaction',
  '@deepseek-ai/dsh-shell',
  '@deepseek-ai/dsh-jobs',
  '@deepseek-ai/dsh-session-persistence'
] as const

/** Peers whose version track differs from dsh's own version. */
const OVERRIDES: Record<string, string> = {
  '@deepseek-ai/dsh-invariants': '0.0.1-rc.5',
  '@deepseek-ai/cordis': '4.1.0',
  '@deepseek-ai/cordis-plugin-group': '1.1.0'
}

export function peerInstallVersion(packageName: string, dshVersion: string): string {
  return OVERRIDES[packageName] ?? dshVersion
}

export function peerInstallSpecs(dshVersion: string): string[] {
  return HARNESS_EXTRA_PEERS.map((name) => `${name}@${peerInstallVersion(name, dshVersion)}`)
}

/**
 * Specifiers that must remain in resources/harness-runtime/package.json after
 * preparation. The prepare script installs exact versions, but pnpm treats the
 * directory as a workspace importer and compares this file to pnpm-lock.yaml;
 * writing exact versions there breaks `pnpm install --frozen-lockfile`.
 */
export function harnessRuntimeManifestSpecifiers(
  dshVersion = DEFAULT_DSH_VERSION,
  nodeVersion = DEFAULT_NODE_VERSION
): Record<string, string> {
  const dependencies: Record<string, string> = {
    node: `^${nodeVersion}`,
    '@deepseek-ai/dsh': `^${dshVersion}`,
    '@deepseek-ai/dsh-sdk-client': `^${dshVersion}`
  }
  for (const name of HARNESS_EXTRA_PEERS) {
    dependencies[name] = `^${peerInstallVersion(name, dshVersion)}`
  }
  return dependencies
}

/**
 * Check a prepared runtime manifest against the shared peer mapping.
 *
 * Kept as a pure function so the check can run anywhere: the prepare script
 * calls it on the freshly written manifest (release builds), while unit tests
 * exercise it with in-memory manifests without needing the ~600 MB runtime.
 * Returns human-readable mismatches; an empty array means the manifest agrees.
 */
export function manifestPeerMismatches(
  installed: Record<string, string | undefined>,
  dshVersion: string
): string[] {
  const mismatches: string[] = []
  for (const name of HARNESS_EXTRA_PEERS) {
    const expected = peerInstallVersion(name, dshVersion).replace(/^\^/, '')
    const actual = String(installed[name] ?? '').replace(/^\^/, '')
    if (actual !== expected) {
      mismatches.push(`${name}: expected ${expected}, got ${actual || '(missing)'}`)
    }
  }
  return mismatches
}
