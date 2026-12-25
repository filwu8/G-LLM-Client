/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  LEGACY_TASK_ID,
  activateConversationTask,
  activeAgentTask,
  conversationTasks,
  decideEscalation,
  deactivateConversationTask,
  escalateConversationTask
} from './conversationTasks.ts'
import type { Conversation, ConversationWorkspace } from './types.ts'
import { usesWorkspaceAgent } from './workspaceRouting.ts'

function workspace(rootPath: string): ConversationWorkspace {
  return { rootPath, displayName: rootPath, kind: 'managed', permission: 'read-write', grantedAt: 1, lastVerifiedAt: 1 }
}

function conversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: 'conv-1', assistantId: 'assistant', title: '聊天', messages: [], createdAt: 1, updatedAt: 1, ...overrides
  }
}

test('a plain chat stays without a workspace and without tasks', () => {
  const base = conversation()
  assert.equal(decideEscalation(base, '你好').allocateWorkspace, false)
  assert.deepEqual(conversationTasks(base), [])
  assert.equal(activeAgentTask(base), undefined)
})

test('escalation preserves conversation history and creates a task with its own workspace', () => {
  const messages = [
    { id: 'm1', role: 'user' as const, content: '聊聊 AI Agent 市场', createdAt: 1 },
    { id: 'm2', role: 'assistant' as const, content: '度过了几个主要方向', createdAt: 2 },
    { id: 'm3', role: 'user' as const, content: '帮我深入研究 Codex 和 Claude Code 并整理成报告', createdAt: 3 }
  ]
  const base = conversation({ messages })
  const ws = workspace('/data/agent-workspaces/task-1')
  const next = escalateConversationTask(base, ws, '研究 Codex 与 Claude Code', { originMessageId: 'm3' })

  assert.equal(next.messages, messages, 'escalation must not rewrite prior messages')
  assert.equal(next.workspace, ws)
  assert.equal(next.tasks?.length, 1)
  assert.equal(next.activeTaskId, next.tasks?.[0].id)
  assert.equal(next.tasks?.[0].originMessageId, 'm3')
  assert.equal(usesWorkspaceAgent(next), true, 'deep research with no file keywords still runs in workspace runtime')
})

test('two independent tasks in one conversation can own different workspaces', () => {
  const ws1 = workspace('/data/agent-workspaces/task-1')
  const ws2 = workspace('/data/agent-workspaces/task-2')
  const first = escalateConversationTask(conversation(), ws1, '竞品研究')
  const second = escalateConversationTask(first, ws2, '重构代码仓库')

  assert.equal(second.tasks?.length, 2)
  assert.equal(second.tasks?.[0].status, 'paused')
  assert.equal(second.tasks?.[1].status, 'active')
  assert.equal(second.tasks?.[0].workspace?.rootPath, ws1.rootPath)
  assert.equal(second.tasks?.[1].workspace?.rootPath, ws2.rootPath)
  assert.equal(second.workspace?.rootPath, ws2.rootPath)

  const back = activateConversationTask(second, second.tasks![0].id)
  assert.equal(back.workspace?.rootPath, ws1.rootPath)
  assert.equal(back.activeTaskId, second.tasks![0].id)
  assert.equal(back.tasks?.[1].status, 'paused')
})

test('returning to plain chat is reversible and keeps tasks and files intact', () => {
  const ws = workspace('/data/agent-workspaces/task-1')
  const escalated = escalateConversationTask(conversation({ messages: [{ id: 'm1', role: 'user', content: 'hi', createdAt: 1 }] }), ws, '研究任务')
  const plain = deactivateConversationTask(escalated)

  assert.equal(plain.workspace, undefined)
  assert.equal(plain.activeTaskId, undefined)
  assert.equal(plain.tasks?.length, 1)
  assert.equal(plain.tasks?.[0].workspace?.rootPath, ws.rootPath)
  assert.equal(plain.tasks?.[0].status, 'completed')
  assert.equal(plain.messages.length, 1)
  assert.equal(decideEscalation(plain, '今天天气怎么样').allocateWorkspace, false)
  assert.equal(usesWorkspaceAgent(plain), false)

  const resumed = activateConversationTask(plain, plain.tasks![0].id)
  assert.equal(resumed.workspace?.rootPath, ws.rootPath)
  assert.equal(usesWorkspaceAgent(resumed), true)
})

test('pre-upgrade conversations with a workspace keep working as an implicit legacy task', () => {
  const ws = workspace('/data/agent-workspaces/legacy')
  const legacy = conversation({ workspace: ws, title: '旧会话' })
  assert.equal(conversationTasks(legacy).length, 1)
  assert.equal(conversationTasks(legacy)[0].id, LEGACY_TASK_ID)
  assert.equal(activeAgentTask(legacy)?.workspace, ws)

  const next = escalateConversationTask(legacy, workspace('/data/agent-workspaces/new'), '新任务')
  assert.equal(next.tasks?.length, 2)
  assert.equal(next.tasks?.[0].id, LEGACY_TASK_ID)
  assert.equal(next.tasks?.[0].status, 'paused')
  assert.equal(next.tasks?.[1].status, 'active')
})
