/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  buildDelegationPromptContext,
  getAssistantOverview,
  PROMPT_DELEGATE_PREVIEW_LIMIT
} from './assistantOverview.ts'
import {
  authorizeCreatedAssistant,
  createDelegationContext,
  filterDelegationCandidates,
  groupDelegationCandidates,
  MAX_DELEGATE_ASSISTANTS,
  normalizeDelegationCallBudget,
  selectVisibleDelegates
} from './assistantDelegation.ts'
import type { Assistant } from './types.ts'

const readSource = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const assistant = (id: string, overrides: Partial<Assistant> | string[] = {}): Assistant => ({
  id, name: id, title: `${id} 职责`, tone: '', color: 'ink', icon: 'sparkles', systemPrompt: id,
  starterPrompts: [], status: 'active', delegateAssistantIds: [],
  ...(Array.isArray(overrides) ? { delegateAssistantIds: overrides } : overrides)
})

const manyDelegates = (count: number) => Array.from({ length: count }, (_, index) =>
  assistant(`helper_${String(index + 1).padStart(2, '0')}`, {
    name: `助手${index + 1}`,
    title: `第 ${index + 1} 组专项职责`
  }))

test('delegation prompt stays bounded when many assistants are authorized', () => {
  const delegates = manyDelegates(30)
  const prompt = buildDelegationPromptContext(delegates)
  assert.ok(PROMPT_DELEGATE_PREVIEW_LIMIT > 0 && PROMPT_DELEGATE_PREVIEW_LIMIT < 30)
  for (const item of delegates.slice(0, PROMPT_DELEGATE_PREVIEW_LIMIT)) {
    assert.match(prompt, new RegExp(`assistantId: ${item.id}`))
  }
  for (const item of delegates.slice(PROMPT_DELEGATE_PREVIEW_LIMIT)) {
    assert.doesNotMatch(prompt, new RegExp(`assistantId: ${item.id}`), `assistant ${item.id} must be discovered on demand`)
  }
  assert.match(prompt, /get_assistant_overview/)
  assert.match(prompt, /另有 22 位/)
})

test('delegation prompt lists all delegates when below the preview limit', () => {
  const delegates = manyDelegates(3)
  const prompt = buildDelegationPromptContext(delegates)
  for (const item of delegates) assert.match(prompt, new RegExp(`assistantId: ${item.id}`))
  assert.doesNotMatch(prompt, /另有/)
  assert.match(prompt, /get_assistant_overview/)
  assert.equal(buildDelegationPromptContext([]), '')
})

test('assistant overview returns only authorized active assistants and supports keyword discovery', () => {
  const source = assistant('general', ['doc', 'contract', 'paused_helper', 'missing'])
  const assistants = [
    source,
    assistant('doc', { name: '文档助手', title: '总结提炼', tone: '结构化', skillIds: ['skill_doc'], systemPrompt: 'SECRET_SYSTEM_PROMPT_DO_NOT_LEAK' }),
    assistant('contract', { name: '合同助手', title: '条款风险', tone: '审慎', systemPrompt: 'ANOTHER_SECRET_PROMPT' }),
    assistant('paused_helper', { name: '暂停助手', status: 'paused' }),
    assistant('unauthorized', { name: '未授权助手', title: '总结提炼' })
  ]
  const skillNames = new Map([['skill_doc', '会议纪要提炼']])

  const all = getAssistantOverview({ source, assistants, skillNames })
  assert.equal(all.total, 2)
  assert.deepEqual(all.assistants.map((item) => item.id), ['doc', 'contract'])
  assert.deepEqual(all.assistants[0].skills, ['会议纪要提炼'])
  assert.doesNotMatch(JSON.stringify(all), /SECRET_SYSTEM_PROMPT_DO_NOT_LEAK|ANOTHER_SECRET_PROMPT/)

  const byTitle = getAssistantOverview({ source, assistants, query: '总结' })
  assert.deepEqual(byTitle.assistants.map((item) => item.id), ['doc'])
  const bySkill = getAssistantOverview({ source, assistants, query: '会议纪要', skillNames })
  assert.deepEqual(bySkill.assistants.map((item) => item.id), ['doc'])
  const byId = getAssistantOverview({ source, assistants, query: 'contract' })
  assert.deepEqual(byId.assistants.map((item) => item.id), ['contract'])
  const noMatch = getAssistantOverview({ source, assistants, query: '不存在的关键词' })
  assert.equal(noMatch.matched, 0)
  assert.deepEqual(noMatch.assistants, [])
})

test('assistant overview caps results and reports whether more matches exist', () => {
  const delegates = manyDelegates(30)
  const source = assistant('general', delegates.map((item) => item.id))
  const first = getAssistantOverview({ source, assistants: [source, ...delegates], limit: 12 })
  assert.equal(first.total, 30)
  assert.equal(first.matched, 30)
  assert.equal(first.assistants.length, 12)
  assert.equal(first.hasMore, true)
  assert.deepEqual(first.assistants.map((item) => item.id), delegates.slice(0, 12).map((item) => item.id))

  const last = getAssistantOverview({ source, assistants: [source, ...delegates], query: '助手30', limit: 12 })
  assert.equal(last.matched, 1)
  assert.equal(last.hasMore, false)
  assert.deepEqual(last.assistants.map((item) => item.id), ['helper_30'])
})

test('assistant overview supports offset paging through the full directory', () => {
  const delegates = manyDelegates(30)
  const source = assistant('general', delegates.map((item) => item.id))
  const all = [source, ...delegates]
  const page1 = getAssistantOverview({ source, assistants: all, limit: 12, offset: 0 })
  const page2 = getAssistantOverview({ source, assistants: all, limit: 12, offset: 12 })
  const page3 = getAssistantOverview({ source, assistants: all, limit: 12, offset: 24 })
  const pastEnd = getAssistantOverview({ source, assistants: all, limit: 12, offset: 99 })
  const invalid = getAssistantOverview({ source, assistants: all, limit: 12, offset: -5 })

  assert.deepEqual(page1.assistants.map((item) => item.id), delegates.slice(0, 12).map((item) => item.id))
  assert.deepEqual(page2.assistants.map((item) => item.id), delegates.slice(12, 24).map((item) => item.id))
  assert.deepEqual(page3.assistants.map((item) => item.id), delegates.slice(24, 30).map((item) => item.id))
  assert.equal(page1.offset, 0)
  assert.equal(page2.offset, 12)
  assert.equal(page3.offset, 24)
  assert.equal(page1.hasMore, true)
  assert.equal(page2.hasMore, true)
  assert.equal(page3.hasMore, false)
  assert.equal(pastEnd.assistants.length, 0)
  assert.equal(pastEnd.hasMore, false)
  assert.equal(invalid.offset, 0)
  assert.deepEqual(invalid.assistants.map((item) => item.id), page1.assistants.map((item) => item.id))
})

test('delegation authorization UI scales with search and grouping', () => {
  const builtIn = assistant('built_in', { name: '内置助手', builtIn: true })
  const custom = Array.from({ length: 60 }, (_, index) => assistant(`helper_${index + 1}`, {
    name: `行业研究员 ${index + 1}`,
    title: index % 2 === 0 ? '宏观策略' : '财报分析',
    builtIn: false
  }))
  const all = [builtIn, ...custom]
  assert.equal(MAX_DELEGATE_ASSISTANTS, 200)
  assert.equal(filterDelegationCandidates(all, '宏观').length, 30)
  assert.equal(filterDelegationCandidates(all, '行业研究员 7').length, 6)
  assert.equal(filterDelegationCandidates(all, '财报 行业研究员 7').length, 0)
  assert.deepEqual(filterDelegationCandidates(all, '   '), all)
  const groups = groupDelegationCandidates([builtIn, custom[0], custom[1]])
  assert.deepEqual(groups.map((group) => [group.key, group.assistants.length]), [['builtIn', 1], ['custom', 2]])
})

test('authorization capacity is enforced explicitly instead of silently truncating', () => {
  const selected = Array.from({ length: MAX_DELEGATE_ASSISTANTS - 1 }, (_, index) => `helper_${index + 1}`)
  assert.deepEqual(selectVisibleDelegates(selected, ['helper_200']), [...selected, 'helper_200'])
  assert.equal(selectVisibleDelegates(selected, ['helper_200', 'helper_201']), null)
  assert.equal(selectVisibleDelegates(selected, ['helper_1', 'helper_200'])?.length, MAX_DELEGATE_ASSISTANTS)
  assert.deepEqual(authorizeCreatedAssistant(selected, 'assistant_new'), [...selected, 'assistant_new'])
  assert.throws(() => authorizeCreatedAssistant([...selected, 'assistant_new'], 'assistant_extra'), /授权|limit/i)
})

test('delegation call budget is configurable with a hard safety cap', () => {
  assert.equal(normalizeDelegationCallBudget(undefined), 4)
  assert.equal(normalizeDelegationCallBudget(8), 8)
  assert.equal(normalizeDelegationCallBudget(0), 1)
  assert.equal(normalizeDelegationCallBudget(999), 12)
  assert.equal(normalizeDelegationCallBudget('bad'), 4)
  assert.equal(createDelegationContext('general').remainingCalls, 4)
  assert.equal(createDelegationContext('general', 10).remainingCalls, 10)
  assert.equal(createDelegationContext('general', 99).remainingCalls, 12)
})

test('all three layers are wired into the agent, storage, UI and locales', () => {
  const agent = readSource('../main/workspaceAgent.ts')
  assert.doesNotMatch(agent, /allowedDelegates\.map\(\(assistant\) => `- \$\{assistant\.name\}/, 'the prompt must not expand every authorized assistant linearly')
  assert.match(agent, /buildDelegationPromptContext\(/)
  assert.match(agent, /get_assistant_overview/)
  assert.match(agent, /createDelegationContext\(request\.assistant\.id, request\.settings\.maxDelegationCallsPerRun\)/)
  assert.match(readSource('../main/workspaceScriptPtc.ts'), /'get_assistant_overview'/)
  const config = readSource('../main/applicationConfiguration.ts')
  assert.match(config, /get_assistant_overview/)
  assert.match(config, /offset: args\.offset/)
  assert.match(config, /authorizeCreatedAssistant/)
  assert.match(readSource('../main/storage.ts'), /MAX_DELEGATE_ASSISTANTS/)
  assert.match(readSource('../main/storage.ts'), /maxDelegationCallsPerRun/)
  assert.match(readSource('../main/applicationConfigPolicy.ts'), /maxDelegationCallsPerRun/)

  const app = readSource('../renderer/src/App.tsx')
  assert.match(app, /filterDelegationCandidates\(/)
  assert.match(app, /groupDelegationCandidates\(/)
  assert.match(app, /selectVisibleDelegates\(/)
  assert.match(app, /MAX_DELEGATE_ASSISTANTS/)
  assert.match(app, /maxDelegationCallsPerRun/)
  assert.match(readSource('../renderer/src/styles.css'), /\.assistant-delegation-toolbar/)

  for (const locale of ['zh-CN', 'en-US']) {
    const catalog = JSON.parse(readSource(`../shared/locales/${locale}.json`))
    assert.ok(catalog.assistantSettings.delegatesSearch, `${locale} needs delegation search label`)
    assert.ok(catalog.assistantSettings.delegatesSelectAll, `${locale} needs delegation select-all label`)
    assert.ok(catalog.assistantSettings.delegatesBudgetNote, `${locale} needs delegation budget note`)
    assert.ok(catalog.settings.delegationBudget.title, `${locale} needs delegation budget setting`)
  }
})
