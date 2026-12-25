/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const read = (relative: string): string => readFileSync(join(here, relative), 'utf8')

test('browser source uses a themed popover listbox instead of a native select', () => {
  const component = read('BrowserConnectionSelect.tsx')
  const dialog = read('WorkspaceAgentSettings.tsx')

  assert.ok(!component.includes('<select'), 'must not fall back to a native select popup')
  assert.match(component, /createPortal\(/)
  assert.match(component, /role="listbox"/)
  assert.match(component, /role="option"/)
  assert.match(component, /aria-selected=\{item\.mode === value\}/)
  for (const mode of ['dedicated', 'auto', 'port']) {
    assert.match(component, new RegExp(`mode: '${mode}'`))
  }
  assert.match(dialog, /<BrowserConnectionSelect value=\{browserConnection\.mode\}/)
  assert.ok(!dialog.includes('<option value="dedicated"'), 'old native browser-source options must be gone')
})

test('the dropdown and remaining native selects use opaque theme colors in both modes', () => {
  const css = read('styles.css')
  const menu = css.match(/\.browser-connection-select-menu\s*\{[^}]*\}/)?.[0] ?? ''
  const option = css.match(/\.browser-connection-select-option\s*\{[^}]*\}/)?.[0] ?? ''
  const trigger = css.match(/\.browser-connection-select-trigger\s*\{[^}]*\}/)?.[0] ?? ''
  const nativeSelect = css.match(/\.workspace-agent-settings select\s*\{[^}]*\}/)?.[0] ?? ''
  const nativeOption = css.match(/\.workspace-agent-settings select option\s*\{[^}]*\}/)?.[0] ?? ''

  for (const [name, rule] of [['trigger', trigger], ['menu', menu], ['option', option], ['select', nativeSelect], ['option', nativeOption]] as const) {
    assert.match(rule, /background(?:-color)?:\s*hsl\(var\(--popover\)\)/, `${name} must have an opaque themed background`)
    assert.match(rule, /color:\s*hsl\(var\(--popover-foreground\)\)/, `${name} must pair with popover foreground`)
  }
  assert.match(menu, /position:\s*fixed/, 'popover must not be clipped by the scrollable dialog')
  assert.match(option, /min-height:\s*38px/, 'options must stay comfortably clickable')
  assert.ok(!/\.workspace-agent-settings select\s*\{[^}]*var\(--panel-bg/.test(css), 'translucent fallback caused the unreadable popup')
})

test('the browser source picker closes cleanly and supports keyboard navigation', () => {
  const component = read('BrowserConnectionSelect.tsx')
  assert.match(component, /closeOnOutsideClick/)
  assert.match(component, /event\.key === 'Escape'/)
  assert.match(component, /event\.key === 'ArrowDown' \|\| event\.key === 'ArrowUp'/)
  assert.match(component, /spaceBelow < estimatedHeight && rect\.top > spaceBelow/, 'popover flips up near the bottom edge')
  assert.match(component, /Math\.min\(Math\.max\(280, rect\.width\), window\.innerWidth - padding \* 2\)/, 'popover aligns with the trigger width')
  assert.match(component, /Math\.max\(padding, Math\.min\(rect\.left, window\.innerWidth - width - padding\)\)/, 'popover stays inside the viewport')
})
