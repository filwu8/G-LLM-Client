/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * Windows Codex-grade sandbox backend built on a write-restricted token.
 *
 * The previous backend used a "bare" AppContainer token
 * (PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES). That needs the OS to start a
 * capability-tagged child; some Windows builds refuse to (the process dies in
 * its first milliseconds with no output), so the backend read as broken even
 * though the launcher was present. Codex reached the same conclusion and moved
 * off AppContainer to a restricted-token/ACL design.
 *
 * This module drives the same runner the DeepSeek harness already ships:
 * `dsh-sandbox-windows-acl/lib/runner.js`. It derives a write-restricted token
 * whose capability SIDs are granted only on the workspace snapshot and a private
 * temp dir, so writes outside them are refused by the OS while reads keep the
 * caller's normal environment access. Every setup failure is fail-closed: the
 * runner prints a fixed signature and exits 127 before the child is spawned.
 *
 * Scope is deliberately honest: this is WRITE isolation only. The token does
 * not restrict reads or network. The Windows `sandboxNetwork` switch therefore
 * cannot be enforced by this backend and is reported as such rather than
 * pretending to confine traffic.
 */
import { access, constants } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ACL_RUNNER_FAILURE_SIGNATURE = 'windows-acl-run'
export const ACL_RUNNER_FAILURE_EXIT = 127
export const ACL_MODE = 'workspace-write' as const

/** The runner lives inside the prepared harness runtime (an extraResource). */
export const ACL_RUNNER_RELATIVE = join('node_modules', '@deepseek-ai', 'dsh-sandbox-windows-acl', 'lib', 'runner.js')

/**
 * Build the stable runner argv contract. Kept pure so a unit test can pin the
 * exact shape without spawning a process: any drift in flag names or ordering
 * silently turns the sandbox off, which is exactly the kind of regression that
 * must fail a test on every platform.
 */
export function aclRunnerArgs(
  workspace: string,
  temp: string,
  mode: 'read-only' | 'workspace-write',
  executable: string,
  args: string[],
): string[] {
  return ['--workspace', workspace, '--temp', temp, '--mode', mode, '--', executable, ...args]
}

/**
 * Extract the fail-closed detail from runner stderr. The runner never spawns the
 * wrapped command when it emits this signature; treating such output as a normal
 * child result would report a sandbox fault as a user command failure.
 */
export function parseAclRunnerFailure(stderr: string): string | undefined {
  for (const line of stderr.split(/\r?\n/)) {
    if (line.startsWith(`${ACL_RUNNER_FAILURE_SIGNATURE}:`)) {
      return line.slice(ACL_RUNNER_FAILURE_SIGNATURE.length + 1).trim()
    }
  }
  return undefined
}

/** A runner launch failed when it printed the signature or used the reserved exit code. */
export function aclRunnerFailed(result: { stderr: string; exitCode: number }): boolean {
  return parseAclRunnerFailure(result.stderr) !== undefined || result.exitCode === ACL_RUNNER_FAILURE_EXIT
}

function resourcesDir(): string {
  const packaged = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  return packaged && !process.defaultApp
    ? resolve(packaged, 'resources')
    : fileURLToPath(new URL('../../resources/', import.meta.url))
}

/** Candidate runtime directories, most specific first. Mirrors workspaceHarness. */
export function aclRuntimeCandidates(): string[] {
  const candidates: string[] = []
  if (process.env.DSH_GLLM_RUNTIME) candidates.push(process.env.DSH_GLLM_RUNTIME)
  candidates.push(join(resourcesDir(), 'harness-runtime'))
  return candidates
}

/** Absolute path to the shipped ACL runner, or undefined when not prepared. */
export function aclRunnerPath(): string | undefined {
  for (const dir of aclRuntimeCandidates()) {
    const candidate = join(dir, ACL_RUNNER_RELATIVE)
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

/**
 * Find a Node executable able to run the runner. Prefers the runtime's own Node
 * (present in packaged builds); falls back to a Node on PATH for dev and CI,
 * where the ~600 MB runtime tree may exist without its binary. koffi is N-API,
 * so a different Node major can still load the native addon.
 */
export function aclNodeExecutable(pathEnv: string | undefined = process.env.PATH): string | undefined {
  const name = process.platform === 'win32' ? 'node.exe' : 'node'
  for (const dir of aclRuntimeCandidates()) {
    const candidate = join(dir, 'node_modules', 'node', 'bin', name)
    if (existsSync(candidate)) return candidate
  }
  for (const dir of (pathEnv ?? '').split(delimiter)) {
    if (!dir) continue
    const candidate = resolve(dir, name)
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

export interface AclLauncher {
  runner: string
  node: string
}

/** Resolve both prerequisites or throw a readable, fail-closed error. */
export async function requireAclLauncher(): Promise<AclLauncher> {
  const runner = aclRunnerPath()
  if (!runner) {
    throw new Error('Windows Codex-grade sandbox is unavailable: the ACL runner was not found in the harness runtime. Run scripts/prepare-harness-runtime.mjs. No host fallback was attempted.')
  }
  const node = aclNodeExecutable()
  if (!node) {
    throw new Error('Windows Codex-grade sandbox is unavailable: no Node executable can run the ACL runner. No host fallback was attempted.')
  }
  await access(node, constants.X_OK)
  return { runner, node }
}

/** The argv handed to the Node process that executes the runner. */
export function aclLaunchArgs(launcher: AclLauncher, args: string[]): string[] {
  return [launcher.runner, ...args]
}

/** Guard against an accidental absolute cwd escaping the snapshot. */
export function aclInsideWorkspace(workspace: string, cwd: string): boolean {
  const rel = resolve(workspace).replace(/[\\/]+$/, '')
  const target = resolve(cwd)
  return target === rel || target.startsWith(rel + (process.platform === 'win32' ? '\\' : '/'))
}
