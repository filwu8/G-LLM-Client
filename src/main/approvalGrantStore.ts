/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * Durable, workspace-scoped "always allow" rules.
 *
 * Two sources feed the rule engine, and they are kept apart on purpose:
 *
 *  - **Configured rules** come from a hand-written `approval-rules.json` in the
 *    data directory. This is the only place a `deny` can be written, and a
 *    configured `deny` is final: nothing an agent talks the user into can lift
 *    it. This is what makes "allow `git status`, block `git push`" expressible.
 *  - **Grants** are written by the approval dialog's "always allow" answer.
 *    They are scoped to one workspace root and can only ever add `allow`.
 *
 * Resolution order matters and is not negotiable:
 *   1. a configured `deny` decides immediately and grants are never consulted;
 *   2. otherwise a granted `allow` decides;
 *   3. otherwise the configured verdict stands, including `undefined`, which
 *      hands the question back to the two-axis baseline.
 *
 * If grants were simply appended after the configured list, the documented
 * last-match-wins order would let a saved click override an explicit deny. It
 * cannot: `deny` is checked first, in its own pass.
 */

import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  MAX_PERMISSION_RULES,
  evaluatePermissionRules,
  normalizePermissionRules,
  type PermissionEffect,
  type PermissionMatchOptions,
  type PermissionRequest,
  type PermissionRule
} from './approvalRules.ts'

/**
 * A saved "always allow" is either workspace-wide (the legacy default) or
 * restricted to one assistant. Child-session approvals default to the narrow
 * form so a click on a sub-assistant's dialog never silently authorizes every
 * other assistant in the same workspace.
 */
import type { ApprovalGrantTarget } from '../shared/types.ts'

export type { ApprovalGrantTarget }
export type ApprovalGrantScope = 'workspace' | `assistant:${string}`

export interface GrantedPermissionRule extends PermissionRule {
  /** Omitted on workspace-wide rules, including all pre-scope grants on disk. */
  readonly scope?: ApprovalGrantScope
}

const ASSISTANT_SCOPE_PATTERN = /^assistant:[A-Za-z0-9_.-]{1,128}$/

export function normalizeApprovalGrantScope(value: unknown): ApprovalGrantScope {
  if (value === undefined || value === null || value === 'workspace') return 'workspace'
  if (typeof value === 'string' && ASSISTANT_SCOPE_PATTERN.test(value)) return value as ApprovalGrantScope
  throw new Error('Invalid approval grant scope; expected workspace or assistant:<id>')
}

export function assistantGrantScope(assistantId: string): ApprovalGrantScope {
  const clean = String(assistantId ?? '').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 128)
  return clean ? `assistant:${clean}` : 'workspace'
}

export function normalizeGrantedRules(input: unknown): GrantedPermissionRule[] {
  const rules = normalizePermissionRules(input)
  const raw = Array.isArray(input) ? input : []
  return rules.map((rule, index) => {
    const entry = raw[index] as Record<string, unknown> | undefined
    const scope = normalizeApprovalGrantScope(entry?.scope)
    return scope === 'workspace' ? { ...rule } : { ...rule, scope }
  })
}

/** Bounded so a long-lived profile cannot accumulate unbounded grants. */
const MAX_WORKSPACES = 64

export const CONFIGURED_RULES_FILE = 'approval-rules.json'
export const GRANTED_RULES_FILE = 'approval-grants.json'

const grants = new Map<string, GrantedPermissionRule[]>()

let resolveStorageDirectory: (() => string) | null = null
let loadedDirectory: string | null = null

// Raw workspace-root spelling -> canonical store key. Repeated list/remember
// calls must not pay a realpath syscall every time.
const normalizedRootCache = new Map<string, string>()

interface ConfiguredCache {
  path: string
  mtimeMs: number
  rules: PermissionRule[]
}
let configuredCache: ConfiguredCache | null = null

/** Windows paths are case-insensitive, so the scope key must be too. */
function normalizeRoot(rootPath: string): string {
  const trimmed = String(rootPath ?? '').trim().replace(/[\\/]+$/, '')
  const cached = normalizedRootCache.get(trimmed)
  if (cached !== undefined) return cached
  // realpath folds platform aliases onto one physical spelling: macOS exposes
  // /var as a symlink to /private/var and Windows runners report 8.3 short
  // names (RUNNER~1) while delegation resolves the same directory to its long
  // form. Remembering under one spelling and looking up under the other made
  // a remembered grant invisible, so both sides must canonicalize identically.
  let canonical = trimmed
  try {
    // The JS realpathSync only resolves symlinks: it walks components with
    // lstat/readlink and leaves 8.3 short names (RUNNER~1) untouched, because
    // those are filesystem-driver aliases rather than reparse points. The
    // native implementation asks GetFinalPathNameByHandle, which is the only
    // spelling both the remember path and the lookup path agree on.
    canonical = realpathSync.native(trimmed)
    if (canonical.startsWith('\\\\?\\UNC\\')) canonical = `\\\\${canonical.slice(8)}`
    else if (canonical.startsWith('\\\\?\\')) canonical = canonical.slice(4)
  } catch {
    // The workspace may not exist (yet); the trimmed spelling is the best key.
  }
  const key = process.platform === 'win32' ? canonical.toLowerCase() : canonical
  normalizedRootCache.set(trimmed, key)
  return key
}

/**
 * Point the store at a persistent directory. Call once at startup; passing null
 * keeps grants in memory only (tests, headless runs).
 */
export function configureApprovalGrantStorage(resolveDirectory: (() => string) | null): void {
  resolveStorageDirectory = resolveDirectory
  loadedDirectory = null
  configuredCache = null
  normalizedRootCache.clear()
}

function grantsFile(directory: string): string {
  return join(directory, GRANTED_RULES_FILE)
}

function loadFromDisk(): void {
  const directory = resolveStorageDirectory?.()
  if (!directory || loadedDirectory === directory) return
  loadedDirectory = directory
  const file = grantsFile(directory)
  if (!existsSync(file)) return
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { workspaces?: Record<string, unknown> }
    const workspaces = parsed?.workspaces
    if (!workspaces || typeof workspaces !== 'object') return
    for (const [root, rules] of Object.entries(workspaces)) {
      try {
        const normalized = normalizeGrantedRules(rules).slice(0, MAX_PERMISSION_RULES)
        if (normalized.length > 0) grants.set(root, normalized)
      } catch {
        // One corrupt workspace entry must not discard every other grant.
      }
    }
  } catch {
    // A corrupt or partially written file must never block approvals; the
    // configured rules still apply, which is the stricter of the two sources.
  }
}

function persistNow(): void {
  const directory = loadedDirectory ?? resolveStorageDirectory?.()
  if (!directory) return
  try {
    mkdirSync(directory, { recursive: true })
    const workspaces: Record<string, GrantedPermissionRule[]> = {}
    for (const [root, rules] of grants) {
      if (rules.length > 0) workspaces[root] = rules
    }
    const target = grantsFile(directory)
    const temporary = `${target}.tmp`
    writeFileSync(temporary, JSON.stringify({ version: 1, workspaces }), 'utf8')
    renameSync(temporary, target)
  } catch {
    // Persistence is best-effort; the in-memory grants still work this session.
  }
}

/** All grants recorded for one workspace root, in the order they were added. */
export function listApprovalGrants(rootPath: string): GrantedPermissionRule[] {
  loadFromDisk()
  const rules = grants.get(normalizeRoot(rootPath))
  return rules ? rules.map((rule) => ({ ...rule })) : []
}

/** All saved grants, grouped by workspace root, for the settings management UI. */
export function listAllApprovalGrants(): Array<{ root: string; rules: GrantedPermissionRule[] }> {
  loadFromDisk()
  return [...grants.entries()].map(([root, rules]) => ({ root, rules: rules.map((rule) => ({ ...rule })) }))
}

/** Revoke one exact saved "always allow" rule without touching any other scope. */
export function forgetApprovalGrant(
  rootPath: string,
  rule: Pick<GrantedPermissionRule, 'action' | 'resource' | 'effect'> & { scope?: ApprovalGrantScope }
): boolean {
  loadFromDisk()
  const root = normalizeRoot(rootPath)
  const existing = grants.get(root)
  if (!existing || !rule) return false
  const scope = normalizeApprovalGrantScope(rule.scope)
  const index = existing.findIndex((entry) =>
    entry.action === rule.action && entry.resource === rule.resource && entry.effect === rule.effect
    && (entry.scope ?? 'workspace') === scope)
  if (index < 0) return false
  const remaining = [...existing.slice(0, index), ...existing.slice(index + 1)]
  if (remaining.length > 0) grants.set(root, remaining)
  else grants.delete(root)
  persistNow()
  return true
}

/** Grants that apply to one assistant: workspace-wide rules plus its own scoped rules. */
export function listApplicableApprovalGrants(
  rootPath: string,
  scope: ApprovalGrantScope
): GrantedPermissionRule[] {
  const normalized = normalizeApprovalGrantScope(scope)
  return listApprovalGrants(rootPath).filter((rule) =>
    (rule.scope ?? 'workspace') === 'workspace' || (rule.scope ?? 'workspace') === normalized)
}

/**
 * Record an "always allow" answer.
 *
 * Only `allow` is accepted. A `deny` written here would be a durable, silently
 * installed block that the user never reviewed in a configuration file, so the
 * only way to add a deny is to write one down deliberately.
 */
export function rememberApprovalGrant(
  rootPath: string,
  rule: PermissionRule,
  scope: ApprovalGrantScope = 'workspace'
): void {
  const root = normalizeRoot(rootPath)
  if (!root) return
  const normalizedScope = normalizeApprovalGrantScope(scope)
  if (!rule || rule.effect !== 'allow') throw new Error('只能记住 allow 规则；拒绝请写进 approval-rules.json')
  if (!String(rule.action ?? '').trim() || !String(rule.resource ?? '').trim()) {
    throw new Error('记住授权需要 action 和 resource')
  }
  loadFromDisk()
  const existing = grants.get(root) ?? []
  const duplicate = existing.some((entry) =>
    entry.action === rule.action && entry.resource === rule.resource && entry.effect === rule.effect
    && (entry.scope ?? 'workspace') === normalizedScope)
  if (duplicate) return
  const stored: GrantedPermissionRule = normalizedScope === 'workspace'
    ? { action: rule.action, resource: rule.resource, effect: rule.effect }
    : { action: rule.action, resource: rule.resource, effect: rule.effect, scope: normalizedScope }
  const next = [...existing, stored]
  if (next.length > MAX_PERMISSION_RULES) next.splice(0, next.length - MAX_PERMISSION_RULES)
  grants.set(root, next)
  if (grants.size > MAX_WORKSPACES) {
    const oldest = grants.keys().next().value
    if (oldest !== undefined && oldest !== root) grants.delete(oldest)
  }
  // Written through immediately rather than debounced: an "always allow" is a
  // user decision, and a quit within the debounce window would silently drop
  // it, so the next session would ask the same question again. The write is a
  // few hundred bytes and happens once per click, not once per tool call.
  persistNow()
}

/** Drop grants for one workspace (or all), optionally restricted to one scope. */
export function forgetApprovalGrants(rootPath?: string, scope?: ApprovalGrantScope): void {
  loadFromDisk()
  if (scope !== undefined) {
    const normalized = normalizeApprovalGrantScope(scope)
    const roots = rootPath === undefined ? [...grants.keys()] : [normalizeRoot(rootPath)]
    for (const root of roots) {
      const remaining = (grants.get(root) ?? []).filter((rule) => (rule.scope ?? 'workspace') !== normalized)
      if (remaining.length > 0) grants.set(root, remaining)
      else grants.delete(root)
    }
  } else if (rootPath === undefined) {
    grants.clear()
  } else {
    grants.delete(normalizeRoot(rootPath))
  }
  if (resolveStorageDirectory) persistNow()
}

/**
 * Read the hand-written rule file, cached on mtime.
 *
 * A malformed file throws instead of degrading to "no rules". Dropping the list
 * would silently disable a `deny` the user wrote on purpose, and under `auto`
 * or `full` the baseline for a confined operation is "do not ask" — so a typo
 * would turn a block into an automatic approval. Loud is the only safe failure
 * mode for a security configuration.
 */
export function loadConfiguredApprovalRules(): PermissionRule[] {
  const directory = resolveStorageDirectory?.()
  if (!directory) return []
  const path = join(directory, CONFIGURED_RULES_FILE)
  try {
    const stats = statSync(path)
    if (configuredCache && configuredCache.path === path && configuredCache.mtimeMs === stats.mtimeMs) {
      return configuredCache.rules.map((rule) => ({ ...rule }))
    }
    const rules = normalizePermissionRules(JSON.parse(readFileSync(path, 'utf8')))
    configuredCache = { path, mtimeMs: stats.mtimeMs, rules }
    return rules.map((rule) => ({ ...rule }))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`${CONFIGURED_RULES_FILE} 无法读取或格式有误，已停止按未配置状态运行：${detail}`)
  }
}

/**
 * Resolve one operation against configured rules and grants.
 *
 * Returns `undefined` when neither source speaks, which is the signal that the
 * caller's two-axis baseline still owns the decision.
 */
export function evaluateApprovalRules(input: {
  root: string
  request: PermissionRequest
  configured: readonly PermissionRule[]
  /** Assistant whose click is being evaluated; omitted means workspace-wide. */
  scope?: ApprovalGrantScope
  options?: PermissionMatchOptions
}): PermissionEffect | undefined {
  const configured = evaluatePermissionRules(input.configured, input.request, input.options)
  // A configured deny is final: a saved click must never lift it.
  if (configured === 'deny') return 'deny'
  const granted = evaluatePermissionRules(
    listApplicableApprovalGrants(input.root, input.scope ?? 'workspace'),
    input.request,
    input.options
  )
  if (granted === 'allow') return 'allow'
  return configured
}
