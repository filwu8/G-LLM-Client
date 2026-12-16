/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { ApiProvider, Assistant, AppSettings, SkillConfig, ToolConfig, WorkspaceAgentRequest } from '../shared/types.ts'
import {
  RESUME_SNAPSHOT_VERSION,
  buildResumeSnapshot,
  isValidResumeSnapshot,
  loadResumeSnapshot,
  rebuildRequestFromSnapshot,
  removeResumeSnapshot,
  saveResumeSnapshot
} from './workspaceResume.ts'

function provider(): ApiProvider {
  return {
    id: 'prov-1', templateId: 'openai', name: 'Test', apiBaseUrl: 'https://api.example.com',
    apiKey: 'sk-SUPER-SECRET-VALUE', defaultModel: 'gpt-test', models: [], requiresApiKey: true
  }
}

function assistant(): Assistant {
  return { id: 'asst-1', name: 'Coder', instructions: 'do work', status: 'active' } as unknown as Assistant
}

function baseRequest(): WorkspaceAgentRequest {
  return {
    conversationId: 'conv-1',
    goalId: 'goal-1',
    assistant: assistant(),
    assistantSkills: [{ id: 'skill-1' } as unknown as SkillConfig],
    assistantTools: [{ id: 'tool-1' } as unknown as ToolConfig],
    availableAssistants: [assistant()],
    workspace: { rootPath: 'C:/work', displayName: 'work', permission: 'read-write', grantedAt: 1, lastVerifiedAt: 1, approvalMode: 'full', executionMode: 'host', nativeExecution: true },
    provider: provider(),
    messages: [{ id: 'u1', role: 'user', content: 'fix the bug', createdAt: 1 }],
    settings: { language: 'zh-CN' } as AppSettings,
    reasoningEffort: 'high',
    webSearchMode: 'on',
    webSearchEnabled: true,
    retryAttempts: [{ id: 'r1' } as never]
  }
}

test('resume snapshot never serializes the provider apiKey', () => {
  const snapshot = buildResumeSnapshot(baseRequest(), 'message:u1')
  const serialized = JSON.stringify(snapshot)
  assert.ok(!serialized.includes('sk-SUPER-SECRET-VALUE'), 'apiKey must not appear in the snapshot')
  assert.equal(snapshot.providerId, 'prov-1')
  assert.equal(snapshot.assistantId, 'asst-1')
  assert.equal(snapshot.version, RESUME_SNAPSHOT_VERSION)
  assert.deepEqual(snapshot.assistantSkillIds, ['skill-1'])
})

test('rebuild resolves provider by id and restores the key from storage', () => {
  const snapshot = buildResumeSnapshot(baseRequest(), 'message:u1')
  const storedProvider = provider()
  const rebuilt = rebuildRequestFromSnapshot(snapshot, {
    providers: [storedProvider],
    assistants: [assistant()],
    skills: [{ id: 'skill-1' } as unknown as SkillConfig],
    tools: [{ id: 'tool-1' } as unknown as ToolConfig],
    settings: { language: 'zh-CN' } as AppSettings
  })
  assert.ok(rebuilt)
  assert.equal(rebuilt.provider.apiKey, 'sk-SUPER-SECRET-VALUE', 'key must come back from the secure store')
  assert.equal(rebuilt.conversationId, 'conv-1')
  assert.equal(rebuilt.assistant.id, 'asst-1')
  assert.equal(rebuilt.assistantSkills?.[0].id, 'skill-1')
  assert.equal(rebuilt.reasoningEffort, 'high')
  assert.equal(rebuilt.webSearchEnabled, true)
})

test('rebuild returns undefined when provider or assistant is gone', () => {
  const snapshot = buildResumeSnapshot(baseRequest(), 'message:u1')
  const deps = {
    providers: [] as ApiProvider[],
    assistants: [assistant()],
    skills: [] as SkillConfig[],
    tools: [] as ToolConfig[],
    settings: {} as AppSettings
  }
  assert.equal(rebuildRequestFromSnapshot(snapshot, deps), undefined)
})

test('snapshot round-trips through disk and validates on load', () => {
  const root = mkdtempSync(join(tmpdir(), 'gllm-resume-test-'))
  try {
    const snapshot = buildResumeSnapshot(baseRequest(), 'message:u1')
    saveResumeSnapshot(root, snapshot)
    const loaded = loadResumeSnapshot(root, 'conv-1')
    assert.ok(loaded)
    assert.equal(isValidResumeSnapshot(loaded), true)
    assert.equal(loaded!.taskId, 'message:u1')
    assert.ok(!JSON.stringify(loaded).includes('sk-SUPER-SECRET-VALUE'))
    removeResumeSnapshot(root, 'conv-1')
    assert.equal(loadResumeSnapshot(root, 'conv-1'), undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a snapshot with a tampered version is rejected', () => {
  const snapshot = { ...buildResumeSnapshot(baseRequest(), 'message:u1'), version: 99 }
  assert.equal(isValidResumeSnapshot(snapshot), false)
})
