/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildResilientSearchPlan,
  detectResearchTaskType,
  extractRequiredSearchEntities,
  extractSearchDomains,
  extractResearchFocus,
  extractResearchKeywords,
  getSearchAnchors,
  matchesSearchAnchors,
  shouldUseModelSearchPlanner,
  getConversationResearchQuery,
  extractRequestedPageUrls
} from './webSearchPolicy.ts'

test('turns a website evaluation request into focused research queries when model planning fails', () => {
  const plan = buildResilientSearchPlan(null, '帮我看看 www.example.com 这个软件怎么样，是否值得使用？')

  assert.equal(plan.taskType, 'evaluate')
  assert.equal(plan.depth, 'deep')
  assert.equal(plan.plannerMode, 'fallback')
  assert.equal(plan.queries.length, 4)
  assert.match(plan.queries[0], /^site:example\.com/)
  assert.ok(plan.queries.every((query) => /example/i.test(query)))
  assert.ok(plan.queries.some((query) => query.includes('评价')))
  assert.ok(plan.queries.some((query) => query.includes('风险')))
})

test('keeps only model-planned queries that preserve the requested website entity', () => {
  const plan = buildResilientSearchPlan(
    {
      intent: '评估产品是否值得使用',
      queries: ['帮 的意思', 'Example software reviews']
    },
    '请评估 https://www.example.com/ 是否值得使用'
  )

  assert.ok(!plan.queries.includes('帮 的意思'))
  assert.ok(plan.queries.includes('Example software reviews'))
})

test('extracts domain anchors and rejects unrelated search results', () => {
  assert.deepEqual(extractSearchDomains('查看 http://www.example.com/ 的产品'), ['example.com'])
  const anchors = getSearchAnchors('查看 http://www.example.com/ 的产品')

  assert.equal(matchesSearchAnchors('About Example https://www.example.com/about', anchors), true)
  assert.equal(matchesSearchAnchors('帮_百度百科：汉字的字形与读音', anchors), false)
})

test('builds distinct fallback strategies for current topics and comparisons', () => {
  const currentPlan = buildResilientSearchPlan(null, '最近生成式 AI 的监管政策有什么新进展？')
  const comparisonPlan = buildResilientSearchPlan(null, '比较 example.com 和 example.org 的隐私政策差异')

  assert.equal(detectResearchTaskType('最近有什么新进展'), 'current')
  assert.ok(currentPlan.queries.some((query) => query.includes('最新进展')))
  assert.match(comparisonPlan.queries[0], /example\.com example\.org/)
  assert.ok(comparisonPlan.queries.some((query) => query.startsWith('site:example.com')))
  assert.ok(comparisonPlan.queries.some((query) => query.startsWith('site:example.org')))
})

test('uses a compact topic instead of the conversational request wrapper', () => {
  assert.equal(extractResearchFocus('麻烦帮我查一下量子计算最近有哪些重要进展？'), '量子计算最近有哪些重要进展')
  assert.deepEqual(extractResearchKeywords('你怎么看最近的生成式 AI 监管政策进展？'), ['生成式', 'ai', '监管政策'])
})

test('preserves a hyphenated named entity and never searches the conversational word 知道', () => {
  const query = '你知道 G-Prophet，是什么？G-Prophet 是我在股票论坛看到的'
  const plan = buildResilientSearchPlan(null, query)

  assert.deepEqual(extractRequiredSearchEntities(query), ['G-Prophet'])
  assert.deepEqual(plan.requiredEntities, ['G-Prophet'])
  assert.equal(plan.depth, 'balanced')
  assert.ok(plan.queries.every((item) => /G-Prophet/i.test(item)))
  assert.ok(plan.queries.every((item) => !item.startsWith('知道')))
})

test('accepts structured planning fields while retaining deterministic entities and budgets', () => {
  const plan = buildResilientSearchPlan({
    taskType: 'verify',
    userGoal: '核验 Example 的隐私承诺是否准确',
    requiredEntities: ['Example'],
    aliases: ['Example App'],
    questions: ['官方隐私政策具体承诺了什么？', '是否存在相反证据？'],
    sourceRoles: ['primary', 'independent'],
    queries: ['Example privacy policy', 'unrelated dictionary result']
  }, '核实 https://example.com 的隐私承诺', { mode: 'model' })

  assert.equal(plan.plannerMode, 'model')
  assert.equal(plan.taskType, 'verify')
  assert.equal(plan.depth, 'deep')
  assert.ok(plan.requiredEntities.includes('example.com'))
  assert.deepEqual(plan.questions, ['官方隐私政策具体承诺了什么？', '是否存在相反证据？'])
  assert.ok(plan.queries.includes('Example privacy policy'))
  assert.ok(!plan.queries.includes('unrelated dictionary result'))
  assert.equal(plan.budget.maxRounds, 2)
})

test('follow-up turns inherit the last topic-bearing user message instead of searching the follow-up itself', () => {
  const topic = '帮我调研以下 pico space pro 是否值得入手，另外他们什么时候会推出下一代的设备'
  const messages = [
    { id: '1', role: 'user', content: topic, createdAt: 1 },
    { id: '2', role: 'assistant', content: '这是一段很长的回答', createdAt: 2 },
    { id: '3', role: 'user', content: '开启联网搜索了，你继续', createdAt: 3 }
  ]

  const query = getConversationResearchQuery(messages)
  assert.match(query, /pico space pro/i)
  assert.ok(!/你继续|开启联网/.test(query))
})

test('a complaint about search results still inherits the original research topic', () => {
  const messages = [
    { id: '1', role: 'user', content: '调研 PICO Space Pro 的参数和价格', createdAt: 1 },
    { id: '2', role: 'assistant', content: '回答', createdAt: 2 },
    { id: '3', role: 'user', content: '为什么会联网搜不到，我自己打开浏览器都能搜到', createdAt: 3 }
  ]

  const query = getConversationResearchQuery(messages)
  assert.match(query, /PICO Space Pro/i)
  assert.ok(!/浏览器|搜不到/.test(query))
})

test('a standalone new topic is not replaced by an older one', () => {
  const messages = [
    { id: '1', role: 'user', content: '调研 PICO Space Pro 的参数', createdAt: 1 },
    { id: '2', role: 'assistant', content: '回答', createdAt: 2 },
    { id: '3', role: 'user', content: '帮我查一下今天美元兑人民币汇率', createdAt: 3 }
  ]

  const query = getConversationResearchQuery(messages)
  assert.match(query, /汇率/)
  assert.ok(!/PICO/.test(query))
})

test('keeps the full product URL path when the user supplies a direct link', () => {
  const urls = extractRequestedPageUrls('https://www.picoxr.com/cn/products/pico-space-pro 这不就是官网吗')

  assert.deepEqual(urls, ['https://www.picoxr.com/cn/products/pico-space-pro'])
})

test('does not treat a bare domain or an email as a full page URL', () => {
  assert.deepEqual(extractRequestedPageUrls('看看 www.picoxr.com 这个网站'), [])
  assert.deepEqual(extractRequestedPageUrls('联系 a@example.com'), [])
})

test('routes every substantive query through the model planner, including how-to, current and URL queries', () => {
  assert.equal(shouldUseModelSearchPlanner('将消息或者文档发送给飞书，你认为的方式有哪些?'), true)
  assert.equal(shouldUseModelSearchPlanner('量子计算最近有什么进展？'), true)
  assert.equal(shouldUseModelSearchPlanner('pico space pro 是否值得入手'), true)
  assert.equal(shouldUseModelSearchPlanner('核实 Acme 与 Beta 的说法是否一致，并分别寻找原始证据和反例'), true)
  assert.equal(shouldUseModelSearchPlanner('帮我看看 https://gprophet.com 是做什么的'), true)
  assert.equal(shouldUseModelSearchPlanner('   '), false)
})

test('splits a long Chinese how-to sentence into matchable keywords instead of one whole sentence', () => {
  const keywords = extractResearchKeywords('将消息或者文档发送给飞书，你认为的方式有哪些?')

  assert.ok(keywords.includes('飞书'), `expected 飞书 in ${JSON.stringify(keywords)}`)
  assert.ok(keywords.includes('消息'), `expected 消息 in ${JSON.stringify(keywords)}`)
  assert.ok(keywords.includes('文档'), `expected 文档 in ${JSON.stringify(keywords)}`)
  assert.ok(!keywords.some((keyword) => keyword.length > 8), `whole sentence leaked into keywords: ${JSON.stringify(keywords)}`)
  assert.ok(!keywords.includes('你认为'), `conversational filler leaked into keywords: ${JSON.stringify(keywords)}`)
})

test('keeps a compact Chinese compound keyword intact', () => {
  assert.deepEqual(extractResearchKeywords('你怎么看最近的生成式 AI 监管政策进展？'), ['生成式', 'ai', '监管政策'])
})
