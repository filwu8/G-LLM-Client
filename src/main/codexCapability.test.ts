/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, resolve } from 'node:path'
import {
  GIT_WRITE_OPERATIONS,
  buildCloneArguments,
  runGitClone,
  safeCloneTarget,
  safeCloneUrl
} from './workspaceGit.ts'
import { nativeCommandPath } from './workspaceNative.ts'

const source = await readFile(new URL('./workspaceGit.ts', import.meta.url), 'utf8')
const agentSource = await readFile(new URL('./workspaceAgent.ts', import.meta.url), 'utf8')
const nativeSource = await readFile(new URL('./workspaceNative.ts', import.meta.url), 'utf8')

test('clone is an allowlisted git write operation wired through the model schema', () => {
  assert.equal(GIT_WRITE_OPERATIONS.includes('clone'), true)
  // The schema enum and prose must list clone, or the model never calls it.
  assert.match(agentSource, /'clone', 'fetch'/)
  assert.match(agentSource, /operation=clone/)
})

test('clone URL accepts only remote forms and never inline credentials', () => {
  assert.equal(safeCloneUrl('https://github.com/owner/repo.git'), 'https://github.com/owner/repo.git')
  assert.equal(safeCloneUrl('git@github.com:owner/repo.git'), 'git@github.com:owner/repo.git')
  assert.equal(safeCloneUrl('ssh://git@github.com/owner/repo.git'), 'ssh://git@github.com/owner/repo.git')
  for (const bad of [
    '',
    '/local/path',
    'file:///etc/passwd',
    '../escape',
    'https://user:token@github.com/a/b.git',
    'ssh://git:secret@github.com/a/b.git',
    '--upload-pack=calc',
    'https://github.com/a/b.git\nrm -rf /'
  ]) {
    assert.throws(() => safeCloneUrl(bad), `must reject ${JSON.stringify(bad)}`)
  }
})

test('clone arguments are fixed: no arbitrary flags, optional depth and branch', () => {
  assert.deepEqual(buildCloneArguments('https://h/a.git', 'repo', {}), ['clone', '--', 'https://h/a.git', 'repo'])
  assert.deepEqual(buildCloneArguments('https://h/a.git', 'repos/x', { depth: 1, branch: 'main' }), ['clone', '--depth', '1', '--branch', 'main', '--', 'https://h/a.git', 'repos/x'])
  assert.throws(() => buildCloneArguments('https://h/a.git', 'repo', { depth: 0 }), /1-1000/)
  assert.throws(() => buildCloneArguments('https://h/a.git', 'repo', { depth: 1001 }), /1-1000/)
  assert.throws(() => buildCloneArguments('https://h/a.git', 'repo', { branch: '--upload-pack=x' }), /无效的 Git 引用/)
  // The store is disabled so a repository cannot run code during clone.
  assert.match(source, /core\.hooksPath=gllm-disabled-hooks/)
})

test('clone target must be a fresh directory inside the workspace', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'gllm-clone-target-test-'))
  try {
    assert.equal((await safeCloneTarget(root, 'new-repo')).existedBefore, false)
    await assert.rejects(safeCloneTarget(root, '../outside'), /超出/)
    await assert.rejects(safeCloneTarget(root, '/absolute'), /相对路径/)
    await assert.rejects(safeCloneTarget(root, '.git'), /受保护/)
    await assert.rejects(safeCloneTarget(root, '.'), /相对路径|超出/)
    await writeFile(resolve(root, 'a-file'), 'x', 'utf8')
    await assert.rejects(safeCloneTarget(root, 'a-file'), /必须是目录/)
    const { mkdir } = await import('node:fs/promises')
    await mkdir(resolve(root, 'nonempty'))
    await writeFile(resolve(root, 'nonempty', 'keep.txt'), 'x', 'utf8')
    await assert.rejects(safeCloneTarget(root, 'nonempty'), /必须不存在或为空/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('runGitClone refuses local paths before spawning git', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'gllm-clone-refuse-test-'))
  try {
    // A local path is deliberately rejected: clone must be a remote operation so
    // the model cannot pull arbitrary host files into the workspace.
    await assert.rejects(runGitClone(root, { url: root, path: 'cloned' }), /必须是/)
    await assert.rejects(runGitClone(root, { url: 'https://user:token@host/a.git', path: 'cloned' }), /用户名或密码/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('the constructed clone arguments produce a usable repository with real git', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'gllm-clone-args-test-'))
  const sourceRepo = resolve(root, 'source')
  try {
    execFileSync('git', ['init', '-q', sourceRepo], { stdio: 'pipe' })
    execFileSync('git', ['config', 'user.email', 't@example.com'], { cwd: sourceRepo, stdio: 'pipe' })
    execFileSync('git', ['config', 'user.name', 'T'], { cwd: sourceRepo, stdio: 'pipe' })
    await writeFile(resolve(sourceRepo, 'hello.txt'), 'clone works\n', 'utf8')
    execFileSync('git', ['add', 'hello.txt'], { cwd: sourceRepo, stdio: 'pipe' })
    execFileSync('git', ['-c', 'commit.gpgsign=false', 'commit', '-qm', 'init'], { cwd: sourceRepo, stdio: 'pipe' })

    // Same argument shape runGitClone passes to the local git.exe/git binary.
    const argv = buildCloneArguments(sourceRepo, 'cloned', {})
    execFileSync('git', argv, { cwd: root, stdio: 'pipe' })
    assert.match((await readFile(resolve(root, 'cloned', 'hello.txt'), 'utf8')), /clone works/)
    execFileSync('git', ['status', '--porcelain'], { cwd: resolve(root, 'cloned'), stdio: 'pipe' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('host execution keeps the local PATH while sandbox keeps a minimal one', () => {
  const hostPath = ['/custom/bin', process.execPath].join(delimiter)
  assert.equal(nativeCommandPath('host', undefined, hostPath), hostPath)
  const sandboxPath = nativeCommandPath('sandbox', undefined, hostPath)
  assert.notEqual(sandboxPath, hostPath)
  assert.doesNotMatch(nativeSource, /PATH: process\.env\.PATH/)
  // The host PATH is used only for the explicitly selected host mode.
  assert.match(nativeSource, /nativeCommandPath\(command\.executionMode/)
})
