/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const read = (relative: string): string => readFileSync(join(here, relative), 'utf8')

function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return css.match(new RegExp(`${escaped}\\s*\\{[^}]*\\}`))?.[0] ?? ''
}

test('agent settings dialog separates scrolling options from a pinned action footer', () => {
  const dialog = read('WorkspaceAgentSettings.tsx')
  const bodyStart = dialog.indexOf('<div className="workspace-agent-settings-body">')
  const footerStart = dialog.indexOf('<footer className="workspace-agent-settings-footer">')
  assert.ok(bodyStart > 0, 'options must live in a dedicated scrollable body region')
  assert.ok(footerStart > bodyStart, 'action footer must come after the options region')
  assert.match(dialog, /<\/div>\s*<footer className="workspace-agent-settings-footer">/, 'footer must be a sibling of the body, not inside the scroll area')
  assert.ok(dialog.indexOf('<BrowserConnectionSelect') > bodyStart && dialog.indexOf('<BrowserConnectionSelect') < footerStart, 'browser settings belong to the options region')
  assert.ok(dialog.indexOf('workspace-variable-rows') > bodyStart && dialog.indexOf('workspace-variable-rows') < footerStart, 'variable rows belong to the options region')
  assert.match(dialog, /<footer className="workspace-agent-settings-footer">.*?common\.cancel.*?common\.save/s, 'cancel and save stay in the pinned footer')
})

test('only the options region scrolls; header and footer stay fixed', () => {
  const css = read('styles.css')
  const dialogRule = rule(css, '.workspace-agent-settings')
  const headerRule = rule(css, '.workspace-agent-settings > header')
  const bodyRule = rule(css, '.workspace-agent-settings-body')
  const footerRule = rule(css, '.workspace-agent-settings > footer')

  assert.match(dialogRule, /display:\s*flex/, 'dialog must be a flex column')
  assert.match(dialogRule, /flex-direction:\s*column/)
  assert.match(dialogRule, /max-height:\s*85vh/)
  assert.match(dialogRule, /overflow:\s*hidden/, 'the outer dialog must not scroll as a whole')
  assert.doesNotMatch(dialogRule, /overflow-y:\s*auto/, 'scrolling the whole dialog is what carried the buttons away')
  assert.match(headerRule, /flex:\s*none/, 'title bar must stay visible')
  assert.match(bodyRule, /flex:\s*1\s+1\s+auto/, 'options region fills the space between header and footer')
  assert.match(bodyRule, /min-height:\s*0/, 'flex child needs min-height 0 to actually scroll')
  assert.match(bodyRule, /overflow-y:\s*auto/, 'options region owns the scrollbar')
  assert.match(footerRule, /flex:\s*none/, 'action footer must never shrink or scroll away')
  assert.match(footerRule, /border-top:/, 'footer needs a visual divider from the options region')
})

test('overlay prewarm skeleton mirrors the two-region dialog layout', () => {
  const prewarm = read('overlayPrewarm.ts')
  assert.match(prewarm, /node\('div', 'workspace-agent-settings-body'\)/, 'prewarm must warm the real body region')
  assert.match(prewarm, /dialog\.append\(footer\)/, 'footer stays a direct child of the dialog')
})
