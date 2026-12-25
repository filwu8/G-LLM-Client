/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import { classifyTaskIntent } from './taskEscalation.ts'

test('ordinary conversation never allocates a workspace', () => {
  for (const text of [
    '你好',
    '5%的年收益，20年后的收益多少？',
    '帮我写一句生日祝福',
    '你觉得未来 AI Agent 会取代传统 SaaS 吗？',
    '如何创建 PDF 文件？',
    '解释一下这段代码为什么报错',
    'Generate an image of a cat',
    'How do I create a report?'
  ]) {
    const decision = classifyTaskIntent({ text })
    assert.equal(decision.allocateWorkspace, false, text)
    assert.equal(decision.askToEscalate, undefined, text)
    assert.ok(['chat', 'quick_action'].includes(decision.intent), text)
  }
})

test('explicit dev and file requests escalate immediately', () => {
  for (const text of [
    '帮我生成一个 Word 报告',
    '把报告保存为 PDF',
    '读取工作区的文件',
    'Create a spreadsheet',
    '请修改这个项目代码',
    '重构这个项目，修复所有问题，并且运行测试',
    '帮我搭建一个完整的网站并部署',
    'refactor the whole project and fix all tests'
  ]) {
    const decision = classifyTaskIntent({ text })
    assert.equal(decision.allocateWorkspace, true, text)
    assert.equal(decision.intent, 'workspace_task', text)
    assert.equal(decision.askToEscalate, undefined, text)
  }
})

test('complex non-file research escalates when the request is concrete', () => {
  // Deliberately no file/report vocabulary: this must be caught by the
  // deep-research classifier, not the legacy fileSubject x fileAction regex.
  const text = '帮我深入研究一下 Codex、Claude Code 和 Manus，比较一下它们的架构、交互设计和商业模式'
  const decision = classifyTaskIntent({ text })
  assert.equal(decision.allocateWorkspace, true)
  assert.equal(decision.intent, 'workspace_task')
  assert.equal(decision.askToEscalate, undefined)

  const withDeliverable = classifyTaskIntent({ text: '系统研究这几个产品的架构对比并整理成报告' })
  assert.equal(withDeliverable.allocateWorkspace, true)
  assert.equal(withDeliverable.askToEscalate, undefined)
})

test('ambiguous research escalates automatically without a confirmation prompt', () => {
  for (const text of ['深入研究一下 AI Agent 产品的架构', 'Systematically compare these architectures']) {
    const decision = classifyTaskIntent({ text })
    assert.equal(decision.askToEscalate, undefined, text)
    assert.equal(decision.allocateWorkspace, true, text)
    assert.equal(decision.intent, 'workspace_task', text)
    assert.ok(decision.title, text)
  }
})

test('an active workspace, attachments, effects or goal mode keep the session in task execution', () => {
  const text = '谢谢'
  for (const input of [
    { hasWorkspace: true },
    { hasAttachments: true },
    { hasWorkspaceEffects: true },
    { goalModeArmed: true }
  ]) {
    const decision = classifyTaskIntent({ text, ...input })
    assert.equal(decision.intent, 'workspace_task', JSON.stringify(input))
    assert.equal(decision.allocateWorkspace, true)
    assert.equal(decision.askToEscalate, undefined)
  }
})

test('task titles are short and drop polite prefixes', () => {
  assert.equal(classifyTaskIntent({ text: '帮我深入研究 Codex 的架构与交互设计' }).title, '深入研究 Codex 的架构与交互设计')
  assert.ok(classifyTaskIntent({ text: 'a'.repeat(80) }).title.length <= 37)
})
