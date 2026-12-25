/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// Saving a chat message used to allocate a managed workspace on disk as a side
// effect, so every conversation entered the workspace UI even for pure chat.
// The renderer now decides intent first and only calls ensureConversationWorkspace
// when a task actually needs execution resources.
test('saving a conversation never allocates a workspace implicitly', () => {
  const storage = read('main/storage.ts')
  const save = storage.match(/export function saveConversation\([\s\S]*?\n\}/)?.[0] ?? ''
  assert.doesNotMatch(save, /createDefaultConversationWorkspace/, 'saveConversation must not create a directory for plain chat')
  assert.doesNotMatch(save, /ensureConversationWorkspace/)
})

test('the renderer only allocates a workspace when the intent requires it', () => {
  for (const file of ['renderer/src/App.tsx', 'renderer/src/QuickChat.tsx']) {
    const source = read(file)
    assert.match(source, /decideEscalation\(/, `${file} must classify intent before sending`)
    assert.match(source, /if \(!requestWorkspace && \(decision\.allocateWorkspace \|\| queuedAttachments\.length > 0\)\)/, `${file} must gate ensureConversationWorkspace on the decision`)
    assert.match(source, /if \(decision\.askToEscalate\) return/, `${file} must pause for an ambiguous escalation instead of running`)
    assert.match(source, /escalateConversationTask\(/, `${file} must record a task when escalating`)
    assert.match(source, /<AgentTaskBar\b/, `${file} must expose the task strip`)
  }
})

test('escalation and de-escalation are wired to reversible task state', () => {
  const app = read('renderer/src/App.tsx')
  const quick = read('renderer/src/QuickChat.tsx')
  for (const source of [app, quick]) {
    assert.match(source, /deactivateConversationTask\(/)
    assert.match(source, /activateConversationTask\(/)
    assert.match(source, /pendingEscalation/)
    assert.match(source, /resolveEscalationChoice|resolveQuickEscalationChoice/)
  }
  const bar = read('renderer/src/AgentTaskBar.tsx')
  assert.match(bar, /taskEscalation\.backToChat/)
  assert.match(bar, /onActivate\(task\.id\)/)
  assert.doesNotMatch(bar, /Chat Mode|Task Mode|Workspace Mode/, 'internal runtime modes must not be exposed to the user')
})

test('task workspaces are relocated with the data directory', () => {
  const relocation = read('main/dataRelocation.ts')
  assert.match(relocation, /tasks\?\.map\(task => \(\{ \.\.\.task, workspace: relocateWorkspace\(/)
  const storage = read('main/storage.ts')
  assert.match(storage, /task\.workspace \? \[task\.workspace\.rootPath\] : \[\]/, 'vault bindings must include task workspaces')
})

test('both locales carry the escalation prompts and task bar labels', () => {
  for (const locale of ['zh-CN.json', 'en-US.json']) {
    const source = read(`shared/locales/${locale}`)
    for (const key of [
      'askTitle', 'askDescription', 'createAndContinue', 'keepChatting',
      'tasks', 'activeTask', 'backToChat', 'switchTask', 'workspaceBound', 'chatOnly'
    ]) {
      assert.match(source, new RegExp(`"${key}":`), `${locale} needs ${key}`)
    }
  }
})
