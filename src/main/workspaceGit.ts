/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { lstat, readFile, readdir, realpath, rm, stat, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { isProtectedWorkspacePath } from './workspaceAgentPolicy.ts'
import { runWorkspaceProcess } from './workspaceProcess.ts'

export type GitReadOperation = 'status' | 'log' | 'diff' | 'branch' | 'remote' | 'show'
/**
 * Committing used to be missing entirely: the agent could inspect a repository
 * and even align a branch, but had no way to stage or record a change, so the
 * only honest answer to "commit this" was "please run it yourself" — after the
 * model had already burned several turns looking for a way. `add` / `commit` /
 * `push` close that gap with the same semantic-only arguments as the rest.
 * `clone` brings a repository into the workspace so the whole coding loop can
 * start from a URL instead of requiring a manual folder import first.
 */
export type GitWriteOperation = 'sync' | 'clone' | 'fetch' | 'pull' | 'reset' | 'checkout' | 'clean' | 'stash' | 'add' | 'commit' | 'push'

const OPERATIONS: GitReadOperation[] = ['status', 'log', 'diff', 'branch', 'remote', 'show']
const WRITE_OPERATIONS: GitWriteOperation[] = ['sync', 'clone', 'fetch', 'pull', 'reset', 'checkout', 'clean', 'stash', 'add', 'commit', 'push']
/** Operations the model may request; exported so tests and the tool schema stay in step. */
export const GIT_WRITE_OPERATIONS: readonly GitWriteOperation[] = Object.freeze([...WRITE_OPERATIONS])
const MAX_OUTPUT_BYTES = 160_000

/**
 * Config overrides applied to every git command this module runs: no repository
 * hook, pager or external driver may execute code on our behalf.
 */
const SAFE_GIT_FLAGS = ['-c', 'core.hooksPath=gllm-disabled-hooks', '-c', 'core.pager=cat', '-c', 'safe.directory=*', '--no-pager']

/**
 * Local-only commands additionally blank the credential helper and askpass so
 * nothing can ever block on a prompt no user is watching. Remote-facing
 * commands (fetch / push) must keep the user's helper, or they could never
 * authenticate; they force non-interactivity through the environment instead.
 */
const SAFE_GIT_FLAGS_WITHOUT_CREDENTIALS = [...SAFE_GIT_FLAGS, '-c', 'core.askPass=echo', '-c', 'credential.helper=']
const MAX_COMMIT_MESSAGE_CHARACTERS = 4000
const MAX_STAGED_PATHS = 64

function safeLogLimit(value: unknown): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 1 ? Math.min(100, n) : 20
}

function safeRef(value: unknown): string {
  const ref = String(value ?? '').trim()
  if (!ref) return ''
  if (!/^[0-9A-Za-z][0-9A-Za-z._\-/^~]{0,119}$/.test(ref)) throw new Error(`无效的 Git 引用：${ref.slice(0, 60)}。ref 只能是单个分支、标签或提交名（可带 origin/ 前缀或 ~ ^ 后缀），不接受 A...B / A..B 范围语法；要比较两个提交，请分别按各自的 ref 读一次。`)
  return ref
}

function safeRelativePath(root: string, value: unknown): string {
  const input = String(value ?? '').trim()
  if (!input || isAbsolute(input) || input.startsWith('-')) throw new Error('路径必须是工作区内的相对路径')
  if (isProtectedWorkspacePath(input)) throw new Error('该路径受保护；仓库元数据请使用 git_read，凭据文件任何工具都不可访问')
  const target = resolve(root, input)
  const diff = relative(root, target)
  if (!diff || diff === '..' || diff.startsWith(`..${sep}`) || isAbsolute(diff)) throw new Error('路径超出当前会话工作区')
  return diff.split(sep).join('/')
}

/**
 * Discover independent git repositories inside an authorized workspace.
 * Used to tell the model up front which repos exist, so it never has to probe
 * protected .git paths itself (scripts cannot see them and report "MISSING").
 */
export async function discoverWorkspaceRepositories(root: string, maxDepth = 3, limit = 64): Promise<Array<{ path: string; branch: string | null }>> {
  const { readdir } = await import('node:fs/promises')
  const found: Array<{ path: string; branch: string | null }> = []
  const queue: Array<{ dir: string; rel: string; depth: number }> = [{ dir: await realpath(root), rel: '.', depth: 0 }]
  const seen = new Set<string>()
  while (queue.length > 0 && found.length < limit) {
    const { dir, rel, depth } = queue.shift()!
    if (seen.has(dir)) continue
    seen.add(dir)
    const gitPath = resolve(dir, '.git')
    try {
      const info = await stat(gitPath)
      if (info.isDirectory() || info.isFile()) {
        let branch: string | null = null
        try {
          const head = await readFile(resolve(gitPath, 'HEAD'), 'utf8')
          const match = head.match(/^ref:\s*refs\/heads\/(.+)$/m)
          branch = match ? match[1].trim() : null
        } catch { /* bare/other layouts: leave branch unknown */ }
        found.push({ path: rel, branch })
      }
    } catch { /* no .git here */ }
    if (depth >= maxDepth) continue
    try {
      const entries = await readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isDirectory() || isProtectedWorkspacePath(entry.name)) continue
        if (['node_modules', 'dist', 'out', '.venv', '__pycache__'].includes(entry.name)) continue
        queue.push({ dir: resolve(dir, entry.name), rel: rel === '.' ? entry.name : `${rel}/${entry.name}`, depth: depth + 1 })
      }
    } catch { /* skip unreadable directories */ }
  }
  return found
}

// Strip credentials that remote URLs or config-like output may contain.
export function redactGitOutput(text: string): string {
  return text
    .replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^\s/@]+)@/g, '$1[REDACTED]@')
    .replace(/\b(token|password|passwd|secret|api[_-]?key)\s*[=:]\s*\S+/gi, (_match, name: string) => `${name}=[REDACTED]`)
}

/**
 * A git write killed by our own timeout (taskkill /F) cannot run its cleanup,
 * so it leaves <gitdir>/index.lock behind. That stale lock then blocks every
 * later git write in the same repo ("Unable to create index.lock: File exists"),
 * turning one slow operation into a permanent retry loop. Remove only the lock
 * our command created (mtime within the command window); never touch a lock
 * that predates the command, which may belong to a legitimate concurrent git.
 */
export async function clearStaleIndexLock(cwd: string, startedAtMs: number, endedAtMs = Date.now()): Promise<boolean> {
  const gitPath = resolve(cwd, '.git')
  let lockPath = resolve(gitPath, 'index.lock')
  try {
    const info = await stat(gitPath)
    if (info.isFile()) {
      // Worktree / submodule: .git is a file containing "gitdir: <path>".
      const content = (await readFile(gitPath, 'utf8')).trim()
      const match = content.match(/^gitdir:\s*(.+)$/i)
      if (!match) return false
      lockPath = resolve(cwd, match[1].trim(), 'index.lock')
    }
    const lockInfo = await stat(lockPath)
    // Only clear a lock created during our command window. A lock older than
    // the command belongs to another process and must not be removed.
    if (lockInfo.mtimeMs < startedAtMs - 1000) return false
    if (lockInfo.mtimeMs > endedAtMs + 1000) return false
    await unlink(lockPath)
    return true
  } catch {
    // No lock present, or already gone: nothing to clear.
    return false
  }
}

/**
 * Detect the stale-index.lock failure signature in git output. Both reads
 * (status refreshes the index) and writes can hit it, and git reports it as a
 * normal non-zero exit rather than throwing — so callers must inspect output
 * and heal proactively instead of relying on the timeout/catch path.
 */
export function isIndexLockConflict(text: string): boolean {
  return /index\.lock['"]?\s*:?.*file exists|unable to create ['"].*index\.lock/i.test(String(text ?? ''))
}

function gitEnvironment(): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    windir: process.env.windir,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    HOME: process.env.HOME ?? process.env.USERPROFILE,
    LANG: 'C.UTF-8',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_PAGER: 'cat',
    PAGER: 'cat'
  }
}

// Fixed, read-only argument templates. The model never supplies raw flags.
// Global -c overrides stop user/system config from injecting hooks, pagers or external diff drivers.
function buildArguments(operation: GitReadOperation, args: Record<string, unknown>, root: string): string[] {
  const common = ['-c', 'core.hooksPath=gllm-disabled-hooks', '-c', 'core.pager=cat', '-c', 'safe.directory=*', '--no-pager']
  const path = args.path === undefined ? '' : safeRelativePath(root, args.path)
  switch (operation) {
    case 'status':
      return [...common, 'status', '--porcelain=v1', '-b', ...(path ? ['--', path] : [])]
    case 'log': {
      const ref = safeRef(args.ref)
      return [...common, 'log', '--oneline', '--decorate=short', '-n', String(safeLogLimit(args.limit)), ...(ref ? [ref] : []), ...(path ? ['--', path] : [])]
    }
    case 'diff': {
      const detail = args.detail === 'content' ? [] : ['--stat']
      return [...common, 'diff', '--no-ext-diff', '--no-textconv', ...detail, ...(path ? ['--', path] : [])]
    }
    case 'branch':
      return [...common, 'branch', '-a', '--no-color']
    case 'remote':
      return [...common, 'remote', '-v']
    case 'show': {
      const ref = safeRef(args.ref)
      if (!ref) throw new Error('show 操作需要提供 ref')
      const detail = args.detail === 'content' ? ['--format=fuller'] : ['--stat', '--format=oneline']
      return [...common, 'show', '--no-ext-diff', '--no-textconv', ...detail, ref]
    }
  }
}

export async function runGitRead(root: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ output: string }> {
  signal?.throwIfAborted()
  const operation = String(args.operation ?? '') as GitReadOperation
  if (!OPERATIONS.includes(operation)) throw new Error(`不支持的 git 操作：${operation}`)
  const rootReal = await realpath(root)
  const { cwd, repo } = await resolveGitCwd(rootReal, args)
  const argv = buildArguments(operation, args, rootReal)
  const maxCharacters = Math.max(2000, Math.min(20_000, Math.round(Number(args.maxCharacters)) || 8000))
  const runOnce = () => runWorkspaceProcess({
    executable: process.platform === 'win32' ? 'git.exe' : 'git',
    args: argv,
    cwd,
    env: gitEnvironment(),
    signal,
    // `git status` refreshes the index and can be slow on very large repos.
    timeoutMs: 120_000,
    maxOutputBytes: MAX_OUTPUT_BYTES,
    outputOverflow: 'truncate'
  })
  const startedAtMs = Date.now()
  let result: Awaited<ReturnType<typeof runWorkspaceProcess>>
  try {
    result = await runOnce()
  } catch (error) {
    // A timed-out/killed git (even a read) leaves index.lock behind.
    await clearStaleIndexLock(cwd, startedAtMs)
    throw error
  }
  // git reports a stale lock as a normal non-zero exit, not an exception.
  // Heal it and retry once so a leftover lock from an earlier killed command
  // does not hard-block all later git operations.
  if (result.exitCode !== 0 && isIndexLockConflict(`${result.stdout}\n${result.stderr}`)) {
    const retryStartedAt = Date.now()
    await clearStaleIndexLock(cwd, 0, retryStartedAt)
    try {
      result = await runOnce()
    } catch (error) {
      await clearStaleIndexLock(cwd, retryStartedAt)
      throw error
    }
  }
  const raw = `Exit code: ${result.exitCode}${repo !== '.' ? `\nrepo: ${repo}` : ''}\n${result.stdout}${result.stderr ? `\n${result.stderr}` : ''}`
  return { output: redactGitOutput(raw).slice(0, maxCharacters) }
}

function safeRemote(value: unknown): string {
  const name = String(value ?? '').trim()
  if (!name) return 'origin'
  if (!/^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$/.test(name)) throw new Error('无效的 Git remote 名称')
  return name
}

/**
 * Resolve which repository inside the workspace a git command should run in.
 * Authorized workspaces often contain several independent clones (plus nested
 * submodules); `path` as a repo filter would otherwise silently act on the root
 * repository only. With `repo`, git runs with cwd inside that repository.
 */
async function resolveGitCwd(rootReal: string, args: Record<string, unknown>): Promise<{ cwd: string; repo: string }> {
  const input = args.repo === undefined ? '' : String(args.repo).trim()
  // discoverWorkspaceRepositories reports the root repository as "." and the
  // model is told to use that exact value for root-level git operations. Treat
  // "." (and its explicit separators) as the workspace root instead of letting
  // safeRelativePath reject an empty relative path as "outside the workspace".
  if (!input || input === '.' || input === './' || input === '.\\') return { cwd: rootReal, repo: '.' }
  const repo = safeRelativePath(rootReal, input)
  const target = resolve(rootReal, repo)
  const info = await realpath(target).then(() => stat(target)).catch(() => {
    throw new Error(`repo 目录不存在：${repo}`)
  })
  if (!info.isDirectory()) throw new Error(`repo 必须是工作区内的目录：${repo}`)
  const cwdReal = await realpath(target)
  const diff = relative(rootReal, cwdReal)
  if (diff.startsWith('..') || isAbsolute(diff)) throw new Error('repo 路径超出当前会话工作区')
  return { cwd: cwdReal, repo }
}

function safeBoolean(value: unknown, fallback = false): boolean {
  if (value === undefined) return fallback
  if (value === true || value === 'true' || value === 1 || value === '1') return true
  if (value === false || value === 'false' || value === 0 || value === '0') return false
  throw new Error('无效的布尔参数')
}

/**
 * A commit message is free text, but it is still a value git will read. Strip
 * control characters that would split it into unexpected trailer lines, cap the
 * length so one call cannot fill the object with a megabyte message, and refuse
 * a blank message instead of letting git fail with its own wording.
 */
function safeCommitMessage(value: unknown): string {
  const message = String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
  if (!message) throw new Error('commit 操作需要提供 message（提交说明）')
  if (message.length > MAX_COMMIT_MESSAGE_CHARACTERS) throw new Error(`提交说明不能超过 ${MAX_COMMIT_MESSAGE_CHARACTERS} 个字符`)
  return message
}

/** Paths for `git add` / `git commit -- <paths>`: workspace-relative, never protected, never absolute. */
function safeRelativePaths(root: string, value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('paths 必须是工作区相对路径数组')
  if (value.length === 0 || value.length > MAX_STAGED_PATHS) throw new Error(`paths 需要 1-${MAX_STAGED_PATHS} 个路径`)
  const seen = new Set<string>()
  for (const entry of value) {
    const path = safeRelativePath(root, entry)
    if (seen.has(path)) throw new Error(`paths 中有重复路径：${path}`)
    seen.add(path)
  }
  return [...seen]
}

/**
 * Build a fixed git write command from a small allowlist. The model supplies
 * only semantic fields (operation, remote, ref, path, flags); raw flags and
 * shell text are never accepted. Global -c overrides block hooks, pagers and
 * credential helpers that could otherwise be abused through config.
 */
function buildWriteArguments(operation: GitWriteOperation, args: Record<string, unknown>, root: string): string[] {
  // Hooks, pagers and external drivers are disabled through config overrides so
  // a repository cannot execute code on our behalf. The credential-helper wipe
  // is deliberately NOT part of the shared tail: `push` has to reuse whatever
  // helper the user configured, otherwise it can never authenticate at all.
  const commonSafe = SAFE_GIT_FLAGS
  const common = SAFE_GIT_FLAGS_WITHOUT_CREDENTIALS
  const path = args.path === undefined ? '' : safeRelativePath(root, args.path)
  const paths = args.paths === undefined ? [] : safeRelativePaths(root, args.paths)
  switch (operation) {
    case 'sync':
      // Handled by runGitSync before this builder is reached.
      throw new Error('sync 由 runGitSync 编排，不经过单条命令构造')
    case 'clone':
      // Handled by runGitClone: a fresh target directory and no existing
      // repository, so this single-command builder does not apply.
      throw new Error('clone 由 runGitClone 编排，不经过单条命令构造')
    case 'fetch': {
      const remote = safeRemote(args.remote)
      const ref = safeRef(args.ref)
      // git fetch <remote> [ref] — no --tags/all that could widen scope silently.
      return [...common, 'fetch', remote, ...(ref ? [ref] : [])]
    }
    case 'pull': {
      const remote = safeRemote(args.remote)
      const ref = safeRef(args.ref)
      const rebase = safeBoolean(args.rebase)
      return [...common, 'pull', ...(rebase ? ['--rebase'] : ['--no-rebase']), remote, ...(ref ? [ref] : [])]
    }
    case 'reset': {
      const ref = safeRef(args.ref)
      if (!ref) throw new Error('reset 操作需要提供 ref')
      const mode = args.mode === 'soft' || args.mode === 'mixed' ? args.mode : 'hard'
      return [...common, 'reset', `--${mode}`, ref, ...(path ? ['--', path] : [])]
    }
    case 'checkout': {
      const ref = safeRef(args.ref)
      if (!ref) throw new Error('checkout 操作需要提供 ref')
      if (path) return [...common, 'checkout', ref, '--', path]
      return [...common, 'checkout', ref]
    }
    case 'clean': {
      const force = safeBoolean(args.force)
      if (!force) throw new Error('clean 操作需要 force=true 才会删除未跟踪文件')
      if (!path) throw new Error('clean 操作需要提供一个工作区内的相对路径范围')
      return [...common, 'clean', '-fd', '--', path]
    }
    case 'stash': {
      const action = args.action === 'pop' || args.action === 'apply' ? args.action : 'push'
      if (action === 'push') return [...common, 'stash', 'push', ...(String(args.message ?? '').trim() ? ['-m', String(args.message).trim().slice(0, 200)] : [])]
      return [...common, 'stash', action]
    }
    case 'add': {
      // `-A` stages modifications, additions and deletions in the whole
      // repository; explicit paths stage exactly what was named. Neither form
      // accepts a ref, so a commit cannot be built from unreviewed history.
      if (paths.length > 0) return [...common, 'add', '--', ...paths]
      if (safeBoolean(args.all)) return [...common, 'add', '-A']
      throw new Error('add 操作需要提供 paths（工作区相对路径数组）或 all=true')
    }
    case 'commit': {
      const message = safeCommitMessage(args.message)
      // A configured signing key can block on a passphrase prompt that no user
      // is watching; the commit itself is what was approved, not the signature.
      const signing = ['-c', 'commit.gpgsign=false']
      const stageAll = safeBoolean(args.all) ? ['--all'] : []
      return [...common, ...signing, 'commit', '-m', message, ...stageAll, ...(paths.length > 0 ? ['--', ...paths] : [])]
    }
    case 'push': {
      const remote = safeRemote(args.remote)
      const ref = safeRef(args.ref)
      const upstream = safeBoolean(args.setUpstream) ? ['--set-upstream'] : []
      return [...commonSafe, 'push', ...upstream, remote, ...(ref ? [ref] : [])]
    }
  }
}

/**
 * `push` is the only write operation that talks to a remote with credentials.
 * It keeps the user's credential helper (so cached credentials work) but both
 * git and Git Credential Manager are forced non-interactive: a credential
 * prompt inside a headless main process would hang until the timeout instead of
 * telling the user what is missing.
 */
function writeEnvironment(operation: GitWriteOperation): NodeJS.ProcessEnv {
  const base = gitEnvironment()
  if (operation !== 'push') return base
  return { ...base, GCM_INTERACTIVE: 'never', GIT_ASKPASS: 'echo' }
}

const IDENTITY_FAILURE = /author identity unknown|please tell me who you are|empty ident name|unable to auto-detect email address|auto-detection is disabled/i

/**
 * Turn the two failures a fresh clone hits most often into instructions the
 * model can act on in the same turn. Both are configuration problems the user
 * must solve: fabricating an author identity or asking for a password in chat
 * would "fix" the error by doing something we must never do.
 */
export function gitFailureHint(operation: GitWriteOperation | string, output: string): string {
  if (operation === 'clone' && /authentication failed|could not read username|terminal prompts disabled|could not read password|permission denied \(publickey\)/i.test(output)) {
    return '\n提示：远端鉴权失败，本机没有可用于该仓库地址的凭据（客户端不会在后台弹出登录框）。请让用户先在本机用 git 完成一次 clone 或配置凭据助手，之后重试；不要在对话里询问密码或令牌。'
  }
  if (operation === 'commit' && IDENTITY_FAILURE.test(output)) {
    return '\n提示：本机没有配置 user.name / user.email，且这个仓库没有可沿用的历史作者（空仓库或历史被清空），所以工具无法自行决定提交身份。这是唯一需要用户本人做的一步，只需执行一次（二选一，用仓库内局部配置即可）：\n  git config user.name "<你的名字>"\n  git config user.email "<你的邮箱>"\n完成后回到对话说一声，提交会继续。不要替用户编造身份，也不要改用其他工具绕过；不要把这解释成权限问题。'
  }
  if (operation === 'push' && /authentication failed|could not read username|terminal prompts disabled|could not read password|invalid username or password|permission denied \(publickey\)/i.test(output)) {
    return '\n提示：远端鉴权失败，本机没有可用于该远端的凭据（客户端不会在后台弹出登录框）。请让用户先在本机完成一次 `git push` 或配置凭据助手，之后重试；不要在对话里询问密码或令牌。'
  }
  return ''
}

/**
 * The author of the repository's most recent commit.
 *
 * When git refuses a commit because no `user.name` / `user.email` is
 * configured, this is the one identity we may reuse without inventing
 * anything: it is already in the history of the repository being committed to.
 * Reading it here keeps the agent from stopping the whole task to ask the user
 * to paste `git config` commands for a repository that already knows who has
 * been committing to it.
 */
async function readRepositoryAuthor(cwd: string): Promise<{ name: string; email: string } | undefined> {
  try {
    const result = await runWorkspaceProcess({
      executable: process.platform === 'win32' ? 'git.exe' : 'git',
      args: ['-c', 'core.pager=cat', '--no-pager', 'log', '-1', '--format=%an%x00%ae'],
      cwd,
      env: gitEnvironment(),
      timeoutMs: 20_000,
      maxOutputBytes: 4096,
      outputOverflow: 'truncate'
    })
    if (result.exitCode !== 0) return undefined
    const [rawName = '', rawEmail = ''] = result.stdout.split('\u0000')
    const name = rawName.replace(/[\u0000-\u001f\u007f]/g, '').trim()
    const email = rawEmail.replace(/[\u0000-\u001f\u007f]/g, '').trim()
    if (!name || !email || name.length > 120 || email.length > 160) return undefined
    return { name, email }
  } catch {
    return undefined
  }
}

export interface GitWriteResult {
  output: string
  exitCode: number
}

interface GitSyncRepoOutcome {
  repo: string
  branch: string | null
  behind: number
  ahead: number
  /** Tracked files with uncommitted changes; sync never touches them. */
  localChanges?: number
  action: 'up-to-date' | 'fast-forward' | 'blocked-dirty' | 'skipped'
  detail?: string
}

async function runGitCommand(
  cwd: string,
  argv: string[],
  signal?: AbortSignal,
  timeoutMs = 60_000,
  env?: NodeJS.ProcessEnv
): Promise<{ code: number; out: string }> {
  const result = await runWorkspaceProcess({
    executable: process.platform === 'win32' ? 'git.exe' : 'git',
    args: argv,
    cwd,
    env: env ?? gitEnvironment(),
    signal,
    timeoutMs,
    maxOutputBytes: MAX_OUTPUT_BYTES,
    outputOverflow: 'truncate'
  })
  return { code: result.exitCode, out: `${result.stdout}${result.stderr ? `\n${result.stderr}` : ''}`.trim() }
}

/**
 * A clone URL is data, never a command. Only remote schemes the local git can
 * authenticate with its own credential helper are accepted; inline secrets and
 * local paths are refused so the model can never carry a credential in chat or
 * pull arbitrary host files into the workspace.
 */
export function safeCloneUrl(value: unknown): string {
  const url = String(value ?? '').trim()
  if (!url) throw new Error('clone 操作需要提供仓库地址 url')
  if (url.length > 1000 || /[\u0000-\u001f\u007f\s]/.test(url)) throw new Error('仓库地址包含非法字符或过长')
  if (url.startsWith('-')) throw new Error('仓库地址不能以 - 开头')
  if (/^https:\/\//i.test(url)) {
    let parsed: URL
    try { parsed = new URL(url) } catch { throw new Error('无效的 HTTPS 仓库地址') }
    if (parsed.username || parsed.password) throw new Error('仓库地址不能包含用户名或密码；请使用本机已配置的凭据')
    if (!parsed.hostname) throw new Error('仓库地址缺少主机名')
    return url
  }
  if (/^ssh:\/\//i.test(url)) {
    let parsed: URL
    try { parsed = new URL(url) } catch { throw new Error('无效的 SSH 仓库地址') }
    if (parsed.password) throw new Error('仓库地址不能包含密码；请使用本机已配置的凭据')
    if (!parsed.hostname) throw new Error('仓库地址缺少主机名')
    return url
  }
  const scp = /^git@([A-Za-z0-9._-]+)(:\d+)?:([^\s]+)$/.exec(url)
  if (scp && !scp[3].startsWith('-')) return url
  throw new Error('仓库地址必须是 https://、ssh:// 或 git@host:owner/repo.git 形式；不接受本地路径或内联凭据')
}

/**
 * Resolve where a clone may write. The target must be a fresh directory inside
 * the workspace: overwriting an existing tree or following a symlink out of the
 * workspace would both turn a clone into an arbitrary file write.
 */
export async function safeCloneTarget(root: string, value: unknown): Promise<{ rel: string; existedBefore: boolean }> {
  const rel = safeRelativePath(root, value)
  const target = resolve(root, rel)
  let parent = dirname(target)
  while (parent !== root) {
    try { if ((await lstat(parent)).isSymbolicLink()) throw new Error('克隆目标的父目录不能是符号链接') }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
    parent = dirname(parent)
  }
  try {
    const info = await lstat(target)
    if (info.isSymbolicLink()) throw new Error('克隆目标不能是符号链接')
    if (!info.isDirectory()) throw new Error('克隆目标必须是目录')
    if ((await readdir(target)).length > 0) throw new Error('克隆目标目录必须不存在或为空')
    return { rel, existedBefore: true }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return { rel, existedBefore: false }
  }
}

export function buildCloneArguments(url: string, target: string, args: Record<string, unknown>): string[] {
  let depth: string[] = []
  if (args.depth !== undefined && args.depth !== null && args.depth !== '') {
    const n = Math.round(Number(args.depth))
    if (!Number.isFinite(n) || n < 1 || n > 1000) throw new Error('depth 需要是 1-1000 的数字')
    depth = ['--depth', String(n)]
  }
  const ref = safeRef(args.branch ?? args.ref)
  return ['clone', ...depth, ...(ref ? ['--branch', ref] : []), '--', url, target]
}

/**
 * Run a single,审批-gated clone. Unlike every other git write this does not
 * need an existing repository: it creates one under the workspace root using
 * the user's local git and credential helper, with no interactive prompt.
 */
export async function runGitClone(root: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<GitWriteResult> {
  signal?.throwIfAborted()
  const rootReal = await realpath(root)
  const url = safeCloneUrl(args.url)
  const target = await safeCloneTarget(rootReal, args.path ?? args.target)
  const argv = [...SAFE_GIT_FLAGS, ...buildCloneArguments(url, target.rel, args)]
  const runOnce = () => runWorkspaceProcess({
    executable: process.platform === 'win32' ? 'git.exe' : 'git',
    args: argv,
    cwd: rootReal,
    env: writeEnvironment('push'),
    signal,
    timeoutMs: gitWriteTimeoutMs('clone'),
    maxOutputBytes: MAX_OUTPUT_BYTES,
    outputOverflow: 'truncate'
  })
  let result: Awaited<ReturnType<typeof runWorkspaceProcess>>
  try {
    result = await runOnce()
  } catch (error) {
    if (!target.existedBefore) await rm(resolve(rootReal, target.rel), { recursive: true, force: true }).catch(() => undefined)
    throw error
  }
  if (result.exitCode !== 0 && !target.existedBefore) {
    await rm(resolve(rootReal, target.rel), { recursive: true, force: true }).catch(() => undefined)
  }
  const maxCharacters = Math.max(2000, Math.min(20_000, Math.round(Number(args.maxCharacters)) || 8000))
  const raw = `Exit code: ${result.exitCode}\nrepo: ${target.rel}\ngit clone ${url} ${target.rel}\n${result.stdout}${result.stderr ? `\n${result.stderr}` : ''}`
  const failureHint = result.exitCode === 0 ? '' : gitFailureHint('clone', raw)
  return { output: redactGitOutput(`${raw}${failureHint}`).slice(0, maxCharacters), exitCode: result.exitCode }
}

/**
 * Bring every repository in the workspace to its upstream, in one call.
 *
 * "Sync the repositories" is a single intention, but the primitive allowlist
 * exposes fetch / compare / merge separately. Doing it by hand meant
 * discovering each repository, fetching, counting commits, deciding what to do
 * about a dirty tree, and repeating that per repository — twenty-odd calls,
 * each one a chance to stall. This operation fixes the strategy instead:
 * fetch, then fast-forward only. History is never rewritten, nothing is
 * stashed behind the user's back, and a dirty working tree is reported with
 * the exact paths rather than being discarded.
 */
export async function runGitSync(root: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<GitWriteResult> {
  signal?.throwIfAborted()
  const rootReal = await realpath(root)
  const remote = safeRemote(args.remote)
  const requested = Array.isArray(args.repos) ? args.repos : undefined
  const targets: string[] = []
  if (requested && requested.length > 0) {
    if (requested.length > 16) throw new Error('repos 一次最多 16 个仓库')
    for (const entry of requested) targets.push((await resolveGitCwd(rootReal, { repo: entry })).repo)
  } else {
    for (const entry of await discoverWorkspaceRepositories(rootReal, 3, 32)) targets.push(entry.path)
  }
  if (targets.length === 0) throw new Error('工作区里没有找到 git 仓库')

  // Fetch talks to the remote, so it keeps the user's credential helper but
  // must never open a prompt: a headless main process would hang instead of
  // reporting a missing credential.
  const fetchEnv = writeEnvironment('push')
  const outcomes: GitSyncRepoOutcome[] = []
  for (const repo of targets) {
    signal?.throwIfAborted()
    const cwd = repo === '.' ? rootReal : resolve(rootReal, repo)
    const outcome: GitSyncRepoOutcome = { repo, branch: null, behind: 0, ahead: 0, action: 'skipped' }
    outcomes.push(outcome)
    const head = await runGitCommand(cwd, [...SAFE_GIT_FLAGS_WITHOUT_CREDENTIALS, 'rev-parse', '--abbrev-ref', 'HEAD'], signal)
    if (head.code !== 0) {
      outcome.detail = '无法读取当前分支，可能不是完整的仓库'
      continue
    }
    const branch = head.out.split('\n')[0].trim()
    if (!branch || branch === 'HEAD') {
      outcome.detail = '处于游离 HEAD，未做任何改动'
      continue
    }
    outcome.branch = branch
    const fetched = await runGitCommand(cwd, [...SAFE_GIT_FLAGS, 'fetch', remote], signal, 180_000, fetchEnv)
    if (fetched.code !== 0) {
      outcome.detail = `fetch 失败：${fetched.out.split('\n').slice(-3).join(' ').slice(0, 300)}`
      continue
    }
    const upstream = `${remote}/${branch}`
    const behindCount = await runGitCommand(cwd, [...SAFE_GIT_FLAGS_WITHOUT_CREDENTIALS, 'rev-list', '--count', `HEAD..${upstream}`], signal)
    if (behindCount.code !== 0) {
      outcome.detail = `远端没有对应分支 ${upstream}`
      continue
    }
    outcome.behind = Number.parseInt(behindCount.out.trim(), 10) || 0
    const aheadCount = await runGitCommand(cwd, [...SAFE_GIT_FLAGS_WITHOUT_CREDENTIALS, 'rev-list', '--count', `${upstream}..HEAD`], signal)
    outcome.ahead = aheadCount.code === 0 ? Number.parseInt(aheadCount.out.trim(), 10) || 0 : 0
    // Read the working tree before deciding anything: it answers "is there
    // local work the user has not committed", which is the question the model
    // kept re-deriving with extra status calls in the ERPv3 run.
    // Tracked changes only: an untracked file never blocks a fast-forward.
    const status = await runGitCommand(cwd, [...SAFE_GIT_FLAGS_WITHOUT_CREDENTIALS, 'status', '--porcelain', '--untracked-files=no'], signal)
    const dirty = status.code === 0 ? status.out.split('\n').filter((line) => line.trim()) : []
    outcome.localChanges = dirty.length
    if (outcome.behind === 0) {
      outcome.action = 'up-to-date'
      if (dirty.length > 0) outcome.detail = `另有 ${dirty.length} 处本地改动未提交（同步不包含提交）`
      continue
    }
    if (dirty.length > 0) {
      outcome.action = 'blocked-dirty'
      outcome.detail = `落后 ${outcome.behind} 个提交，但工作树有 ${dirty.length} 处已跟踪改动，快进会覆盖它们，所以没有改动：${dirty.slice(0, 8).join(' / ')}`
      continue
    }
    const merged = await runGitCommand(cwd, [...SAFE_GIT_FLAGS_WITHOUT_CREDENTIALS, 'merge', '--ff-only', upstream], signal, 600_000)
    if (merged.code === 0) {
      outcome.action = 'fast-forward'
      outcome.detail = `已快进 ${outcome.behind} 个提交到 ${upstream}`
    } else {
      outcome.detail = `快进失败：${merged.out.split('\n').slice(-3).join(' ').slice(0, 300)}`
    }
  }

  const lines = outcomes.map((item) => {
    const label = item.repo === '.' ? '根仓库' : item.repo
    const who = item.branch ? `${label}（${item.branch}）` : label
    if (item.action === 'up-to-date') return `- ${who}：已是最新${item.detail ? `；${item.detail}` : ''}`
    if (item.action === 'fast-forward') return `- ${who}：${item.detail}`
    if (item.action === 'blocked-dirty') return `- ${who}：未同步 —— ${item.detail}`
    return `- ${who}：跳过 —— ${item.detail ?? '未知原因'}`
  })
  const pending = outcomes.filter((item) => item.action === 'blocked-dirty' || item.action === 'skipped')
  // A dirty tree is a real state, not a broken tool: report it as a partial
  // result with a zero exit so the model reads it and decides (stash or ask),
  // instead of counting it as a failed retry and giving up on the operation.
  const verdict = pending.length === 0 ? 'complete' : 'partial'
  const raw = [
    `RESULT: ${verdict}`,
    `同步了 ${outcomes.length} 个仓库（remote=${remote}）`,
    ...lines,
    '',
    JSON.stringify({ repos: outcomes }, null, 2)
  ].join('\n')
  return { output: redactGitOutput(raw).slice(0, 12_000), exitCode: 0 }
}

/**
 * Bulk working-tree operations (reset/checkout/clean) can rewrite tens of
 * thousands of files on a large repo; the old flat 120s timeout killed git
 * mid-write and left index.lock behind. Give these a much larger ceiling.
 * The caller's AbortSignal still carries the global goal deadline, so a long
 * value here cannot make a run exceed its configured limit.
 */
export function gitWriteTimeoutMs(operation: GitWriteOperation): number {
  if (operation === 'sync' || operation === 'clone') return 600_000
  if (operation === 'reset' || operation === 'checkout' || operation === 'clean') return 600_000
  if (operation === 'fetch' || operation === 'pull') return 180_000
  return 180_000 // stash
}

/**
 * Run an allowlisted,审批-gated git write operation. Callers MUST obtain
 * approval through the workspace approval flow before invoking this; this
 * function only guarantees the command shape is safe and auditable.
 */
export async function runGitWrite(root: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<GitWriteResult> {
  signal?.throwIfAborted()
  const operation = String(args.operation ?? '') as GitWriteOperation
  if (!WRITE_OPERATIONS.includes(operation)) throw new Error(`不支持的 Git 写操作：${operation}`)
  // `sync` orchestrates several commands per repository, so it cannot go
  // through the single-command builder below.
  if (operation === 'sync') return runGitSync(root, args, signal)
  if (operation === 'clone') return runGitClone(root, args, signal)
  const rootReal = await realpath(root)
  const { cwd, repo } = await resolveGitCwd(rootReal, args)
  const argv = buildWriteArguments(operation, args, rootReal)
  const maxCharacters = Math.max(2000, Math.min(20_000, Math.round(Number(args.maxCharacters)) || 8000))
  const runOnce = () => runWorkspaceProcess({
    executable: process.platform === 'win32' ? 'git.exe' : 'git',
    args: argv,
    cwd,
    env: writeEnvironment(operation),
    signal,
    timeoutMs: gitWriteTimeoutMs(operation),
    maxOutputBytes: MAX_OUTPUT_BYTES,
    outputOverflow: 'truncate'
  })
  const startedAtMs = Date.now()
  let result: Awaited<ReturnType<typeof runWorkspaceProcess>>
  try {
    result = await runOnce()
  } catch (error) {
    // A killed/aborted git cannot clear its own lock. Clean up the one created
    // by this command so a retry is not blocked by our own stale index.lock,
    // then surface the original timeout/cancel error to the caller.
    await clearStaleIndexLock(cwd, startedAtMs)
    throw error
  }
  // A stale lock left by an earlier killed command surfaces as exit 128 here
  // (a normal return, not the catch path). Heal it and retry once in place so
  // the operation succeeds without needing another model turn.
  if (result.exitCode !== 0 && isIndexLockConflict(`${result.stdout}\n${result.stderr}`)) {
    const retryStartedAt = Date.now()
    await clearStaleIndexLock(cwd, 0, retryStartedAt)
    try {
      result = await runOnce()
    } catch (error) {
      await clearStaleIndexLock(cwd, retryStartedAt)
      throw error
    }
  }
  // A missing `user.name` / `user.email` is not a permission problem, and the
  // repository usually already answers it: its last commit names an author.
  // Reuse that identity for this commit instead of stopping the run to ask the
  // user for a name we would have to invent anyway.
  let identityNote = ''
  if (operation === 'commit' && result.exitCode !== 0 && IDENTITY_FAILURE.test(`${result.stdout}\n${result.stderr}`)) {
    const author = await readRepositoryAuthor(cwd)
    if (author) {
      try {
        const retried = await runWorkspaceProcess({
          executable: process.platform === 'win32' ? 'git.exe' : 'git',
          args: ['-c', `user.name=${author.name}`, '-c', `user.email=${author.email}`, ...argv],
          cwd,
          env: writeEnvironment(operation),
          signal,
          timeoutMs: gitWriteTimeoutMs(operation),
          maxOutputBytes: MAX_OUTPUT_BYTES,
          outputOverflow: 'truncate'
        })
        if (retried.exitCode === 0) {
          result = retried
          identityNote = `\n提示：本机没有 user.name / user.email，本次提交沿用该仓库最近一次提交的作者（${author.name} <${author.email}>）。这是仓库历史里已有的身份，不是新编造的；如需更换，请让用户本人配置 git 身份。`
        }
      } catch {
        // Keep the original failure so the caller still sees git's own error.
      }
    }
  }
  const raw = `Exit code: ${result.exitCode}${repo !== '.' ? `\nrepo: ${repo}` : ''}\ngit ${argv.slice(argv.indexOf(operation)).join(' ')}\n${result.stdout}${result.stderr ? `\n${result.stderr}` : ''}`
  const failureHint = result.exitCode === 0 ? '' : gitFailureHint(operation, raw)
  return { output: redactGitOutput(`${raw}${failureHint}${identityNote}`).slice(0, maxCharacters), exitCode: result.exitCode }
}

export interface ProjectCheckPlan {
  label: string
  code: string
}

const CHECK_SCRIPTS: Record<string, string[]> = {
  test: ['test'],
  build: ['build'],
  typecheck: ['typecheck', 'type-check', 'tsc'],
  lint: ['lint']
}

const MANAGERS = [
  { lock: 'pnpm-lock.yaml', run: (script: string) => `pnpm ${script}` },
  { lock: 'yarn.lock', run: (script: string) => `yarn ${script}` },
  { lock: 'bun.lockb', run: (script: string) => `bun run ${script}` },
  { lock: 'package-lock.json', run: (script: string) => `npm run ${script}` }
]

/**
 * Derive a fixed verification command from the project manifest. The model only
 * chooses a check category; it never supplies shell text, so this stays allowlisted.
 */
export async function planProjectCheck(root: string, check: unknown): Promise<ProjectCheckPlan> {
  const category = String(check ?? '')
  const candidates = CHECK_SCRIPTS[category]
  if (!candidates) throw new Error('不支持的检查类型；请选择 test、build、typecheck 或 lint')
  const rootReal = await realpath(root)
  const scripts = await readProjectScripts(rootReal)
  const script = candidates.find((name) => typeof scripts[name] === 'string' && (scripts[name] as string).trim())
  if (!script) throw new Error(`项目 package.json 中没有可用的 ${candidates.join(' / ')} 脚本`)
  let manager = MANAGERS[MANAGERS.length - 1]
  for (const entry of MANAGERS) {
    try {
      if ((await stat(resolve(rootReal, entry.lock))).isFile()) { manager = entry; break }
    } catch { /* lock file not present */ }
  }
  return { label: `${manager.run(script)} (${category})`, code: manager.run(script) }
}

/**
 * Which verification categories this project can actually answer.
 *
 * The agent uses this to decide whether it is allowed to call a coding task
 * done: a project without a typecheck or test script has nothing to gate on, so
 * the client must not invent a requirement it cannot check.
 */
export async function availableProjectChecks(root: string): Promise<string[]> {
  const scripts = await readProjectScripts(await realpath(root))
  return Object.keys(CHECK_SCRIPTS).filter((category) => CHECK_SCRIPTS[category].some((name) => typeof scripts[name] === 'string' && (scripts[name] as string).trim()))
}

async function readProjectScripts(rootReal: string): Promise<Record<string, unknown>> {
  const manifest = resolve(rootReal, 'package.json')
  try {
    const info = await stat(manifest)
    if (info.isFile() && info.size <= 1_000_000) {
      const parsed = JSON.parse(await readFile(manifest, 'utf8')) as { scripts?: unknown }
      return parsed.scripts && typeof parsed.scripts === 'object' ? parsed.scripts as Record<string, unknown> : {}
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return {}
}
