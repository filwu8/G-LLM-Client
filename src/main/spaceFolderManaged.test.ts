/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const appPath = fileURLToPath(new URL('../renderer/src/App.tsx', import.meta.url))
const zhPath = fileURLToPath(new URL('../shared/locales/zh-CN.json', import.meta.url))
const enPath = fileURLToPath(new URL('../shared/locales/en-US.json', import.meta.url))

const app = await readFile(appPath, 'utf8')
const zh = await readFile(zhPath, 'utf8')
const en = await readFile(enPath, 'utf8')

test('space settings show the real folder path and offer no manual folder binding', () => {
  // The space form must not expose a folder picker, unbind/clear button, or the
  // form-only path state. Regressions here reintroduce "本地工作目录" and let a
  // user point a space outside the managed data directory.
  assert.doesNotMatch(app, /chooseWorkspace\(/)
  assert.doesNotMatch(app, /setNewWorkspacePath/)
  assert.doesNotMatch(app, /setEditWorkspacePath/)
  assert.doesNotMatch(app, /newWorkspacePath/)
  assert.doesNotMatch(app, /editWorkspacePath/)
  assert.doesNotMatch(app, /t\('spaces\.chooseDirectory'\)/)
  assert.doesNotMatch(app, /t\('spaces\.unbind'\)/)

  // The edit form renders the saved path verbatim as read-only text, so users
  // always see the real folder location managed by the application.
  assert.match(app, /strong title=\{space\.workspacePath\}>\{space\.workspacePath \|\| t\('spaces\.workspaceOptional'\)\}/)
  assert.match(app, /<div className="space-workspace-field">/)
})

test('renaming a space preserves its workspace path instead of clearing it', () => {
  // saveProject auto-creates a missing folder only for non-default spaces. If
  // the form overwrites workspacePath with an empty value, every rename would
  // orphan the managed folder and silently relocate the space.
  assert.doesNotMatch(app, /workspacePath: payload\.workspacePath/)
  assert.doesNotMatch(app, /workspacePermission: payload\.workspacePath/)
  assert.match(app, /await onRename\(renamingId, \{ name, description: editDescription, logoDataUrl: editLogoDataUrl \|\| undefined \}\)/)
  assert.match(app, /await onCreate\(\{ name, description: newDescription, logoDataUrl: newLogoDataUrl \|\| undefined \}\)/)
  // The spread of the saved space is what carries the path forward.
  assert.match(app, /const \{ saved, state \} = await window\.gllm\.saveProject\(\{\s*\.\.\.space,/)
})

test('both locales describe the folder as auto-managed under the data directory', () => {
  for (const raw of [zh, en]) {
    const catalog = JSON.parse(raw).spaces
    for (const key of ['workspace', 'workspaceOptional', 'workspaceDescription', 'localPathDescription']) {
      assert.equal(typeof catalog[key], 'string', `spaces.${key} must be present`)
    }
    assert.match(catalog.workspaceDescription, /agent-workspaces/)
    // Only the spaces section drops the binder strings; other sections keep their own.
    for (const key of ['chooseDirectory', 'unbind', 'notBound']) {
      assert.equal(key in catalog, false, `spaces.${key} must be removed`)
    }
    assert.equal('chooseWorkspace' in (JSON.parse(raw).spaces.errors ?? {}), false)
  }
  assert.match(zh, /自动创建/)
  assert.match(en, /automatically/)
})

test('space settings show the current data directory with a button to open it', async () => {
  // The dialog receives the live data-location info so the path shown is the
  // real configured directory, not a hardcoded or stale value.
  assert.match(app, /<SpaceCenterDialog[\s\S]{0,200}dataLocation=\{dataLocation\}/)
  assert.match(app, /dataLocation: DataLocationInfo \| null/)

  // Both the edit and create forms render the data directory + open button.
  const dataDirRows = app.match(/className="space-data-directory"/g) ?? []
  assert.equal(dataDirRows.length, 2, 'edit and create forms must each show the data directory')
  assert.match(app, /strong title=\{dataLocation\?\.effectivePath\}>\{dataLocation\?\.effectivePath \|\| '—'\}/)
  const openButtons = app.match(/onClick=\{\(\) => void openDataDirectory\(\)\}/g) ?? []
  assert.equal(openButtons.length, 2, 'both forms need an open-directory button')
  assert.match(app, /await window\.gllm\.openDataDirectory\(\)/)
  assert.match(app, /t\('storage\.openDirectory'\)/)

  // The CSS must let the long path truncate instead of overflowing the dialog.
  const styles = await readFile(fileURLToPath(new URL('../renderer/src/styles.css', import.meta.url)), 'utf8')
  assert.match(styles, /\.space-data-directory > strong \{[^}]*min-width: 0[^}]*text-overflow: ellipsis/)

  // Label is translated in both catalogs.
  assert.equal(JSON.parse(zh).spaces.dataDirectory, '当前数据目录')
  assert.equal(JSON.parse(en).spaces.dataDirectory, 'Current data directory')
})
