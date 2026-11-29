/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  CONTEXT_COMPRESSION_CHARACTER_THRESHOLD,
  compactContextText,
  getMessageContextCharacterLength,
  prepareConversationContext
} from './conversationContext.ts'
import type { ChatMessage } from '../shared/types.ts'

function message(id: string, role: ChatMessage['role'], content: string): ChatMessage {
  return { id, role, content, createdAt: Date.UTC(2026, 7, 22, 0, 0, Number(id.replace(/\D/g, '')) || 0) }
}

function preparedCharacterLength(context: ReturnType<typeof prepareConversationContext>): number {
  return context.messages.reduce(
    (sum, item) => sum + getMessageContextCharacterLength(item),
    context.compressedHistory?.length ?? 0
  )
}

test('keeps ordinary short conversations unchanged', () => {
  const messages = [
    message('1', 'user', '你好'),
    message('2', 'assistant', '你好，需要什么帮助？'),
    message('3', 'user', '查看工作区')
  ]

  const context = prepareConversationContext(messages)

  assert.deepEqual(context.messages, messages)
  assert.equal(context.compressedHistory, undefined)
  assert.equal(context.omittedMessageCount, 0)
})

test('compresses a small number of messages when an older assistant reply is oversized', () => {
  const latestUser = message('5', 'user', '继续处理这个工作区')
  const messages = [
    message('1', 'user', '第一轮问题'.repeat(30)),
    message('2', 'assistant', '第一轮回答'.repeat(1_800)),
    message('3', 'user', '补充要求'.repeat(20)),
    message('4', 'assistant', `超长回答开头${'内容'.repeat(21_500)}超长回答结尾`),
    latestUser
  ]

  const context = prepareConversationContext(messages)

  assert.deepEqual(context.messages, [latestUser])
  assert.ok(context.compressedHistory?.includes('超长回答开头'))
  assert.ok(context.compressedHistory?.includes('超长回答结尾'))
  assert.ok((context.compressedHistory?.length ?? 0) < 5_000)
  assert.ok(preparedCharacterLength(context) <= CONTEXT_COMPRESSION_CHARACTER_THRESHOLD)
  assert.ok((context.contextSavings?.savedCharacters ?? 0) > 40_000)
  assert.ok((context.contextSavings?.savedPercent ?? 0) >= 90)
})

test('always preserves an oversized latest user instruction exactly', () => {
  const latestUser = message('2', 'user', `最新指令开头${'需求'.repeat(20_000)}最新指令结尾`)
  const messages = [
    message('1', 'assistant', '旧回答'.repeat(15_000)),
    latestUser
  ]

  const context = prepareConversationContext(messages)

  assert.deepEqual(context.messages, [latestUser])
  assert.equal(context.messages[0].content, latestUser.content)
  assert.ok(context.compressedHistory?.includes('旧回答'))
  assert.ok(preparedCharacterLength(context) <= CONTEXT_COMPRESSION_CHARACTER_THRESHOLD)
})

test('caps the verbatim recent window by message count', () => {
  const messages = Array.from({ length: 33 }, (_, index) =>
    message(String(index + 1), index % 2 === 0 ? 'user' : 'assistant', `消息 ${index + 1} ${'内容'.repeat(600)}`)
  )

  const context = prepareConversationContext(messages)

  assert.equal(context.messages.length, 24)
  assert.equal(context.messages[0].id, '10')
  assert.equal(context.messages.at(-1)?.id, '33')
  assert.ok(context.compressedHistory?.includes('消息 1'))
  assert.equal(context.omittedMessageCount, 0)
})

test('compactContextText never splits a surrogate pair at either cut point', () => {
  const maxLength = 1_000
  const headBoundary = `${'a'.repeat(699)}\uD83D\uDE00${'b'.repeat(400)}`
  const tailBoundary = `${'c'.repeat(800)}\uD83D\uDE00${'d'.repeat(275)}`
  for (const input of [headBoundary, tailBoundary]) {
    const output = compactContextText(input, maxLength)
    assert.doesNotMatch(output, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/, 'high surrogate must stay paired')
    assert.doesNotMatch(output, /(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/, 'low surrogate must stay paired')
  }
})

test('preserves a user constraint buried mid-instruction when summarizing older history', () => {
  const marker = '【唯一约束】不要删除任何测试文件'
  // 约束埋在消息中间（第 1204 字符起）：既不在 compactContextText(...,900) 的头 630
  // 也不在尾 246，旧代码会把它整段砍掉；user 截断上限提高到 4000 后应全文保留。
  const buriedInstruction = `背景说明${'前置'.repeat(600)}${marker}${'后续'.repeat(700)}`
  const messages = [
    message('1', 'user', buriedInstruction),
    message('2', 'assistant', '长'.repeat(50_000)),
    message('3', 'user', '继续处理')
  ]

  const context = prepareConversationContext(messages)

  assert.ok(context.compressedHistory?.includes(marker), '摘要区应保留埋在中间的用户约束')
})

test('counts completed workspace activities and changed files toward the character length', () => {
  const withWorkspace: ChatMessage = {
    ...message('1', 'assistant', '答复内容'),
    workspaceChangedFiles: ['src/a.ts', 'src/b.ts'],
    workspaceActivities: [
      { id: 'a1', tool: 'run_shell', label: '运行命令', status: 'completed', detail: 'x'.repeat(5_000) },
      { id: 'a2', tool: 'run_shell', label: '运行测试', status: 'running', detail: 'y'.repeat(9_000) }
    ]
  }

  const length = getMessageContextCharacterLength(withWorkspace)

  // 旧代码只算 content，漏掉工具活动 detail 与产物文件名，导致压缩触发偏晚、实际请求超预算
  assert.ok(length >= 5_000, `已完成的工具活动 detail 应计入长度，实际 ${length}`)
  // running 状态不会发送给模型（toAgentMessageContent 会过滤），也不该计入
  assert.ok(length < 5_500, `running 工具活动不应计入长度，实际 ${length}`)
})
