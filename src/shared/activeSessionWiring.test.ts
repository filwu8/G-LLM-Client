/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf8')

test('startup restores the persisted session instead of the pinned first items', () => {
  const app = read('src/renderer/src/App.tsx')
  assert.match(app, /applyAppState\(state, \{ restoreSession: true \}\)/)
  assert.match(app, /if \(options\.restoreSession\)[\s\S]*?state\.activeSession\.assistantId[\s\S]*?state\.activeSession\.conversationId/)
  assert.doesNotMatch(app, /getState\(\)\.then\(\(state\) => \{[\s\S]{0,400}selectFirstConversation: true/)
  // Switching spaces still intentionally selects the first conversation of that space.
  assert.match(app, /async function switchSpace[\s\S]*?selectFirstConversation: true/)
})

test('active assistant and conversation changes are persisted after initial load', () => {
  const app = read('src/renderer/src/App.tsx')
  const effect = app.match(/useEffect\(\(\) => \{[\r\n]+\s+if \(!appStateLoadedRef\.current\) return[\r\n]+\s+void window\.gllm\.setActiveSession\([\s\S]*?[\r\n]+  \}, \[activeAssistantId, activeConversationId\]\)/)?.[0] ?? ''
  assert.match(effect, /assistantId: activeAssistantId/)
  assert.match(effect, /conversationId: activeConversationId/)
  assert.match(effect, /if \(!appStateLoadedRef\.current\) return/)
  assert.match(read('src/preload/index.ts'), /setActiveSession: \(session: ActiveSessionState\): Promise<ActiveSessionState> => ipcRenderer\.invoke\('session:set-active', session\)/)
})

test('main process persists and serves the active session', () => {
  const storage = read('src/main/storage.ts')
  const index = read('src/main/index.ts')
  assert.match(storage, /activeSession: ActiveSessionState/)
  assert.match(storage, /withStoreWriteRetry\(\(\) => store\.set\('activeSession', next\)\)/)
  assert.match(index, /let activeAssistantId = getActiveSession\(\)\.assistantId/)
  assert.match(index, /activeSession: getActiveSession\(\),/)
  assert.match(index, /ipcMain\.handle\('session:set-active'/)
  assert.match(read('src/shared/types.ts'), /activeSession: import\('\.\/activeSession\.ts'\)\.ActiveSessionState/)
})
