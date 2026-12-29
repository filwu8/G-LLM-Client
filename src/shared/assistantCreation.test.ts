/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { formatCreateAssistantPreview, validateCreateAssistantArgs } from './assistantCreation.ts'
import type { Assistant, SkillConfig } from './types.ts'

const general = { id: 'general', name: '帷幄', status: 'active', systemPrompt: 'orchestrate' } as Assistant
const code = { id: 'code', name: '代码助手', status: 'active', systemPrompt: 'code' } as Assistant
const paused = { id: 'paused', name: '暂停助手', status: 'paused', systemPrompt: 'paused' } as Assistant
const skills = [
  { id: 's1', name: '规则一', status: 'active' },
  { id: 's2', name: '规则二', status: 'paused' }
] as SkillConfig[]

const validArgs = {
  name: '投研助理',
  title: '财报核对与行业跟踪',
  systemPrompt: '按季度核对关键财务指标并标注数据来源。',
  tone: '审慎',
  color: 'blue',
  icon: 'chart',
  starterPrompts: ['核对这份季报'],
  skillIds: ['s1', 's2', 'missing'],
  delegateAssistantIds: ['code', 'paused', 'missing']
}

test('validates and normalizes a new assistant specification', () => {
  const spec = validateCreateAssistantArgs(validArgs, [general, code, paused], [general, code, paused], skills)
  assert.equal(spec.name, '投研助理')
  assert.equal(spec.title, '财报核对与行业跟踪')
  assert.equal(spec.color, 'blue')
  assert.equal(spec.icon, 'chart')
  assert.match(spec.systemPrompt, /按季度核对关键财务指标/)
  assert.deepEqual(spec.starterPrompts, ['核对这份季报'])
  assert.deepEqual(spec.skillIds, ['s1'])
  assert.deepEqual(spec.delegateAssistantIds, ['code'])
})

test('rejects duplicate names and missing instructions', () => {
  assert.throws(() => validateCreateAssistantArgs(validArgs, [general, { ...code, name: '投研助理' }], [general, code], skills), /already exists/)
  assert.throws(() => validateCreateAssistantArgs({ ...validArgs, systemPrompt: '   ' }, [general], [general], skills), /instructions/)
  assert.throws(() => validateCreateAssistantArgs({ ...validArgs, name: 'x'.repeat(61) }, [general], [general], skills), /name/)
})

test('falls back to safe defaults for unknown color and icon', () => {
  const spec = validateCreateAssistantArgs({ name: '新助手', systemPrompt: '规则', color: 'neon', icon: 'unknown' }, [general], [general], skills)
  assert.equal(spec.color, 'ink')
  assert.equal(spec.icon, 'sparkles')
  assert.equal(spec.title, '专业助手')
  assert.deepEqual(spec.starterPrompts, [])
})

test('preview shows the assistant name and boundaries in both languages', () => {
  const spec = validateCreateAssistantArgs(validArgs, [general, code, paused], [general, code, paused], skills)
  const zh = formatCreateAssistantPreview(spec, '帷幄', false)
  const en = formatCreateAssistantPreview(spec, 'Grand Steward', true)
  assert.match(zh, /帷幄/)
  assert.match(zh, /投研助理/)
  assert.match(zh, /按季度核对关键财务指标/)
  assert.match(en, /Grand Steward/)
  assert.match(en, /投研助理/)
  assert.notEqual(zh, en)
})
