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

export function dequeueMessage<T>(queues: MessageQueues<T>, key: string, fallbackKey?: string): { queues: MessageQueues<T>; message?: QueuedMessage<T> } {
  const chosen = queues[key]?.length ? key : (fallbackKey && queues[fallbackKey]?.length ? fallbackKey : undefined)
  if (!chosen) return { queues }
  const [message, ...rest] = queues[chosen]
  const next = { ...queues }
  if (rest.length) next[chosen] = rest
  else delete next[chosen]
  return { queues: next, message }
}
