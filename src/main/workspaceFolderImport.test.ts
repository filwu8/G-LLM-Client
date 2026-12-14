/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { FOLDER_IMPORT_MAX_FILES, importWorkspaceFolder } from './workspaceFolderImport.ts'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

test('imports a whole folder tree into incoming and leaves the original untouched', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-import-'))
  try {
    const root = join(fixture, 'workspace')
    const source = join(fixture, '合同资料')
    await mkdir(root)
    await mkdir(join(source, '子目录'), { recursive: true })
    await writeFile(join(source, '合同.txt'), 'original contract')
    await writeFile(join(source, '子目录', '附件.md'), 'attachment')
    await writeFile(join(source, '.env'), 'SECRET=1')

    const result = await importWorkspaceFolder(root, source)

    assert.equal(result.relativePath, 'incoming/合同资料')
    assert.equal(result.fileCount, 2)
    assert.equal(result.skippedCount, 1)
    assert.equal(await readFile(join(root, result.relativePath, '合同.txt'), 'utf8'), 'original contract')
    assert.equal(await readFile(join(root, result.relativePath, '子目录', '附件.md'), 'utf8'), 'attachment')
    assert.equal(existsSync(join(root, result.relativePath, '.env')), false)
    assert.equal(await readFile(join(source, '合同.txt'), 'utf8'), 'original contract')
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('a second import of the same folder gets a distinct destination', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-import-'))
  try {
    const root = join(fixture, 'workspace')
    const source = join(fixture, '资料')
    await mkdir(root)
    await mkdir(source)
    await writeFile(join(source, 'a.txt'), 'a')
    const first = await importWorkspaceFolder(root, source)
    const second = await importWorkspaceFolder(root, source)
    assert.equal(first.relativePath, 'incoming/资料')
    assert.equal(second.relativePath, 'incoming/资料 (1)')
    assert.equal((await readdir(join(root, 'incoming'))).length, 2)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('a folder already inside the workspace is referenced instead of duplicated', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-import-'))
  try {
    const root = join(fixture, 'workspace')
    await mkdir(join(root, '已有资料'), { recursive: true })
    await writeFile(join(root, '已有资料', 'a.txt'), 'a')
    const result = await importWorkspaceFolder(root, join(root, '已有资料'))
    assert.equal(result.relativePath, '已有资料')
    assert.equal(result.fileCount, 0)
    assert.equal(existsSync(join(root, 'incoming')), false)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('symlinks are skipped rather than followed', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-import-'))
  try {
    const root = join(fixture, 'workspace')
    const source = join(fixture, '资料')
    const outside = join(fixture, 'outside')
    await mkdir(root)
    await mkdir(source)
    await mkdir(outside)
    await writeFile(join(outside, 'secret.txt'), 'secret')
    await writeFile(join(source, 'normal.txt'), 'normal')
    try {
      await symlink(outside, join(source, 'link'))
    } catch {
      return // Windows may require developer mode for symlink creation.
    }
    const result = await importWorkspaceFolder(root, source)
    assert.equal(result.fileCount, 1)
    assert.equal(result.skippedCount, 1)
    assert.equal(existsSync(join(root, result.relativePath, 'link')), false)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('a file cannot be passed as a folder', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-import-'))
  try {
    const root = join(fixture, 'workspace')
    await mkdir(root)
    const file = join(fixture, 'a.txt')
    await writeFile(file, 'a')
    await assert.rejects(importWorkspaceFolder(root, file), /regular folder/)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('the file limit rolls back a partial import', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-import-'))
  try {
    const root = join(fixture, 'workspace')
    const source = join(fixture, 'many')
    await mkdir(root)
    await mkdir(source)
    for (let index = 0; index < FOLDER_IMPORT_MAX_FILES + 1; index++) {
      await writeFile(join(source, `${index}.txt`), 'x')
    }
    await assert.rejects(importWorkspaceFolder(root, source), /file limit/)
    assert.deepEqual(await readdir(join(root, 'incoming')), [])
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('the workspace panel and space center are wired to folder import and space deletion', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const panel = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceFilesPanel.tsx'), 'utf8')
  const preload = await readFile(join(repoRoot, 'src/preload/index.ts'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')

  assert.match(panel, /workspaceFiles\.addFolder/, 'panel entry must say Add folder')
  assert.match(app, /onPickFolder=\{\(\) => void pickWorkspaceFolder\(\)\}/, 'panel pick must import a folder')
  assert.match(app, /window\.gllm\.chooseImportFolder\(\)/)
  assert.match(app, /window\.gllm\.importWorkspaceFolder\(workspace\.rootPath, source\)/)
  assert.match(preload, /importWorkspaceFolder:/)
  assert.match(zh, /"addFolder": "添加文件夹"/)
  assert.match(en, /"addFolder": "Add folder"/)

  assert.match(app, /onDelete=\{deleteSpace\}/)
  assert.match(app, /window\.gllm\.deleteProject\(spaceId\)/)
  assert.match(app, /spaces\.deleteWarning/)
  assert.match(zh, /"spaceDeleted"/)
  assert.match(en, /"spaceDeleted"/)
})
