/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
// Runs in an isolated renderer world. The model can supply values, never source code.
export function browserDomAction(input: { action: string; ref?: unknown; text?: unknown; direction?: unknown; token: string }) {
  const state = globalThis as typeof globalThis & { __gllmBrowser?: { url: string; refs: Map<string, { element: Element; signature: string }> } }
  const label = (element: HTMLElement) => (element.getAttribute('aria-label') || element.innerText || element.getAttribute('placeholder') || element.getAttribute('name') || '').slice(0, 160)
  const signature = (element: HTMLElement) => JSON.stringify([element.tagName, label(element), element.getAttribute('href'), element.getAttribute('type'), element.getAttribute('disabled')])
  // Accessibility-only links (e.g. Wikipedia's "skip to content" with
  // clip:rect(1px,1px,1px,1px)) are in the DOM but cannot be clicked by a real
  // pointer. Offering them in snapshots makes clickPoint fail with a bogus
  // "Control is covered" on the sticky header sitting at (0, 0).
  const visible = (element: HTMLElement): boolean => {
    const style = getComputedStyle(element)
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false
    if (style.clip !== 'auto' || style.clipPath !== 'none') return false
    if (element.closest('[hidden],[aria-hidden="true"]')) return false
    if (!element.getClientRects().length) return false
    const rect = element.getBoundingClientRect()
    return rect.width >= 6 && rect.height >= 6 && rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight
  }
  const previous = state.__gllmBrowser
  if (['click', 'clickPoint', 'fill', 'focus'].includes(input.action)) {
    const entry = previous?.url === location.href ? previous.refs.get(String(input.ref)) : undefined
    const element = entry?.element
    if (!(element instanceof HTMLElement) || !element.isConnected || !visible(element)) throw new Error('Stale or hidden control; request a new snapshot')
    if (signature(element) !== entry?.signature) throw new Error('Control changed since the snapshot; request a new snapshot before approval')
    // Invalidate *before* acting so errors or navigation cannot leave usable old refs.
    delete state.__gllmBrowser
    if (input.action === 'clickPoint') {
      if (element instanceof HTMLAnchorElement && !['http:', 'https:'].includes(new URL(element.href).protocol)) throw new Error('Link requires an HTTP(S) URL')
      if (element instanceof HTMLInputElement && element.type === 'file') throw new Error('User must choose files manually')
      element.scrollIntoView({ block: 'center', inline: 'center' })
      const bounds = element.getBoundingClientRect()
      const x = Math.round(bounds.left + bounds.width / 2)
      const y = Math.round(bounds.top + bounds.height / 2)
      // The expanded takeover card sits at the page top-right and can cover a
      // real CTA (e.g. Partner Center's "开始更新"). Collapse it instantly when
      // it overlaps the target so the real pointer gesture reaches the page
      // control rather than the overlay's own pause/stop button.
      const overlay = document.querySelector('.gllm-agent-ui')
      const card = overlay?.shadowRoot?.querySelector('.gllm-card') as HTMLElement | null
      if (card && card.getAttribute('data-open') === '1') {
        const box = card.getBoundingClientRect()
        if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
          const details = card.querySelector('.gllm-details') as HTMLElement | null
          card.style.transition = 'none'
          if (details) details.style.transition = 'none'
          card.setAttribute('data-open', '0')
          void card.offsetWidth
          card.style.transition = ''
          if (details) details.style.transition = ''
        }
      }
      const hit = document.elementFromPoint(x, y)
      if (hit && !(hit === element || element.contains(hit))) throw new Error('Control is covered; take a fresh snapshot or use screenshot coordinates')
      return { x, y }
    } else if (input.action === 'click') {
      if (element instanceof HTMLAnchorElement && !['http:', 'https:'].includes(new URL(element.href).protocol)) throw new Error('Link requires an HTTP(S) URL')
      if (element instanceof HTMLInputElement && element.type === 'file') throw new Error('User must choose files manually')
      element.click()
    } else if (input.action === 'fill') {
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) || element.disabled || element.readOnly || (element instanceof HTMLInputElement && ['password', 'file', 'hidden', 'checkbox', 'radio', 'submit', 'button'].includes(element.type))) throw new Error('This field requires manual input or is not editable')
      const setter = Object.getOwnPropertyDescriptor(element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')?.set
      setter!.call(element, String(input.text ?? ''))
      element.dispatchEvent(new Event('input', { bubbles: true }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
    } else element.focus()
    return null
  }
  if (input.action === 'scroll') window.scrollBy(0, (input.direction === 'up' ? -1 : 1) * Math.max(300, innerHeight * .8))
  const refs = new Map<string, { element: Element; signature: string }>()
  const controls: Array<{ ref: string; tag: string; label: string; href?: string; type?: string }> = []
  // Include [button] custom elements (e.g. Microsoft Partner Center's <he-button button>):
  // design-system web components are the primary CTAs there and are invisible to a
  // native-button-only snapshot, leaving the model with text but no clickable ref.
  for (const element of document.querySelectorAll('a[href],button,input:not([type=hidden]),textarea,select,[role=button],[role=link],[contenteditable=true],[button]')) {
    // A hidden <input type="file"> is the standard upload target behind a
    // "browse files" link (e.g. Partner Center's Packages page). CDP
    // DOM.setFileInputFiles does not need a pointer hit-test, so expose it as
    // an upload ref while keeping clickPoint's visible() safety check intact.
    const uploadTarget = element instanceof HTMLInputElement && element.type === 'file'
    if (!(element instanceof HTMLElement) || (!visible(element) && !uploadTarget)) continue
    if (controls.length >= 120) break
    const ref = `${input.token}-${controls.length + 1}`
    refs.set(ref, { element, signature: signature(element) })
    controls.push({ ref, tag: element.tagName.toLowerCase(), label: label(element), ...(element instanceof HTMLAnchorElement ? { href: element.href } : {}), ...(element instanceof HTMLInputElement ? { type: element.type } : {}) })
  }
  state.__gllmBrowser = { url: location.href, refs }
  // A detached clone's innerText falls back to textContent, which leaks hidden
  // dialogs (e.g. an inactive "session expired, sign in" modal) into the model's
  // observation. Record hidden subtrees on the live DOM first, then prune the
  // clone by the same child indices before reading text.
  const rendered = (element: HTMLElement): boolean => {
    const style = getComputedStyle(element)
    if (style.visibility === 'hidden' || style.visibility === 'collapse' || style.display === 'none' || Number(style.opacity) === 0) return false
    if (style.clip !== 'auto' || style.clipPath !== 'none') return false
    if (element.hasAttribute('hidden') || element.closest('[hidden],[aria-hidden="true"]')) return false
    return !!element.getClientRects().length
  }
  const hiddenPaths: number[][] = []
  const collectHidden = (parent: Element, prefix: number[]) => {
    const children = parent.children
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      const path = [...prefix, i]
      if (!(child instanceof HTMLElement) || !rendered(child)) hiddenPaths.push(path)
      else collectHidden(child, path)
    }
  }
  if (document.body) collectHidden(document.body, [])
  // Clone before reading text; omit scripts, password widgets and editable values.
  const body = document.body?.cloneNode(true) as HTMLElement | undefined
  // Delete deepest/rightmost paths first so earlier removals never shift later indices.
  hiddenPaths.sort((a, b) => b.length - a.length || b[b.length - 1] - a[a.length - 1])
  for (const path of hiddenPaths) {
    let node: Element | null | undefined = body
    for (const index of path) node = node?.children[index]
    ;(node as ChildNode | undefined)?.remove()
  }
  body?.querySelectorAll('script,style,noscript,input,textarea,[contenteditable], [hidden]').forEach(element => element.remove())
  return { url: location.href, title: document.title, readyState: document.readyState, text: body?.innerText?.slice(0, 16000) || body?.textContent?.slice(0, 16000) || '', controls }
}

export function browserActionScript(input: Parameters<typeof browserDomAction>[0]): string {
  return `(() => { try { return { ok: true, value: (${browserDomAction.toString()})(${JSON.stringify(input)}) } } catch (error) { return { ok: false, error: String(error.message || error) } } })()`
}
