/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import type { BrowserAgentPage } from '../shared/browserAgentEvents.ts'
import { browserPageHost } from '../shared/browserAgentEvents.ts'

export interface ControlledPageTab {
  id: string
  title?: string
  url: string
}

export interface ControlledPagesSyncOptions {
  /** Add this target to the set of pages AI has actually taken over. */
  attach?: string
  /** Clear the whole list (browser session ended). */
  clear?: boolean
}

function pageLabel(tab: ControlledPageTab): { title: string; url: string } {
  const url = String(tab.url || '').slice(0, 400)
  const host = browserPageHost(url)
  const title = (tab.title?.trim() || host || 'about:blank').slice(0, 120)
  return { title, url }
}

/**
 * Reconciles AI-taken-over pages against the real open CDP tabs. Only targets
 * explicitly attached by AI ever enter the map, so a browser with dozens of
 * user-owned tabs never turns into dozens of "AI is controlling this" badges.
 */
export class ControlledPages {
  private readonly pages = new Map<string, { title: string; url: string }>()
  private signature = '[]'

  sync(tabs: ControlledPageTab[], activeId?: string, options: ControlledPagesSyncOptions = {}): BrowserAgentPage[] | undefined {
    if (options.clear) {
      this.pages.clear()
      this.signature = ''
      return []
    }
    const open = new Map(tabs.map(tab => [tab.id, tab]))
    for (const id of [...this.pages.keys()]) if (!open.has(id)) this.pages.delete(id)
    if (options.attach && open.has(options.attach)) this.pages.set(options.attach, pageLabel(open.get(options.attach)!))
    for (const id of [...this.pages.keys()]) {
      const tab = open.get(id)
      if (tab) this.pages.set(id, pageLabel(tab))
    }
    const result: BrowserAgentPage[] = [...this.pages]
      .map(([id, label]) => ({ id, ...label, active: id === activeId }))
      .sort((a, b) => Number(b.active) - Number(a.active))
    const signature = JSON.stringify(result)
    if (signature === this.signature) return undefined
    this.signature = signature
    return result
  }
}
