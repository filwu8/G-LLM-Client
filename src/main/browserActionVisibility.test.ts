/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { browserActionScript } from './agentBrowserScript.ts'

const script = readFileSync(new URL('./agentBrowserScript.ts', import.meta.url), 'utf8')

test('snapshot skips visually hidden accessibility controls so clickPoint never targets them', () => {
  assert.match(script, /const visible = \(element: HTMLElement\): boolean =>/, 'a shared visibility helper must exist')
  assert.match(script, /style\.clip !== 'auto'/, 'clip-rect accessibility-only links must be detected')
  assert.match(script, /style\.clipPath !== 'none'/, 'clip-path hidden controls must be detected')
  assert.match(script, /rect\.width >= 6 && rect\.height >= 6/, '1x1 skip links must be excluded')
  assert.match(script, /!visible\(element\) && !uploadTarget\)\) continue/, 'snapshot must filter out hidden controls except file upload targets')
  assert.match(script, /!visible\(element\)\) throw new Error\('Stale or hidden control/, 'clickPoint must reject hidden controls with a clear message')
  assert.match(script, /aria-hidden="true"/, 'aria-hidden subtrees must not be offered as clickable controls')
})

test('snapshot exposes custom button elements such as Partner Center he-button', () => {
  class FakeControl {
    tag = 'HE-BUTTON'
    tagName = 'HE-BUTTON'
    text = '开始更新'
    attrs = new Map<string, string>([['button', '']])
    parent: unknown = null
    children: unknown[] = []
    getAttribute(name: string): string | null { return this.attrs.get(name) ?? null }
    hasAttribute(name: string): boolean { return this.attrs.has(name) }
    closest(): null { return null }
    getClientRects(): unknown[] { return [{}] }
    getBoundingClientRect(): Record<string, number> { return { left: 0, top: 0, width: 120, height: 36, right: 120, bottom: 36 } }
    get innerText(): string { return this.text }
    get textContent(): string { return this.text }
    querySelectorAll(): unknown[] { return [] }
  }
  const control = new FakeControl()
  const doc = {
    body: { children: [], cloneNode: () => ({ children: [], querySelectorAll: () => [], innerText: '开始更新' }) },
    querySelectorAll(selector: string): unknown[] {
      return selector.includes('[button]') ? [control] : []
    }
  }
  const run = browserActionScript({ action: 'snapshot', token: 'tok' })
  const result = new Function('document', 'location', 'globalThis', 'HTMLElement', 'HTMLAnchorElement', 'HTMLInputElement', 'Event', 'getComputedStyle', 'innerWidth', 'innerHeight', `return ${run}`)(
    doc, { href: 'https://partner.microsoft.com/dashboard' }, {}, FakeControl, FakeControl, FakeControl, class {},
    () => ({ visibility: 'visible', display: 'inline-block', opacity: '1', clip: 'auto', clipPath: 'none' }),
    1280, 800
  ) as { ok: boolean; value?: { controls: Array<{ ref: string; tag: string; label: string }> }; error?: string }
  assert.equal(result.ok, true)
  assert.deepEqual(result.value?.controls?.map(c => ({ ref: c.ref, tag: c.tag, label: c.label })), [
    { ref: 'tok-1', tag: 'he-button', label: '开始更新' }
  ], 'custom [button] CTAs must receive a clickable ref in the snapshot')
})

test('snapshot exposes hidden file inputs for CDP uploads without allowing pointer clicks', () => {
  class FakeFileInput {
    tag = 'INPUT'
    tagName = 'INPUT'
    text = ''
    type = 'file'
    attrs = new Map<string, string>([['type', 'file']])
    style = { display: 'none' }
    parent: unknown = null
    children: unknown[] = []
    getAttribute(name: string): string | null { return this.attrs.get(name) ?? null }
    hasAttribute(name: string): boolean { return this.attrs.has(name) }
    closest(): null { return null }
    getClientRects(): unknown[] { return [] }
    getBoundingClientRect(): Record<string, number> { return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 } }
    get innerText(): string { return this.text }
    get textContent(): string { return this.text }
    querySelectorAll(): unknown[] { return [] }
  }
  const input = new FakeFileInput()
  const doc = {
    body: { children: [], cloneNode: () => ({ children: [], querySelectorAll: () => [], innerText: '' }) },
    querySelectorAll: (selector: string) => selector.includes('input:not([type=hidden])') ? [input] : []
  }
  const run = browserActionScript({ action: 'snapshot', token: 'tok' })
  const result = new Function('document', 'location', 'globalThis', 'HTMLElement', 'HTMLAnchorElement', 'HTMLInputElement', 'Event', 'getComputedStyle', 'innerWidth', 'innerHeight', `return ${run}`)(
    doc, { href: 'https://partner.microsoft.com/dashboard' }, {}, FakeFileInput, FakeFileInput, FakeFileInput, class {},
    (element: FakeFileInput) => ({ visibility: 'visible', display: element.style.display, opacity: '1', clip: 'auto', clipPath: 'none' }),
    1280, 800
  ) as { ok: boolean; value?: { controls: Array<{ ref: string; tag: string; type?: string }> }; error?: string }
  assert.equal(result.ok, true)
  assert.deepEqual(result.value?.controls?.map(c => ({ ref: c.ref, tag: c.tag, type: c.type })), [
    { ref: 'tok-1', tag: 'input', type: 'file' }
  ], 'hidden file inputs must be available as upload refs')
})
