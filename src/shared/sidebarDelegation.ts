/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { Conversation } from './types'

export function isDelegatedConversation(conversation: Conversation): boolean {
  return Boolean(
    conversation.delegation?.parentConversationId &&
    conversation.delegation?.parentAssistantId
  )
}

/**
 * Map parent conversation id to its delegated children, ordered chronologically.
 * Orphan links (parent deleted or from another space) and self-links are ignored
 * so the sidebar never renders a broken tree.
 */
export function groupDelegatedConversations(conversations: readonly Conversation[]): Map<string, Conversation[]> {
  const known = new Set(conversations.map((conversation) => conversation.id))
  const grouped = new Map<string, Conversation[]>()
  for (const conversation of conversations) {
    const parentId = conversation.delegation?.parentConversationId
    if (!parentId || parentId === conversation.id || !known.has(parentId)) continue
    const children = grouped.get(parentId) ?? []
    children.push(conversation)
    grouped.set(parentId, children)
  }
  for (const children of grouped.values()) {
    children.sort((a, b) => (a.createdAt - b.createdAt) || a.id.localeCompare(b.id))
  }
  return grouped
}
