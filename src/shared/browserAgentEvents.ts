/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import zhCN from './locales/zh-CN.json' with { type: 'json' }
import enUS from './locales/en-US.json' with { type: 'json' }

/** Who currently owns the browser: the assistant, a paused assistant, or the user. */
export type BrowserAgentMode = 'ai' | 'paused' | 'user'

/** Mirrors real automation events; never inferred from a timer alone. */
export type BrowserAgentPhase = 'active' | 'waiting' | 'completed' | 'error'

/**
 * Single source of truth for every Agent Browser Control surface.
 * Every value corresponds to a real main-process event or an explicit user command.
 */
export type BrowserAgentStatus =
  | 'idle'
  | 'connecting'
  | 'thinking'
  | 'active'
  | 'waiting'
  | 'approval_required'
  | 'paused'
  | 'human_control'
  | 'completed'
  | 'error'

export type BrowserAgentAction =
  | 'list_tabs' | 'focus' | 'snapshot' | 'screenshot' | 'navigate' | 'click' | 'double_click' | 'hover' | 'fill'
  | 'press' | 'scroll' | 'upload' | 'back' | 'forward' | 'new_tab' | 'next_tab'
  | 'previous_tab' | 'close_tab' | 'none'

export type BrowserAgentCommand =
  | 'pause' | 'resume' | 'takeover' | 'return_control' | 'stop' | 'approve' | 'deny'

export interface BrowserAgentTrailEntry {
  id: string
  label: string
  status: 'running' | 'completed' | 'failed' | 'waiting'
  detail?: string
}

export interface BrowserAgentApproval {
  id: string
  purpose: string
  tool: string
  preview?: string
}

export interface BrowserAgentStep {
  current: number
  total: number
  title?: string
}

/**
 * A page this AI session actually attached to during the current task.
 * At most one entry has `active: true`: the single page being operated right
 * now. Open tabs the user created themselves are deliberately not listed.
 */
export interface BrowserAgentPage {
  id: string
  title: string
  url: string
  active: boolean
}

export interface BrowserAgentControlState {
  conversationId: string
  status: BrowserAgentStatus
  mode: BrowserAgentMode
  phase: BrowserAgentPhase
  task: string
  action: BrowserAgentAction
  detail?: string
  step?: BrowserAgentStep
  trail?: BrowserAgentTrailEntry[]
  approval?: BrowserAgentApproval
  pages?: BrowserAgentPage[]
  updatedAt: number
}

export function browserPageHost(url: string): string {
  try {
    return new URL(url).host || url
  } catch {
    return url
  }
}

/** All browser UI labels live in the shared locale catalogs, never in code. */
function overlayCatalog(language: string) {
  return (language.startsWith('zh') ? zhCN : enUS).browserAgent.overlay
}

export function browserActionLabel(action: BrowserAgentAction, language: string): string {
  return overlayCatalog(language).actions[action] ?? action
}

export function browserPhaseLabel(phase: BrowserAgentPhase, language: string): string {
  return overlayCatalog(language).phases[phase] ?? phase
}

export function browserModeLabel(mode: BrowserAgentMode, language: string): string {
  return overlayCatalog(language).modes[mode] ?? mode
}

export function browserStatusLabel(status: BrowserAgentStatus, language: string): string {
  return overlayCatalog(language).statuses[status] ?? status
}

/** Labels embedded into the injected overlay, which cannot import TS at runtime. */
export function browserAgentOverlayLabels(language: string) {
  const catalog = overlayCatalog(language)
  return {
    ...catalog,
    controlling: catalog.modes.ai,
    paused: catalog.modes.paused,
    user: catalog.modes.user,
    states: catalog.phases
  }
}
