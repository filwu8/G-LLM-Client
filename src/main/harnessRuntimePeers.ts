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
