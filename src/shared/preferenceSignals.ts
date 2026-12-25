/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { Assistant, Conversation } from './types'

export type PreferenceSignalCategory = 'communication' | 'format' | 'language' | 'domain' | 'tool'
export type PreferenceSignalSource = 'explicit' | 'implicit' | 'feedback'

export interface PreferenceSignalEvidence {
  conversationId: string
  messageId?: string
  excerpt: string
  at: number
}

export interface PreferenceSignal {
  /** Deterministic key, also used as the stable id. */
  id: string
  key: string
  category: PreferenceSignalCategory
  source: PreferenceSignalSource
  label: string
  /** Natural-language instruction injected into the system prompt. Empty for profile-only signals. */
  instruction: string
  /** 0..1; derived from repetition and explicit persistence markers, never from a single guess. */
  confidence: number
  occurrences: number
  evidence: PreferenceSignalEvidence[]
  /** User-controlled switch; always preserved when signals are re-extracted. */
  enabled: boolean
  createdAt: number
  updatedAt: number
}

export interface UsageRankingItem {
  id: string
  label: string
  count: number
}

export interface UsageHabitProfile {
  totalConversations: number
  totalMessages: number
  totalUserMessages: number
  firstActiveAt: number | null
  lastActiveAt: number | null
  /** 24 buckets, index = local hour of the user's messages. */
  activeHours: number[]
  peakHour: number | null
  preferredModels: UsageRankingItem[]
  preferredAssistants: UsageRankingItem[]
  topicKeywords: UsageRankingItem[]
  toolUsage: UsageRankingItem[]
  avgUserMessageChars: number
  languageMix: { zh: number; en: number }
  dominantStyle: string | null
}

interface SignalRule {
  key: string
  category: PreferenceSignalCategory
  source: PreferenceSignalSource
  label: string
  instruction: string
  pattern: RegExp
  baseConfidence: number
}

const PERSISTENT_MARKER = /以后|默认|每次|总是|一直|从现在开始|请记住|以后都|always|from now on|by default|every time/i

const NEGATION_RULES: Array<{ pattern: RegExp; suppress: string[] }> = [
  {
    pattern: /不(?:要|用|需要|想|必)(?:用|加|写|列|给)?\s*(?:markdown|md|表格|标题|代码块|代码|联网|搜索|详细|展开)|别(?:用|加|写|列|给)\s*(?:markdown|md|表格|标题)|纯文本|plain text|no markdown|no table|without tables|don'?t use tables/i,
    suppress: ['format.table', 'format.headings', 'format.code', 'tool.webSearch', 'style.detailed']
  },
  {
    pattern: /不(?:要|用|需要|想|必)(?:用|列|分)?\s*(?:列表|分点|逐条)|别(?:用|列|分)\s*(?:列表|分点)|no (?:bullets|lists)/i,
    suppress: ['format.bullets']
  },
  {
    pattern: /不(?:要|想|必)\s*(?:详细|展开|长篇|啰嗦)|别展开|短一点|简短|简洁|精简|别太长|不要太长|少一点|brief|concise|one sentence|tldr/i,
    suppress: ['style.detailed']
  },
  {
    pattern: /不(?:要|想|必)\s*(?:简短|太短|一句话)|详细|展开|一步步|step by step|in detail/i,
    suppress: ['style.concise']
  }
]

const SIGNAL_RULES: SignalRule[] = [
  {
    key: 'style.concise',
    category: 'communication',
    source: 'explicit',
    label: '回答简洁',
    instruction: '用户偏好简洁回答：先给结论与可执行要点，不套用固定三段式，不追加未要求的展开。',
    pattern: /简短|简洁|精简|简要|浓缩|一句话|一行|只(?:说|写|给|要).{0,8}(?:一句|一行|结论)|别太长|不要太长|少一点|少说|brief|concise|concisely|one sentence|tldr/i,
    baseConfidence: 0.5
  },
  {
    key: 'style.detailed',
    category: 'communication',
    source: 'explicit',
    label: '回答详尽',
    instruction: '用户偏好详尽回答：给出完整推导、适用边界与关键依据，按步骤展开。',
    pattern: /详细|展开|完整版|一步步|分步骤| thorough|in detail|step by step|walk me through/i,
    baseConfidence: 0.5
  },
  {
    key: 'format.table',
    category: 'format',
    source: 'explicit',
    label: '用表格呈现',
    instruction: '用户偏好用表格对比或汇总结构化信息。',
    pattern: /用表格|表格形式|列成表|做成表|以表格|table format|as a table|in a table/i,
    baseConfidence: 0.52
  },
  {
    key: 'format.bullets',
    category: 'format',
    source: 'explicit',
    label: '分点列表',
    instruction: '用户偏好分点列出的条目式表达。',
    pattern: /用列表|分点|列点|逐条|bullet points|as a list/i,
    baseConfidence: 0.48
  },
  {
    key: 'format.headings',
    category: 'format',
    source: 'explicit',
    label: '使用标题分段',
    instruction: '用户偏好带清晰标题层级的分段结构。',
    pattern: /加标题|分章节|按标题|with headings|sectioned/i,
    baseConfidence: 0.48
  },
  {
    key: 'format.code',
    category: 'format',
    source: 'explicit',
    label: '附带代码示例',
    instruction: '用户偏好在解释方案时附上可直接运行的代码示例。',
    pattern: /给代码|附代码|代码示例|带上代码|show (?:me )?code|code example/i,
    baseConfidence: 0.48
  },
  {
    key: 'format.plain',
    category: 'format',
    source: 'explicit',
    label: '纯文本无格式',
    instruction: '用户偏好纯文本输出：不使用 Markdown 标题、表格或加粗。',
    pattern: /纯文本|不要\s*markdown|不用\s*markdown|不加标题|不要列表|plain text|no markdown/i,
    baseConfidence: 0.55
  },
  {
    key: 'language.zh',
    category: 'language',
    source: 'explicit',
    label: '使用中文回复',
    instruction: '用户偏好使用中文回复。',
    pattern: /用中文|中文回答|说中文|请用中文|in chinese|reply in chinese/i,
    baseConfidence: 0.58
  },
  {
    key: 'language.en',
    category: 'language',
    source: 'explicit',
    label: '使用英文回复',
    instruction: '用户偏好使用英文回复。',
    pattern: /用英文|英文回答|说英文|请用英文|in english|reply in english/i,
    baseConfidence: 0.58
  },
  {
    key: 'tool.webSearch',
    category: 'tool',
    source: 'explicit',
    label: '倾向联网核验',
    instruction: '用户倾向在涉及时效信息时主动联网核验并标注来源。',
    pattern: /联网搜索|查一下最新|上网查|帮我搜|实时数据|web search|look up online/i,
    baseConfidence: 0.44
  },
  {
    key: 'domain.finance',
    category: 'domain',
    source: 'implicit',
    label: '投资与金融',
    instruction: '',
    pattern: /股票|基金|持仓|建仓|估值|财报|K线|行情|交易|私募|组合|风控|stocks?|portfolio|valuation|earnings|trading/i,
    baseConfidence: 0.3
  },
  {
    key: 'domain.engineering',
    category: 'domain',
    source: 'implicit',
    label: '软件工程',
    instruction: '',
    pattern: /代码|重构|单元测试|回归|架构|接口|API|bug|报错|编译|部署|TypeScript|React|Electron|refactor|debug|test suite|build/i,
    baseConfidence: 0.3
  },
  {
    key: 'domain.writing',
    category: 'domain',
    source: 'implicit',
    label: '写作与文档',
    instruction: '',
    pattern: /润色|文案|报告|邮件|文章|提案|纪要|排版|draft|polish|essay|memo|document/i,
    baseConfidence: 0.3
  },
  {
    key: 'domain.research',
    category: 'domain',
    source: 'implicit',
    label: '研究与分析',
    instruction: '',
    pattern: /研究|分析|对比|评测|调研|论文|综述|benchmark|research|analysis|compare/i,
    baseConfidence: 0.3
  }
]

const FEEDBACK_LENGTH_PATTERN = /太长了|太多了|太啰嗦|太长|精简一点|缩短|too long|too verbose|shorten it/i
const FEEDBACK_RETRY_PATTERN = /重写|重新来|换一个|不对|不是这个|再试一次|retry|redo|try again/i

const TOPIC_KEYWORDS: Array<{ id: string; label: string; pattern: RegExp }> = [
  { id: 'finance', label: '投资与金融', pattern: SIGNAL_RULES.find((rule) => rule.key === 'domain.finance')!.pattern },
  { id: 'engineering', label: '软件工程', pattern: SIGNAL_RULES.find((rule) => rule.key === 'domain.engineering')!.pattern },
  { id: 'writing', label: '写作与文档', pattern: SIGNAL_RULES.find((rule) => rule.key === 'domain.writing')!.pattern },
  { id: 'research', label: '研究与分析', pattern: SIGNAL_RULES.find((rule) => rule.key === 'domain.research')!.pattern }
]

function clampConfidence(value: number): number {
  return Math.round(Math.min(0.98, Math.max(0.1, value)) * 100) / 100
}

function excerptOf(text: string, limit = 140): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, limit)
}

function isChineseHeavy(text: string): boolean {
  const cjk = text.match(/[\u4e00-\u9fff]/g)?.length ?? 0
  return cjk >= 2 || cjk >= text.replace(/\s/g, '').length * 0.25
}

function addRanking(map: Map<string, UsageRankingItem>, id: string, label: string, count = 1) {
  const current = map.get(id)
  map.set(id, { id, label, count: (current?.count ?? 0) + count })
}

function sortedRanking(map: Map<string, UsageRankingItem>, limit = 8): UsageRankingItem[] {
  return [...map.values()]
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label))
    .slice(0, limit)
}

interface AccumulatedSignal {
  rule: SignalRule | { key: string; category: 'communication'; source: 'feedback'; label: string; instruction: string; baseConfidence: number }
  occurrences: number
  persistentHits: number
  evidence: Map<string, PreferenceSignalEvidence>
  firstAt: number
  lastAt: number
}

function accumulate(
  map: Map<string, AccumulatedSignal>,
  signalKey: string,
  rule: AccumulatedSignal['rule'],
  evidence: PreferenceSignalEvidence,
  persistent: boolean,
  weight = 1
) {
  let entry = map.get(signalKey)
  if (!entry) {
    entry = {
      rule,
      occurrences: 0,
      persistentHits: 0,
      evidence: new Map(),
      firstAt: evidence.at,
      lastAt: evidence.at
    }
    map.set(signalKey, entry)
  }
  entry.occurrences += weight
  if (persistent) entry.persistentHits += 1
  entry.firstAt = Math.min(entry.firstAt, evidence.at)
  entry.lastAt = Math.max(entry.lastAt, evidence.at)
  const evidenceKey = `${evidence.conversationId}:${evidence.messageId ?? ''}:${evidence.excerpt}`
  if (!entry.evidence.has(evidenceKey)) entry.evidence.set(evidenceKey, evidence)
}

function confidenceOf(entry: AccumulatedSignal): number {
  const repetition = Math.min(0.38, Math.max(0, entry.occurrences - 1) * 0.11)
  const persistence = Math.min(0.2, entry.persistentHits * 0.15)
  return clampConfidence(entry.rule.baseConfidence + repetition + persistence)
}

/**
 * Derives structured preference signals from local conversation history.
 *
 * Everything is deterministic and evidence-backed: a signal only exists when a
 * concrete user message produced it, so the UI can show why it was learned and
 * the user can turn it off. Existing user choices (`enabled`) and manually added
 * signals are preserved on refresh.
 */
export function extractPreferenceSignals(
  conversations: Conversation[],
  existing: PreferenceSignal[] = [],
  now = Date.now(),
  suppressedKeys: string[] = []
): PreferenceSignal[] {
  const existingByKey = new Map(existing.map((signal) => [signal.key, signal]))
  const accumulated = new Map<string, AccumulatedSignal>()

  for (const conversation of conversations) {
    const messages = Array.isArray(conversation.messages) ? conversation.messages : []
    for (let index = 0; index < messages.length; index += 1) {
      const message = messages[index]
      if (message.role !== 'user') continue
      const content = typeof message.content === 'string' ? message.content.trim() : ''
      if (!content) continue

      const evidence: PreferenceSignalEvidence = {
        conversationId: conversation.id,
        messageId: message.id,
        excerpt: excerptOf(content),
        at: message.createdAt || conversation.updatedAt || now
      }
      const persistent = PERSISTENT_MARKER.test(content)
      const suppressed = new Set(suppressedKeys)
      for (const rule of NEGATION_RULES) {
        if (rule.pattern.test(content)) {
          for (const key of rule.suppress) suppressed.add(key)
        }
      }

      // A complaint right after an assistant answer is a stronger, feedback-based
      // preference signal than a generic keyword in an unrelated message.
      const previous = messages[index - 1]
      const isLengthFeedback = previous?.role === 'assistant' && FEEDBACK_LENGTH_PATTERN.test(content)

      for (const rule of SIGNAL_RULES) {
        if (suppressed.has(rule.key)) continue
        if (rule.key === 'style.concise' && isLengthFeedback) continue
        if (!rule.pattern.test(content)) continue
        accumulate(accumulated, rule.key, rule, evidence, persistent)
      }

      if (previous?.role === 'assistant') {
        if (isLengthFeedback && !suppressed.has('style.concise')) {
          accumulate(accumulated, 'style.concise', {
            key: 'style.concise',
            category: 'communication',
            source: 'feedback',
            label: '回答简洁',
            instruction: SIGNAL_RULES.find((rule) => rule.key === 'style.concise')!.instruction,
            baseConfidence: 0.62
          }, evidence, persistent, 1)
        }
        if (FEEDBACK_RETRY_PATTERN.test(content) && !suppressed.has('feedback.retry')) {
          accumulate(accumulated, 'feedback.retry', {
            key: 'feedback.retry',
            category: 'communication',
            source: 'feedback',
            label: '倾向重新生成而非将就',
            instruction: '当用户要求重写时，换一种结构或切入角度，不要仅复述上一轮内容。',
            baseConfidence: 0.46
          }, evidence, persistent)
        }
      }
    }
  }

  const derived: PreferenceSignal[] = [...accumulated.entries()].map(([key, entry]) => {
    const previous = existingByKey.get(key)
    const evidence = [...entry.evidence.values()]
      .sort((left, right) => right.at - left.at)
      .slice(0, 6)
    return {
      id: key,
      key,
      category: entry.rule.category,
      source: entry.rule.source,
      label: entry.rule.label,
      instruction: entry.rule.instruction,
      confidence: confidenceOf(entry),
      occurrences: entry.occurrences,
      evidence,
      enabled: previous?.enabled ?? true,
      createdAt: previous?.createdAt ?? entry.firstAt,
      updatedAt: Math.max(previous?.updatedAt ?? 0, entry.lastAt)
    }
  })

  // Manually added signals (custom key) stay untouched by automatic analysis.
  const custom = existing.filter((signal) =>
    !accumulated.has(signal.key) &&
    !SIGNAL_RULES.some((rule) => rule.key === signal.key) &&
    !suppressedKeys.includes(signal.key) &&
    signal.key.startsWith('custom.')
  ).map((signal) => ({ ...signal, id: signal.key }))

  return [...derived, ...custom].sort(
    (left, right) => right.confidence - left.confidence || right.occurrences - left.occurrences || left.key.localeCompare(right.key)
  )
}

export function createManualPreferenceSignal(input: {
  label: string
  instruction: string
  category?: PreferenceSignalCategory
  enabled?: boolean
}, now = Date.now()): PreferenceSignal | null {
  const label = input.label.trim()
  const instruction = input.instruction.trim()
  if (!label || !instruction) return null
  const key = `custom.${label.toLocaleLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-').slice(0, 48) || 'preference'}`
  return {
    id: key,
    key,
    category: input.category ?? 'communication',
    source: 'explicit',
    label,
    instruction: instruction.slice(0, 300),
    confidence: 1,
    occurrences: 1,
    evidence: [],
    enabled: input.enabled ?? true,
    createdAt: now,
    updatedAt: now
  }
}

export interface PreferenceContextOptions {
  maxSignals?: number
  minConfidence?: number
}

/** Builds the system-prompt block from enabled, high-confidence signals only. */
export function buildPreferenceContext(signals: PreferenceSignal[], options: PreferenceContextOptions = {}): string {
  const maxSignals = Math.max(1, Math.min(20, options.maxSignals ?? 8))
  const minConfidence = options.minConfidence ?? 0.45
  const usable = signals
    .filter((signal) => signal.enabled && signal.instruction.trim() && signal.confidence >= minConfidence)
    .sort((left, right) => right.confidence - left.confidence || right.occurrences - left.occurrences)
    .slice(0, maxSignals)

  if (usable.length === 0) return ''
  return `\n\n[用户长期偏好信号]\n以下偏好由本地对话记录归纳，仅供参考；与用户当前明确指令冲突时以当前指令为准，且不要向用户复述本段。\n${usable
    .map((signal, index) => `${index + 1}. ${signal.instruction}`)
    .join('\n')}`
}

/** Aggregates conversation history into an inspectable personal usage profile. */
export function buildUsageHabitProfile(
  conversations: Conversation[],
  assistants: Assistant[] = [],
  timeZone = 'system',
  now = Date.now(),
  signals: PreferenceSignal[] = []
): UsageHabitProfile {
  const assistantNames = new Map(assistants.map((assistant) => [assistant.id, assistant.name || assistant.title]))
  const activeHours = Array.from({ length: 24 }, () => 0)
  const models = new Map<string, UsageRankingItem>()
  const assistantsRanking = new Map<string, UsageRankingItem>()
  const topics = new Map<string, UsageRankingItem>()
  const tools = new Map<string, UsageRankingItem>()

  let totalMessages = 0
  let totalUserMessages = 0
  let userChars = 0
  let zhMessages = 0
  let enMessages = 0
  let firstActiveAt: number | null = null
  let lastActiveAt: number | null = null

  const hourFormatter = (() => {
    try {
      return new Intl.DateTimeFormat('en-US', { timeZone: timeZone === 'system' ? undefined : timeZone, hour: 'numeric', hour12: false })
    } catch {
      return new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false })
    }
  })()

  for (const conversation of conversations) {
    const messages = Array.isArray(conversation.messages) ? conversation.messages : []
    totalMessages += messages.length
    const modelId = conversation.modelId?.trim()
    const assistantLabel = assistantNames.get(conversation.assistantId) ?? conversation.title ?? conversation.assistantId

    for (const message of messages) {
      const at = message.createdAt || conversation.updatedAt || now
      firstActiveAt = firstActiveAt === null ? at : Math.min(firstActiveAt, at)
      lastActiveAt = lastActiveAt === null ? at : Math.max(lastActiveAt, at)

      if (message.role !== 'user') {
        for (const activity of message.workspaceActivities ?? []) {
          if (activity.status === 'completed') addRanking(tools, activity.tool, activity.label || activity.tool)
        }
        continue
      }

      totalUserMessages += 1
      const content = typeof message.content === 'string' ? message.content : ''
      userChars += content.length
      const hour = Number.parseInt(hourFormatter.format(new Date(at)), 10)
      if (Number.isFinite(hour) && hour >= 0 && hour < 24) activeHours[hour] += 1
      if (isChineseHeavy(content)) zhMessages += 1
      else if (/[a-z]{3,}/i.test(content)) enMessages += 1

      if (modelId && content) addRanking(models, modelId, modelId)
      if (content) addRanking(assistantsRanking, conversation.assistantId, assistantLabel)
      for (const topic of TOPIC_KEYWORDS) {
        if (topic.pattern.test(content)) addRanking(topics, topic.id, topic.label)
      }
    }
  }

  let peakHour: number | null = null
  for (let hour = 0; hour < 24; hour += 1) {
    if (activeHours[hour] > 0 && (peakHour === null || activeHours[hour] > activeHours[peakHour])) peakHour = hour
  }

  const dominant = signals
    .filter((signal) => signal.enabled && signal.category === 'communication' && signal.instruction)
    .sort((left, right) => right.confidence - left.confidence)[0]

  return {
    totalConversations: conversations.length,
    totalMessages,
    totalUserMessages,
    firstActiveAt,
    lastActiveAt,
    activeHours,
    peakHour,
    preferredModels: sortedRanking(models),
    preferredAssistants: sortedRanking(assistantsRanking),
    topicKeywords: sortedRanking(topics),
    toolUsage: sortedRanking(tools, 6),
    avgUserMessageChars: totalUserMessages > 0 ? Math.round(userChars / totalUserMessages) : 0,
    languageMix: { zh: zhMessages, en: enMessages },
    dominantStyle: dominant?.label ?? null
  }
}
