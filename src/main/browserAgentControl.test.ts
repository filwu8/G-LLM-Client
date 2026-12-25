/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  commandBrowserAgent,
  disposeBrowserAgentControl,
  getBrowserAgentControl,
  onBrowserAgentControlChanged,
  setBrowserAgentPhase,
  setBrowserAgentStatus,
  setBrowserAgentHooks,
  waitForAiControl
} from './browserAgentControl.ts'

test('browser control starts under AI ownership and does not block', async () => {
  const id = 'control-initial'
  disposeBrowserAgentControl(id)
  assert.deepEqual(
    { mode: getBrowserAgentControl(id).mode, phase: getBrowserAgentControl(id).phase },
    { mode: 'ai', phase: 'waiting' }
  )
  await waitForAiControl(id)
  disposeBrowserAgentControl(id)
})

test('pausing holds the next real action until the user resumes it', async () => {
  const id = 'control-pause'
  disposeBrowserAgentControl(id)
  const changes: string[] = []
  const off = onBrowserAgentControlChanged(state => { if (state.conversationId === id) changes.push(`${state.mode}:${state.phase}`) })
  assert.equal(commandBrowserAgent(id, 'pause').mode, 'paused')

  let released = false
  const gate = waitForAiControl(id).then(() => { released = true })
  await Promise.resolve()
  assert.equal(released, false, 'a paused assistant must not execute another browser action')

  assert.equal(commandBrowserAgent(id, 'resume').mode, 'ai')
  await gate
  assert.equal(released, true)
  assert.ok(changes.includes('paused:waiting'))
  assert.ok(changes.includes('ai:waiting'))
  off()
  disposeBrowserAgentControl(id)
})

test('take-over keeps the browser with the user and an abort releases the gate', async () => {
  const id = 'control-takeover'
  disposeBrowserAgentControl(id)
  assert.equal(commandBrowserAgent(id, 'takeover').mode, 'user')
  const controller = new AbortController()
  const gate = waitForAiControl(id, controller.signal)
  controller.abort(new Error('run stopped'))
  await assert.rejects(gate, /run stopped/)
  assert.equal(commandBrowserAgent(id, 'resume').mode, 'ai')
  disposeBrowserAgentControl(id)
})

test('phase changes carry the real task and error detail', () => {
  const id = 'control-phase'
  disposeBrowserAgentControl(id)
  const seen: string[] = []
  const off = onBrowserAgentControlChanged(state => { if (state.conversationId === id) seen.push(state.phase) })
  setBrowserAgentPhase(id, 'active', { task: 'Search for a product', action: 'click' })
  const active = getBrowserAgentControl(id)
  assert.equal(active.task, 'Search for a product')
  assert.equal(active.action, 'click')
  setBrowserAgentPhase(id, 'error', { detail: 'Control changed since the snapshot' })
  assert.equal(getBrowserAgentControl(id).detail, 'Control changed since the snapshot')
  assert.deepEqual(seen, ['active', 'error'])
  off()
  disposeBrowserAgentControl(id)
})

test('unified status carries real thinking, step progress, trail and approval', () => {
  const id = 'control-unified'
  disposeBrowserAgentControl(id)
  setBrowserAgentStatus(id, 'thinking')
  assert.equal(getBrowserAgentControl(id).status, 'thinking')
  setBrowserAgentStatus(id, 'active', {
    step: { current: 3, total: 8, title: '填写登录表单' },
    trail: [{ id: 'a1', label: '正在分析当前页面', status: 'completed' }]
  })
  const active = getBrowserAgentControl(id)
  assert.equal(active.status, 'active')
  assert.deepEqual(active.step, { current: 3, total: 8, title: '填写登录表单' })
  assert.equal(active.trail?.length, 1)
  setBrowserAgentStatus(id, 'approval_required', { approval: { id: 'ap1', purpose: '提交订单', tool: 'click' } })
  assert.equal(getBrowserAgentControl(id).approval?.purpose, '提交订单')
  disposeBrowserAgentControl(id)
})

test('stop and approval commands route to real main-process hooks', () => {
  const id = 'control-hooks'
  disposeBrowserAgentControl(id)
  const calls: string[] = []
  setBrowserAgentHooks({
    onStop: stopped => calls.push('stop:' + stopped),
    onApprovalResponse: (conversationId, approved) => calls.push('approval:' + conversationId + ':' + approved)
  })
  commandBrowserAgent(id, 'stop')
  commandBrowserAgent(id, 'approve')
  commandBrowserAgent(id, 'deny')
  assert.deepEqual(calls, ['stop:control-hooks', 'approval:control-hooks:true', 'approval:control-hooks:false'])
  setBrowserAgentHooks({})
  disposeBrowserAgentControl(id)
})

test('paused and human_control never collapse to completed', () => {
  const id = 'control-no-collapse'
  disposeBrowserAgentControl(id)
  setBrowserAgentStatus(id, 'waiting')
  assert.equal(commandBrowserAgent(id, 'pause').status, 'paused')
  assert.equal(commandBrowserAgent(id, 'takeover').status, 'human_control')
  assert.equal(getBrowserAgentControl(id).status, 'human_control')
  disposeBrowserAgentControl(id)
})
