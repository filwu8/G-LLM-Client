/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 */
/** A message typed while the previous turn is still running. */
export interface QueuedMessage<T = unknown> {
  id: string
  text: string
  payload?: T
}

export type MessageQueues<T = unknown> = Record<string, QueuedMessage<T>[]>

export function enqueueMessage<T>(queues: MessageQueues<T>, key: string, message: QueuedMessage<T>): MessageQueues<T> {
  return { ...queues, [key]: [...(queues[key] ?? []), message] }
}

export function updateQueuedMessage<T>(
  queues: MessageQueues<T>,
  key: string,
  id: string,
  text: string
): MessageQueues<T> {
  const items = queues[key]
  if (!items?.some((message) => message.id === id)) return queues
  return {
    ...queues,
    [key]: items.map((message) => message.id === id ? { ...message, text } : message)
  }
}

export function removeQueuedMessage<T>(queues: MessageQueues<T>, key: string, id: string): MessageQueues<T> {
  const items = queues[key]
  if (!items?.some((message) => message.id === id)) return queues
  const rest = items.filter((message) => message.id !== id)
  const next = { ...queues }
  if (rest.length) next[key] = rest
  else delete next[key]
  return next
}

export function moveQueuedMessage<T>(
  queues: MessageQueues<T>,
  key: string,
  id: string,
  delta: -1 | 1
): MessageQueues<T> {
  const items = queues[key]
  const index = items?.findIndex((message) => message.id === id) ?? -1
  const target = index + delta
  if (!items || index < 0 || target < 0 || target >= items.length) return queues
  const reordered = [...items]
  const [moved] = reordered.splice(index, 1)
  reordered.splice(target, 0, moved)
  return { ...queues, [key]: reordered }
}

export function dequeueMessage<T>(queues: MessageQueues<T>, key: string, fallbackKey?: string): { queues: MessageQueues<T>; message?: QueuedMessage<T> } {
  const chosen = queues[key]?.length ? key : (fallbackKey && queues[fallbackKey]?.length ? fallbackKey : undefined)
  if (!chosen) return { queues }
  const [message, ...rest] = queues[chosen]
  const next = { ...queues }
  if (rest.length) next[chosen] = rest
  else delete next[chosen]
  return { queues: next, message }
}
