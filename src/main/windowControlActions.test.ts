/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { windowControlActions, windowControlDefinition } from './windowControlPolicy.ts'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

test('computer_window exposes double_click and right_click with matching descriptions', () => {
  const actions = windowControlActions('computer_window')
  assert.ok(actions.includes('double_click'))
  assert.ok(actions.includes('right_click'))
  const definition = windowControlDefinition('computer_window', true)
  const enumActions = definition.function.parameters.properties.action.enum as string[]
  assert.ok(enumActions.includes('double_click'))
  assert.ok(enumActions.includes('right_click'))
  assert.match(definition.function.description, /double_click opens items/)
  assert.match(definition.function.description, /right_click opens a context menu/)
})

test('window control validates refs and screenshot coordinates for the new pointer actions', () => {
  const session = read('./windowControl.ts')
  assert.match(session, /\['click', 'double_click', 'right_click'\]\.includes\(action\) && args\.ref !== undefined/)
  assert.match(session, /\['click', 'double_click', 'right_click'\]\.includes\(action\) && !request\.control/)
})

test('Windows helper sends real mouse events for double_click and right_click', () => {
  const helper = read('../../resources/windows-window-control.cs')
  assert.match(helper, /request\.action == "double_click" \|\| request\.action == "right_click"/)
  assert.match(helper, /request\.action == "click" && ActivateControl\(observation\.target\)/)
  assert.match(helper, /Mouse\(0x0002\), Mouse\(0x0004\) \}\);\s*System\.Threading\.Thread\.Sleep\(60\);/)
  assert.match(helper, /Mouse\(0x0008\), Mouse\(0x0010\)/)
})
