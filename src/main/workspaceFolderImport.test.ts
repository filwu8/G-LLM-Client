/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { authorizeWorkspaceFolder } from './workspaceFolderImport.ts'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

test('authorizes a folder in place without copying any files', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-grant-'))
  try {
    const root = join(fixture, 'workspace')
    const source = join(fixture, '合同资料')
    await mkdir(root)
    await mkdir(join(source, '子目录'), { recursive: true })
    await writeFile(join(source, '合同.txt'), 'original contract')
    await writeFile(join(source, '子目录', '附件.md'), 'attachment')

    const result = await authorizeWorkspaceFolder(root, source)

    assert.equal(result.sourcePath, await realpath(source))
    assert.equal(result.relativePath, '')
    assert.equal(result.fileCount, 0)
    assert.equal(result.skippedCount, 0)
    assert.deepEqual(await readdir(root), [], 'authorization must not create a copy in the workspace')
    assert.equal(await readFile(join(source, '合同.txt'), 'utf8'), 'original contract')
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('a folder already inside the workspace is referenced instead of duplicated', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-grant-'))
  try {
    const root = join(fixture, 'workspace')
    await mkdir(join(root, '已有资料'), { recursive: true })
    await writeFile(join(root, '已有资料', 'a.txt'), 'a')
    const result = await authorizeWorkspaceFolder(root, join(root, '已有资料'))
    assert.equal(result.relativePath, '已有资料')
    assert.equal(result.sourcePath, '')
    assert.equal(existsSync(join(root, 'incoming')), false)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('a symbolic link cannot be authorized as a folder', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-grant-'))
  try {
    const root = join(fixture, 'workspace')
    const source = join(fixture, '资料')
    const outside = join(fixture, 'outside')
    await mkdir(root)
    await mkdir(source)
    await mkdir(outside)
    await writeFile(join(outside, 'secret.txt'), 'secret')
    try { await symlink(outside, join(source, 'link')) } catch { return }
    await assert.rejects(authorizeWorkspaceFolder(root, join(source, 'link')), /symbolic link|regular folder/)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('a file cannot be passed as a folder', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'gllm-folder-grant-'))
  try {
    const root = join(fixture, 'workspace')
    await mkdir(root)
    const file = join(fixture, 'a.txt')
    await writeFile(file, 'a')
    await assert.rejects(authorizeWorkspaceFolder(root, file), /regular folder/)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
})

test('the workspace panel wires folder authorization without a copy', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const panel = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceFilesPanel.tsx'), 'utf8')
  const preload = await readFile(join(repoRoot, 'src/preload/index.ts'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')

  assert.match(panel, /workspaceFiles\.addFolder/)
  assert.match(app, /onPickFolder=\{\(\) => void pickWorkspaceFolder\(\)\}/)
  assert.match(app, /window\.gllm\.chooseImportFolder\(\)/)
  assert.match(app, /window\.gllm\.importWorkspaceFolder\(baseWorkspace\.rootPath, source\)/)
  assert.match(preload, /importWorkspaceFolder:/)
  assert.doesNotMatch(app, /withLinkedFolderCopy/)
  assert.match(zh, /"addFolder": "添加文件夹"/)
  assert.match(en, /"addFolder": "Add folder"/)
  assert.doesNotMatch(panel, /folderHint|authorizationNote|workspace-files-hint/, "permission is shown by accent color, not a caption")
  assert.doesNotMatch(zh, /"folderHint"|"authorizationNote"/)
  assert.doesNotMatch(en, /"folderHint"|"authorizationNote"/)
})

test('authorization notice is short and does not report a copy', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const quick = await readFile(join(repoRoot, 'src/renderer/src/QuickChat.tsx'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')
  assert.match(app, /workspaceGrantSubject\(workspace, activeAssistant\)/)
  assert.match(quick, /workspaceGrantSubject\(workspace, assistant\)/)
  assert.match(app, /folderAuthorized/)
  assert.match(quick, /folderAuthorized/)
  for (const locale of [zh, en]) {
    const text = locale.match(/"folderAuthorized": "([^"]+)"/)?.[1] ?? ''
    assert.match(text, /\{\{who\}\}/)
    assert.match(text, /\{\{path\}\}/)
    assert.doesNotMatch(text, /\{\{count\}\}|\{\{skipped\}\}/)
  }
  assert.match(zh, /读写权限，原文件夹不会被复制/)
  assert.match(en, /not copied/)
})

test('linked folders are recorded per session and each can be revoked', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const quick = await readFile(join(repoRoot, 'src/renderer/src/QuickChat.tsx'), 'utf8')
  const panel = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceFilesPanel.tsx'), 'utf8')
  const storage = await readFile(join(repoRoot, 'src/main/storage.ts'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')
  assert.match(app, /linkedFolders: mergeLinkedFolders\(baseWorkspace\.linkedFolders, importedSources\)/)
  assert.match(quick, /linkedFolders: mergeLinkedFolders\(baseWorkspace\.linkedFolders, importedSources\)/)
  assert.match(storage, /linkedFolders: Array\.isArray\(conversation\.workspace\.linkedFolders\)/)
  assert.match(panel, /workspace\.linkedFolders/)
  assert.match(panel, /onUnlinkFolder/)
  assert.match(app, /unlinkSingleFolder/)
  assert.match(quick, /unlinkSingleQuickFolder/)
  for (const locale of [zh, en]) {
    assert.match(locale, /"unlinkFolder"/)
    assert.match(locale, /"folderUnlinked"/)
    assert.match(locale, /"authorizedFolders"/)
    assert.match(locale, /"openFolderHint"/)
  }
})

test('clicking an authorized folder path opens it in the system file manager', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const quick = await readFile(join(repoRoot, 'src/renderer/src/QuickChat.tsx'), 'utf8')
  const panel = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceFilesPanel.tsx'), 'utf8')
  const bar = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceBar.tsx'), 'utf8')
  const preload = await readFile(join(repoRoot, 'src/preload/index.ts'), 'utf8')
  const main = await readFile(join(repoRoot, 'src/main/index.ts'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')

  // Both the main panel and the quick-window bar render the path as a button.
  for (const component of [panel, bar]) {
    assert.match(component, /className="workspace-authorized-path"/)
    assert.match(component, /onClick=\{\(\) => onOpenFolder\?\.\(folder\)\}/)
  }
  // Each call site passes the folder path through to the generic open handler.
  assert.match(app, /onOpenFolder=\{folder => void openWorkspaceDirectory\(folder\)\}/)
  assert.match(quick, /onOpenFolder=\{folder => void window\.gllm\.openWorkspaceDirectory\(folder\)/)
  assert.match(preload, /openWorkspaceDirectory: \(rootPath: string\): Promise<void> =>\s*ipcRenderer\.invoke\('workspace:open-directory', rootPath\)/)
  // shell.openPath delegates to Explorer / Finder / the Linux file manager.
  assert.match(main, /ipcMain\.handle\('workspace:open-directory'[\s\S]*shell\.openPath\(directoryPath\)/)
  assert.match(zh, /"openFolderHint": "点击可在系统文件管理器中打开"/)
  assert.match(en, /"openFolderHint": "Click to open in your system file manager"/)
})
