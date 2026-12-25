/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Globe } from 'lucide-react'

import type { BrowserAgentControlState } from '@shared/browserAgentEvents'
import { browserPageHost, browserStatusLabel } from '@shared/browserAgentEvents'

const VISIBLE_PAGES = 4

interface AgentBrowserPagesBarProps {
  conversationId?: string
}

/**
 * Answers one question at a glance: which pages is the AI actually taking over
 * right now? Only pages the AI attached to are listed, with the single active
 * page highlighted and previously left pages shown as dimmed history.
 */
export function AgentBrowserPagesBar({ conversationId }: AgentBrowserPagesBarProps) {
  const { t, i18n } = useTranslation()
  const [control, setControl] = useState<BrowserAgentControlState | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let alive = true
    void window.gllm.getBrowserAgentControl(conversationId).then(state => {
      if (alive) setControl(state ?? null)
    }).catch(() => {})
    const off = window.gllm.onBrowserAgentControlChanged(state => {
      if (!conversationId || state.conversationId === conversationId) setControl(state)
    })
    return () => { alive = false; off() }
  }, [conversationId])

  const pages = control?.pages ?? []
  if (pages.length === 0) return null
  const activePage = pages.find(page => page.active) ?? pages[0]
  const visible = pages.slice(0, VISIBLE_PAGES)
  const hidden = pages.length - visible.length

  return (
    <section className={`agent-browser-pages${expanded ? ' is-expanded' : ''}`} role="status" aria-live="polite" aria-label={t('browserPages.title')}>
      <div className="agent-browser-pages-head">
        <span className="agent-browser-pages-icon"><Globe size={12} /></span>
        <strong>{t('browserPages.title')}</strong>
        <span className="agent-browser-pages-active" title={activePage.url}>
          <span className="agent-browser-pages-dot" aria-hidden="true" />
          <span className="agent-browser-pages-name">{activePage.title}</span>
          <span className="agent-browser-pages-host">{browserPageHost(activePage.url)}</span>
        </span>
        <span className="agent-browser-pages-status">{control ? browserStatusLabel(control.status, i18n.language) : ''}</span>
        <button
          type="button"
          className="agent-browser-pages-count"
          aria-expanded={expanded}
          title={t('browserPages.title')}
          onClick={() => setExpanded(value => !value)}
        >{t('browserPages.count', { count: pages.length })}</button>
      </div>
      {expanded && (
        <ul className="agent-browser-pages-list">
          {visible.map(page => (
            <li key={page.id} className={page.active ? 'is-active' : ''} title={page.url}>
              <span className="agent-browser-pages-dot" aria-hidden="true" />
              <span className="agent-browser-pages-name">{page.title}</span>
              <span className="agent-browser-pages-host">{browserPageHost(page.url)}</span>
              <span className="agent-browser-pages-tag">{page.active ? t('browserPages.current') : t('browserPages.left')}</span>
            </li>
          ))}
          {hidden > 0 && <li className="agent-browser-pages-more">+{hidden}</li>}
        </ul>
      )}
    </section>
  )
}
