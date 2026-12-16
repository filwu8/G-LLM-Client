/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { buildRunNotification, shouldNotify } from './runNotification.ts'

const text = {
  title: 'G-LLM 任务',
  succeeded: '已完成，改动 {{files}} 个文件',
  failed: '失败：{{detail}}',
  waiting: '等待你的回答：{{detail}}'
}

test('success notification fills file count', () => {
  const n = buildRunNotification('succeeded', text, undefined, 5)
  assert.equal(n.title, 'G-LLM 任务')
  assert.match(n.body, /5 个文件/)
})

test('failure notification collapses and truncates detail', () => {
  const long = 'line one\nline two ' + 'x'.repeat(300)
  const n = buildRunNotification('failed', text, long)
  assert.ok(!n.body.includes('\n'), 'newlines collapsed')
  assert.ok(n.body.length <= 240)
  assert.match(n.body, /^失败：/)
})

test('waiting notification fills detail', () => {
  const n = buildRunNotification('waiting', text, '请选择端口')
  assert.equal(n.body, '等待你的回答：请选择端口')
})

test('every terminal status notifies', () => {
  assert.equal(shouldNotify('succeeded'), true)
  assert.equal(shouldNotify('failed'), true)
  assert.equal(shouldNotify('waiting'), true)
})
