/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { sortAssistantsForSidebar, sortConversationsForSidebar } from './sidebarOrdering.ts'
import type { Assistant, Conversation } from './types'

/** Last assistant + conversation the user was looking at, persisted across restarts. */
export interface ActiveSessionState {
  assistantId: string
  conversationId: string | null
  projectId?: string
}

export const DEFAULT_ACTIVE_ASSISTANT_ID = 'general'

/**
 * Resolve a saved session against the current space's real data.
 * Pinned items are only a fallback; a valid saved session always wins.
 */
export function resolveActiveSession(
  saved: ActiveSessionState | null | undefined,
  assistants: Array<Pick<Assistant, 'id' | 'hidden' | 'pinnedAt'>>,
  conversations: Array<Pick<Conversation, 'id' | 'assistantId' | 'pinnedAt' | 'updatedAt'>>,
  activeProjectId: string
): ActiveSessionState {
  const visibleAssistants = assistants.filter((assistant) => !assistant.hidden)
  const usableSaved = saved && (!saved.projectId || saved.projectId === activeProjectId) ? saved : null
  const savedAssistant = visibleAssistants.find((item) => item.id === usableSaved?.assistantId)
  if (savedAssistant) {
    // A valid saved assistant keeps an explicitly cleared (or deleted) conversation cleared.
    const savedConversation = conversations.find((item) =>
      item.id === usableSaved?.conversationId && item.assistantId === savedAssistant.id
    )
    return {
      assistantId: savedAssistant.id,
      conversationId: savedConversation?.id ?? null,
      projectId: activeProjectId
    }
  }

  const assistant = sortAssistantsForSidebar(visibleAssistants, conversations)[0]
  const assistantId = assistant?.id ?? DEFAULT_ACTIVE_ASSISTANT_ID
  const conversation = sortConversationsForSidebar(
    conversations.filter((item) => item.assistantId === assistantId)
  )[0]
  return {
    assistantId,
    conversationId: conversation?.id ?? null,
    projectId: activeProjectId
  }
}
