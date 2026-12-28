/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { dequeueMessage, type MessageQueues } from '../../shared/messageQueue.ts'
import type { Conversation } from '../../shared/types.ts'

/**
 * Reconcile the main process's persisted transcript with the renderer's latest
 * view before sending a queued turn. Both sides can be ahead of the other:
 * workspace results are saved on disk before the renderer sees them, while a
 * plain chat's last streaming chunk is rendered before its save IPC lands.
 * Picking either snapshot alone loses messages and rewrites history on save.
 */
export function mergeConversationTranscripts(
  authoritative: Conversation | undefined,
  local: Conversation | undefined
): Conversation | undefined {
  if (!authoritative) return local
  if (!local || authoritative.id !== local.id) return authoritative

  const a = authoritative.messages
  const b = local.messages
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix].id === b[prefix].id) prefix += 1

  const merged = prefix === a.length
    ? [...a, ...b.slice(prefix)]
    : [...a, ...b.filter(item => !a.some(existing => existing.id === item.id))]

  return {
    ...authoritative,
    messages: merged,
    updatedAt: Math.max(authoritative.updatedAt, local.updatedAt)
  }
}

export interface QueuedDeliveryDeps<T> {
  getQueues: () => MessageQueues<T>
  setQueues: (queues: MessageQueues<T>) => void
  getKey: () => string
  isRunning: (key: string) => boolean
  loadAuthoritative: (key: string) => Promise<Conversation | undefined>
  localConversation: (key: string) => Conversation | undefined
  send: (text: string, payload: T | undefined, base: Conversation | undefined, key: string) => Promise<void>
}

/**
 * Serial pump for messages typed while a reply is in flight. A single pump per
 * composer prevents duplicate completion events from dequeuing several queued
 * turns at once (which raced on the same stale conversation snapshot and left
 * only the last message in history). Callers hold the pump in a ref so IPC
 * listeners registered once still invoke the latest render's sendMessage.
 */
export function createQueuedMessagePump<T>(deps: QueuedDeliveryDeps<T>): (key?: string) => Promise<void> {
  let pumping = false
  return (explicitKey?: string) => {
    if (pumping) return Promise.resolve()
    pumping = true
    return (async () => {
      try {
        while (true) {
          const key = explicitKey ?? deps.getKey()
          if (deps.isRunning(key)) break
          const { queues, message } = dequeueMessage(deps.getQueues(), key, 'draft')
          if (!message) break
          deps.setQueues(queues)
          const authoritative = await deps.loadAuthoritative(key)
          const base = mergeConversationTranscripts(authoritative, deps.localConversation(key))
          await deps.send(message.text, message.payload, base, key)
          // A successful send starts a new run; the next queued turn must wait
          // until that run completes before it reads the transcript.
          if (deps.isRunning(key)) break
        }
      } finally {
        pumping = false
      }
    })()
  }
}
