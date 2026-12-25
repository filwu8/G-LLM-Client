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

/** A stuck renderer must fail the action in seconds, never stall an entire agent run. */
export const DEFAULT_CDP_TIMEOUT_MS = 15_000

interface PendingRequest {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export class CdpClient {
  private nextId = 1
  private readonly socket: CdpSocket
  private readonly timeoutMs: number
  private readonly pending = new Map<number, PendingRequest>()
  private readonly listeners = new Map<string, Set<(params: unknown) => void>>()

  constructor(socket: CdpSocket, options: { timeoutMs?: number } = {}) {
    this.socket = socket
    this.timeoutMs = options.timeoutMs ?? DEFAULT_CDP_TIMEOUT_MS
  }

  get inFlight(): number { return this.pending.size }

  send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.delete(id)) return
        reject(new Error(`CDP command timed out: ${method}`))
      }, this.timeoutMs)
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer })
      try {
        this.socket.send(JSON.stringify({ id, method, ...(params ? { params } : {}) }))
      } catch (error) {
        this.settle(id, false, error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  private settle(id: number, ok: boolean, value: unknown): void {
    const entry = this.pending.get(id)
    if (!entry) return
    this.pending.delete(id)
    clearTimeout(entry.timer)
    if (ok) entry.resolve(value)
    else entry.reject(value as Error)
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
      if (message.error) this.settle(message.id, false, new Error(message.error.message || `CDP error ${message.error.code ?? ''}`))
      else this.settle(message.id, true, message.result)
      return
    }
    if (message.method) {
      for (const handler of this.listeners.get(message.method) ?? []) handler(message.params)
    }
  }

  /** Reject every outstanding request; used when the transport drops. */
  rejectAll(error: Error): void {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(error)
    }
    this.pending.clear()
  }

  close(): void {
    this.rejectAll(new Error('CDP connection closed'))
    this.socket.close()
  }
}
