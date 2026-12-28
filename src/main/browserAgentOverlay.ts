/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import WebSocket from 'ws'
import { browserAgentOverlayLabels, type BrowserAgentCommand, type BrowserAgentControlState } from '../shared/browserAgentEvents.ts'
import { CdpClient } from './browserCdpClient.ts'
import { AGENT_CONTROL_BINDING, browserAgentOverlayScript } from './browserAgentOverlayScript.ts'

export interface OverlaySocket {
  send(data: string): void
  close(): void
  once(event: 'open' | 'error' | 'close', handler: () => void): void
  on(event: 'message', handler: (data: unknown) => void): void
  on(event: 'close', handler: () => void): void
}

export interface OverlayBridgeOptions {
  brandIcon?: string
  onConnecting?: () => void
  /** Injectable for tests; production uses the ws browser-level socket. */
  socketFactory?: (url: string, headers?: Record<string, string>) => OverlaySocket
  openTimeoutMs?: number
  commandTimeoutMs?: number
  /** Injectable for tests; production uses a 2s liveness heartbeat. */
  heartbeatIntervalMs?: number
}

const OVERLAY_OPEN_TIMEOUT_MS = 10_000
const OVERLAY_COMMAND_TIMEOUT_MS = 15_000
const OVERLAY_HEARTBEAT_INTERVAL_MS = 2_000

export interface OverlayRect {
  x: number
  y: number
  width: number
  height: number
}

type OverlayDirective =
  | { type: 'state'; state: BrowserAgentControlState }
  | { type: 'move'; x: number; y: number; rect?: OverlayRect; ref?: string }
  | { type: 'click'; x: number; y: number; rect?: OverlayRect; ref?: string }
  | { type: 'input'; rect: OverlayRect; ref?: string; text: string; count?: number }
  | { type: 'key'; text: string }
  | { type: 'page' }
  | { type: 'clear' }

/**
 * `Page.addScriptToEvaluateOnNewDocument` runs at document start, before
 * `document.body` or even `document.documentElement` exists. Defer mounting the
 * overlay until the DOM is ready; the injected IIFE is idempotent via its
 * `__gllmAgentOverlay` guard, so re-running it on an already-loaded document is
 * harmless.
 */
function deferUntilDomReady(script: string): string {
  return `(function(){function boot(){${script}}if(document.body||document.documentElement)boot();else document.addEventListener('DOMContentLoaded',boot,{once:true});})()`
}

/**
 * One long-lived CDP connection per task. Short-lived connections are fine for
 * issuing actions, but a control channel has to survive navigation: Runtime
 * bindings and addScriptToEvaluateOnNewDocument are installed once and rearmed
 * by Chromium on every new document.
 */
export class BrowserOverlayBridge {
  private client?: CdpClient
  private wsUrl?: string
  private script?: string
  private lastState?: BrowserAgentControlState

  private readonly conversationId: string
  private language: string
  private injectedLanguage?: string
  private pageId?: string
  private readonly onCommand: (command: BrowserAgentCommand) => void
  private readonly options: OverlayBridgeOptions
  private heartbeatTimer?: ReturnType<typeof setInterval>
  private pendingAttach?: { wsUrl: string; socket: OverlaySocket; client: CdpClient; reject: (error: Error) => void; promise: Promise<boolean> }

  constructor(conversationId: string, language: string, onCommand: (command: BrowserAgentCommand) => void, options: OverlayBridgeOptions = {}) {
    this.conversationId = conversationId
    this.language = language
    this.onCommand = onCommand
    this.options = options
  }

  attach(wsUrl: string, headers?: Record<string, string>, pageId?: string, signal?: AbortSignal): Promise<boolean> {
    if (!wsUrl) return Promise.resolve(false)
    if (signal?.aborted) return Promise.reject(signal.reason instanceof Error && /abort|stop|cancel/i.test(signal.reason.message) ? signal.reason : new Error('Aborted'))
    if (this.client && this.wsUrl === wsUrl) return Promise.resolve(true)
    // A re-entrant attach (for example onConnecting -> control-state bridge ->
    // syncOverlay -> attach) must share the in-flight handshake instead of
    // opening a second socket or recursing until the call stack overflows.
    if (this.pendingAttach?.wsUrl === wsUrl) return this.pendingAttach.promise
    let resolveShared!: (ok: boolean) => void
    let rejectShared!: (error: unknown) => void
    const shared = new Promise<boolean>((resolve, reject) => {
      resolveShared = resolve
      rejectShared = reject
    })
    void this.openAttach(wsUrl, headers, pageId, signal, shared).then(resolveShared, rejectShared)
    return shared
  }

  private async openAttach(wsUrl: string, headers: Record<string, string> | undefined, pageId: string | undefined, signal: AbortSignal | undefined, shared: Promise<boolean>): Promise<boolean> {
    // Before switching the control channel away, tell the previous page that
    // AI is no longer operating it: its gold edge, cursor and "AI control"
    // badge must disappear immediately instead of claiming a stale takeover.
    if (this.client && this.lastState) {
      const awayState = {
        ...this.lastState,
        pages: (this.lastState.pages ?? []).map(page => ({ ...page, active: false }))
      }
      const directive = JSON.stringify({ type: 'state', state: awayState })
      await this.client.send('Runtime.evaluate', { expression: 'globalThis.__gllmAgentOverlay && globalThis.__gllmAgentOverlay.directive(' + directive + ')', returnByValue: true }).catch(() => {})
    }
    this.detach()
    const openTimeoutMs = this.options.openTimeoutMs ?? OVERLAY_OPEN_TIMEOUT_MS
    const commandTimeoutMs = this.options.commandTimeoutMs ?? OVERLAY_COMMAND_TIMEOUT_MS
    const socket = this.options.socketFactory
      ? this.options.socketFactory(wsUrl, headers)
      : new WebSocket(wsUrl, { headers, handshakeTimeout: openTimeoutMs })
    const client = new CdpClient({ send: data => socket.send(data), close: () => socket.close() }, { timeoutMs: commandTimeoutMs })
    let opened = false
    let openReject!: (error: Error) => void
    const handshake = new Promise<void>((resolve, reject) => {
      openReject = reject
      let settled = false
      let timer: ReturnType<typeof setTimeout>
      const finish = (action: () => void) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        action()
      }
      timer = setTimeout(() => {
        if (opened) return
        finish(() => {
          reject(new Error('Overlay control channel timed out'))
          socket.close()
        })
      }, openTimeoutMs)
      socket.once('open', () => { opened = true; finish(() => resolve()) })
      socket.once('error', () => { finish(() => reject(new Error('Overlay control channel failed'))) })
      socket.once('close', () => { finish(() => reject(new Error('Overlay control channel closed'))) })
    })
    this.pendingAttach = { wsUrl, socket, client, reject: openReject, promise: shared }
    const onAbort = () => {
      const reason = signal?.reason instanceof Error && /abort|stop|cancel/i.test(signal.reason.message)
        ? signal.reason
        : new Error('Aborted')
      this.pendingAttach?.reject(reason)
      client.rejectAll(reason)
      socket.close()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      this.options.onConnecting?.()
      await handshake
      socket.on('message', data => client.handleMessage(String(data)))
      socket.on('close', () => {
        if (this.client === client) {
          this.stopHeartbeat()
          this.client = undefined
          this.wsUrl = undefined
        }
        client.rejectAll(new Error('Overlay control channel closed'))
      })
      client.on('Runtime.bindingCalled', (params: unknown) => {
        const payload = (params as { name?: string; payload?: string } | undefined)?.payload
        if ((params as { name?: string } | undefined)?.name !== AGENT_CONTROL_BINDING || typeof payload !== 'string') return
        try {
          const message = JSON.parse(payload) as { conversationId?: string; command?: BrowserAgentCommand }
          if (message.conversationId !== this.conversationId) return
          const allowed: BrowserAgentCommand[] = ['pause', 'resume', 'takeover', 'return_control', 'stop', 'approve', 'deny']
          if (allowed.includes(message.command as BrowserAgentCommand)) this.onCommand(message.command as BrowserAgentCommand)
        } catch {
          // Malformed page-side data must never influence control state.
        }
      })
      await client.send('Runtime.enable')
      await client.send('Page.enable')
      await client.send('Runtime.addBinding', { name: AGENT_CONTROL_BINDING })
      const script = browserAgentOverlayScript({
        conversationId: this.conversationId,
        language: this.language,
        brandIcon: this.options.brandIcon,
        pageId
      })
      this.script = script
      this.pageId = pageId
      this.injectedLanguage = this.language
      const deferred = deferUntilDomReady(script)
      await client.send('Page.addScriptToEvaluateOnNewDocument', { source: deferred })
      // On same-tab user navigation (typing a URL in the address bar), Chromium
      // re-runs the new-document script and recreates the overlay in its hidden
      // default state with no agent action to trigger a resync. Replay the last
      // real state as soon as the new document is ready.
      const stateForThisPage = (state: BrowserAgentControlState): BrowserAgentControlState =>
        pageId && state.pages?.length
          ? { ...state, pages: state.pages.map(page => ({ ...page, active: page.id === pageId })) }
          : state
      const replayState = () => {
        if (!this.lastState || this.client !== client) return
        const truth = this.lastState
        const languageChanged = this.language !== this.injectedLanguage
        const replay = languageChanged
          ? this.client.send('Runtime.evaluate', {
            expression: 'globalThis.__gllmAgentOverlay && (globalThis.__gllmAgentOverlay.directive(' + JSON.stringify({ type: 'language', labels: browserAgentOverlayLabels(this.language) }) + '),globalThis.__gllmAgentOverlay.directive(' + JSON.stringify({ type: 'state', state: stateForThisPage(truth) }) + '))',
            returnByValue: true
          })
          : this.emit({ type: 'state', state: stateForThisPage(truth) })
        void replay.then(() => { this.lastState = truth }).catch(() => {})
      }
      client.on('Page.domContentEventFired', replayState)
      client.on('Page.loadEventFired', replayState)
      await client.send('Runtime.evaluate', { expression: deferred })
      signal?.throwIfAborted()
      this.client = client
      this.wsUrl = wsUrl
      this.startHeartbeat()
      if (this.pendingAttach?.client === client) this.pendingAttach = undefined
      signal?.removeEventListener('abort', onAbort)
      // A new target or a re-attached tab starts with a default "waiting" panel;
      // immediately resync the real main-process state so buttons stay accurate.
      if (this.lastState) {
        const truth = this.lastState
        await this.emit({ type: 'state', state: stateForThisPage(truth) })
        this.lastState = truth
      }
      return true
    } catch (error) {
      signal?.removeEventListener('abort', onAbort)
      client.close()
      socket.close()
      if (this.pendingAttach?.client === client) this.pendingAttach = undefined
      throw error
    }
  }

  /** Switch the injected UI language without rebuilding the control channel. */
  async setLanguage(language: string): Promise<void> {
    if (this.language === language) return
    this.language = language
    this.script = browserAgentOverlayScript({
      conversationId: this.conversationId,
      language,
      brandIcon: this.options.brandIcon,
      pageId: this.pageId
    })
    if (!this.client) return
    const directive = JSON.stringify({ type: 'language', labels: browserAgentOverlayLabels(language) })
    await this.client.send('Runtime.evaluate', {
      expression: 'globalThis.__gllmAgentOverlay && globalThis.__gllmAgentOverlay.directive(' + directive + ')',
      returnByValue: true
    }).catch(() => {})
  }

  async emit(directive: OverlayDirective): Promise<void> {
    if (directive.type === 'state') this.lastState = directive.state
    if (!this.client) return
    const expression = 'globalThis.__gllmAgentOverlay && globalThis.__gllmAgentOverlay.directive(' + JSON.stringify(directive) + ')'
    await this.client.send('Runtime.evaluate', { expression, returnByValue: true })
  }

  /** Resolve a snapshot ref to a viewport rect before the action invalidates it. */
  async rectForRef(ref: string): Promise<OverlayRect | undefined> {
    if (!this.client || !ref) return undefined
    const expression = '(() => { var s = globalThis.__gllmBrowser; var entry = s && s.url === location.href && s.refs ? s.refs.get(' + JSON.stringify(ref) + ') : null; var e = entry && entry.element instanceof HTMLElement ? entry.element : null; if (!e || !e.isConnected) return null; var r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height }; })()'
    const result = await this.client.send<{ result?: { value?: OverlayRect | null } }>('Runtime.evaluate', { expression, returnByValue: true })
    return result?.result?.value ?? undefined
  }

  get installed(): boolean {
    return Boolean(this.client && this.script)
  }

  private startHeartbeat(): void {
    this.stopHeartbeat()
    const interval = this.options.heartbeatIntervalMs ?? OVERLAY_HEARTBEAT_INTERVAL_MS
    this.heartbeatTimer = setInterval(() => {
      void this.client?.send('Runtime.evaluate', {
        expression: 'globalThis.__gllmAgentOverlay && globalThis.__gllmAgentOverlay.heartbeat()',
        returnByValue: true
      }).catch(() => {})
    }, interval)
    // A heartbeat must never keep the Electron process alive on its own.
    ;(this.heartbeatTimer as unknown as { unref?: () => void }).unref?.()
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer)
    this.heartbeatTimer = undefined
  }

  /** Remove the injected overlay DOM before closing the CDP channel (app exit). */
  async destroy(): Promise<void> {
    this.stopHeartbeat()
    if (this.client) {
      await this.client.send('Runtime.evaluate', {
        expression: 'globalThis.__gllmAgentOverlay && globalThis.__gllmAgentOverlay.destroy()',
        returnByValue: true
      }).catch(() => {})
    }
    this.detach()
  }

  detach(): void {
    this.stopHeartbeat()
    const pending = this.pendingAttach
    this.pendingAttach = undefined
    if (pending) {
      pending.reject(new Error('Overlay control channel detached'))
      pending.client.rejectAll(new Error('Overlay control channel detached'))
      pending.socket.close()
    }
    this.client?.close()
    this.client = undefined
    this.wsUrl = undefined
    this.script = undefined
  }
}
