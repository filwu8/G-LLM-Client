/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { sanitizeAssistantSystemPrompt } from './assistantPromptPolicy.ts'
import { MAX_DELEGATE_ASSISTANTS } from './assistantDelegation.ts'
import type { Assistant, AssistantColor, AssistantIcon, SkillConfig } from './types.ts'

export const CREATABLE_ASSISTANT_COLORS: AssistantColor[] = ['ink', 'green', 'amber', 'blue', 'rose', 'teal', 'violet', 'slate']
export const CREATABLE_ASSISTANT_ICONS: AssistantIcon[] = [
  'sparkles', 'file', 'scale', 'code', 'chart', 'graduation', 'brain', 'briefcase', 'pen'
]

export interface CreateAssistantSpec {
  name: string
  title: string
  tone: string
  color: AssistantColor
  icon: AssistantIcon
  systemPrompt: string
  starterPrompts: string[]
  skillIds: string[]
  delegateAssistantIds: string[]
}

function stringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  return value.map(String).map((item) => item.trim().slice(0, maxLength)).filter(Boolean).slice(0, maxItems)
}

export function validateCreateAssistantArgs(
  args: Record<string, unknown>,
  existingAssistants: Assistant[],
  availableAssistants: Assistant[],
  skills: SkillConfig[] = []
): CreateAssistantSpec {
  const name = String(args.name ?? '').trim()
  if (!name || name.length > 60) throw new Error('Provide an assistant name (1-60 characters)')
  const lowered = name.toLocaleLowerCase()
  if (existingAssistants.some((assistant) => assistant.name.trim().toLocaleLowerCase() === lowered)) {
    throw new Error('An assistant with this name already exists')
  }
  const rawPrompt = String(args.systemPrompt ?? '').trim()
  if (!rawPrompt || rawPrompt.length > 10000) throw new Error('Provide complete assistant instructions (1-10000 characters)')
  const title = String(args.title ?? '').trim().slice(0, 100) || '专业助手'
  const tone = String(args.tone ?? '').trim().slice(0, 60) || '专业审慎'
  const color = CREATABLE_ASSISTANT_COLORS.includes(args.color as AssistantColor)
    ? args.color as AssistantColor
    : 'ink'
  const icon = CREATABLE_ASSISTANT_ICONS.includes(args.icon as AssistantIcon)
    ? args.icon as AssistantIcon
    : 'sparkles'
  const activeSkillIds = new Set(skills.filter((skill) => skill.status === 'active').map((skill) => skill.id))
  const activeAssistantIds = new Set(
    availableAssistants.filter((assistant) => (assistant.status ?? 'active') === 'active').map((assistant) => assistant.id)
  )
  return {
    name,
    title,
    tone,
    color,
    icon,
    systemPrompt: sanitizeAssistantSystemPrompt(rawPrompt),
    starterPrompts: stringArray(args.starterPrompts, 6, 200),
    skillIds: Array.from(new Set(stringArray(args.skillIds, 50, 128))).filter((id) => activeSkillIds.has(id)),
    delegateAssistantIds: Array.from(new Set(stringArray(args.delegateAssistantIds, MAX_DELEGATE_ASSISTANTS, 128)))
      .filter((id) => activeAssistantIds.has(id))
  }
}

export function formatCreateAssistantPreview(
  spec: CreateAssistantSpec,
  orchestratorName: string,
  english: boolean
): string {
  const skills = spec.skillIds.length > 0 ? spec.skillIds.join(', ') : (english ? '(none)' : '（无）')
  const delegates = spec.delegateAssistantIds.length > 0
    ? spec.delegateAssistantIds.join(', ')
    : (english ? '(none)' : '（无）')
  return english
    ? [
        `Orchestrator: ${orchestratorName}`,
        `New assistant: ${spec.name} — ${spec.title}`,
        `Tone: ${spec.tone}`,
        `Instructions:\n${spec.systemPrompt}`,
        `Bound skills: ${skills}`,
        `Authorized delegates: ${delegates}`,
        'Saved immediately; after approval the orchestrator can delegate to this assistant.'
      ].join('\n')
    : [
        `调度助手：${orchestratorName}`,
        `新建助手：${spec.name} — ${spec.title}`,
        `风格：${spec.tone}`,
        `职责规则：\n${spec.systemPrompt}`,
        `绑定技能：${skills}`,
        `可调用协作助手：${delegates}`,
        '批准后保存并自动授权给调度助手，后续请求可通过 delegate_assistant 调用。'
      ].join('\n')
}
