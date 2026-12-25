/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('./WorkspaceBar.tsx', import.meta.url), 'utf8')
const log = source.slice(source.indexOf('export function WorkspaceActivityLog'))
const styles = readFileSync(new URL('./styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

test('running workspace activity title uses the shared shimmering text instead of a spinner beside dead text', () => {
  const title = log.slice(log.indexOf('className="workspace-message-activities-title"'), log.indexOf('{activities.length === 0 && running'))
  assert.match(title, /<ShimmeringText\s+as="strong"\s+active=\{running\}>/, 'the status title must shimmer while running')
  assert.ok(!/<LoaderCircle[^>]*className="spin"/.test(title), 'the title must not pair a spinner with static text')
})

test('running plan step and running operation use shimmering text', () => {
  const planStep = log.slice(log.indexOf('className="agent-plan-steps"'), log.indexOf('{plan.verification'))
  assert.match(planStep, /step\.status === 'running'\s*\?\s*<ShimmeringText/, 'the running step label must shimmer')
  const activity = log.slice(log.indexOf('{visibleOperations.map('), log.indexOf('{changedFiles &&'))
  assert.match(activity, /activity\.status === 'running'\s*\?\s*<ShimmeringText/, 'the running operation label must shimmer')
})

test('workspace activity log is collapsed by default and opens full details on click', () => {
  assert.match(log, /useState\(false\)/, 'the activity log must start collapsed')
  assert.match(log, /aria-expanded=\{logExpanded\}/, 'the toggle must expose its expanded state')
  assert.match(log, /onClick=\{\(\) => setLogExpanded\(value => !value\)\}/, 'clicking the toggle must open or close details')
  assert.match(log, /const visibleOperations = logExpanded \? operations : operations\.slice\(-1\)/, 'collapsed view must show only the latest operation as a summary')
  assert.match(log, /\{visibleOperations\.map\(/, 'the timeline must render from the visibility-filtered operations')
  assert.match(log, /logExpanded\s*&&\s*activity\.detail/, 'expanded rows must show the operation detail')
  assert.match(styles, /\.workspace-message-activities-toggle\b/, 'the toggle needs its own style')
})

test('composer does not duplicate the running workspace status shown in the activity log', () => {
  const app = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8')
  const composer = app.slice(app.indexOf('<AgentBrowserPagesBar'), app.indexOf('{activeConversation?.goalTask'))
  assert.match(composer, /isStreaming && !currentWorkspace/, 'composer status must be hidden while the workspace activity log is present')
  assert.doesNotMatch(composer, /workspace\.operating/, 'the composer must not repeat the workspace operating title')
})
