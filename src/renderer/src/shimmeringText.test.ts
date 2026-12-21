/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { shimmeringTextClass } from './shimmerTextClass.ts'

const read = (name: string): string => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

test('shimmeringTextClass adds the shared shimmer only when active', () => {
  assert.equal(shimmeringTextClass(true), 'text-shimmer')
  assert.equal(shimmeringTextClass(false), undefined)
  assert.equal(shimmeringTextClass(true, 'model-retry-label'), 'text-shimmer model-retry-label')
  assert.equal(shimmeringTextClass(false, 'model-retry-label'), 'model-retry-label')
  assert.equal(shimmeringTextClass(true, ''), 'text-shimmer')
})

// The shimmer used to be copy-pasted as a full gradient into five CSS rules and
// hand-applied as a bare className at eight JSX sites. Any edit (speed, colour,
// seamlessness) had to be repeated and could drift. It is now one React
// component backed by one CSS rule; these assertions keep both halves honest.
const component = read('ShimmeringText.tsx')

test('the shimmering text component exists and drives the shared CSS class', () => {
  assert.match(component, /export function ShimmeringText/)
  assert.match(component, /shimmeringTextClass/)
  assert.match(component, /as:\s*Tag\s*=\s*['"]span['"]/, 'the default element must be a span')
  assert.match(component, /children/, 'the component must render its text')
})

test('every working-state label uses the shared component, not a bare shimmer class', () => {
  const sites = [
    'AgentActivityPanel.tsx',
    'App.tsx',
    'QuickChat.tsx',
    'WebSearchActivityCard.tsx',
    'WorkspaceBar.tsx',
    'ModelRetryNotice.tsx',
    'ChatErrorRetry.tsx'
  ]
  for (const name of sites) {
    const source = read(name)
    assert.match(source, /<ShimmeringText\b/, `${name} must render the shared shimmer component`)
    assert.ok(
      !/className=["'][^"']*\b(?:thinking-shimmer|retry-sweep|web-search-synthesis-shimmer|model-wait-shimmer)\b/.test(source),
      `${name} still applies a shimmer className by hand`
    )
  }
})

test('the CSS keeps a single shimmer gradient definition', () => {
  const css = read('styles.css').replace(/\r\n/g, '\n')
  const gradientCount = css.match(/linear-gradient\(\s*100deg,\s*hsl\(var\(--muted-foreground\)\) 0%,/g)?.length ?? 0
  assert.equal(
    gradientCount,
    1,
    'the shimmer gradient must be defined once in .text-shimmer, not duplicated across working states'
  )
  assert.ok(!css.includes('.thinking-shimmer'), 'the old thinking-shimmer alias should be gone')
  assert.ok(!css.includes('.retry-sweep'), 'the old retry-sweep alias should be gone')
  assert.ok(!css.includes('.model-wait-shimmer'), 'the old model-wait-shimmer alias should be gone')
  assert.ok(!css.includes('.web-search-synthesis-shimmer'), 'the old synthesis alias should be gone')
})
