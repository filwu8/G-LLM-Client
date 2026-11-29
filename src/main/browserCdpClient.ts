/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
/**
 * A minimal Chrome DevTools Protocol client. It is deliberately transport-agnostic:
 * production feeds it a WebSocket, tests feed it a scripted socket, so request/response
 * correlation and event routing are unit-testable without Electron or a live browser.
 */

export interface CdpSocket {
  send(data: string): void
  close(): void
}

interface CdpWireMessage {
  id?: number
  method?: string
  params?: unknown
  result?: unknown
  error?: { code?: number; message?: string }
}

export class CdpClient {
  private nextId = 1
  private readonly socket: CdpSocket
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
  private readonly listeners = new Map<string, Set<(params: unknown) => void>>()

  constructor(socket: CdpSocket) {
    this.socket = socket
  }

  send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      this.socket.send(JSON.stringify({ id, method, ...(params ? { params } : {}) }))
    })
  }

  on(method: string, handler: (params: unknown) => void): void {
    let set = this.listeners.get(method)
    if (!set) {
      set = new Set()
      this.listeners.set(method, set)
    }
    set.add(handler)
  }

  /** Feed one raw message line from the transport. Test hook and WebSocket onmessage both call this. */
  handleMessage(data: string): void {
    let message: CdpWireMessage
    try {
      message = JSON.parse(data) as CdpWireMessage
    } catch {
      return
    }
    if (message.id !== undefined) {
      const entry = this.pending.get(message.id)
      if (!entry) return
      this.pending.delete(message.id)
      if (message.error) entry.reject(new Error(message.error.message || `CDP error ${message.error.code ?? ''}`))
      else entry.resolve(message.result)
      return
    }
    if (message.method) {
      for (const handler of this.listeners.get(message.method) ?? []) handler(message.params)
    }
  }

  /** Reject every outstanding request; used when the transport drops. */
  rejectAll(error: Error): void {
    for (const entry of this.pending.values()) entry.reject(error)
    this.pending.clear()
  }

  close(): void {
    this.socket.close()
  }
}
