/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const here = dirname(fileURLToPath(import.meta.url))
const read = (relative: string): string => readFileSync(join(here, '..', relative), 'utf8')
import {
  commandBrowserAgent,
  disposeBrowserAgentControl,
  getBrowserAgentControl,
  onBrowserAgentControlChanged,
  setBrowserAgentPages,
  setBrowserAgentStatus
} from './browserAgentControl.ts'
import { ControlledPages } from './browserControlledPages.ts'
import { browserAgentOverlayScript } from './browserAgentOverlayScript.ts'
import { browserAgentOverlayLabels, browserPageHost } from '../shared/browserAgentEvents.ts'

test('only the page AI is actually operating is active, and pages the user did not open with AI are not listed', () => {
  const tracked = new ControlledPages()
  const openTabs = [
    { id: 'user-1', title: 'My mail', url: 'https://mail.example/inbox' },
    { id: 'user-2', title: 'Docs', url: 'https://docs.example/a' },
    { id: 'user-3', title: 'News', url: 'https://news.example' }
  ]
  // Even with dozens of user tabs open, nothing is claimed until AI attaches.
  assert.equal(tracked.sync(openTabs, 'user-1'), undefined)

  const first = tracked.sync(openTabs, 'user-1', { attach: 'user-1' })
  assert.deepEqual(first, [{ id: 'user-1', title: 'My mail', url: 'https://mail.example/inbox', active: true }])
  assert.equal(tracked.sync(openTabs, 'user-1'), undefined, 'unchanged snapshots must not emit new state')

  // Same-tab navigation updates the title/URL without spawning a second entry.
  const navigated = tracked.sync(
    [{ ...openTabs[0], title: 'Search results', url: 'https://search.example/q=1' }, ...openTabs.slice(1)],
    'user-1'
  )
  assert.deepEqual(navigated, [{ id: 'user-1', title: 'Search results', url: 'https://search.example/q=1', active: true }])

  // A popup opened by the controlled tab becomes the single active page; the old one is marked as left.
  const withPopup = tracked.sync([...openTabs, { id: 'popup-1', title: 'Payment', url: 'https://pay.example/checkout' }], 'popup-1', { attach: 'popup-1' })
  assert.deepEqual(withPopup, [
    { id: 'popup-1', title: 'Payment', url: 'https://pay.example/checkout', active: true },
    { id: 'user-1', title: 'My mail', url: 'https://mail.example/inbox', active: false }
  ])

  // Closing a tracked page removes it from the list.
  const closed = tracked.sync(openTabs, 'user-1')
  assert.deepEqual(closed?.map(page => page.id), ['user-1'])
})

test('a user switching to their own tab does not mark that tab as AI-controlled', () => {
  const tracked = new ControlledPages()
  const tabs = [
    { id: 'ai-1', title: 'Form', url: 'https://form.example' },
    { id: 'user-9', title: 'Bank', url: 'https://bank.example' }
  ]
  tracked.sync(tabs, 'ai-1', { attach: 'ai-1' })
  const switched = tracked.sync(tabs, 'user-9')
  assert.deepEqual(switched, [{ id: 'ai-1', title: 'Form', url: 'https://form.example', active: false }])
})

test('controlled page snapshots flow through the unified control state and survive commands', () => {
  const id = 'control-pages'
  disposeBrowserAgentControl(id)
  const seen: number[] = []
  const off = onBrowserAgentControlChanged(state => { if (state.conversationId === id) seen.push(state.pages?.length ?? -1) })
  const pages = [
    { id: 'tab-1', title: 'Home', url: 'https://home.example', active: true },
    { id: 'tab-2', title: 'Details', url: 'https://details.example', active: false }
  ]
  setBrowserAgentStatus(id, 'active', { task: 'Fill the form' })
  setBrowserAgentPages(id, pages)
  assert.deepEqual(getBrowserAgentControl(id).pages, pages)
  setBrowserAgentPages(id, pages)
  assert.deepEqual(seen, [-1, 2], 'identical page snapshots must not notify listeners again')

  assert.equal(commandBrowserAgent(id, 'pause').pages?.length, 2, 'pausing must not erase which pages were taken over')
  assert.equal(commandBrowserAgent(id, 'resume').pages?.length, 2)
  setBrowserAgentPages(id, [])
  assert.deepEqual(getBrowserAgentControl(id).pages, [])
  off()
  disposeBrowserAgentControl(id)
})

test('overlay labels name the current page and host helpers are shared', () => {
  assert.equal(browserPageHost('https://pay.example/checkout?id=1'), 'pay.example')
  assert.equal(browserPageHost('about:blank'), 'about:blank')
  const zh = browserAgentOverlayLabels('zh-CN')
  assert.equal(zh.pagesTitle, '知言正在接管的页面')
  assert.equal(zh.currentPage, '正在操作')
  assert.equal(zh.awayPage, '已离开')
  const en = browserAgentOverlayLabels('en')
  assert.equal(en.pagesTitle, 'Pages Zhiyan is taking over')
  assert.equal(en.currentPage, 'Active')
  assert.equal(en.awayPage, 'Left')
})

test('overlay drops the active takeover badge and effects as soon as AI moves to another page', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN', pageId: 'tab-a' })
  const body = script.match(/function setState\(state\) \{([\s\S]*?)\n  \}\n\n  function sendCommand/)?.[1]
  assert.ok(body, 'setState body must exist')
  const element = () => {
    const attrs = new Map<string, string>()
    return {
      attrs, textContent: '', hidden: false, style: { width: '' },
      setAttribute: (key: string, value: string) => attrs.set(key, value),
      removeAttribute: (key: string) => attrs.delete(key),
      getAttribute: (key: string) => attrs.get(key) ?? null
    }
  }
  const host = element()
  const card = element()
  const stateEl = element()
  const taskEl = element()
  const actionEl = element()
  const stepEl = element()
  const stepText = element()
  const stepBar = element()
  const approvalEl = element()
  const approvalText = element()
  const hintEl = element()
  const buttons = ['pause', 'resume', 'takeover', 'return_control', 'stop', 'approve', 'deny']
    .map(cmd => Object.assign(element(), { getAttribute: () => cmd, disabled: false }))
  let motionStopped = 0
  let renderedPages: unknown[] = []
  const setState = new Function(
    'host', 'card', 'stateEl', 'taskEl', 'actionEl', 'stepEl', 'stepText', 'stepBar',
    'approvalEl', 'approvalText', 'renderPages', 'renderTrail', 'buttons', 'hintEl',
    'LABELS', 'PAGE_ID', 'setOpen', 'stopMotion', 'userToggled', 'currentMode',
    `return function setState(state){${body}}`
  )(
    host, card, stateEl, taskEl, actionEl, stepEl, stepText, stepBar,
    approvalEl, approvalText, (pages: unknown[]) => { renderedPages = pages ?? [] }, () => {},
    buttons, hintEl, browserAgentOverlayLabels('zh-CN'), 'tab-a', () => {}, () => { motionStopped++ }, false, 'ai'
  ) as (state: Record<string, unknown>) => void
  const pages = [
    { id: 'tab-a', title: 'A', url: 'https://a.example', active: true },
    { id: 'tab-b', title: 'B', url: 'https://b.example', active: false }
  ]
  setState({ status: 'active', mode: 'ai', phase: 'active', action: 'click', pages })
  assert.equal(host.getAttribute('data-active'), '1')
  assert.equal(host.getAttribute('data-away'), null)
  assert.equal(stateEl.textContent, '正在执行')
  assert.deepEqual(renderedPages, pages)

  setState({ status: 'active', mode: 'ai', phase: 'active', action: 'click', pages: pages.map(p => ({ ...p, active: p.id === 'tab-b' })) })
  assert.equal(host.getAttribute('data-active'), null)
  assert.equal(host.getAttribute('data-away'), '1')
  assert.equal(stateEl.textContent, '已离开')
  assert.match(hintEl.textContent, /不再被操作/)
  assert.equal(buttons.find(b => b.getAttribute() === 'pause')?.hidden, true)
  assert.equal(buttons.find(b => b.getAttribute() === 'stop')?.hidden, false)
  assert.ok(motionStopped >= 1, 'leaving the active page must stop ghost cursor and page effects')
})

test('desktop composer shows which pages AI took over, with the active page highlighted', () => {
  const bar = read('renderer/src/AgentBrowserPagesBar.tsx')
  const app = read('renderer/src/App.tsx')
  const quick = read('renderer/src/QuickChat.tsx')
  const css = read('renderer/src/styles.css')
  const zh = JSON.parse(read('shared/locales/zh-CN.json')) as Record<string, Record<string, string>>
  const en = JSON.parse(read('shared/locales/en-US.json')) as Record<string, Record<string, string>>

  assert.match(bar, /onBrowserAgentControlChanged/)
  assert.match(bar, /getBrowserAgentControl\(conversationId\)/)
  assert.match(bar, /page\.active \? t\('browserPages\.current'\) : t\('browserPages\.left'\)/)
  assert.match(bar, /VISIBLE_PAGES = 4/, 'dozens of pages must stay collapsed, not flood the composer')
  assert.match(app, /<AgentBrowserPagesBar conversationId=\{activeConversation\?\.id\} \/>/)
  assert.match(quick, /<AgentBrowserPagesBar conversationId=\{conversation\?\.id\} \/>/)
  assert.match(css, /\.agent-browser-pages-list li\.is-active\{/)
  assert.deepEqual(Object.keys(zh.browserPages), Object.keys(en.browserPages))
  assert.equal(zh.browserPages.title, '知言正在接管页面')
  assert.equal(en.browserPages.title, 'Zhiyan is taking over pages')
  assert.doesNotMatch(zh.browserPages.title, /AI/)
  assert.doesNotMatch(en.browserPages.title, /\bAI\b/)
})

test('desktop browser takeover bar uses one compact row by default and expands on demand', () => {
  const bar = read('renderer/src/AgentBrowserPagesBar.tsx')
  const css = read('renderer/src/styles.css')

  assert.match(bar, /useState\(false\)/, 'page list must start collapsed')
  assert.match(bar, /setExpanded\(/, 'user must be able to open the full page list')
  assert.match(bar, /aria-expanded=\{expanded\}/, 'the count chip must expose its expanded state')
  assert.match(bar, /\{expanded && \(/, 'the page list must not occupy composer space by default')
  assert.match(css, /\.agent-browser-pages-head\{[^}]*height:24px/, 'the default bar must be a single slim row')
  assert.doesNotMatch(css, /\.agent-browser-pages\{[^}]*padding:8px 10px/, 'the old tall card padding must be gone')
})
