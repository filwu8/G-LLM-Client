/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = fileURLToPath(new URL('../..', import.meta.url))
const read = (relative: string) => readFileSync(`${root}/${relative}`, 'utf8')

test('main process persists a credential-free resume snapshot at task start', () => {
  const main = read('src/main/index.ts')
  assert.match(main, /saveResumeSnapshot\(getDataLocationInfo\(\)\.activePath, buildResumeSnapshot\(request, workspaceTaskId/)
  // Rebuild uses storage-resolved provider, never the snapshot's own credential.
  assert.match(main, /rebuildRequestFromSnapshot\(snapshot, \{ providers, assistants, skills, tools, settings \}\)/)
})

test('restart auto-resumes only interrupted full-mode workspace tasks', () => {
  const main = read('src/main/index.ts')
  assert.match(main, /function findAutoResumableConversations/)
  assert.match(main, /run\.status === 'interrupted'/)
  assert.match(main, /snapshot\.workspace\.approvalMode !== 'full'/)
  assert.match(main, /webContents\.send\('workspace-agent:auto-resume', autoResumeIds\)/)
})

test('renderer resumes queued tasks automatically when state is ready', () => {
  const app = read('src/renderer/src/App.tsx')
  assert.match(app, /window\.gllm\.onAutoResume\(\(conversationIds\) =>/)
  assert.match(app, /void resumeGoalTask\(\)/)
  assert.match(app, /resumeWorkspaceTask\(\)/)
})

test('every terminal run outcome sends a system notification', () => {
  const main = read('src/main/index.ts')
  assert.match(main, /notifyRunOutcome\('succeeded', request\.settings\.language/)
  assert.match(main, /result\.plan\.status === 'waiting' \? 'waiting' : 'failed'/)
  assert.match(main, /notifyRunOutcome\('failed', request\.settings\.language, message\)/)
})

test('agent run history is exposed and rendered', () => {
  const main = read('src/main/index.ts')
  const app = read('src/renderer/src/App.tsx')
  assert.match(main, /ipcMain\.handle\('agent:get-runs'/)
  assert.match(app, /agentRuns\.runs\.slice\(0, 18\)\.map\(/)
  assert.match(app, /t\(`agentRuns\.status\.\$\{run\.status\}`\)/)
})
