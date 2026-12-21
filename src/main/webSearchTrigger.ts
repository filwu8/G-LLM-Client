/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { ChatMessage, WebSearchMode } from '../shared/types.ts'
import { decideConversationWebSearch } from '../shared/webSearchMode.ts'

export interface WebSearchTriggerDecision {
  needsWebSearch: boolean
  reason?: string
}

/**
 * The regex gate in auto mode only recognises explicit search words. Entity
 * questions such as "格界软件是一家什么公司" need the model to decide whether
 * outside evidence is required. Forced modes, acknowledgements and explicit
 * opt-outs keep their deterministic behaviour.
 */
export function shouldAskModelForWebSearch(
  mode: WebSearchMode | undefined,
  messages: ChatMessage[]
): boolean {
  if (mode !== 'auto' || messages.length === 0) return false
  return decideConversationWebSearch('auto', messages).reason === 'model-knowledge'
}

export function buildWebSearchTriggerPrompt(context: string): string {
  return [
    '你负责判断一条用户请求是否需要联网检索外部资料。',
    '结合最近对话理解用户真正要解决的问题。以下情况需要联网：核实具体公司、产品、人物、政策等事实；当前状态或近期变化；第三方评价；未知或小众实体；来源核验；对比与推荐。以下情况不需要联网：纯写作改写、翻译、数学计算、通用常识、情绪回应、没有信息需求的寒暄。',
    '只返回 JSON 对象，不要 Markdown：{"needsWebSearch": true|false, "reason": "不超过30字的简短理由"}',
    '',
    `最近对话：\n${context}`
  ].join('\n')
}

export function parseWebSearchTriggerDecision(text: string): WebSearchTriggerDecision | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) return null

  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>
    let needsWebSearch: boolean | undefined
    if (typeof parsed.needsWebSearch === 'boolean') {
      needsWebSearch = parsed.needsWebSearch
    } else if (typeof parsed.needsWebSearch === 'string') {
      const normalized = parsed.needsWebSearch.trim().toLowerCase()
      if (['true', 'yes', 'y', '1', '需要'].includes(normalized)) needsWebSearch = true
      else if (['false', 'no', 'n', '0', '不需要'].includes(normalized)) needsWebSearch = false
    }
    if (needsWebSearch === undefined) return null
    const reason = typeof parsed.reason === 'string'
      ? parsed.reason.replace(/\s+/g, ' ').trim().slice(0, 80)
      : undefined
    return { needsWebSearch, reason }
  } catch {
    return null
  }
}
