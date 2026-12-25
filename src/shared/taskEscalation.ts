/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * Progressive Task Escalation: a conversation starts as plain chat and only
 * allocates execution resources when the user's request actually needs them.
 *
 * The four intents mirror the product model, with one deliberate simplification:
 * `quick_action` runs inside Chat Runtime (no workspace) because the current
 * client has exactly two execution engines — chat streaming and the workspace
 * agent. A `task` (multi-step research, comparisons, sustained work) shares the
 * workspace agent with a lazily allocated workspace, so its files, checkpoints
 * and intermediate results have somewhere durable to live.
 */
export type TaskIntent = 'chat' | 'quick_action' | 'task' | 'workspace_task'

export interface TaskIntentInput {
  text: string
  /** An explicitly bound workspace (assistant default, project folder, prior task). */
  hasWorkspace?: boolean
  /** Files or folders were attached to this message. */
  hasAttachments?: boolean
  /** Earlier turns in this conversation produced files or ran workspace tools. */
  hasWorkspaceEffects?: boolean
  /** Goal mode was explicitly armed by the user. */
  goalModeArmed?: boolean
  /** The user already declined an escalation prompt in this conversation. */
  escalationDismissed?: boolean
}

export interface TaskIntentDecision {
  intent: TaskIntent
  /** Allocate a workspace before running this turn. */
  allocateWorkspace: boolean
  /** Show a lightweight "create a workspace?" choice instead of running now. */
  askToEscalate?: boolean
  /** Short label for the task bar when this turn escalates. */
  title: string
}

const advice = /怎么|如何|为什么|什么是|有哪些|有什么|我想了解|介绍|解释|教程|聊聊|讨论|\b(?:how (?:do|can|to)|what (?:is|are)|explain|tutorial|tell me about|discuss)\b/i
const directTask = /帮我|替我|为我|我要|我需要|我想要|^(?:把|将|请)|做一份|出一份|\b(?:please (?:create|generate|write|build|make)|can you (?:please )?(?:create|generate|write|build|make))\b/i
const fileSubject = /文件|目录|文件夹|工作区|项目|代码|仓库|文档|报告|表格|表单|简历|申报|幻灯片|演示文稿|网页|网站|(?:^|\W)(?:files?|folders?|directories|workspace|code|repository|document|report|spreadsheet|presentation|website|pdf|docx?|xlsx?|pptx?|html)(?:\W|$)|\.(?:pdf|docx?|xlsx?|pptx?|csv|md|txt|json|html?|css|[jt]sx?|py|sh|ps1)\b/i
const fileAction = /生成|创建|新建|制作|做|编写|写|起草|导出|保存|读取|查看|查找|搜索|分析|总结|处理|压缩|转换|修改|修复|替换|整理|开发|构建|打包|部署|重构|运行|测试|create|generate|make|draft|write|export|save|read|inspect|find|search|analy[sz]e|summari[sz]e|process|compress|convert|edit|modify|fix|replace|organi[sz]e|develop|build|package|deploy|refactor|test/i
const complexBuild = /重构|修复所有|全部修复|全量|批量|从零(?:开发|构建|搭建)|搭建|部署|跑通|运行测试|实现整套|完整(?:项目|系统|方案)|\b(?:refactor (?:the |this )?(?:whole|entire|project)|fix all|build (?:a |the )?(?:full|entire|complete)|set up .* project|run (?:the )?tests?)\b/i
const deepResearch = /深入(?:研究|分析|调研|了解)|系统(?:性)?(?:研究|分析|梳理|比较|调研)|全面(?:评估|调研|梳理|分析)|对比分析|比较.{0,24}(?:架构|模式|方案|设计|商业模式)|多轮|分步骤|逐步(?:研究|分析|执行)|调研报告|研究并(?:整理|生成|输出|撰写)|(?:整理|生成|输出|撰写).{0,12}(?:研究报告|对比报告|分析报告)|\b(?:in[- ]depth (?:research|analysis|study)|deep(?:ly)? (?:research|analyze|dive)|systematic(?:ally)? (?:review|compare|analyze)|compare .{0,40}(?:architectures?|business models?|designs?)|research and (?:write|produce|compile))\b/i
const quickAction = /^(?:帮我|请|)?(?:写|生成|翻译|格式化|总结|解释|润色|改写)(?:一下|一句|一段|这段话|这段|这个|这行)?[^\n]{0,40}$/i

export function taskTitle(text: string, maxLength = 36): string {
  const clean = text.trim().replace(/\s+/g, ' ').replace(/^(?:帮我|请帮我|请|替我|为我)\s*/, '')
  return clean.length > maxLength ? `${clean.slice(0, maxLength)}…` : clean || '新任务'
}

/** Classify one user turn without side effects or model calls. */
export function classifyTaskIntent(input: TaskIntentInput): TaskIntentDecision {
  const text = input.text.trim()
  const title = taskTitle(text)

  // An explicitly bound workspace or real files mean the user is already in an
  // execution context. Never downgrade an active task to plain chat.
  if (input.hasWorkspace || input.hasAttachments || input.hasWorkspaceEffects || input.goalModeArmed) {
    return { intent: 'workspace_task', allocateWorkspace: true, title }
  }

  const isAdvice = advice.test(text)
  const isDirect = directTask.test(text)
  const isComplexBuild = complexBuild.test(text)
  const needsFileWorkspace = fileSubject.test(text) && fileAction.test(text)
  const isDeepResearch = deepResearch.test(text)

  if (isComplexBuild) {
    return { intent: 'workspace_task', allocateWorkspace: true, title }
  }

  // "解释一下这段代码为什么报错" or "如何创建 PDF 文件？" is advice, not a
  // request to execute. Advice phrasing without a direct deliverable stays in
  // chat so asking a question never allocates a directory.
  if (isAdvice && !isDirect && !isDeepResearch) {
    return { intent: 'chat', allocateWorkspace: false, title }
  }

  if (needsFileWorkspace) {
    return { intent: 'workspace_task', allocateWorkspace: true, title }
  }

  if (isDeepResearch) {
    // Deep research is a real multi-step task: allocate its workspace directly
    // instead of pausing for a "create a workspace?" prompt. The task bar still
    // lets the user go back to chat at any time.
    return { intent: 'workspace_task', allocateWorkspace: true, title }
  }

  if (quickAction.test(text) && !isDirect) {
    return { intent: 'quick_action', allocateWorkspace: false, title }
  }

  return { intent: 'chat', allocateWorkspace: false, title }
}
