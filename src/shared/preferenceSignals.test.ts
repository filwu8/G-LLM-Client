/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import type { Assistant, ChatMessage, Conversation } from './types'
import {
  buildPreferenceContext,
  buildUsageHabitProfile,
  createManualPreferenceSignal,
  extractPreferenceSignals,
  type PreferenceSignal
} from './preferenceSignals.ts'

const BASE = Date.parse('2026-12-01T10:00:00Z')

function makeConversation(
  id: string,
  entries: Array<{ role: 'user' | 'assistant'; content: string; atOffset?: number; activities?: ChatMessage['workspaceActivities'] }>,
  overrides: Partial<Conversation> = {}
): Conversation {
  return {
    id,
    assistantId: 'assistant_default',
    title: id,
    messages: entries.map((entry, index) => ({
      id: `${id}_m${index}`,
      role: entry.role,
      content: entry.content,
      createdAt: BASE + (entry.atOffset ?? index * 60_000),
      ...(entry.activities ? { workspaceActivities: entry.activities } : {})
    })),
    createdAt: BASE,
    updatedAt: BASE + entries.length * 60_000,
    ...overrides
  }
}

test('extracts explicit preferences with concrete evidence and bounded confidence', () => {
  const conversations = [
    makeConversation('c1', [
      { role: 'user', content: '请简短回答，用表格列出对比', atOffset: 0 }
    ])
  ]
  const signals = extractPreferenceSignals(conversations, [], BASE + 1000)
  const concise = signals.find((signal) => signal.key === 'style.concise')
  const table = signals.find((signal) => signal.key === 'format.table')

  assert.ok(concise, 'concise preference should be extracted')
  assert.ok(table, 'table preference should be extracted')
  assert.equal(concise.source, 'explicit')
  assert.equal(concise.evidence.length, 1)
  assert.equal(concise.evidence[0].conversationId, 'c1')
  assert.match(concise.evidence[0].excerpt, /简短回答/)
  assert.ok(concise.confidence >= 0.45 && concise.confidence < 0.8, 'single mention should not be overconfident')
  assert.ok(concise.instruction.length > 0)
})

test('negation suppresses contradictory signals from the same message', () => {
  const conversations = [
    makeConversation('c1', [
      { role: 'user', content: '不要用表格，用分点列表给我' }
    ])
  ]
  const signals = extractPreferenceSignals(conversations)
  const keys = new Set(signals.map((signal) => signal.key))

  assert.equal(keys.has('format.table'), false, 'explicit rejection must not become a table preference')
  assert.equal(keys.has('format.bullets'), true)
})

test('repetition and persistence markers raise confidence, capped below certainty', () => {
  const conversations = [
    makeConversation('c1', [{ role: 'user', content: '以后默认用中文回答，简短一点' }]),
    makeConversation('c2', [{ role: 'user', content: '用中文，简短回答' }]),
    makeConversation('c3', [{ role: 'user', content: '中文回答，请简短' }]),
    makeConversation('c4', [{ role: 'user', content: '中文回答，简短' }])
  ]
  const single = extractPreferenceSignals([conversations[0]])
  const repeated = extractPreferenceSignals(conversations)

  const singleZh = single.find((signal) => signal.key === 'language.zh')!
  const repeatedZh = repeated.find((signal) => signal.key === 'language.zh')!
  assert.ok(repeatedZh.confidence > singleZh.confidence, 'repetition should increase confidence')
  assert.equal(repeatedZh.occurrences, 4)
  assert.ok(repeatedZh.confidence <= 0.98, 'confidence must stay bounded')
  assert.equal(repeatedZh.evidence.length, 4)
})

test('a length complaint after an assistant answer becomes a feedback signal', () => {
  const conversations = [
    makeConversation('c1', [
      { role: 'assistant', content: '一段很长的解释' },
      { role: 'user', content: '太长了，精简一点' }
    ])
  ]
  const signals = extractPreferenceSignals(conversations)
  const concise = signals.find((signal) => signal.key === 'style.concise')!

  assert.equal(concise.source, 'feedback')
  assert.ok(concise.confidence >= 0.6)
  assert.equal(concise.occurrences, 1, 'feedback and keyword match on one message must not double count')
})

test('refresh preserves user toggles, custom signals and dismissed keys', () => {
  const conversations = [
    makeConversation('c1', [{ role: 'user', content: '以后用表格呈现，简短回答' }])
  ]
  const learned = extractPreferenceSignals(conversations)
  const manual = createManualPreferenceSignal({ label: '先给风险提示', instruction: '涉及投资时先给风险提示' })!
  const existing: PreferenceSignal[] = [
    ...learned.map((signal) => signal.key === 'format.table' ? { ...signal, enabled: false } : signal),
    manual
  ]

  const refreshed = extractPreferenceSignals(conversations, existing, BASE + 5000)
  assert.equal(refreshed.find((signal) => signal.key === 'format.table')?.enabled, false, 'user disable survives refresh')
  assert.equal(refreshed.find((signal) => signal.key === manual.key)?.instruction, manual.instruction, 'manual signal survives refresh')
  assert.equal(new Set(refreshed.map((signal) => signal.key)).size, refreshed.length, 'no duplicate keys')

  const dismissed = extractPreferenceSignals(conversations, existing, BASE + 5000, ['format.table'])
  assert.equal(dismissed.find((signal) => signal.key === 'format.table'), undefined, 'dismissed key must not be re-learned')
  assert.ok(dismissed.find((signal) => signal.key === 'style.concise'), 'other signals remain')
})

test('buildPreferenceContext injects only enabled, confident, actionable signals', () => {
  const signals: PreferenceSignal[] = [
    {
      id: 'style.concise', key: 'style.concise', category: 'communication', source: 'explicit',
      label: '简洁', instruction: '简洁回答', confidence: 0.9, occurrences: 5, evidence: [],
      enabled: true, createdAt: BASE, updatedAt: BASE
    },
    {
      id: 'format.table', key: 'format.table', category: 'format', source: 'explicit',
      label: '表格', instruction: '用表格', confidence: 0.8, occurrences: 3, evidence: [],
      enabled: false, createdAt: BASE, updatedAt: BASE
    },
    {
      id: 'domain.finance', key: 'domain.finance', category: 'domain', source: 'implicit',
      label: '金融', instruction: '', confidence: 0.8, occurrences: 9, evidence: [],
      enabled: true, createdAt: BASE, updatedAt: BASE
    },
    {
      id: 'style.weak', key: 'style.weak', category: 'communication', source: 'implicit',
      label: '弱信号', instruction: '低置信建议', confidence: 0.2, occurrences: 1, evidence: [],
      enabled: true, createdAt: BASE, updatedAt: BASE
    }
  ]
  const context = buildPreferenceContext(signals)
  assert.match(context, /用户长期偏好信号/)
  assert.match(context, /简洁回答/)
  assert.doesNotMatch(context, /用表格/, 'disabled signal must not be injected')
  assert.doesNotMatch(context, /低置信建议/, 'low-confidence signal must not be injected')

  assert.equal(buildPreferenceContext(signals.map((signal) => ({ ...signal, enabled: false }))), '')
  assert.equal(buildPreferenceContext([], { minConfidence: 0.9 }), '')
})

test('buildUsageHabitProfile aggregates active hours, topics, models and language mix', () => {
  const conversations = [
    makeConversation('c1', [
      { role: 'user', content: '帮我分析一下股票持仓和估值', atOffset: 0 },
      { role: 'assistant', content: '好的', atOffset: 10_000, activities: [{ id: 'a1', tool: 'read_file', label: '读取文件', status: 'completed' }] as ChatMessage['workspaceActivities'] }
    ], { modelId: 'claude-sonnet-4-5' }),
    makeConversation('c2', [
      { role: 'user', content: 'Please refactor this TypeScript API', atOffset: 0 }
    ], { modelId: 'gpt-4.1' })
  ]
  const assistants: Assistant[] = [
    { id: 'assistant_default', name: '通用助手', title: '通用助手', tone: '', color: 'ink', icon: 'sparkles', systemPrompt: '', starterPrompts: [] }
  ]
  const profile = buildUsageHabitProfile(conversations, assistants, 'UTC', BASE + 100_000)

  assert.equal(profile.totalConversations, 2)
  assert.equal(profile.totalUserMessages, 2)
  assert.equal(profile.activeHours.reduce((sum, count) => sum + count, 0), 2)
  assert.equal(profile.peakHour, 10, 'BASE is 10:00 UTC')
  assert.equal(profile.preferredModels.length, 2)
  const topicIds = new Set(profile.topicKeywords.map((topic) => topic.id))
  assert.equal(topicIds.has('finance'), true)
  assert.equal(topicIds.has('engineering'), true)
  assert.equal(profile.toolUsage[0].id, 'read_file')
  assert.deepEqual(profile.languageMix, { zh: 1, en: 1 })
  assert.ok(profile.avgUserMessageChars > 0)
})

test('createManualPreferenceSignal rejects empty input and keeps custom keys isolated', () => {
  assert.equal(createManualPreferenceSignal({ label: ' ', instruction: 'x' }), null)
  assert.equal(createManualPreferenceSignal({ label: 'x', instruction: ' ' }), null)
  const signal = createManualPreferenceSignal({ label: '先给结论', instruction: '先给一句话结论', category: 'communication' })!
  assert.match(signal.key, /^custom\./)
  assert.equal(signal.confidence, 1)
  assert.equal(signal.enabled, true)
})
