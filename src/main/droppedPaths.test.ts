/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { describeDroppedPath } from './droppedPaths.ts'

async function withTempDir(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'gllm-dropped-paths-'))
  try {
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('a dragged folder is reported as a directory so the renderer routes it to the folder importer', async () => {
  await withTempDir(async (root) => {
    const folder = join(root, 'Project Folder')
    await mkdir(folder)

    const info = await describeDroppedPath(folder)

    assert.equal(info.kind, 'directory')
    assert.equal(info.name, 'Project Folder')
    assert.equal(basename(folder), info.name)
  })
})

test('a dragged regular file is reported as a file', async () => {
  await withTempDir(async (root) => {
    const file = join(root, 'notes.txt')
    await writeFile(file, 'hello')

    const info = await describeDroppedPath(file)

    assert.equal(info.kind, 'file')
    assert.equal(info.name, 'notes.txt')
    assert.ok(info.size > 0)
  })
})

test('symlinks and missing paths are not treated as importable folders', async () => {
  await withTempDir(async (root) => {
    const target = join(root, 'target')
    await mkdir(target)
    const link = join(root, 'link')
    await symlink(target, link, 'junction')

    assert.equal((await describeDroppedPath(link)).kind, 'symlink')
    assert.equal((await describeDroppedPath(join(root, 'gone'))).kind, 'missing')
  })
})
