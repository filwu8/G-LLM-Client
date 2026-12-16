/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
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
    // The importer returns a canonical realpath. tmpdir() can be a symlink
    // (/var -> /private/var on macOS) or an 8.3 short name (RUNNER~1 on CI
    // Windows), so the raw source string is not the same spelling everywhere.
    assert.equal(result.sourcePath, await realpath(source))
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
    assert.equal(result.sourcePath, '')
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
  assert.match(app, /window\.gllm\.importWorkspaceFolder\(baseWorkspace\.rootPath, source\)/)
  assert.match(preload, /importWorkspaceFolder:/)
  assert.match(zh, /"addFolder": "添加文件夹"/)
  assert.match(en, /"addFolder": "Add folder"/)

  assert.match(app, /onDelete=\{deleteSpace\}/)
  assert.match(app, /window\.gllm\.deleteProject\(spaceId\)/)
  assert.match(app, /spaces\.deleteWarning/)
  assert.match(zh, /"spaceDeleted"/)
  assert.match(en, /"spaceDeleted"/)
})

test('dragging a folder into the chat area is accepted and gives visible feedback', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const panel = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceFilesPanel.tsx'), 'utf8')
  const helpers = await readFile(join(repoRoot, 'src/renderer/src/droppedFiles.ts'), 'utf8')
  const css = await readFile(join(repoRoot, 'src/renderer/src/styles.css'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')

  // dragover must call preventDefault (otherwise drop never fires on Windows)
  assert.match(app, /onDragOver=\{event => \{[\s\S]*?event\.preventDefault\(\)/)
  // folders may arrive via items while files is empty
  assert.match(helpers, /droppedFilesFromTransfer/)
  assert.match(helpers, /item\.kind === 'file'/)
  assert.match(app, /droppedFilesFromTransfer\(event\.dataTransfer\)/)
  // visual feedback on both the chat area and the file panel
  assert.match(app, /is-drag-over/)
  assert.match(panel, /dragOver/)
  assert.match(css, /\.chat-panel\.is-drag-over/)
  assert.match(zh, /"dropToImport"/)
  assert.match(en, /"dropToImport"/)
})

test('importing a folder confirms the access grant instead of expanding the file tree', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const quick = await readFile(join(repoRoot, 'src/renderer/src/QuickChat.tsx'), 'utf8')
  const shared = await readFile(join(repoRoot, 'src/shared/workspaceDefaults.ts'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')

  // A shared helper decides whether the grant is the assistant's or the conversation's.
  assert.match(shared, /export function workspaceGrantSubject/)
  assert.match(app, /workspaceGrantSubject\(workspace, activeAssistant\)/)
  assert.match(quick, /workspaceGrantSubject\(workspace, assistant\)/)
  // Both entry points show the authorization confirmation.
  assert.match(app, /folderAuthorized/)
  assert.match(quick, /folderAuthorized/)
  // The confirmation names who, the path, and full read-write coverage.
  const zhFolderAuthorized = zh.match(/"folderAuthorized": "([^"]+)"/)?.[1] ?? ''
  const enFolderAuthorized = en.match(/"folderAuthorized": "([^"]+)"/)?.[1] ?? ''
  for (const text of [zhFolderAuthorized, enFolderAuthorized]) {
    assert.match(text, /\{\{who\}\}/)
    assert.match(text, /\{\{path\}\}/)
    assert.match(text, /\{\{count\}\}/)
  }
  assert.match(zhFolderAuthorized, /读写权限/)
  assert.match(enFolderAuthorized, /read-write/)
  assert.match(zh, /"grantAssistant"/)
  assert.match(zh, /"grantConversation"/)
  assert.match(en, /"grantAssistant"/)
  assert.match(en, /"grantConversation"/)
  // No auto-expand + focus into the imported directory.
  assert.doesNotMatch(app, /setFolderFocusPath\(lastRelativePath\)/)
  assert.doesNotMatch(app, /setFilesOpen\(true\)\s*\n\s*setFolderFocusPath/)
})

test('workspace UI is unified at the top and linked folders are recorded for every session', async () => {
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const quick = await readFile(join(repoRoot, 'src/renderer/src/QuickChat.tsx'), 'utf8')
  const panel = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceFilesPanel.tsx'), 'utf8')
  const storage = await readFile(join(repoRoot, 'src/main/storage.ts'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')

  // Both entry points record the original source path of imported folders.
  assert.match(app, /linkedFolders: mergeLinkedFolders\(baseWorkspace\.linkedFolders, importedSources\)/)
  assert.match(quick, /linkedFolders: mergeLinkedFolders\(baseWorkspace\.linkedFolders, importedSources\)/)
  assert.match(storage, /linkedFolders: Array\.isArray\(conversation\.workspace\.linkedFolders\)/)
  // The single top panel renders the authorized-folder list and the controls
  // that used to live in the bottom bar; the bottom bar is gone from the main window.
  assert.match(panel, /workspace\.linkedFolders/)
  assert.match(panel, /workspace-authorized-list/)
  assert.match(panel, /onAgentSettingsChange/)
  assert.match(panel, /onUnbind/)
  assert.doesNotMatch(app, /<WorkspaceBar\b/)
  // Every authorized folder carries its own revoke button; the old global
  // "unlink everything" button is gone from the top panel.
  assert.match(panel, /onUnlinkFolder/)
  assert.match(panel, /workspace-authorized-remove/)
  assert.doesNotMatch(panel, /workspace-unbind-button/)
  assert.match(app, /unlinkSingleFolder/)
  assert.match(quick, /unlinkSingleQuickFolder/)
  // Imports record the in-workspace copy so revoking one folder deletes only
  // that copy and leaves the other authorized folders intact.
  assert.match(app, /withLinkedFolderCopy\(workspace, sourcePath, relativePath\)/)
  assert.match(quick, /withLinkedFolderCopy\(workspace, sourcePath, relativePath\)/)
  assert.match(storage, /linkedFolderCopies/)
  for (const locale of [zh, en]) {
    assert.match(locale, /"unlinkFolder"/)
    assert.match(locale, /"folderUnlinked"/)
  }
  // Both locales spell out that the agent stays inside the authorized folders.
  for (const locale of [zh, en]) {
    assert.match(locale, /"authorizedFolders"/)
    assert.match(locale, /"authorizationNote"/)
  }
  // No unique-folder conflict blocks a second session from using the same path.
  assert.doesNotMatch(app, /folderConflict/)
  assert.doesNotMatch(quick, /folderConflict/)
})

test('the workspace panel never enumerates folder contents; browsing uses the OS file manager', async () => {
  const panel = await readFile(join(repoRoot, 'src/renderer/src/WorkspaceFilesPanel.tsx'), 'utf8')
  const app = await readFile(join(repoRoot, 'src/renderer/src/App.tsx'), 'utf8')
  const css = await readFile(join(repoRoot, 'src/renderer/src/styles.css'), 'utf8')
  const zh = await readFile(join(repoRoot, 'src/shared/locales/zh-CN.json'), 'utf8')
  const en = await readFile(join(repoRoot, 'src/shared/locales/en-US.json'), 'utf8')

  // A folder with thousands of children must not be listed inline: the panel
  // never requests a directory listing nor renders entry rows/parent links.
  assert.doesNotMatch(panel, /listWorkspaceFiles/)
  assert.doesNotMatch(panel, /workspace-files-list|workspace-files-entry|workspace-files-parent/)
  assert.doesNotMatch(panel, /onAttach/)
  assert.match(panel, /onOpenDirectory/)
  assert.match(app, /openWorkspaceDirectory\(currentWorkspace\.rootPath\)/)
  assert.doesNotMatch(css, /\.workspace-files-list|\.workspace-files-entry|\.workspace-files-parent/)

  // Adding files to a conversation still works from the composer/drag-and-drop.
  assert.match(app, /pickComposerAttachments/)
  assert.match(app, /dropComposerFiles/)

  // No stale promise that folder contents can be browsed inside this panel.
  assert.doesNotMatch(zh, /点击文件可加入对话/)
  assert.doesNotMatch(en, /Click a file to attach/)
  assert.match(zh, /打开工作文件夹/)
  assert.match(en, /Open working folder/)
})
