/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import type {
  BrowserAgentAction, BrowserAgentApproval, BrowserAgentCommand, BrowserAgentControlState,
  BrowserAgentMode, BrowserAgentPage, BrowserAgentPhase, BrowserAgentStatus, BrowserAgentStep,
  BrowserAgentTrailEntry
} from '../shared/browserAgentEvents.ts'

interface Entry {
  state: BrowserAgentControlState
  waiters: Set<() => void>
  settleTimer?: ReturnType<typeof setTimeout>
}

interface Hooks {
  onStop?: (conversationId: string) => void
  onApprovalResponse?: (conversationId: string, approved: boolean) => void
}

const entries = new Map<string, Entry>()
const listeners = new Set<(state: BrowserAgentControlState) => void>()
let hooks: Hooks = {}

const COMPLETE_AFTER_MS = 12_000
const TRAIL_LIMIT = 30

function entry(conversationId: string): Entry {
  let found = entries.get(conversationId)
  if (!found) {
    found = {
      state: {
        conversationId, status: 'waiting', mode: 'ai', phase: 'waiting', task: '', action: 'none', updatedAt: Date.now()
      },
      waiters: new Set()
    }
    entries.set(conversationId, found)
  }
  return found
}

function notify(record: Entry): void {
  for (const listener of listeners) listener({ ...record.state, trail: record.state.trail ? [...record.state.trail] : undefined })
}

function deriveMode(status: BrowserAgentStatus): BrowserAgentMode {
  if (status === 'paused') return 'paused'
  if (status === 'human_control') return 'user'
  return 'ai'
}

function derivePhase(status: BrowserAgentStatus): BrowserAgentPhase {
  if (status === 'active' || status === 'thinking' || status === 'connecting') return 'active'
  if (status === 'paused' || status === 'human_control' || status === 'approval_required' || status === 'waiting' || status === 'idle') return 'waiting'
  return status
}

function mergeTrail(existing: BrowserAgentTrailEntry[] | undefined, incoming: BrowserAgentTrailEntry[] | undefined): BrowserAgentTrailEntry[] | undefined {
  if (!incoming) return existing
  const result = existing ? [...existing] : []
  for (const item of incoming) {
    const index = result.findIndex(candidate => candidate.id === item.id)
    if (index >= 0) result[index] = item
    else result.push(item)
  }
  return result.slice(-TRAIL_LIMIT)
}

export function onBrowserAgentControlChanged(listener: (state: BrowserAgentControlState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setBrowserAgentHooks(next: Hooks): void {
  hooks = next
}

export function getBrowserAgentControl(conversationId: string): BrowserAgentControlState {
  const state = entry(conversationId).state
  return { ...state, trail: state.trail ? [...state.trail] : undefined }
}

export function latestBrowserAgentControl(): BrowserAgentControlState | undefined {
  const newest = [...entries.values()].sort((a, b) => b.state.updatedAt - a.state.updatedAt)[0]
  return newest ? getBrowserAgentControl(newest.state.conversationId) : undefined
}

function clearSettle(record: Entry): void {
  if (record.settleTimer) clearTimeout(record.settleTimer)
  record.settleTimer = undefined
}

function releaseWaiters(record: Entry): void {
  const waiters = [...record.waiters]
  record.waiters.clear()
  for (const resolve of waiters) resolve()
}

/**
 * The single write path for all Agent Browser Control surfaces. Every status
 * comes from a real main-process event or an explicit user command; no timer
 * ever invents an action.
 */
export function setBrowserAgentStatus(
  conversationId: string,
  status: BrowserAgentStatus,
  options: {
    task?: string
    action?: BrowserAgentAction
    detail?: string
    step?: BrowserAgentStep
    trail?: BrowserAgentTrailEntry[]
    approval?: BrowserAgentApproval
  } = {}
): BrowserAgentControlState {
  const record = entry(conversationId)
  clearSettle(record)
  const approval = options.approval !== undefined ? options.approval : status === 'approval_required' ? record.state.approval : undefined
  record.state = {
    ...record.state,
    status,
    mode: deriveMode(status),
    phase: derivePhase(status),
    ...(options.task !== undefined ? { task: options.task.slice(0, 240) } : {}),
    ...(options.action !== undefined ? { action: options.action } : {}),
    ...(options.detail !== undefined ? { detail: options.detail.slice(0, 240) } : {}),
    ...(options.step !== undefined ? { step: options.step } : {}),
    trail: mergeTrail(record.state.trail, options.trail),
    approval,
    updatedAt: Date.now()
  }
  notify(record)
  // Only a stale "waiting" chip collapses to "done", derived from the timestamp
  // of the last real event. Paused / human / thinking / approval never collapse.
  if (status === 'waiting') {
    record.settleTimer = setTimeout(() => {
      if (record.state.status !== 'waiting') return
      record.state = { ...record.state, status: 'completed', phase: 'completed', updatedAt: Date.now() }
      notify(record)
    }, COMPLETE_AFTER_MS)
    record.settleTimer.unref?.()
  }
  return getBrowserAgentControl(conversationId)
}

const PAGE_LIMIT = 12

/**
 * Snapshot of the pages this AI session has actually taken over. Silent when
 * unchanged so the control-change bridge cannot loop back into CDP resync.
 */
export function setBrowserAgentPages(conversationId: string, pages: BrowserAgentPage[]): BrowserAgentControlState {
  const record = entry(conversationId)
  const normalized = pages.slice(-PAGE_LIMIT).map(page => ({
    id: String(page.id).slice(0, 120),
    title: String(page.title).slice(0, 120),
    url: String(page.url).slice(0, 400),
    active: Boolean(page.active)
  }))
  if (JSON.stringify(record.state.pages ?? []) === JSON.stringify(normalized)) return getBrowserAgentControl(conversationId)
  record.state = { ...record.state, pages: normalized, updatedAt: Date.now() }
  notify(record)
  return getBrowserAgentControl(conversationId)
}

/** Backwards-compatible phase setter, routed through the unified status machine. */
export function setBrowserAgentPhase(
  conversationId: string,
  phase: BrowserAgentPhase,
  options: { task?: string; action?: BrowserAgentAction; detail?: string } = {}
): BrowserAgentControlState {
  return setBrowserAgentStatus(conversationId, phase, options)
}

/**
 * Pause means "hold the next browser action" rather than cancel the whole run:
 * the assistant keeps its context and resumes exactly where it stopped.
 */
export function commandBrowserAgent(conversationId: string, command: BrowserAgentCommand): BrowserAgentControlState {
  const record = entry(conversationId)
  clearSettle(record)
  if (command === 'pause') {
    record.state = { ...record.state, status: 'paused', mode: 'paused', phase: 'waiting', updatedAt: Date.now() }
  } else if (command === 'takeover') {
    record.state = { ...record.state, status: 'human_control', mode: 'user', phase: 'waiting', updatedAt: Date.now() }
  } else if (command === 'stop') {
    record.state = { ...record.state, status: 'completed', mode: 'ai', phase: 'completed', approval: undefined, updatedAt: Date.now() }
    releaseWaiters(record)
    hooks.onStop?.(conversationId)
  } else if (command === 'approve' || command === 'deny') {
    record.state = { ...record.state, status: 'waiting', mode: 'ai', phase: 'waiting', approval: undefined, updatedAt: Date.now() }
    hooks.onApprovalResponse?.(conversationId, command === 'approve')
  } else {
    record.state = { ...record.state, status: 'waiting', mode: 'ai', phase: 'waiting', updatedAt: Date.now() }
    releaseWaiters(record)
  }
  notify(record)
  return getBrowserAgentControl(conversationId)
}

/** Blocks the next real action until the user explicitly returns control. */
export function waitForAiControl(conversationId: string, signal?: AbortSignal): Promise<void> {
  const record = entry(conversationId)
  if (record.state.mode === 'ai') return Promise.resolve()
  if (signal?.aborted) return Promise.reject(signal.reason ?? new Error('Aborted'))
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      signal?.removeEventListener('abort', abort)
      record.waiters.delete(done)
      resolve()
    }
    const abort = () => {
      signal?.removeEventListener('abort', abort)
      record.waiters.delete(done)
      reject(signal?.reason ?? new Error('Aborted'))
    }
    record.waiters.add(done)
    signal?.addEventListener('abort', abort, { once: true })
  })
}

export function disposeBrowserAgentControl(conversationId: string): void {
  const record = entries.get(conversationId)
  if (!record) return
  clearSettle(record)
  releaseWaiters(record)
  entries.delete(conversationId)
}
