/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'

import { unlinkLinkedFolder, unlinkWorkspaceFolderCopy } from './workspaceFolderUnlink.ts'

async function workspace(t: TestContext): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'gllm-unlink-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

test('removes only the requested folder copy and keeps the others', async (t) => {
  const root = await workspace(t)
  await mkdir(join(root, 'incoming', 'one'), { recursive: true })
  await mkdir(join(root, 'incoming', 'two'), { recursive: true })
  await writeFile(join(root, 'incoming', 'one', 'keep.txt'), 'A', 'utf8')
  await writeFile(join(root, 'incoming', 'two', 'keep.txt'), 'B', 'utf8')

  await unlinkWorkspaceFolderCopy(root, 'incoming/one')

  assert.equal(existsSync(join(root, 'incoming', 'one')), false)
  assert.equal(existsSync(join(root, 'incoming', 'two', 'keep.txt')), true)
})

test('refuses to remove the workspace root', async (t) => {
  const root = await workspace(t)
  await writeFile(join(root, 'keep.txt'), 'A', 'utf8')
  await assert.rejects(unlinkWorkspaceFolderCopy(root, '.'), /不能解除整个工作区/)
  await assert.rejects(unlinkWorkspaceFolderCopy(root, ''), /不能解除整个工作区/)
  assert.equal(existsSync(join(root, 'keep.txt')), true)
})

test('refuses a path that climbs out of the workspace', async (t) => {
  const root = await workspace(t)
  await assert.rejects(unlinkWorkspaceFolderCopy(root, '../escape'), /超出当前会话工作区/)
})

test('refuses a symbolic link so revoking cannot follow it outside', async (t) => {
  const root = await workspace(t)
  const outside = await mkdtemp(join(tmpdir(), 'gllm-unlink-outside-'))
  t.after(() => rm(outside, { recursive: true, force: true }))
  try {
    await symlink(outside, join(root, 'linked'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EPERM') {
      t.skip('creating symlinks requires elevated privileges on this machine')
      return
    }
    throw error
  }

  await assert.rejects(unlinkWorkspaceFolderCopy(root, 'linked'), /只能解除已导入的文件夹/)
  assert.equal(existsSync(outside), true)
})

test('falls back to the unique incoming copy when no mapping was recorded', async (t) => {
  const root = await workspace(t)
  await mkdir(join(root, 'incoming', 'Proj'), { recursive: true })
  await mkdir(join(root, 'incoming', 'Other'), { recursive: true })
  await writeFile(join(root, 'incoming', 'Proj', 'keep.txt'), 'A', 'utf8')

  await unlinkLinkedFolder(root, 'C:\\Data\\Proj')

  assert.equal(existsSync(join(root, 'incoming', 'Proj')), false)
  assert.equal(existsSync(join(root, 'incoming', 'Other')), true)
})

test('refuses an ambiguous fallback instead of deleting the wrong copy', async (t) => {
  const root = await workspace(t)
  await mkdir(join(root, 'incoming', 'Proj'), { recursive: true })
  await mkdir(join(root, 'incoming', 'Proj (1)'), { recursive: true })

  await assert.rejects(unlinkLinkedFolder(root, 'C:\\Data\\Proj'), /多个同名文件夹副本/)
  assert.equal(existsSync(join(root, 'incoming', 'Proj')), true)
  assert.equal(existsSync(join(root, 'incoming', 'Proj (1)')), true)
  // An explicit mapping still resolves the ambiguity safely.
  await unlinkLinkedFolder(root, 'C:\\Data\\Proj', 'incoming/Proj (1)')
  assert.equal(existsSync(join(root, 'incoming', 'Proj')), true)
  assert.equal(existsSync(join(root, 'incoming', 'Proj (1)')), false)
})

test('is registered in the test suite', async () => {
  const pkg = JSON.parse(await (await import('node:fs/promises')).readFile(join(process.cwd(), 'package.json'), 'utf8')) as { scripts: Record<string, string> }
  assert.match(pkg.scripts.test, /src\/main\/workspaceFolderUnlink\.test\.ts/)
})
