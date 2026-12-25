/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { PROVIDER_TEMPLATES } from '../shared/providers.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const app = read('../renderer/src/App.tsx')
const main = read('./index.ts')
const preload = read('../preload/index.ts')
const gllmClient = read('./gllmClient.ts')
const workspaceAgent = read('./workspaceAgent.ts')
const storage = read('./storage.ts')
const types = read('../shared/types.ts')

test('the memory tab is a real settings tab backed by local persistence and prompt injection', () => {
  assert.match(app, /type SettingsTab =[^\n]*'memory'/)
  assert.match(app, /const settingsTabs: SettingsTab\[\] = \[[^\]]*'memory'/)
  assert.match(app, /activeSettingsTab === 'memory' && \(\s*<PreferenceSignalsPanel/)
  assert.match(storage, /preferenceSignals: PreferenceSignal\[\]/)
  assert.match(storage, /export function syncPreferenceSignalsFromConversations/)
  assert.match(gllmClient, /buildPreferenceContext\(getPreferenceSignals\(\)\)/)
  assert.match(workspaceAgent, /buildPreferenceContext\(getPreferenceSignals\(\)\)/)
  for (const channel of ['preferences:get', 'preferences:refresh', 'preferences:update', 'preferences:add', 'preferences:delete']) {
    assert.match(main, new RegExp(`ipcMain\\.handle\\('${channel}'`), `missing IPC ${channel}`)
    assert.match(preload, new RegExp(`ipcRenderer\\.invoke\\('${channel}'`), `missing preload binding ${channel}`)
  }
})

test('built-in CUDA local engine replaces the Ollama template with dedicated card IPC and persistence', () => {
  const localTemplate = PROVIDER_TEMPLATES.find((item) => item.id === 'local-engine')
  assert.ok(localTemplate, 'local-engine must be an addable provider template')
  assert.equal(localTemplate.category, 'local')
  assert.equal(localTemplate.requiresApiKey, false)
  assert.match(app, /selectedTemplate\.id === 'local-engine' && localEngine && \(\s*<LocalEnginePanel/)
  assert.match(app, /providerDraft\.templateId === 'local-engine' && localEngine && \(\s*<LocalEnginePanel/)
  assert.match(types, /localEngineResident: boolean/)
  assert.match(types, /localEngine: import\('\.\/localEngine'\)\.LocalEngineSnapshot/)
  assert.match(storage, /localEngineResident: false/)
  assert.match(storage, /getLocalEnginePreferences/)
  assert.match(storage, /export function saveLocalEnginePreferences/)
  for (const channel of [
    'local-engine:get', 'local-engine:refresh', 'local-engine:install', 'local-engine:download',
    'local-engine:cancel', 'local-engine:delete', 'local-engine:active', 'local-engine:resident',
    'local-engine:directory', 'local-engine:open-directory', 'local-engine:pick-directory'
  ]) {
    assert.match(main, new RegExp(`ipcMain\\.handle\\('${channel}'`), `missing IPC ${channel}`)
    assert.match(preload, new RegExp(`ipcRenderer\\.invoke\\('${channel}'`), `missing preload binding ${channel}`)
  }
  assert.match(preload, /onLocalEngineProgress/)
  assert.match(main, /window\.webContents\.send\('local-engine:progress'/)
  assert.match(main, /initLocalEngineRuntime\(getDataLocationInfo\(\)\.activePath, emitLocalEngineProgress\)/)
})

test('internal model calls always follow the primary model and local engine starts on demand', () => {
  const workspaceAgent = read('./workspaceAgent.ts')
  assert.doesNotMatch(gllmClient, /resolveAuxiliaryProvider|auxiliaryProviderForTask|taskId: '/,
    'internal calls must not switch to a separate auxiliary model')
  assert.match(gllmClient, /await ensureLocalEngineRunning\(provider\)/)
  assert.match(gllmClient, /await ensureLocalEngineRunning\(request\.provider\)/)
  assert.match(workspaceAgent, /await ensureLocalEngineRunning\(request\.provider\)/)
})

test('provider templates are global with one local-GPU group, auxiliary settings are removed and custom GGUF is wired', () => {
  assert.doesNotMatch(app, /providerTemplateCategoryOrder/, 'country/region template groups must not be rendered')
  assert.match(app, /const onlineTemplates = visibleTemplates\.filter\(\(template\) => template\.category !== 'local'\)/)
  assert.match(app, /const localGpuTemplates = visibleTemplates\.filter\(\(template\) => template\.category === 'local'\)/)
  assert.match(app, /<div className="template-group">\s*<span>\{t\('provider\.localGpuGroup'\)\}<\/span>/)
  assert.equal(app.split('className="template-group"').length - 1, 1, 'only the local GPU group may have a header')
  assert.equal(PROVIDER_TEMPLATES.filter((template) => template.category === 'local').length, 4)
  assert.ok(PROVIDER_TEMPLATES.length >= 20, 'all existing provider templates must remain available')

  assert.doesNotMatch(app, /AuxiliaryModelsPanel|auxiliaryModels/, 'auxiliary model settings must not be shown to users')
  assert.doesNotMatch(main, /local-engine:auxiliary/, 'auxiliary model IPC must be removed')
  assert.doesNotMatch(preload, /setAuxiliaryTask/, 'auxiliary model preload binding must be removed')
  assert.doesNotMatch(types, /auxiliaryTasks/, 'auxiliary task settings must be removed from AppSettings')
  assert.doesNotMatch(storage, /auxiliaryTasks/, 'auxiliary task persistence must be removed')

  for (const channel of ['local-engine:add-custom-model', 'local-engine:pick-custom-model']) {
    assert.match(main, new RegExp(`ipcMain\\.handle\\('${channel}'`), `missing IPC ${channel}`)
    assert.match(preload, new RegExp(`ipcRenderer\\.invoke\\('${channel}'`), `missing preload binding ${channel}`)
  }
  assert.match(app, /onAddCustom=\{engineAction\(window\.gllm\.addCustomLocalModel\)\}/)
  assert.match(app, /onPickCustom=\{engineAction\(window\.gllm\.pickCustomLocalModel\)\}/)
  assert.match(storage, /localEngineCustomModels: CustomGgufModel\[\]/)
  assert.match(storage, /sanitizeCustomGgufModels\(store\.get\('localEngineCustomModels', \[\]\)\)/)

  const panel = read('../renderer/src/LocalEnginePanel.tsx')
  assert.match(panel, /aria-label=\{t\('localEngine\.download'\)\}[\s\S]{0,220}model-download-icon/)
  assert.match(panel, /<Download size=\{15\} \/>/)
  assert.match(panel, /recommendGgufModels\(state\.vramGb, Number\.POSITIVE_INFINITY, state\.customModels\)/)
  assert.match(panel, /onAddCustom\(\{ url: customUrl\.trim\(\), name: customName\.trim\(\) \|\| undefined \}\)/)
  assert.match(panel, /onPickCustom\(\)/)
})
