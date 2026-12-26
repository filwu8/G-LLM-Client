/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { browserAgentOverlayScript, AGENT_CONTROL_BINDING } from './browserAgentOverlayScript.ts'
import { browserActionScript } from './agentBrowserScript.ts'
import { BrowserOverlayBridge } from './browserAgentOverlay.ts'

class FakeSocket {
  readonly sent: string[] = []
  private readonly listeners = new Map<string, Set<(event?: unknown) => void>>()
  on(type: string, handler: (event?: unknown) => void): void {
    let set = this.listeners.get(type)
    if (!set) { set = new Set(); this.listeners.set(type, set) }
    set.add(handler)
  }
  once(type: string, handler: (event?: unknown) => void): void { this.on(type, handler) }
  emit(type: string, event?: unknown): void {
    for (const handler of this.listeners.get(type) ?? []) handler(event)
  }
  send(data: string): void {
    this.sent.push(data)
    const message = JSON.parse(data) as { id?: number }
    if (message.id !== undefined) queueMicrotask(() => this.emit('message', JSON.stringify({ id: message.id, result: {} })))
  }
  close(): void { this.emit('close') }
  messages(): Array<{ id?: number; method?: string; params?: Record<string, unknown> }> {
    return this.sent.map(raw => JSON.parse(raw))
  }
}

test('injected overlay is self-contained, idempotent and click-transparent', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  new Function(script)
  assert.match(script, /if \(existing\) \{ return; \}/)
  assert.match(script, /pointer-events:none/)
  assert.match(script, /pointer-events:auto/)
  assert.match(script, /#e8bd63/)
  assert.match(script, /rgba\(139,124,255/)
  assert.match(script, /data-cmd="pause"/)
  assert.match(script, /data-cmd="takeover"/)
  assert.match(script, /data-cmd="resume"/)
  assert.ok(!script.includes('setInterval'), 'no decorative animation may pretend an action happened')
  assert.ok(script.includes('globalThis[KEY] = api'))
})

test('the overlay only names real automation events', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'en' })
  for (const type of ['move', 'click', 'input', 'key', 'page', 'clear', 'state']) {
    assert.match(script, new RegExp("event\\.type === '" + type + "'"))
  }
  assert.match(script, /知言|Zhiyan/)
})

test('bridge installs a control channel and routes only this conversation commands', async () => {
  const socket = new FakeSocket()
  const seen: Array<{ url: string; headers?: Record<string, string> }> = []
  const commands: string[] = []
  const bridge = new BrowserOverlayBridge('task-1', 'zh-CN', command => commands.push(command), {
    socketFactory: (url, headers) => {
      seen.push({ url, headers })
      return socket
    }
  })
  try {
    const attached = bridge.attach('ws://127.0.0.1:9222/devtools/page/1', { 'x-devtools-auth-token': 'secret-token' })
    socket.emit('open')
    assert.equal(await attached, true)
    assert.deepEqual(seen[0], { url: 'ws://127.0.0.1:9222/devtools/page/1', headers: { 'x-devtools-auth-token': 'secret-token' } })
    const methods = socket.messages().map(message => message.method)
    assert.ok(methods.includes('Runtime.addBinding'))
    assert.ok(methods.includes('Page.addScriptToEvaluateOnNewDocument'))
    const binding = socket.messages().find(message => message.method === 'Runtime.addBinding')
    assert.equal((binding?.params as { name?: string } | undefined)?.name, AGENT_CONTROL_BINDING)

    socket.emit('message', JSON.stringify({ method: 'Runtime.bindingCalled', params: { name: AGENT_CONTROL_BINDING, payload: JSON.stringify({ conversationId: 'other', command: 'pause' }) } }))
    assert.deepEqual(commands, [], 'another task must not be controlled from this page')
    socket.emit('message', JSON.stringify({ method: 'Runtime.bindingCalled', params: { name: AGENT_CONTROL_BINDING, payload: JSON.stringify({ conversationId: 'task-1', command: 'takeover' }) } }))
    assert.deepEqual(commands, ['takeover'])

    await bridge.emit({ type: 'click', x: 12, y: 34 })
    const evaluate = socket.messages().filter(message => message.method === 'Runtime.evaluate').at(-1)
    assert.match(String((evaluate?.params as { expression?: string } | undefined)?.expression), /"type":"click"\,"x":12\,"y":34/)
  } finally {
    bridge.detach()
  }
})

test('bridge will not emit before a real page connection exists', async () => {
  const bridge = new BrowserOverlayBridge('task-2', 'zh-CN', () => {})
  await bridge.emit({ type: 'click', x: 1, y: 1 })
  assert.equal(bridge.installed, false)
  assert.equal(await bridge.rectForRef('ref-1'), undefined)
})

test('gold gradient frame marks active AI control and shadow host styles actually apply', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  for (const side of ['top', 'right', 'bottom', 'left']) {
    assert.match(script, new RegExp('\\.gllm-edge-' + side + '\\{[^}]*linear-gradient'))
  }
  assert.match(script, /#f7dfa8/)
  assert.match(script, /:host\(\[data-active="1"\]\) \.gllm-edge\{opacity:1/)
  assert.match(script, /:host\(\.gllm-light\)\{/)
  assert.match(script, /\.gllm-details/)
  assert.match(script, /\.gllm-card:hover[\s\S]*\.gllm-card\[data-open="1"\]/)
})

test('overlay renders the brand icon, flowing edge, draggable panel, trail and approval controls', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN', brandIcon: 'data:image/png;base64,AAAA' })
  new Function(script)
  assert.match(script, /data:image\/png;base64,AAAA/)
  assert.match(script, /gllm-flow/)
  assert.match(script, /data-cmd="stop"/)
  assert.match(script, /data-cmd="approve"/)
  assert.match(script, /data-cmd="deny"/)
  assert.match(script, /data-cmd="return_control"/)
  assert.match(script, /gllm-trail/)
  assert.match(script, /gllm-dragging/)
  assert.match(script, /prefers-reduced-motion/)
})

test('the browser control panel lives at the controlled page top-right, not in the app bottom-right', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  assert.match(script, /\.gllm-card\{position:absolute;top:12px;right:12px/)
  assert.match(script, /if \(!userToggled\) setOpen\(true, false\)/)
  assert.match(script, /LABELS\.statuses\[status\] \|\| LABELS\.capsule\[status\]/)
  assert.match(script, /setOpen\(card\.getAttribute\('data-open'\) !== '1', true\)/)

  const app = readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8')
  assert.ok(!app.includes('BrowserAgentControlChip'), 'no duplicate control chip in the app window')
  assert.ok(!css.includes('.browser-agent-chip'), 'no fixed bottom-right chip style in the app window')
})

test('control buttons stay visible and readable across navigation and completion', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  assert.match(script, /<aside class="gllm-card" role="status" data-open="1">/)
  assert.ok(!script.includes("setOpen(status !== 'completed'"), 'completion must not collapse the control bar')
  assert.match(script, /\.gllm-controls\{position:sticky;bottom:0/)
  assert.match(script, /\.gllm-controls button\{flex:1 1 calc\(50% - 3px\)/)
  assert.match(script, /white-space:normal/)
  assert.match(script, /max-height:min\(72vh,640px\)/)
  assert.match(script, /show\('takeover', currentMode === 'ai' && status !== 'approval_required'\)/)
  assert.match(script, /show\('stop', status !== 'human_control' && status !== 'approval_required'\)/)
})

test('operation log bullets do not inherit the ghost cursor trail dot positioning', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  assert.match(script, /\.gllm-trail-dot\{position:absolute;width:7px;height:7px;margin:-3\.5px 0 0 -3\.5px/)
  assert.match(script, /\.gllm-log-dot\{width:6px;height:6px;flex:none;margin:4px 0 0;border-radius:50%;background:var\(--g-muted\);opacity:\.65;filter:none\}/)
  assert.ok(!/\.gllm-trail-list li\[data-status="(?:running|completed|failed)"\] \.gllm-trail-dot/.test(script),
    'log status rules must target the log bullet class, not the cursor trail class')
  assert.match(script, /dot\.className = 'gllm-log-dot'/)
  const logDotCss = script.match(/\.gllm-log-dot\{([^}]*)\}/)?.[1] ?? ''
  assert.ok(!logDotCss.includes('position:absolute'), 'log bullets must stay in the flex flow')
  assert.ok(!/margin-left:\s*-/.test(logDotCss), 'log bullets must not bleed past the panel padding')
  assert.match(script, /\.gllm-trail-list li\{display:flex;align-items:flex-start;gap:7px/)
})

test('top-right card uses translucent frosted glass instead of an opaque panel', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  const panelAlpha = (css: string) => {
    const m = css.match(/--g-panel:rgba\(\d+,\d+,\d+,\.(\d+)\)/)
    return m ? Number(m[1]) / 100 : 1
  }
  const darkHost = script.match(/:host\{[^}]*\}/)?.[0] ?? ''
  const lightHost = script.match(/:host\(\.gllm-light\)\{[^}]*\}/)?.[0] ?? ''
  assert.ok(panelAlpha(darkHost) <= 0.55, 'dark panel must be translucent enough to show backdrop blur')
  assert.ok(panelAlpha(lightHost) <= 0.55, 'light panel must be translucent enough to show backdrop blur')
  const card = script.match(/\.gllm-card\{([^}]*)\}/)?.[1] ?? ''
  assert.match(card, /background:var\(--g-panel\)/)
  assert.match(card, /-webkit-backdrop-filter:blur\(\d+px\) saturate\(\d+%\)/)
  assert.match(card, /(?:^|;)backdrop-filter:blur\(\d+px\) saturate\(\d+%\)/)
  // The button bar shares the card's single frosted-glass layer: a second opaque
  // background plus nested backdrop-filter made it look solid and dark.
  const controls = script.match(/\.gllm-controls\{([^}]*)\}/)?.[1] ?? ''
  assert.match(controls, /(?:^|;)background:transparent(?:;|$)/)
  assert.doesNotMatch(controls, /backdrop-filter/)
  assert.doesNotMatch(script, /--g-panel-bar/)
})

test('operation log keeps the user scroll position unless already pinned to bottom', () => {
  const script = browserAgentOverlayScript({ conversationId: 'c1', language: 'zh-CN' })
  const body = script.match(/function renderTrail\(entries\) \{([\s\S]*?)\n  \}\n\n  function setState/)?.[1]
  assert.ok(body, 'renderTrail body must exist')
  let height = 0
  const list = {
    clientHeight: 110,
    scrollTop: 0,
    get scrollHeight() { return height },
    set textContent(_value: string) { height = 0 },
    appendChild(_el: unknown) { height += 30 }
  }
  const count = { textContent: '' }
  const factory = new Function('trailList', 'trailCount', `var renderedTrailKey = '';\nvar document = { createElement: function () { return { setAttribute: function () {}, appendChild: function () {} }; } };\nfunction renderTrail(entries){${body}}\nreturn renderTrail;`)
  const renderTrail = factory(list, count) as (entries: unknown[]) => void
  const items = Array.from({ length: 12 }, (_, i) => ({ id: `e${i}`, status: 'completed', label: `step ${i}` }))

  renderTrail(items)
  assert.equal(list.scrollTop, list.scrollHeight, 'initial render follows the latest entries')

  list.scrollTop = 40
  renderTrail(items)
  assert.equal(list.scrollTop, 40, 'unchanged trail must not rebuild or reset scroll')

  renderTrail([...items.slice(1), { id: 'e12', status: 'running', label: 'step 12' }])
  assert.equal(list.scrollTop, 40, 'new entries must not yank a user reading earlier logs back to bottom')

  list.scrollTop = list.scrollHeight - list.clientHeight
  renderTrail([...items.slice(2), { id: 'e13', status: 'running', label: 'step 13' }])
  assert.equal(list.scrollTop, list.scrollHeight, 'users pinned to the bottom still auto-follow new entries')
})

test('bridge replays the latest control state when attaching to a new target', async () => {
  const socket = new FakeSocket()
  const bridge = new BrowserOverlayBridge('task-3', 'zh-CN', () => {}, { socketFactory: () => socket })
  const state = {
    conversationId: 'task-3', status: 'paused' as const, mode: 'paused' as const, phase: 'waiting' as const,
    task: 'Check pricing', action: 'navigate' as const, updatedAt: 1
  }
  await bridge.emit({ type: 'state', state })
  assert.equal(socket.messages().filter(message => message.method === 'Runtime.evaluate').length, 0)

  const attached = bridge.attach('ws://127.0.0.1:9222/devtools/page/2')
  socket.emit('open')
  assert.equal(await attached, true)
  const evals = socket.messages().filter(message => message.method === 'Runtime.evaluate').map(message => String(message.params?.expression ?? ''))
  assert.ok(evals.some(expression => expression.includes('__gllmAgentOverlay.directive(') && expression.includes('"status":"paused"')))
})

test('new-document script waits for DOM and replays state on same-tab navigation', async () => {
  const socket = new FakeSocket()
  const bridge = new BrowserOverlayBridge('task-4', 'zh-CN', () => {}, { socketFactory: () => socket })
  const state = {
    conversationId: 'task-4', status: 'active' as const, mode: 'ai' as const, phase: 'active' as const,
    task: '打开新网址', action: 'navigate' as const, updatedAt: 2
  }
  await bridge.emit({ type: 'state', state })
  const attached = bridge.attach('ws://127.0.0.1:9222/devtools/page/4')
  socket.emit('open')
  assert.equal(await attached, true)

  const injected = socket.messages().find(message => message.method === 'Page.addScriptToEvaluateOnNewDocument')
  assert.ok(injected, 'new-document script must be installed')
  const source = String(injected.params?.source ?? '')
  assert.match(source, /function boot\(\)/)
  assert.match(source, /document\.body\|\|document\.documentElement/, 'must survive document-start execution')
  assert.match(source, /DOMContentLoaded/, 'must defer mounting until the DOM exists')
  assert.match(source, /appendChild\(host\)/)

  const countDirectives = () => socket.messages().filter(message =>
    message.method === 'Runtime.evaluate' && String(message.params?.expression ?? '').includes('__gllmAgentOverlay.directive(')
  ).length
  const before = countDirectives()
  socket.emit('message', JSON.stringify({ method: 'Page.domContentEventFired', params: {} }))
  socket.emit('message', JSON.stringify({ method: 'Page.loadEventFired', params: {} }))
  const replays = socket.messages().filter(message =>
    message.method === 'Runtime.evaluate' && String(message.params?.expression ?? '').includes('__gllmAgentOverlay.directive(')
  ).slice(before)
  assert.ok(replays.length >= 1, 'state must be replayed after user navigation')
  assert.ok(replays.every(message => String(message.params?.expression ?? '').includes('"status":"active"')))
})

test('overlay follows the active tab across navigation, new tabs and status changes', () => {
  const cdp = readFileSync(new URL('./browserCdp.ts', import.meta.url), 'utf8')
  const sync = cdp.match(/async syncOverlay\(tabRef\?: string, refreshActive = false, signal\?: AbortSignal\)[\s\S]*?\r?\n  \}\r?\n/)?.[0] ?? ''
  assert.ok(sync.length > 0, 'syncOverlay must exist')
  assert.match(sync, /this\.runtime\.listTabs\(signal\)/, 'discover newly created targets')
  assert.match(sync, /this\.overlay\.attach\(tab\.wsUrl, this\.runtime\.authHeaders\(\), tab\.id, signal\)/)
  assert.match(sync, /await this\.refreshControlledPages\(\)/, 'syncOverlay must publish the real controlled-page list')
  assert.match(cdp, /void session\.syncOverlay\(undefined, true\)\.then\(\(\) => session\.pushState\(state\)\)/)
  assert.match(cdp, /await this\.syncOverlay\(followPopup \? undefined : tabRef, true, signal\)/)
  for (const method of ['listTabs', 'focus', 'newTab', 'closeTab', 'stepTab']) {
    const body = cdp.match(new RegExp('private async ' + method + '\\([^)]*\\)[\\s\\S]*?\\r?\\n  \\}\\r?\\n'))?.[0] ?? ''
    assert.match(body, /this\.syncOverlay\(/, `${method} must re-attach the overlay`)
  }
})

test('popups opened by the controlled tab inherit the takeover overlay, unrelated tabs do not', async () => {
  const cdp = readFileSync(new URL('./browserCdp.ts', import.meta.url), 'utf8')
  const watchBody = cdp.match(/private async watchPopupTargets\(\): Promise<void> \{([\s\S]*?)\r?\n  \}\r?\n/)?.[1]
  const followBody = cdp.match(/private async followActiveTab\(\): Promise<void> \{([\s\S]*?)\r?\n  \}\r?\n/)?.[1]
  assert.ok(watchBody, 'watchPopupTargets must exist')
  assert.ok(followBody, 'followActiveTab must exist')
  const sessionClass = stripTypeScriptTypes(`class __Session {
    async watchPopupTargets() { ${watchBody} }
    async followActiveTab() { ${followBody} }
    async preAttachOverlay() { this.preAttachCalls.push('pre') }
  }`)

  let createdHandler: ((params: unknown) => void) | undefined
  const commands: string[] = []
  const preAttachCalls: string[] = []
  let closed = false
  const activations: string[] = []
  const monitor = {
    on: (method: string, handler: (params: unknown) => void) => { if (method === 'Target.targetCreated') createdHandler = handler },
    send: async (method: string, params?: Record<string, unknown>) => {
      commands.push(method)
      if (method === 'Target.activateTarget') activations.push(String(params?.targetId))
    },
    close: () => { closed = true }
  }
  const tabs = [
    { id: 'tab-a', url: 'https://a.example', title: 'A', wsUrl: 'ws://a' },
    { id: 'popup-1', url: 'https://b.example', title: 'B', wsUrl: 'ws://b' }
  ]
  const followCalls: string[] = []
  const Session = new Function('monitor', 'tabs', 'getBrowserAgentControl', `${sessionClass}; return __Session`)(
    monitor, tabs, () => ({ conversationId: 'c1', status: 'active' })
  ) as new () => {
    conversationId: string
    runtime: { activeTargetId?: string; browserClient(): Promise<unknown>; listTabs(): Promise<unknown[]> }
    targetMonitor?: { close(): void }
    overlayTargetId?: string
    preAttachCalls: string[]
    watchPopupTargets(): Promise<void>
    syncOverlay(ref: string | undefined, refresh: boolean): Promise<void>
    pushState(state: { conversationId: string }): Promise<void>
    dispose(): void
  }
  const session = new Session()
  session.conversationId = 'c1'
  session.preAttachCalls = preAttachCalls
  session.runtime = { activeTargetId: 'tab-a', browserClient: async () => monitor, listTabs: async () => tabs }
  session.overlayTargetId = 'tab-a'
  session.syncOverlay = async (ref, refresh) => { followCalls.push('sync:' + String(ref) + ':' + String(refresh)) }
  session.pushState = async state => { followCalls.push('state:' + String(state.conversationId)) }
  session.dispose = () => { session.targetMonitor?.close(); session.targetMonitor = undefined }
  await session.watchPopupTargets()
  assert.ok(createdHandler, 'must subscribe to Target.targetCreated')
  assert.ok(commands.includes('Target.setDiscoverTargets'), 'must enable target discovery')
  assert.deepEqual(preAttachCalls, ['pre'], 'overlay must be pre-installed when target discovery starts')

  createdHandler!({ targetInfo: { targetId: 'other', type: 'page', openerId: 'unrelated' } })
  assert.equal(session.runtime.activeTargetId, 'tab-a', 'tabs opened by the user must not steal the controlled tab')
  assert.deepEqual(followCalls, [], 'user-opened tabs must not re-attach the overlay')
  assert.deepEqual(activations, [], 'AI must never switch to a tab the user opened by mistake')

  createdHandler!({ targetInfo: { targetId: 'popup-1', type: 'page', openerId: 'tab-a' } })
  assert.equal(session.runtime.activeTargetId, 'popup-1', 'a popup from the controlled tab must inherit AI control')
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(followCalls, ['sync:undefined:true', 'state:c1'], 'overlay must re-attach and replay state onto the popup')
  session.dispose()
  assert.equal(closed, true, 'dispose must release the browser-level monitor')
})

test('ref clicks dispatch a real user gesture and keep control safety checks', () => {
  const cdp = readFileSync(new URL('./browserCdp.ts', import.meta.url), 'utf8')
  const clickBody = cdp.match(/private async pointerAction\(tabRef: string, observation: string, args: Record<string, unknown>, action: 'click' \| 'double_click' \| 'hover', signal\?: AbortSignal\): Promise<BrowserCdpResult> \{([\s\S]*?)\r?\n  \}\r?\n/)?.[1]
  assert.ok(clickBody, 'pointerAction must exist')
  assert.match(clickBody, /action: 'clickPoint'/, 'ref clicks must resolve a viewport point')
  assert.match(clickBody, /Input\.dispatchMouseEvent/, 'ref clicks must use a real user gesture so popups are not blocked')
  assert.match(clickBody, /type: 'mouseMoved'/, 'hover must dispatch a real pointer move')
  assert.match(clickBody, /clickCount = action === 'double_click' \? 2 : 1/, 'double_click must dispatch clickCount 2')

  class FakeHTMLElement {}
  class FakeAnchorElement extends FakeHTMLElement {}
  class FakeInputElement extends FakeHTMLElement {}
  const script = browserActionScript({ action: 'clickPoint', ref: 'tok-1', token: 'tok' })
  const run = (element: unknown, hit: unknown) => {
    const doc = { elementFromPoint: () => hit, querySelector: () => null }
    const globalState = {
      __gllmBrowser: {
        url: 'https://a.example/',
        refs: new Map([['tok-1', { element, signature: JSON.stringify(['BUTTON', '提交', null, null, null]) }]])
      }
    }
    return new Function('document', 'location', 'globalThis', 'HTMLElement', 'HTMLAnchorElement', 'HTMLInputElement', 'getComputedStyle', 'innerWidth', 'innerHeight', `return ${script}`)(
      doc, { href: 'https://a.example/' }, globalState,
      FakeHTMLElement, FakeAnchorElement, FakeInputElement,
      () => ({ visibility: 'visible', display: 'block', opacity: '1', clip: 'auto', clipPath: 'none' }),
      1280, 800
    ) as { ok: boolean; value?: { x: number; y: number }; error?: string }
  }
  const makeElement = (overrides: Record<string, unknown> = {}) => Object.assign(new FakeHTMLElement(), {
    tagName: 'BUTTON', isConnected: true, innerText: '提交',
    getAttribute: () => null, getClientRects: () => [{}],
    scrollIntoView: () => {}, getBoundingClientRect: () => ({ left: 100, top: 200, width: 80, height: 40, right: 180, bottom: 240 }),
    contains: () => false, closest: () => null, ...overrides
  })
  const element = makeElement()
  const result = run(element, element)
  assert.equal(result.ok, true)
  assert.deepEqual(result.value, { x: 140, y: 220 })

  const covered = run(element, makeElement({ tagName: 'DIV' }))
  assert.equal(covered.ok, false)
  assert.match(covered.error ?? '', /covered/)
})

test('ref clicks collapse an overlapping takeover card instead of hitting the overlay', () => {
  class FakeHTMLElement {}
  class FakeAnchorElement extends FakeHTMLElement {}
  const element = Object.assign(new FakeHTMLElement(), {
    tagName: 'HE-BUTTON', isConnected: true, innerText: '开始更新',
    getAttribute: () => null, getClientRects: () => [{}],
    scrollIntoView: () => {}, getBoundingClientRect: () => ({ left: 863, top: 384, width: 98, height: 32, right: 961, bottom: 416 }),
    contains: () => false, closest: () => null
  })
  const card = {
    attrs: new Map([['data-open', '1']]), style: {} as Record<string, string>, offsetWidth: 340,
    getAttribute(name: string) { return this.attrs.get(name) ?? null },
    setAttribute(name: string, value: string) { this.attrs.set(name, value) },
    querySelector: () => null,
    getBoundingClientRect: () => ({ left: 692, top: 12, width: 340, height: 457, right: 1032, bottom: 469 })
  }
  const overlay = { shadowRoot: { querySelector: (selector: string) => selector === '.gllm-card' ? card : null } }
  const script = browserActionScript({ action: 'clickPoint', ref: 'tok-1', token: 'tok' })
  const doc = {
    querySelector: (selector: string) => selector === '.gllm-agent-ui' ? overlay : null,
    elementFromPoint: () => card.getAttribute('data-open') === '1' ? overlay : element
  }
  const globalState = {
    __gllmBrowser: {
      url: 'https://partner.microsoft.com/dashboard',
      refs: new Map([['tok-1', { element, signature: JSON.stringify(['HE-BUTTON', '开始更新', null, null, null]) }]])
    }
  }
  const result = new Function('document', 'location', 'globalThis', 'HTMLElement', 'HTMLAnchorElement', 'HTMLInputElement', 'getComputedStyle', 'innerWidth', 'innerHeight', `return ${script}`)(
    doc, { href: 'https://partner.microsoft.com/dashboard' }, globalState,
    FakeHTMLElement, FakeAnchorElement, FakeHTMLElement,
    () => ({ visibility: 'visible', display: 'block', opacity: '1', clip: 'auto', clipPath: 'none' }),
    1044, 801
  ) as { ok: boolean; value?: { x: number; y: number }; error?: string }
  assert.equal(result.ok, true, result.error)
  assert.deepEqual(result.value, { x: 912, y: 400 })
  assert.equal(card.getAttribute('data-open'), '0', 'overlapping takeover card must collapse to let the real click land on the page')
})

test('switching the control channel clears the previous page takeover and injects the new page id', async () => {
  const sockets: FakeSocket[] = []
  const bridge = new BrowserOverlayBridge('task-5', 'zh-CN', () => {}, {
    socketFactory: () => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket
    }
  })
  const pages = [
    { id: 'tab-a', title: 'A', url: 'https://a.example', active: true },
    { id: 'tab-b', title: 'B', url: 'https://b.example', active: false }
  ]
  const state = {
    conversationId: 'task-5', status: 'active' as const, mode: 'ai' as const, phase: 'active' as const,
    task: 'Submit', action: 'click' as const, pages, updatedAt: 3
  }
  await bridge.emit({ type: 'state', state })
  const first = bridge.attach('ws://127.0.0.1:9222/devtools/page/a', undefined, 'tab-a')
  sockets[0].emit('open')
  assert.equal(await first, true)
  const firstInjected = String(sockets[0].messages().find(m => m.method === 'Page.addScriptToEvaluateOnNewDocument')?.params?.source ?? '')
  assert.match(firstInjected, /var PAGE_ID = "tab-a"/)

  const second = bridge.attach('ws://127.0.0.1:9222/devtools/page/b', undefined, 'tab-b')
  for (let i = 0; i < 20 && sockets.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(sockets.length, 2, 'second page socket must be created')
  sockets[1].emit('open')
  assert.equal(await second, true)
  const awayDirective = sockets[0].messages()
    .filter(m => m.method === 'Runtime.evaluate')
    .map(m => String(m.params?.expression ?? ''))
    .find(expression => expression.includes('"type":"state"') && expression.includes('"active":false') && !expression.includes('"active":true'))
  assert.ok(awayDirective, 'previous tab must receive a state directive marking every page inactive before detaching')
  assert.match(awayDirective, /"id":"tab-a"/)
  const secondInjected = String(sockets[1].messages().find(m => m.method === 'Page.addScriptToEvaluateOnNewDocument')?.params?.source ?? '')
  assert.match(secondInjected, /var PAGE_ID = "tab-b"/)
  const replayed = sockets[1].messages()
    .filter(m => m.method === 'Runtime.evaluate')
    .map(m => String(m.params?.expression ?? ''))
    .find(expression => expression.includes('"status":"active"'))
  assert.ok(replayed, 'new tab must receive the real state including its active page')
  assert.match(replayed, /"id":"tab-b","title":"B","url":"https:\/\/b\.example","active":true/)
  bridge.detach()
})

test('takeover overlay is pre-installed as soon as the browser is ready, not after the first model tool call', async () => {
  const cdp = readFileSync(new URL('./browserCdp.ts', import.meta.url), 'utf8')
  const watchBody = cdp.match(/private async watchPopupTargets\(\): Promise<void> \{([\s\S]*?)\r?\n  \}\r?\n/)?.[1]
  const preBody = cdp.match(/private async preAttachOverlay\(\): Promise<void> \{([\s\S]*?)\r?\n  \}\r?\n/)?.[1]
  assert.ok(watchBody, 'watchPopupTargets must exist')
  assert.ok(preBody, 'preAttachOverlay must exist')
  assert.match(watchBody, /void this\.preAttachOverlay\(\)/, 'overlay must be pre-installed when the browser monitor comes up')
  assert.match(preBody, /this\.overlay\.installed/, 'pre-attach must be idempotent')

  const sessionClass = stripTypeScriptTypes(`class __Session {
    async preAttachOverlay() { ${preBody} }
  }`)
  const tabs = [
    { id: 'tab-a', url: 'about:blank', title: 'New Tab', wsUrl: 'ws://a' },
    { id: 'tab-b', url: 'https://user.example', title: 'User Tab', wsUrl: 'ws://b' }
  ]
  const calls: string[] = []
  const Session = new Function('tabs', `${sessionClass}; return __Session`)(tabs) as new () => {
    runtime: { activeTargetId?: string; listTabs(): Promise<unknown[]> }
    overlay: { installed: boolean }
    syncOverlay(ref?: string, refresh?: boolean): Promise<void>
    pushState(state: unknown): Promise<void>
    preAttachOverlay(): Promise<void>
  }
  const session = new Session()
  session.runtime = { activeTargetId: undefined, listTabs: async () => tabs }
  session.overlay = { installed: false }
  session.syncOverlay = async (ref, refresh) => { calls.push(`sync:${String(ref)}:${String(refresh)}`) }
  session.pushState = async () => { calls.push('state') }

  await session.preAttachOverlay()
  assert.equal(session.runtime.activeTargetId, 'tab-a', 'only the active/first tab is selected')
  assert.deepEqual(calls, ['sync:undefined:undefined'], 'overlay is attached without inventing an agent action')

  calls.length = 0
  session.overlay.installed = true
  await session.preAttachOverlay()
  assert.deepEqual(calls, [], 'pre-attach must not re-attach an already installed overlay')
})

test('snapshot text excludes hidden login-expired modals instead of leaking them to the model', () => {
  class FakeNode {
    children: FakeNode[] = []
    parent: FakeNode | null = null
    attrs = new Map<string, string>()
    tag: string
    text: string
    style: Record<string, string>
    constructor(tag: string, text = '', style: Record<string, string> = {}) {
      this.tag = tag
      this.text = text
      this.style = style
    }
    append(child: FakeNode): void { child.parent = this; this.children.push(child) }
    setAttribute(name: string, value: string): void { this.attrs.set(name, value) }
    hasAttribute(name: string): boolean { return this.attrs.has(name) }
    getAttribute(name: string): string | null { return this.attrs.get(name) ?? null }
    cloneNode(): FakeNode {
      const copy = new FakeNode(this.tag, this.text, { ...this.style })
      copy.attrs = new Map(this.attrs)
      for (const child of this.children) copy.append(child.cloneNode())
      return copy
    }
    remove(): void {
      if (!this.parent) return
      this.parent.children = this.parent.children.filter(child => child !== this)
      this.parent = null
    }
    querySelectorAll(selector: string): FakeNode[] {
      const matches: FakeNode[] = []
      const walk = (node: FakeNode) => {
        for (const child of node.children) {
          const tag = child.tag.toLowerCase()
          if (selector.includes(tag) || (selector.includes('[hidden]') && child.hasAttribute('hidden'))) matches.push(child)
          walk(child)
        }
      }
      walk(this)
      return matches
    }
    get innerText(): string { return [this.text, ...this.children.map(child => child.innerText)].join(' ') }
    get textContent(): string { return this.innerText }
    getClientRects(): unknown[] { return this.style.display === 'none' ? [] : [{}] }
    getBoundingClientRect(): Record<string, number> { return { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 } }
    closest(): null { return null }
  }
  const body = new FakeNode('BODY')
  body.append(new FakeNode('SECTION', '应用和游戏概述'))
  const modal = new FakeNode('DIV', '需要登录 会话已过期。请重新登录以继续使用。', { display: 'none' })
  modal.append(new FakeNode('A', '登录', { display: 'none' }))
  body.append(modal)
  body.append(new FakeNode('SECTION', '提交记录'))
  const secondModal = new FakeNode('DIV', '需要重新验证身份', { display: 'none' })
  secondModal.append(new FakeNode('A', '重新验证', { display: 'none' }))
  body.append(secondModal)
  const doc = { body, querySelectorAll: () => [] }
  const script = browserActionScript({ action: 'snapshot', token: 'tok' })
  const result = new Function('document', 'location', 'globalThis', 'HTMLElement', 'HTMLAnchorElement', 'HTMLInputElement', 'Event', 'getComputedStyle', 'innerWidth', 'innerHeight', `return ${script}`)(
    doc, { href: 'https://partner.microsoft.com/dashboard' }, {}, FakeNode, FakeNode, FakeNode, class {},
    (element: FakeNode) => ({ visibility: 'visible', display: 'block', opacity: '1', clip: 'auto', clipPath: 'none', ...element.style }),
    1280, 800
  ) as { ok: boolean; value?: { text: string }; error?: string }
  assert.equal(result.ok, true)
  assert.match(result.value?.text ?? '', /应用和游戏概述/)
  assert.match(result.value?.text ?? '', /提交记录/)
  assert.doesNotMatch(result.value?.text ?? '', /会话已过期|需要登录|需要重新验证身份/, 'hidden modal text must not enter the model snapshot')
})
