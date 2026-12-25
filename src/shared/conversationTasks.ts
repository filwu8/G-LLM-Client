/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { classifyTaskIntent, type TaskIntentDecision } from './taskEscalation.ts'
import type { AgentTask, AgentTaskStatus, Conversation, ConversationWorkspace } from './types'

/** Decide whether the next user message stays in chat, escalates, or asks first. */
export function decideEscalation(
  conversation: Pick<Conversation, 'workspace' | 'escalationDismissed'>,
  text: string,
  options: { goalModeArmed?: boolean; hasAttachments?: boolean } = {}
): TaskIntentDecision {
  return classifyTaskIntent({
    text,
    hasWorkspace: Boolean(conversation.workspace),
    hasAttachments: options.hasAttachments,
    goalModeArmed: options.goalModeArmed,
    escalationDismissed: conversation.escalationDismissed
  })
}

/** Stable id for the implicit task of a pre-upgrade conversation. */
export const LEGACY_TASK_ID = 'legacy-workspace'

export function legacyTaskForConversation(conversation: Pick<Conversation, 'id' | 'title' | 'workspace' | 'createdAt' | 'updatedAt'>): AgentTask | undefined {
  if (!conversation.workspace) return undefined
  return {
    id: LEGACY_TASK_ID,
    title: conversation.title || '既有工作区',
    status: 'active',
    workspace: conversation.workspace,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt
  }
}

/** Tasks visible in the UI, including the implicit legacy task of old data. */
export function conversationTasks(conversation: Pick<Conversation, 'id' | 'title' | 'workspace' | 'tasks' | 'createdAt' | 'updatedAt'> | null | undefined): AgentTask[] {
  if (!conversation) return []
  if (conversation.tasks?.length) return conversation.tasks
  const legacy = legacyTaskForConversation(conversation)
  return legacy ? [legacy] : []
}

export function activeAgentTask(conversation: Pick<Conversation, 'id' | 'title' | 'workspace' | 'tasks' | 'activeTaskId' | 'createdAt' | 'updatedAt'>): AgentTask | undefined {
  const tasks = conversationTasks(conversation)
  const explicit = conversation.activeTaskId ? tasks.find(task => task.id === conversation.activeTaskId) : undefined
  if (explicit) return explicit
  // A pre-upgrade conversation with a workspace but no task records still has
  // an active implicit task.
  if (!conversation.activeTaskId && !conversation.tasks?.length && conversation.workspace) return legacyTaskForConversation(conversation)
  return undefined
}

/**
 * Allocate a new task and its workspace on top of the existing conversation.
 * Prior messages, attachments and conditions are preserved untouched; the
 * previous active task is paused so it can be resumed later.
 */
export function escalateConversationTask(
  conversation: Conversation,
  workspace: ConversationWorkspace,
  title: string,
  options: { id?: string; goalTaskId?: string; originMessageId?: string; now?: number } = {}
): Conversation {
  const now = options.now ?? Date.now()
  const existing = conversation.tasks?.length ? conversation.tasks : (() => {
    const legacy = legacyTaskForConversation(conversation)
    return legacy ? [legacy] : []
  })()
  const previousActive = existing.find(task => task.id === conversation.activeTaskId) ?? (!conversation.activeTaskId && existing.length === 1 && existing[0].id === LEGACY_TASK_ID ? existing[0] : undefined)
  const tasks = existing.map(task =>
    task.id === previousActive?.id && task.status === 'active'
      ? { ...task, status: 'paused' as const, updatedAt: now }
      : task
  )
  const created: AgentTask = {
    id: options.id ?? `task_${now}_${Math.random().toString(16).slice(2)}`,
    title,
    status: 'active',
    workspace,
    goalTaskId: options.goalTaskId,
    originMessageId: options.originMessageId,
    createdAt: now,
    updatedAt: now
  }
  return {
    ...conversation,
    workspace,
    tasks: [...tasks, created],
    activeTaskId: created.id,
    pendingEscalation: undefined,
    updatedAt: now
  }
}

/** Switch the conversation back to a previously created task and its workspace. */
export function activateConversationTask(
  conversation: Conversation,
  taskId: string,
  now = Date.now()
): Conversation {
  const task = conversationTasks(conversation).find(item => item.id === taskId)
  if (!task) return conversation
  const tasks = conversationTasks(conversation).map(item =>
    item.id === taskId
      ? { ...item, status: 'active' as const, updatedAt: now }
      : item.status === 'active' && item.id !== taskId
        ? { ...item, status: 'paused' as const, updatedAt: now }
        : item
  )
  return { ...conversation, tasks, activeTaskId: task.id, workspace: task.workspace, updatedAt: now }
}

/**
 * Return to plain chat without deleting the task or its files. The task stays
 * in the list so the user can switch back to it at any time.
 */
export function deactivateConversationTask(
  conversation: Conversation,
  status: Extract<AgentTaskStatus, 'completed' | 'paused' | 'stopped'> = 'completed',
  now = Date.now()
): Conversation {
  const tasks = conversationTasks(conversation).map(item =>
    item.id === conversation.activeTaskId || (!conversation.activeTaskId && item.id === LEGACY_TASK_ID)
      ? { ...item, status, updatedAt: now, completedAt: status === 'completed' ? now : item.completedAt }
      : item
  )
  return { ...conversation, tasks, activeTaskId: undefined, workspace: undefined, updatedAt: now }
}

export function setConversationTaskStatus(
  conversation: Conversation,
  taskId: string,
  status: AgentTaskStatus,
  now = Date.now()
): Conversation {
  const tasks = conversationTasks(conversation).map(task =>
    task.id === taskId
      ? { ...task, status, updatedAt: now, completedAt: status === 'completed' || status === 'stopped' || status === 'failed' ? now : task.completedAt }
      : task
  )
  return { ...conversation, tasks, updatedAt: now }
}
