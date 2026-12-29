/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import {
  BarChart3,
  Brain,
  BookOpen,
  Briefcase,
  CircleCheck,
  CircleAlert,
  Code2,
  ClipboardCopy,
  Copy,
  Crown,
  Database,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  FolderOpen,
  GitBranch,
  GraduationCap,
  ImagePlus,
  KeyRound,
  Languages,
  MessageSquarePlus,
  MonitorCog,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plug,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  Search,
  Send,
  Settings,
  Square,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  AtSign,
  Trash2,
  Upload,
  Wrench,
  X,
  type LucideIcon
} from 'lucide-react'
import {
  Fragment,
  type ChangeEvent,
  type ClipboardEvent as ReactClipboardEvent,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import logo from './assets/gllm-logo.png'
import { ChatErrorRetry } from './ChatErrorRetry'
import { ShimmeringText } from './ShimmeringText'
import { GllmAccountPanel, isManagedGllmProvider } from './GllmAccountPanel'
import { FirstRunSignInDialog, GoldThemeOfferDialog } from './FirstRunDialogs'
import { getChatErrorPresentation } from './chatErrors'
import { findMainConversationTarget } from '@shared/conversationHandoff'
import { formatMcpCommandLine, isHttpUrl } from '@shared/mcpCommandLine'
import { shouldOfferGoldThemeAfterLogin } from '@shared/themeEntitlement'
import { groupDelegatedConversations, isDelegatedConversation } from '@shared/sidebarDelegation'
import type { ComposerSessionTarget, MainConversationOpenRequest } from '@shared/types'
import { coalesceChatChunks, mergeConversationChange } from './chatPerformance'
import {
  acknowledgeConversationRun,
  attachDraftWorkspace,
  conversationWorkspace,
  collapsePristineConversationDrafts,
  finishConversationRun,
  isPristineConversationDraft,
  isConversationRunning,
  removeConversationRun,
  resolveActiveConversation,
  startConversationRun,
  stopConversationWebSearch,
  stopPendingWebSearch,
  syncConversationUpdateIntoStreamingDrafts,
  withApprovalMode,
  type ConversationRunStates
} from './conversationRuntime'
import { replaceUserMessageBranch } from './conversationEditing'
import {
  getMessageSelectionSnapshot,
  writePlainTextToClipboard,
  writeRichTextToClipboard,
  type MessageSelectionSnapshot
} from './clipboard'
import {
  flushComposerDraftPersist,
  getComposerDraftStorageKey,
  getComposerSessionKey,
  MAIN_COMPOSER_DRAFT_KEY,
  persistComposerDraft,
  readComposerDraft,
  resizeComposerTextarea,
  scheduleComposerDraftPersist
} from './composerInput'
import { getMessageSendShortcutLabel, shouldSendMessageFromKeyboard } from './keyboard'
import { applyRendererLanguage, rendererI18n } from './i18n'
import { primeOverlayPipeline } from './overlayPrewarm'
import { ImagePreviewDialog, type ImagePreviewSource } from './ImagePreviewDialog'
import { MarkdownMessage } from './MarkdownMessage'
import { ResponseDuration } from './ResponseDuration'
import { GoalSetupDialog, GoalTaskPanel, type GoalSetupValue } from './GoalMode'
import { GoalChoiceCards } from './GoalChoiceCards'
import { AgentActivityPanel, type OutlineEntry } from './AgentActivityPanel'
import { shouldCollapseActivityPanelForQuestion } from './agentPanelVisibility'
import { UsageAnalyticsPanel } from './UsageAnalytics'
import { PreferenceSignalsPanel } from './PreferenceSignalsPanel'
import { LocalEnginePanel } from './LocalEnginePanel'
import type { LocalEngineSnapshot } from '../../shared/localEngine'
import { filterDelegationCandidates, groupDelegationCandidates, HARD_MAX_PARALLEL_DELEGATIONS, normalizeDelegationCallBudget, normalizeDelegationDepth, normalizeParallelDelegationLimit, selectVisibleDelegates } from '../../shared/assistantDelegation.ts'
import { calculateLocalUsageStats } from './localUsageStats'
import { LocalTaskPanel } from './LocalTaskPanel'
import {
  findLocalizedAssistantPreset,
  localizeAssistant,
  localizeAssistantPresetCategory,
  searchLocalizedAssistantPresets
} from './localizedContent'
import { ModelResponseWait, WorkspaceActivityLog, WorkspaceApprovalDialog, WorkspaceOperationApprovalDialog, WorkspaceResumeNotice } from './WorkspaceBar'
import { WorkspaceInteractionDialog } from './WorkspaceInteractionDialog'
import { DesktopAccessSetupDialog, prefetchWorkspaceAgentSettings, prefetchWorkspaceExecutionCheck, type WorkspaceAgentSettings } from './WorkspaceAgentSettings'
import { goalTaskForWorkspaceRetry, hasUnfinishedWorkspaceTask, relocateWorkspaceLocation, shouldRegenerateWithWorkspace, usesWorkspaceAgent } from '@shared/workspaceRouting'
import { activateConversationTask, conversationTasks, decideEscalation, deactivateConversationTask, escalateConversationTask } from '@shared/conversationTasks'
import { AgentTaskBar } from './AgentTaskBar'
import { AgentBrowserPagesBar } from './AgentBrowserPagesBar'
import { enqueueMessage, moveQueuedMessage, removeQueuedMessage, updateQueuedMessage, type MessageQueues } from '@shared/messageQueue'
import { createQueuedMessagePump } from './queuedMessageDelivery'
import { QueuedMessagesPanel } from './QueuedMessagesPanel'
import { mergeLinkedFolders, rememberCapabilities, resolveWorkspaceFolder, unlinkFolder, withAssistantWorkspaceDefaults, withNewWorkspaceCapabilities, workspaceGrantSubject } from '@shared/workspaceDefaults'
import { WorkspaceFilesPanel } from './WorkspaceFilesPanel'
import { classifyDroppedFiles, droppedFileInputs, droppedFilesFromTransfer, transferHasFiles } from './droppedFiles'
import { getModelDisplayLabel, getModelOptions, ModelAccessTierBadge, ModelPickerMenu } from './ModelPicker'
import { WebSearchModePicker } from './WebSearchModePicker'
import { AgentPermissionPicker } from './AgentPermissionPicker'
import { AGENT_PERMISSION_MODES } from '@shared/types'
import { DEFAULT_APPROVAL_MODE } from '@shared/autonomyPolicy'
import { WebSearchActivityCard } from './WebSearchActivityCard'
import { applyDocumentTheme } from './theme'
import { cachedDateTimeFormat, formatMessageTimestamp, getTimeZoneOptionLabel, resolveTimeZone, TIME_ZONE_OPTIONS } from './timeZone'
import { sortAssistantsForSidebar, sortConversationsForSidebar } from '@shared/sidebarOrdering'
import {
  ASSISTANT_PRESET_CATEGORIES,
  type AssistantPreset
} from '@shared/assistantPresets'
import { DEFAULT_ASSISTANTS, getAssistantById } from '@shared/assistants'
import { resolveAssistantSkills, resolveAssistantTools } from '@shared/assistantCapabilities'
import { addSkillEvalCase, evaluateSkillRegression, evolveSkill, rollbackSkill } from '@shared/skillLifecycle'
import { parseSkillMarkdown } from '@shared/skillMarkdown'
import { getSkillInstallIntent } from '@shared/skillInstallation'
import { prepareSkillInstallationConversation, saveSkillInstallationFailure } from './conversationSkillInstallation'
import { decideConversationWebSearch } from '@shared/webSearchMode'
import { paginateAgentRuns } from '@shared/agentRunPagination'
import {
  DEFAULT_PROVIDER,
  DEFAULT_PROVIDER_ID,
  PROVIDER_TEMPLATES,
  createProviderFromTemplate,
  getProviderById,
  isLocalNetworkApiBaseUrl,
  isProviderApiKeyMissing,
  resolveProviderModelId
} from '@shared/providers'
import {
  getModelCapabilities,
  inferModelCapabilities,
  inferModelType,
  normalizeModelCapabilities
} from '@shared/modelCapabilities'
import type {
  ApiProvider,
  AppSettings,
  AppStateSnapshot,
  AppUpdateInfo,
  Assistant,
  AssistantIcon,
  AssistantMemory,
  AttachmentKind,
  AssistantSuggestion,
  ChatChunk,
  ChatMessage,
  ClipboardAttachmentInput,
  Conversation,
  GoalDraft,
  GoalAssessResult,
  GoalChoice,
  GoalTask,
  ConversationSearchResponse,
  ConversationSearchResult,
  DataLocationInfo,
  KnowledgeReference,
  KnowledgeNote,
  LegalDocument,
  LocalTaskPlan,
  LocalTaskProgress,
  LocalTaskResult,
  McpDiscoveredTool,
  McpTransportType,
  MessageRetryAttempt,
  PreparedAttachment,
  Project,
  ProviderCheckResult,
  ProviderTemplateId,
  ReasoningEffort,
  SkillConfig,
  ToolConfig,
  ToolConfigType,
  ThemeEntitlementResult,
  WebSearchActivity,
  WebSearchMode,
  WorkspaceAgentRequest,
  ConversationWorkspace,
  AgentPermissionMode,
  WorkspaceApprovalPrompt,
  WorkspaceInteractionRequest,
  WorkspaceInteractionResponse,
  WorkspaceToolActivity,
  AgentExecutionPlan
} from '@shared/types'
import { WORKSPACE_ACTIVITY_HISTORY, WORKSPACE_ALREADY_RUNNING } from '@shared/goalMode'
import { canEditTranscriptMessage, canResendEditedMessage, interactionAnswerMessage, isInteractionAnswerMessageId, messagesForRegeneration } from '@shared/interactionTranscript'
import { estimateTokenCount } from '@shared/tokenEstimate'
import { extractChoicesFromReply } from '@shared/choiceExtraction'
import { resolveGoalContextMode, selectGoalContextMessages } from '@shared/goalContext'

const iconMap: Record<AssistantIcon, LucideIcon> = {
  sparkles: Sparkles,
  file: FileText,
  scale: Scale,
  code: Code2,
  chart: BarChart3,
  graduation: GraduationCap,
  brain: Brain,
  briefcase: Briefcase,
  pen: Pencil
}

const bottomFollowThreshold = 96
const maxPastedAttachmentBytes = 12 * 1024 * 1024
const quoteReferencePrefix = 'quote_'
const defaultSpaceId = 'project_default'

type SessionStateUpdate<T> = T | ((current: T) => T)

function resolveSessionStateUpdate<T>(update: SessionStateUpdate<T>, current: T): T {
  return typeof update === 'function' ? (update as (value: T) => T)(current) : update
}

interface TokenUsage {
  total: number
  input: number
  output: number
}

interface ApiTokenUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
}

interface SelectionContextMenu {
  x: number
  y: number
  text: string
  html: string
}

interface ImageAttachmentContextMenu {
  x: number
  y: number
  attachment: PreparedAttachment
}

interface RenderedImageContextMenu {
  x: number
  y: number
  source: string
  suggestedName?: string
}

interface AssistantContextMenu {
  x: number
  y: number
  assistantId: string
}

interface ConversationContextMenu {
  x: number
  y: number
  conversationId: string
}

type SettingsTab = 'providers' | 'extensions' | 'personalization' | 'memory' | 'analytics' | 'agentRuns' | 'storage' | 'about'

interface SpaceFormPayload {
  name: string
  description: string
  logoDataUrl?: string
  // Space folders are managed under the data directory, never set by the form.
}

interface WorkspaceArtifactContextMenu {
  x: number
  y: number
  rootPath: string
  relativePath: string
}

const settingsTabs: SettingsTab[] = ['providers', 'extensions', 'personalization', 'memory', 'analytics', 'agentRuns', 'storage', 'about']

function ModalBackdrop({
  className = 'assistant-modal-backdrop',
  closeOnBackdropClick = true,
  children,
  onClose
}: {
  className?: string
  closeOnBackdropClick?: boolean
  children: ReactNode
  onClose: () => void
}) {
  const backdropMouseDownRef = useRef(false)

  function handleMouseDown(event: ReactMouseEvent<HTMLDivElement>) {
    backdropMouseDownRef.current = closeOnBackdropClick && event.target === event.currentTarget
  }

  function handleClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (backdropMouseDownRef.current && event.target === event.currentTarget) {
      onClose()
    }
    backdropMouseDownRef.current = false
  }

  return (
    <div className={className} onClick={handleClick} onMouseDown={handleMouseDown}>
      {children}
    </div>
  )
}

function stopModalClick(event: ReactMouseEvent) {
  event.stopPropagation()
}

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`
}

function sanitizeLocalToken(value: unknown): number | null {
  const token = Number(value)
  return Number.isFinite(token) && token >= 0 ? Math.round(token) : null
}

function formatTokenUnit(value: number): string {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1))}M`
  if (value >= 1_000) return `${Number((value / 1_000).toFixed(value >= 10_000 ? 0 : 1))}K`
  return `${value}`
}

function getSpaceName(project: Project | null): string {
  if (!project) return rendererI18n.t('app.defaultSpaceName')
  if (project.id === defaultSpaceId) {
    return rendererI18n.t('app.defaultSpaceName')
  }
  return project.name || rendererI18n.t('app.unnamedSpace')
}

function getSpaceDescription(project: Project | null): string {
  if (!project) return rendererI18n.t('app.defaultSpace')
  if (project.id === defaultSpaceId) {
    return !project.description || project.description === '默认空间' || project.description === '默认空间，用于保存你的通用助手、历史会话和全局资料'
      ? rendererI18n.t('app.defaultSpaceDescription')
      : project.description
  }
  return project.description || rendererI18n.t('app.independentSpace')
}

function SpaceLogo({ className = '', project }: { className?: string; project: Project | null }) {
  const classes = ['space-logo', className, project?.logoDataUrl ? 'custom' : ''].filter(Boolean).join(' ')

  if (!project || project.id === defaultSpaceId) {
    return <img className={classes} src={logo} alt="" />
  }

  if (project.logoDataUrl) {
    return <img className={classes} src={project.logoDataUrl} alt="" />
  }

  return (
    <span className={classes} aria-hidden="true">
      {getSpaceName(project).slice(0, 1).toLocaleUpperCase()}
    </span>
  )
}

function formatAttachmentSize(size: number): string {
  if (size >= 1024 * 1024) return `${Number((size / 1024 / 1024).toFixed(1))} MB`
  if (size >= 1024) return `${Number((size / 1024).toFixed(1))} KB`
  return `${size} B`
}

function getFileExtensionFromMime(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg'
  if (mimeType === 'image/webp') return 'webp'
  if (mimeType === 'image/gif') return 'gif'
  if (mimeType === 'application/pdf') return 'pdf'
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx'
  if (mimeType.startsWith('text/')) return 'txt'
  return 'bin'
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error(rendererI18n.t('notices.clipboardReadFailed')))
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.readAsDataURL(file)
  })
}

function cropImageToSquareDataUrl(source: string, zoom = 1): Promise<string> {
  const size = 256
  const normalizedZoom = Math.min(2.5, Math.max(1, zoom))

  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onerror = () => reject(new Error(rendererI18n.t('assistantSettings.errors.imageRead')))
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error(rendererI18n.t('assistantSettings.errors.cropUnavailable')))
        return
      }

      const coverScale = Math.max(size / image.naturalWidth, size / image.naturalHeight) * normalizedZoom
      const width = image.naturalWidth * coverScale
      const height = image.naturalHeight * coverScale
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.clearRect(0, 0, size, size)
      context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height)
      resolve(canvas.toDataURL('image/webp', 0.92))
    }
    image.src = source
  })
}

function getClipboardFiles(data: DataTransfer): File[] {
  const files = Array.from(data.files ?? [])
  if (files.length > 0) return files

  return Array.from(data.items ?? [])
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((file): file is File => Boolean(file))
}

function estimateMessageTokenUsage(message: ChatMessage): TokenUsage {
  const storedInput = sanitizeLocalToken(message.inputTokens)
  const storedOutput = sanitizeLocalToken(message.outputTokens)
  const storedTotal = sanitizeLocalToken(message.tokenCount)
  if (storedInput !== null && storedOutput !== null && storedTotal !== null) {
    return { total: storedTotal, input: storedInput, output: storedOutput }
  }

  const contentTokens = estimateTokenCount(message.content)
  const reasoningTokens = estimateTokenCount(message.reasoningContent ?? '')
  const translationTokens = estimateTokenCount(message.translation ?? '')
  const knowledgeTokens = message.role === 'assistant' ? 0 : estimateTokenCount(getKnowledgeReferenceText(message.knowledgeRefs ?? []))
  const fallbackInput = message.role === 'assistant' ? 0 : contentTokens + knowledgeTokens
  const fallbackOutput = message.role === 'assistant' ? contentTokens + reasoningTokens + translationTokens : translationTokens
  const input = storedInput ?? fallbackInput
  const output = storedOutput ?? fallbackOutput
  const total = storedTotal ?? input + output

  return { total, input, output }
}

function getConversationTokenUsage(conversation: Conversation | null): TokenUsage {
  if (!conversation) return { total: 0, input: 0, output: 0 }

  const storedInput = sanitizeLocalToken(conversation.totalInputTokens)
  const storedOutput = sanitizeLocalToken(conversation.totalOutputTokens)
  const storedTotal = sanitizeLocalToken(conversation.totalTokens)
  if (storedInput !== null && storedOutput !== null && storedTotal !== null) {
    return { total: storedTotal, input: storedInput, output: storedOutput }
  }

  return conversation.messages.reduce<TokenUsage>(
    (sum, message) => {
      const usage = estimateMessageTokenUsage(message)
      return {
        total: sum.total + usage.total,
        input: sum.input + usage.input,
        output: sum.output + usage.output
      }
    },
    { total: 0, input: 0, output: 0 }
  )
}

function withTokenCount(message: ChatMessage): ChatMessage {
  const contentTokens = estimateTokenCount(message.content)
  const reasoningTokens = estimateTokenCount(message.reasoningContent ?? '')
  const translationTokens = estimateTokenCount(message.translation ?? '')
  const inputTokens = message.role === 'assistant' ? 0 : contentTokens
  const outputTokens = message.role === 'assistant' ? contentTokens + reasoningTokens + translationTokens : translationTokens

  return {
    ...message,
    tokenCount: inputTokens + outputTokens,
    inputTokens,
    outputTokens
  }
}

function withApiTokenUsage(message: ChatMessage, usage: ApiTokenUsage): ChatMessage {
  return {
    ...message,
    tokenCount: usage.totalTokens,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens
  }
}

function withWebSearchActivity(message: ChatMessage, webSearch: WebSearchActivity): ChatMessage {
  return {
    ...message,
    webSearch
  }
}

function withConversationTokens(conversation: Conversation): Conversation {
  const messages = conversation.messages.map((message) => {
    const usage = estimateMessageTokenUsage(message)
    return {
      ...message,
      tokenCount: usage.total,
      inputTokens: usage.input,
      outputTokens: usage.output
    }
  })
  const usage = messages.reduce<TokenUsage>(
    (sum, message) => ({
      total: sum.total + (message.tokenCount ?? 0),
      input: sum.input + (message.inputTokens ?? 0),
      output: sum.output + (message.outputTokens ?? 0)
    }),
    { total: 0, input: 0, output: 0 }
  )

  return {
    ...conversation,
    messages,
    totalTokens: usage.total,
    totalInputTokens: usage.input,
    totalOutputTokens: usage.output
  }
}

function createConversation(assistant: Assistant, provider: ApiProvider, projectId?: string): Conversation {
  const now = Date.now()
  return {
    id: createId('conv'),
    projectId,
    assistantId: assistant.id,
    title: assistant.name,
    messages: [],
    modelProviderId: provider.id,
    modelId: provider.defaultModel,
    reasoningEffort: 'default',
    webSearchMode: 'off',
    totalTokens: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    createdAt: now,
    updatedAt: now
  }
}

function getWebSearchRequestSettings(
  mode: WebSearchMode,
  conversation: Conversation
): Pick<WorkspaceAgentRequest, 'webSearchMode' | 'webSearchEnabled' | 'webSearchScope' | 'webSearchDomains'> {
  const effectiveMode = conversation.goalTask?.webSearchMode ?? mode
  return {
    webSearchMode: effectiveMode,
    webSearchEnabled: decideConversationWebSearch(effectiveMode, conversation.messages).enabled,
    webSearchScope: conversation.goalTask?.webSearchScope,
    webSearchDomains: conversation.goalTask?.webSearchDomains
  }
}

function formatSidebarConversationTime(timestamp: number, locale: string): string {
  const date = new Date(timestamp)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  if (sameDay) {
    return cachedDateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date)
  }
  if (date.getFullYear() === now.getFullYear()) {
    return cachedDateTimeFormat(locale, { month: '2-digit', day: '2-digit' }).format(date)
  }
  return cachedDateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function getKnowledgeReferenceText(knowledgeRefs: KnowledgeReference[] = []): string {
  return knowledgeRefs.map((reference) => `${reference.title}\n${reference.content}`).join('\n\n')
}

function isQuoteReference(reference: KnowledgeReference): boolean {
  return reference.id.startsWith(quoteReferencePrefix)
}

function getQuoteReferenceTitle(content: string): string {
  const firstLine =
    content
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) ?? rendererI18n.t('notices.quoteContent')
  const collapsed = firstLine.replace(/\s+/g, ' ')
  return rendererI18n.t('notices.quoteTitle', { text: collapsed.length > 22 ? `${collapsed.slice(0, 22)}...` : collapsed })
}

function createMessage(
  role: ChatMessage['role'],
  content: string,
  attachments: PreparedAttachment[] = [],
  knowledgeRefs: KnowledgeReference[] = []
): ChatMessage {
  const knowledgeTokens = role === 'assistant' ? 0 : estimateTokenCount(getKnowledgeReferenceText(knowledgeRefs))
  const inputTokens = role === 'assistant' ? 0 : estimateTokenCount(content) + knowledgeTokens
  const outputTokens = role === 'assistant' ? estimateTokenCount(content) : 0

  return {
    id: createId('msg'),
    role,
    content,
    attachments: attachments.length > 0 ? attachments : undefined,
    knowledgeRefs: knowledgeRefs.length > 0 ? knowledgeRefs : undefined,
    tokenCount: inputTokens + outputTokens,
    inputTokens,
    outputTokens,
    createdAt: Date.now()
  }
}

function formatWorkspaceError(value: string): string {
  const normalized = value
    .replace(/^Error invoking remote method 'workspace-agent:run':\s*Error:\s*/i, '')
    .trim()
  const presentation = getChatErrorPresentation(normalized)
  if (presentation.automaticallyRetryable || /<!doctype\s+html|<html[\s>]/i.test(normalized)) return presentation.userMessage
  return normalized || rendererI18n.t('workspaceErrors.unknown')
}

function applyChatChunkToConversation(
  conversation: Conversation,
  chunk: ChatChunk,
  timing: { startedAt?: number; completedAt?: number } = {}
): Conversation {
  let messages = [...conversation.messages]
  const last = messages[messages.length - 1]

  if (chunk.targetMessageId && chunk.purpose === 'translation') {
    messages = messages.map((message) => {
      if (message.id !== chunk.targetMessageId) return message
      if (chunk.error) return withTokenCount({ ...message, translation: rendererI18n.t('notices.translationFailed', { error: chunk.error }) })
      let nextMessage = chunk.content
        ? withTokenCount({ ...message, translation: `${message.translation ?? ''}${chunk.content}` })
        : message
      if (chunk.usage) nextMessage = withApiTokenUsage(nextMessage, chunk.usage)
      return nextMessage
    })
  } else if (chunk.error) {
    const presentation = getChatErrorPresentation(chunk.error)
    messages.push({
      ...createMessage('assistant', presentation.userMessage),
      error: presentation.technicalDetail,
      retryAt: presentation.automaticallyRetryable ? Date.now() + 60_000 : undefined,
      responseStartedAt: timing.startedAt,
      responseCompletedAt: timing.completedAt
    })
  } else {
    let assistantMessage = last?.role === 'assistant' ? last : null
    if (!assistantMessage && (chunk.content || chunk.reasoningContent || chunk.webSearch)) {
      assistantMessage = {
        ...createMessage('assistant', ''),
        responseStartedAt: timing.startedAt
      }
      messages.push(assistantMessage)
    }

    if (assistantMessage) {
      let nextMessage: ChatMessage = {
        ...assistantMessage,
        responseStartedAt: assistantMessage.responseStartedAt ?? timing.startedAt,
        responseCompletedAt: timing.completedAt ?? assistantMessage.responseCompletedAt
      }
      if (chunk.webSearch) nextMessage = withWebSearchActivity(nextMessage, chunk.webSearch)
      if (chunk.cancelled) {
        nextMessage = { ...nextMessage, webSearch: stopPendingWebSearch(nextMessage.webSearch) }
      }
      if (chunk.content || chunk.reasoningContent) {
        nextMessage = withTokenCount({
          ...nextMessage,
          content: nextMessage.content + chunk.content,
          reasoningContent: `${nextMessage.reasoningContent ?? ''}${chunk.reasoningContent ?? ''}` || undefined
        })
      }
      if (chunk.usage) nextMessage = withApiTokenUsage(nextMessage, chunk.usage)
      if (chunk.contextSavings) nextMessage = { ...nextMessage, contextSavings: chunk.contextSavings }
      messages[messages.length - 1] = nextMessage
    }
  }

  const completed = withConversationTokens({ ...conversation, messages, updatedAt: Date.now() })
  return chunk.done ? withPendingChoice(completed) : completed
}

/**
 * When a finished reply asks the user to pick between options, surface them as
 * tappable cards above the composer. The cards are dropped again as soon as the
 * latest reply is an ordinary answer.
 */
/**
 * Re-derive option cards for recently active conversations, so an existing
 * "方案 A / 方案 B" reply shows its options without needing a new turn.
 */
function withRecentPendingChoices(conversations: Conversation[]): Conversation[] {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000
  let changed = false
  const next = conversations.map((conversation) => {
    if ((conversation.updatedAt ?? 0) < cutoff) return conversation
    const settled = withPendingChoice(conversation)
    if (settled !== conversation) changed = true
    return settled
  })
  return changed ? next : conversations
}

function withPendingChoice(conversation: Conversation): Conversation {
  const last = conversation.messages[conversation.messages.length - 1]
  if (!last || last.role !== 'assistant' || last.error) {
    return conversation.pendingChoice ? { ...conversation, pendingChoice: undefined } : conversation
  }
  const extracted = extractChoicesFromReply(last.content ?? '')
  if (!extracted) {
    return conversation.pendingChoice ? { ...conversation, pendingChoice: undefined } : conversation
  }
  if (
    conversation.pendingChoice?.messageId === last.id &&
    conversation.pendingChoice.prompt === extracted.prompt &&
    conversation.pendingChoice.options.join('\u0000') === extracted.options.join('\u0000')
  ) {
    return conversation
  }
  return {
    ...conversation,
    pendingChoice: {
      prompt: extracted.prompt,
      options: extracted.options,
      messageId: last.id,
      createdAt: Date.now()
    }
  }
}

function AssistantAvatar({ assistant, className = '' }: { assistant: Assistant; className?: string }) {
  const Icon = iconMap[assistant.icon] ?? Sparkles
  const classes = ['assistant-icon', assistant.color, assistant.avatarDataUrl ? 'custom-avatar' : '', className].filter(Boolean).join(' ')

  return (
    <span className={classes}>
      {assistant.avatarDataUrl ? <img src={assistant.avatarDataUrl} alt="" /> : <Icon size={18} />}
    </span>
  )
}

function getComparableSettings(settings: AppSettings) {
  return {
    activeProviderId: settings.activeProviderId,
    language: settings.language,
    timeZone: settings.timeZone,
    theme: settings.theme,
    webSearchMode: settings.webSearchMode,
    agentPermissionMode: settings.agentPermissionMode,
    rememberAgentPermission: settings.rememberAgentPermission,
    quietFullAccess: settings.quietFullAccess,
    rememberWorkspaceCapabilities: settings.rememberWorkspaceCapabilities,
    lastWorkspaceCapabilities: settings.lastWorkspaceCapabilities,
    temperature: Number(settings.temperature),
    enableTemperature: settings.enableTemperature,
    maxTokens: Number(settings.maxTokens),
    enableMaxTokens: settings.enableMaxTokens,
    knowledgeAutoRetrieval: settings.knowledgeAutoRetrieval,
    maxDelegationCallsPerRun: Number(settings.maxDelegationCallsPerRun),
    maxParallelDelegations: Number(settings.maxParallelDelegations),
    maxDelegationDepth: Number(settings.maxDelegationDepth),
    messageSendShortcut: settings.messageSendShortcut,
    floatingMascotSkin: settings.floatingMascotSkin,
    floatingMascotHints: settings.floatingMascotHints,
    floatingMascotVisible: settings.floatingMascotVisible,
    telemetryEnabled: settings.telemetryEnabled,
    setupCompleted: settings.setupCompleted
  }
}

function getComparableProvider(provider: ApiProvider) {
  return {
    id: provider.id,
    templateId: provider.templateId,
    name: provider.name,
    apiBaseUrl: provider.apiBaseUrl,
    chatCompletionsPath: provider.chatCompletionsPath ?? '',
    imageGenerationsPath: provider.imageGenerationsPath ?? '',
    modelsPath: provider.modelsPath ?? '',
    apiKey: provider.apiKey,
    defaultModel: provider.defaultModel,
    requiresApiKey: provider.requiresApiKey,
    models: provider.models.map((model) => ({
      id: model.id,
      name: model.name ?? '',
      ownedBy: model.ownedBy ?? '',
      type: model.type ?? inferModelType(model.id),
      capabilities: normalizeModelCapabilities(model)
    }))
  }
}

function getEffectiveProvider(
  selection: Pick<Assistant | Conversation, 'modelProviderId' | 'modelId'>,
  fallbackProvider: ApiProvider,
  providers: ApiProvider[]
): ApiProvider {
  const provider = selection.modelProviderId ? getProviderById(selection.modelProviderId, providers) : fallbackProvider
  const modelId = selection.modelId?.trim()

  if (!modelId) return provider

  const resolvedModelId = resolveProviderModelId(provider, modelId)

  return {
    ...provider,
    defaultModel: resolvedModelId,
    models: getModelOptions(provider, resolvedModelId)
  }
}

export default function App() {
  const { t, i18n } = useTranslation()
  const skillInstallationRef = useRef<Conversation | null>(null)
  const isMac = window.gllm.platform === 'darwin'
  const isWindows = window.gllm.platform === 'win32'
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [goldThemeEntitled, setGoldThemeEntitled] = useState(false)
  const [goldThemeEntitlementChecked, setGoldThemeEntitlementChecked] = useState(false)
  const [providers, setProviders] = useState<ApiProvider[]>([DEFAULT_PROVIDER])
  const [projects, setProjects] = useState<Project[]>([])
  const [activeProjectId, setActiveProjectId] = useState('')
  const [assistants, setAssistants] = useState<Assistant[]>(DEFAULT_ASSISTANTS)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [notes, setNotes] = useState<KnowledgeNote[]>([])
  const [memories, setMemories] = useState<AssistantMemory[]>([])
  const [tools, setTools] = useState<ToolConfig[]>([])
  const [skills, setSkills] = useState<SkillConfig[]>([])
  const [appVersion, setAppVersion] = useState('1.0.0')
  const [appBuildCode, setAppBuildCode] = useState('')
  const [dataLocation, setDataLocation] = useState<DataLocationInfo | null>(null)
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const autoResumeQueueRef = useRef<string[]>([])
  const [autoResumeTick, setAutoResumeTick] = useState(0)
  const [activeAssistantId, setActiveAssistantId] = useState(DEFAULT_ASSISTANTS[0].id)
  const [composerDrafts, setComposerDrafts] = useState<Record<string, string>>({})
  const [composerAttachments, setComposerAttachments] = useState<Record<string, PreparedAttachment[]>>({})
  const [composerQuoteRefs, setComposerQuoteRefs] = useState<Record<string, KnowledgeReference[]>>({})
  const [composerKnowledgeRefs, setComposerKnowledgeRefs] = useState<Record<string, KnowledgeReference[]>>({})
  const [conversationRunStates, setConversationRunStates] = useState<ConversationRunStates>({})
  const [isPickingAttachment, setIsPickingAttachment] = useState(false)
  const [localTaskPlan, setLocalTaskPlan] = useState<LocalTaskPlan | null>(null)
  const [localTaskProgress, setLocalTaskProgress] = useState<LocalTaskProgress | null>(null)
  const [localTaskResult, setLocalTaskResult] = useState<LocalTaskResult | null>(null)
  const [localTaskRunning, setLocalTaskRunning] = useState(false)
  const [draftWorkspace, setDraftWorkspace] = useState<ConversationWorkspace | undefined>()
  const preparingWorkspaceRef = useRef(false)
  const [pendingWorkspaceRoot, setPendingWorkspaceRoot] = useState<string | null>(null)
  const [desktopSetupOpen, setDesktopSetupOpen] = useState(false)
  const [workspaceApprovalPrompts, setWorkspaceApprovalPrompts] = useState<WorkspaceApprovalPrompt[]>([])
  const [agentPermissionMode, setAgentPermissionMode] = useState<AgentPermissionMode>('ask')
  const [fullAccessAcknowledged, setFullAccessAcknowledged] = useState(false)
  const [workspaceInteractions, setWorkspaceInteractions] = useState<WorkspaceInteractionRequest[]>([])
  const [workspaceActivitiesByConversation, setWorkspaceActivitiesByConversation] = useState<Record<string, WorkspaceToolActivity[]>>({})
  const [workspaceChangedFilesByConversation, setWorkspaceChangedFilesByConversation] = useState<Record<string, string[]>>({})
  // The checklist arrives during the run, not with the saved message. Keeping
  // it per conversation lets the bubble show progress while the task works
  // instead of only after it ends.
  const [workspacePlanByConversation, setWorkspacePlanByConversation] = useState<Record<string, AgentExecutionPlan>>({})
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('providers')
  const [assistantCenterOpen, setAssistantCenterOpen] = useState(false)
  const [assistantSettingsOpen, setAssistantSettingsOpen] = useState(false)
  const [conversationModelOpen, setConversationModelOpen] = useState(false)
  const [knowledgeOpen, setKnowledgeOpen] = useState(false)
  const [filesOpen, setFilesOpen] = useState(true)
  const [goalSetupOpen, setGoalSetupOpen] = useState(false)
  const [goalModeArmed, setGoalModeArmed] = useState(false)
  const [goalAssessing, setGoalAssessing] = useState(false)
  const goalAssessingRef = useRef(false)
  const goalFlowTokenRef = useRef(0)
  const [outlineActiveId, setOutlineActiveId] = useState<string | null>(null)
  // The activity panel starts collapsed: a quiet reading layout by default,
  // expanded on demand or when the agent genuinely needs the user.
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [spaceCenterOpen, setSpaceCenterOpen] = useState(false)
  const [agreementOpen, setAgreementOpen] = useState(false)
  const [firstRunSignInOpen, setFirstRunSignInOpen] = useState(false)
  const [goldThemeOfferOpen, setGoldThemeOfferOpen] = useState(false)
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [historyCollapsed, setHistoryCollapsed] = useState(false)
  const [assistantSearchQuery, setAssistantSearchQuery] = useState('')
  const [conversationSearchOpen, setConversationSearchOpen] = useState(false)
  const [conversationSearchQuery, setConversationSearchQuery] = useState('')
  const [conversationSearchResponse, setConversationSearchResponse] = useState<ConversationSearchResponse | null>(null)
  const [conversationSearchLoading, setConversationSearchLoading] = useState(false)
  const [conversationSearchError, setConversationSearchError] = useState('')
  const [toolNotice, setToolNotice] = useState<{
    message: string
    emphasis: boolean
    requiresConfirmation: boolean
    conversationId?: string
    settingsTab?: SettingsTab
  } | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const dragDepthRef = useRef(0)
  const [selectionMenu, setSelectionMenu] = useState<SelectionContextMenu | null>(null)
  const [imageAttachmentMenu, setImageAttachmentMenu] = useState<ImageAttachmentContextMenu | null>(null)
  const [renderedImageMenu, setRenderedImageMenu] = useState<RenderedImageContextMenu | null>(null)
  const [imagePreview, setImagePreview] = useState<ImagePreviewSource | null>(null)
  const [workspaceArtifactMenu, setWorkspaceArtifactMenu] = useState<WorkspaceArtifactContextMenu | null>(null)
  const [assistantContextMenu, setAssistantContextMenu] = useState<AssistantContextMenu | null>(null)
  const [conversationContextMenu, setConversationContextMenu] = useState<ConversationContextMenu | null>(null)
  const [hiddenAssistantsOpen, setHiddenAssistantsOpen] = useState(false)
  const [translatingMessageIds, setTranslatingMessageIds] = useState<string[]>([])
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editingMessageContent, setEditingMessageContent] = useState('')
  const [autoFollowMessages, setAutoFollowMessages] = useState(true)
  const [isNearMessageBottom, setIsNearMessageBottom] = useState(true)
  const listRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLFormElement>(null)
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null)
  const autoFollowMessagesRef = useRef(true)
  const toolNoticeTimerRef = useRef<number | null>(null)
  const streamingConversationDraftsRef = useRef<Record<string, Conversation>>({})
  const conversationRunStatesRef = useRef<ConversationRunStates>({})
  type QueuedDraft = { attachments: PreparedAttachment[]; quoteRefs: KnowledgeReference[]; knowledgeRefs: KnowledgeReference[] }
  const queuedMessagesRef = useRef<MessageQueues<QueuedDraft>>({})
  const [queuedDrafts, setQueuedDrafts] = useState<MessageQueues<QueuedDraft>>({})
  function updateQueuedMessages(next: MessageQueues<QueuedDraft>) {
    queuedMessagesRef.current = next
    setQueuedDrafts(next)
  }
  const queuedPumpRef = useRef<((key?: string) => Promise<void>) | null>(null)
  const sendMessageRef = useRef<((content?: string, queued?: QueuedDraft, baseOverride?: Conversation) => Promise<void>) | null>(null)
  const activeConversationRef = useRef<Conversation | undefined>(undefined)
  const queuedKeyFor = (conversationId?: string) => conversationId ?? newConversationDraftRef.current?.id ?? 'draft'
  const activeConversationIdRef = useRef<string | null>(null)
  const activeProjectIdRef = useRef('')
  const workspaceActivitiesRef = useRef<Record<string, WorkspaceToolActivity[]>>({})
  const workspaceChangedFilesRef = useRef<Record<string, string[]>>({})
  const conversationSearchRequestRef = useRef(0)
  const pendingChatChunksRef = useRef<ChatChunk[]>([])
  const chatChunkFlushTimerRef = useRef<number | null>(null)
  const newConversationDraftRef = useRef<Conversation | null>(null)
  const appStateLoadedRef = useRef(false)
  const pendingMainConversationOpenRequestRef = useRef<MainConversationOpenRequest | null>(null)

  const composerSessionKey = getComposerSessionKey(activeConversationId, activeProjectId, activeAssistantId)
  const composerSessionKeyRef = useRef(composerSessionKey)
  composerSessionKeyRef.current = composerSessionKey
  const draft = composerDrafts[composerSessionKey] ?? readComposerDraft(getComposerDraftStorageKey(composerSessionKey))
  const pendingAttachments = composerAttachments[composerSessionKey] ?? []
  const pendingQuoteRefs = composerQuoteRefs[composerSessionKey] ?? []
  const pendingKnowledgeRefs = composerKnowledgeRefs[composerSessionKey] ?? []
  const workspaceActivities = activeConversationId
    ? workspaceActivitiesByConversation[activeConversationId] ?? []
    : []
  const workspaceChangedFiles = activeConversationId
    ? workspaceChangedFilesByConversation[activeConversationId] ?? []
    : []
  const workspacePlan = activeConversationId ? workspacePlanByConversation[activeConversationId] : undefined
  const isStreaming = isConversationRunning(conversationRunStates, activeConversationId)

  function setDraft(update: SessionStateUpdate<string>) {
    setComposerDrafts((current) => ({
      ...current,
      [composerSessionKey]: resolveSessionStateUpdate(
        update,
        current[composerSessionKey] ?? readComposerDraft(getComposerDraftStorageKey(composerSessionKey))
      )
    }))
  }

  function setPendingAttachments(update: SessionStateUpdate<PreparedAttachment[]>) {
    setComposerAttachments((current) => ({
      ...current,
      [composerSessionKey]: resolveSessionStateUpdate(update, current[composerSessionKey] ?? [])
    }))
  }

  function setPendingQuoteRefs(update: SessionStateUpdate<KnowledgeReference[]>) {
    setComposerQuoteRefs((current) => ({
      ...current,
      [composerSessionKey]: resolveSessionStateUpdate(update, current[composerSessionKey] ?? [])
    }))
  }

  function setPendingKnowledgeRefs(update: SessionStateUpdate<KnowledgeReference[]>) {
    setComposerKnowledgeRefs((current) => ({
      ...current,
      [composerSessionKey]: resolveSessionStateUpdate(update, current[composerSessionKey] ?? [])
    }))
  }

  function moveComposerSessionToConversation(conversationId: string, clearContent = false) {
    const sourceKey = composerSessionKey
    const targetKey = getComposerSessionKey(conversationId, activeProjectId, activeAssistantId)
    if (sourceKey === targetKey) return

    const sourceDraft = composerDrafts[sourceKey] ?? readComposerDraft(getComposerDraftStorageKey(sourceKey))
    const sourceAttachments = composerAttachments[sourceKey] ?? []
    const sourceQuoteRefs = composerQuoteRefs[sourceKey] ?? []
    const sourceKnowledgeRefs = composerKnowledgeRefs[sourceKey] ?? []
    const moveValue = <T,>(current: Record<string, T>, value: T, cleared: T) => {
      const next = { ...current, [targetKey]: clearContent ? cleared : value }
      delete next[sourceKey]
      return next
    }

    setComposerDrafts((current) => moveValue(current, sourceDraft, ''))
    setComposerAttachments((current) => moveValue(current, sourceAttachments, []))
    setComposerQuoteRefs((current) => moveValue(current, sourceQuoteRefs, []))
    setComposerKnowledgeRefs((current) => moveValue(current, sourceKnowledgeRefs, []))
    persistComposerDraft(getComposerDraftStorageKey(sourceKey), '')
    persistComposerDraft(getComposerDraftStorageKey(targetKey), clearContent ? '' : sourceDraft)
  }

  function replaceConversationRunStates(next: ConversationRunStates) {
    conversationRunStatesRef.current = next
    setConversationRunStates(next)
  }

  function beginConversationRun(conversationId: string, startedAt?: number) {
    replaceConversationRunStates(startConversationRun(conversationRunStatesRef.current, conversationId, startedAt))
  }

  function completeConversationRun(conversationId: string, outcome: 'completed' | 'error') {
    replaceConversationRunStates(
      finishConversationRun(
        conversationRunStatesRef.current,
        conversationId,
        activeConversationIdRef.current,
        outcome
      )
    )
    void queuedPumpRef.current?.(conversationId)?.catch((error) => {
      showToolNotice(error instanceof Error ? error.message : String(error))
    })
  }

  function discardConversationRun(conversationId: string) {
    replaceConversationRunStates(removeConversationRun(conversationRunStatesRef.current, conversationId))
  }

  function selectConversation(conversationId: string | null) {
    activeConversationIdRef.current = conversationId
    setActiveConversationId(conversationId)
    if (!conversationId) return
    replaceConversationRunStates(acknowledgeConversationRun(conversationRunStatesRef.current, conversationId))
  }

  function selectSidebarConversation(conversation: Conversation) {
    if (conversation.assistantId !== activeAssistantId) setActiveAssistantId(conversation.assistantId)
    selectConversation(conversation.id)
  }

  function clearWorkspaceActivities(conversationId: string | null = activeConversationId) {
    if (!conversationId) return
    workspaceActivitiesRef.current[conversationId] = []
    workspaceChangedFilesRef.current[conversationId] = []
    setWorkspaceActivitiesByConversation((current) => ({ ...current, [conversationId]: [] }))
    setWorkspaceChangedFilesByConversation((current) => ({ ...current, [conversationId]: [] }))
    setWorkspacePlanByConversation((current) => {
      if (!(conversationId in current)) return current
      const next = { ...current }
      delete next[conversationId]
      return next
    })
  }

  const activeSpace = useMemo(
    () => projects.find((project) => project.id === activeProjectId) ?? projects[0] ?? null,
    [activeProjectId, projects]
  )
  const activeSpaceName = getSpaceName(activeSpace)
  const activeSpaceSubtitle = t('app.spaceSubtitle', {
    space: activeSpace?.id === defaultSpaceId ? t('app.defaultSpace') : activeSpaceName
  })
  const activeAssistant = useMemo(() => getAssistantById(activeAssistantId, assistants), [activeAssistantId, assistants])
  const activeAssistantSkills = useMemo(
    () => resolveAssistantSkills(activeAssistant, skills),
    [activeAssistant, skills]
  )
  const activeAssistantTools = useMemo(
    () => resolveAssistantTools(activeAssistant, tools),
    [activeAssistant, tools]
  )
  const activeAssistantDisplay = useMemo(
    () => localizeAssistant(activeAssistant),
    [activeAssistant, i18n.resolvedLanguage]
  )
  const activeProvider = useMemo(
    () => getProviderById(settings?.activeProviderId ?? DEFAULT_PROVIDER_ID, providers),
    [providers, settings?.activeProviderId]
  )
  const assistantDefaultProvider = useMemo(
    () => getEffectiveProvider(activeAssistant, activeProvider, providers),
    [activeAssistant, activeProvider, providers]
  )
  const activeAssistantConversations = useMemo(
    () => collapsePristineConversationDrafts(
      sortConversationsForSidebar(
        conversations.filter((conversation) => conversation.assistantId === activeAssistantId)
      ),
      activeConversationId
    ),
    [activeAssistantId, activeConversationId, conversations]
  )
  const delegatedChildrenByParent = useMemo(() => groupDelegatedConversations(conversations), [conversations])
  const activeConversation = resolveActiveConversation(
    activeAssistantConversations,
    activeConversationId,
    streamingConversationDraftsRef.current
  )
  const activeQueueKey = queuedKeyFor(activeConversation?.id)
  const visibleQueueKey = queuedDrafts[activeQueueKey]?.length
    ? activeQueueKey
    : (queuedDrafts.draft?.length ? 'draft' : activeQueueKey)
  const visibleQueuedDrafts = queuedDrafts[visibleQueueKey] ?? []
  const webSearchMode: WebSearchMode = settings?.webSearchMode ?? 'off'
  const resolvedFolder = resolveWorkspaceFolder(
    conversationWorkspace(activeConversation, draftWorkspace),
    activeAssistant,
    activeSpace,
    agentPermissionMode
  )
  // Only a freshly derived folder may inherit remembered capabilities; an
  // explicit conversation grant keeps the choices the user made for it.
  const currentWorkspace = conversationWorkspace(activeConversation, draftWorkspace)
    ?? (resolvedFolder ? withAssistantWorkspaceDefaults(withNewWorkspaceCapabilities(resolvedFolder, settings), activeAssistant) : undefined)

  // Fetch the workspace-agent settings before the user opens the dialog, so the
  // first paint there carries real data instead of repainting ~120ms later.
  const currentWorkspaceRoot = currentWorkspace?.rootPath
  const currentWorkspaceNative = currentWorkspace?.nativeExecution === true
  const currentWorkspaceMode = currentWorkspace?.executionMode
  const currentWorkspaceNetwork = currentWorkspace?.sandboxNetwork === true
  useEffect(() => {
    if (!currentWorkspaceRoot) return
    prefetchWorkspaceAgentSettings(currentWorkspaceRoot)
    if (!currentWorkspaceNative) return
    // The sandbox probe is heavy, so let first paint settle before running it.
    const timer = window.setTimeout(() => {
      prefetchWorkspaceExecutionCheck(currentWorkspaceRoot, currentWorkspaceMode, currentWorkspaceNetwork)
    }, 800)
    return () => window.clearTimeout(timer)
  }, [currentWorkspaceRoot, currentWorkspaceNative, currentWorkspaceMode, currentWorkspaceNetwork])
  const outlineEntries = useMemo<OutlineEntry[]>(() => {
    if (!activeConversation) return []
    return activeConversation.messages
      .filter((message) => message.role === 'user' && message.content.trim())
      .map((message) => ({
        id: message.id,
        label: message.content.trim().replace(/\s+/g, ' ').slice(0, 40)
      }))
  }, [activeConversation])
  const outlinePlan = activeConversation?.goalTask?.lastPlan
  const panelActivities = useMemo<WorkspaceToolActivity[]>(() => {
    const merged = new Map<string, WorkspaceToolActivity>()
    for (const message of activeConversation?.messages ?? []) {
      for (const activity of message.workspaceActivities ?? []) merged.set(activity.id, activity)
    }
    for (const activity of workspaceActivities) merged.set(activity.id, activity)
    return [...merged.values()]
  }, [activeConversation, workspaceActivities])
  const panelChangedFiles = useMemo(() => {
    if (workspaceChangedFiles.length > 0) return workspaceChangedFiles
    const latest = [...(activeConversation?.messages ?? [])]
      .reverse()
      .find((message) => (message.workspaceChangedFiles?.length ?? 0) > 0)
    return latest?.workspaceChangedFiles ?? []
  }, [activeConversation, workspaceChangedFiles])
  const panelGoal = outlinePlan?.goal ?? activeConversation?.goalTask?.goal ?? outlineEntries.at(-1)?.label
  const workspaceApprovalPrompt = currentWorkspace ? workspaceApprovalPrompts.find(prompt => prompt.conversationId === activeConversation?.id) ?? null : null
  const activeInteraction = activeConversation
    ? workspaceInteractions.find((request) => request.conversationId === activeConversation.id) ?? null
    : null
  const showActivityPanel = Boolean(activeConversation) && outlineOpen
  // The collapsed handle only exists when there is something to look at, so an
  // ordinary chat leaves the right edge completely empty.
  const hasPanelContent = Boolean(activeConversation) && (
    isStreaming ||
    outlineOpen ||
    panelActivities.length > 0 ||
    panelChangedFiles.length > 0 ||
    Boolean(outlinePlan) ||
    Boolean(workspaceApprovalPrompt) ||
    Boolean(activeInteraction)
  )
  // Runs no longer force the panel open: the collapsed handle already reports
  // progress. A blocking approval still does. A question does the opposite now —
  // it renders inline at the composer, so opening the panel as well would put a
  // second surface over the conversation and cover the context being asked about.
  useEffect(() => {
    if (workspaceApprovalPrompt) setOutlineOpen(true)
  }, [workspaceApprovalPrompt?.id])
  const lastQuestionIdRef = useRef<string | null>(null)
  useEffect(() => {
    const questionId = activeInteraction?.id ?? null
    if (shouldCollapseActivityPanelForQuestion(lastQuestionIdRef.current, questionId)) setOutlineOpen(false)
    lastQuestionIdRef.current = questionId
  }, [activeInteraction?.id])
  const conversationProvider = useMemo(
    () => (activeConversation ? getEffectiveProvider(activeConversation, assistantDefaultProvider, providers) : assistantDefaultProvider),
    [activeConversation, assistantDefaultProvider, providers]
  )
  const activeReasoningEffort = activeConversation?.reasoningEffort ?? 'default'
  const needsApiKey = Boolean(settings && isProviderApiKeyMissing(conversationProvider))
  const activeConversationTranslationSignature = activeConversation?.messages
    .map((message) => message.translation?.length ?? 0)
    .join('|')
  const activeConversationTokenUsage = getConversationTokenUsage(activeConversation)
  const topbarConversationTitle = activeConversation?.title || t('app.newConversation')
  const activeConversationTokenSummary = t('app.tokenSummary', {
    total: formatTokenUnit(activeConversationTokenUsage.total),
    input: formatTokenUnit(activeConversationTokenUsage.input),
    output: formatTokenUnit(activeConversationTokenUsage.output)
  })
  const activeConversationTokenDetail = t('app.tokenDetail', {
    total: formatTokenUnit(activeConversationTokenUsage.total),
    input: formatTokenUnit(activeConversationTokenUsage.input),
    output: formatTokenUnit(activeConversationTokenUsage.output)
  })
  const projectMemorySummary = activeConversation?.projectMemory
    ? [
        activeConversation.projectMemory.overview,
        t('workspace.projectMemoryCounts', {
          requirements: activeConversation.projectMemory.requirements.length,
          decisions: activeConversation.projectMemory.decisions.length,
          rules: activeConversation.projectMemory.businessRules.length,
          openItems: activeConversation.projectMemory.openItems.length,
          risks: activeConversation.projectMemory.risks.length
        })
      ].filter(Boolean).join('\n')
    : ''
  const showScrollToLatest = Boolean(activeConversation?.messages.length && !isNearMessageBottom)
  const waitingForAssistantResponse = Boolean(isStreaming && activeConversation?.messages.at(-1)?.role === 'user')
  const activeRunStartedAt = activeConversationId ? conversationRunStates[activeConversationId]?.startedAt : undefined
  const modelCapabilities = useMemo(() => getModelCapabilities(conversationProvider), [conversationProvider])
  const messageSendShortcut = settings?.messageSendShortcut ?? 'enter'
  const messageSendShortcutLabel = getMessageSendShortcutLabel(messageSendShortcut)
  const activeAssistantNotes = useMemo(
    () => notes.filter((note) => note.assistantId === activeAssistant.id),
    [activeAssistant.id, notes]
  )
  const activeAssistantMemories = useMemo(
    () => memories.filter((memory) => memory.assistantId === activeAssistant.id),
    [activeAssistant.id, memories]
  )
  const enabledAssistantMemories = useMemo(
    () => activeAssistantMemories.filter((memory) => memory.enabled),
    [activeAssistantMemories]
  )
  const visibleAssistants = useMemo(
    () => sortAssistantsForSidebar(assistants.filter((assistant) => !assistant.hidden), conversations),
    [assistants, conversations]
  )
  const hiddenAssistants = useMemo(() => assistants.filter((assistant) => assistant.hidden), [assistants])
  const filteredAssistants = useMemo(() => {
    const keyword = assistantSearchQuery.trim().toLocaleLowerCase()
    if (!keyword) return visibleAssistants

    return visibleAssistants.filter((assistant) => {
      const displayAssistant = localizeAssistant(assistant)
      const searchable = [
        assistant.name,
        assistant.title,
        displayAssistant.name,
        displayAssistant.title,
        assistant.tone,
        assistant.systemPrompt,
        ...assistant.starterPrompts,
        ...displayAssistant.starterPrompts
      ]
        .join(' ')
        .toLocaleLowerCase()

      return searchable.includes(keyword)
    })
  }, [assistantSearchQuery, visibleAssistants, i18n.resolvedLanguage])

  useEffect(() => window.gllm.onStorageLocationChanged?.((state, previousRoot) => {
    applyAppState(state)
    setDraftWorkspace(current => current ? { ...current, rootPath: relocateWorkspaceLocation(current.rootPath, previousRoot, state.dataLocation.activePath, window.gllm.platform === 'win32') } : undefined)
    setWorkspaceArtifactMenu(null)
  }), [])

  function applyAppState(state: AppStateSnapshot, options: { selectFirstConversation?: boolean; restoreSession?: boolean } = {}) {
    const nextProviders = state.providers.length > 0 ? state.providers : [DEFAULT_PROVIDER]
    const restoredPlans: Record<string, AgentExecutionPlan> = {}
    const nextAssistants = state.assistants.length > 0 ? state.assistants : DEFAULT_ASSISTANTS
    const nextVisibleAssistants = nextAssistants.filter((assistant) => !assistant.hidden)
    const firstAssistant = sortAssistantsForSidebar(nextVisibleAssistants, state.conversations)[0] ?? null
    const firstConversation = firstAssistant
      ? sortConversationsForSidebar(
          state.conversations.filter((conversation) => conversation.assistantId === firstAssistant.id)
        )[0] ?? null
      : null

    setAppVersion(state.appVersion || '1.0.0')
    setAppBuildCode(state.appBuildCode || '')
    setDataLocation(state.dataLocation)
    activeProjectIdRef.current = state.activeProjectId
    setActiveProjectId(state.activeProjectId)
    setProjects(state.projects)
    setSettings(state.settings)
    setProviders(nextProviders)
    setAssistants(nextAssistants)
    setConversations(withRecentPendingChoices(state.conversations))
    setNotes(state.notes)
    setMemories(state.memories ?? [])
    setTools(state.tools ?? [])
    setSkills(state.skills ?? [])
    for (const run of state.workspaceRuns) {
      if (!isConversationRunning(conversationRunStatesRef.current, run.conversationId)) beginConversationRun(run.conversationId, run.startedAt)
      workspaceActivitiesRef.current[run.conversationId] = run.activities
      workspaceChangedFilesRef.current[run.conversationId] = run.changedFiles
      if (run.plan) restoredPlans[run.conversationId] = run.plan
    }
    if (Object.keys(restoredPlans).length) setWorkspacePlanByConversation((current) => ({ ...current, ...restoredPlans }))
    if (state.workspaceRuns.length) {
      setWorkspaceActivitiesByConversation({ ...workspaceActivitiesRef.current })
      setWorkspaceChangedFilesByConversation({ ...workspaceChangedFilesRef.current })
    }

    if (options.restoreSession) {
      setActiveAssistantId(state.activeSession.assistantId)
      selectConversation(state.activeSession.conversationId)
    } else if (options.selectFirstConversation) {
      selectConversation(firstConversation?.id ?? null)
      setActiveAssistantId(firstAssistant?.id ?? DEFAULT_ASSISTANTS[0].id)
    }
  }

  async function openRequestedMainConversation(request: MainConversationOpenRequest) {
    let state = await window.gllm.getState()
    if (request.projectId && state.activeProjectId !== request.projectId) {
      state = await window.gllm.setActiveProjectId(request.projectId)
    }

    if (pendingMainConversationOpenRequestRef.current?.conversationId !== request.conversationId) return
    const target = findMainConversationTarget(state.conversations, request)
    if (!target) return

    applyAppState(state)
    setDraftWorkspace(undefined)
    setActiveAssistantId(target.assistantId)
    selectConversation(target.id)
    pendingMainConversationOpenRequestRef.current = null
    window.requestAnimationFrame(() => scrollToLatest('auto', { resumeAutoFollow: true }))
  }

  async function openRequestedMainComposer(target: ComposerSessionTarget) {
    let state = await window.gllm.getState()
    if (target.projectId && state.activeProjectId !== target.projectId) {
      state = await window.gllm.setActiveProjectId(target.projectId)
    }
    const conversation = target.conversationId
      ? state.conversations.find((item) => (
          item.id === target.conversationId &&
          item.assistantId === target.assistantId &&
          (!target.projectId || item.projectId === target.projectId)
        )) ?? null
      : null
    if (target.conversationId && !conversation) return

    applyAppState(state)
    setDraftWorkspace(undefined)
    setActiveAssistantId(target.assistantId)
    selectConversation(conversation?.id ?? null)
    const sessionKey = getComposerSessionKey(conversation?.id, target.projectId, target.assistantId)
    const restoredDraft = readComposerDraft(getComposerDraftStorageKey(sessionKey))
    setComposerDrafts((current) => ({ ...current, [sessionKey]: restoredDraft }))
    window.requestAnimationFrame(() => composerTextareaRef.current?.focus())
  }

  async function checkThemeEntitlement(): Promise<ThemeEntitlementResult> {
    const result = await window.gllm.checkThemeEntitlement()
    setGoldThemeEntitled(result.eligible)
    setGoldThemeEntitlementChecked(true)
    return result
  }

  useEffect(() => {
    if (!isWindows) return
    document.title = `${activeSpaceName} - ${activeAssistantDisplay.name} - ${activeAssistantDisplay.title} | ${t('about.productName')}`
  }, [activeAssistantDisplay.name, activeAssistantDisplay.title, activeSpaceName, isWindows, t])

  useEffect(() => {
    void window.gllm.getState().then((state) => {
      const nextProviders = state.providers.length > 0 ? state.providers : [DEFAULT_PROVIDER]
      const provider = getProviderById(state.settings.activeProviderId, nextProviders)
      applyAppState(state, { restoreSession: true })
      appStateLoadedRef.current = true
      const pendingRequest = pendingMainConversationOpenRequestRef.current
      if (pendingRequest) void openRequestedMainConversation(pendingRequest)
      if (!state.settings.setupCompleted) {
        setAgreementOpen(true)
      } else if (!state.settings.loginPromptDismissed && isManagedGllmProvider(provider) && !provider.apiKey) {
        setFirstRunSignInOpen(true)
      } else if (isProviderApiKeyMissing(provider) && !isManagedGllmProvider(provider)) {
        setSettingsOpen(true)
      }
    })
  }, [])

  useEffect(() => {
    return window.gllm.onMainConversationOpenRequested((request) => {
      pendingMainConversationOpenRequestRef.current = request
      if (appStateLoadedRef.current) void openRequestedMainConversation(request)
    })
  }, [])

  useEffect(() => window.gllm.onMainComposerTargetRequested((target) => {
    void openRequestedMainComposer(target)
  }), [])

  useEffect(() => {
    return window.gllm.onSettingsChanged((nextSettings) => {
      setSettings(nextSettings)
    })
  }, [])

  useEffect(() => {
    return window.gllm.onProvidersChanged((nextProviders) => {
      setProviders(nextProviders.length > 0 ? nextProviders : [DEFAULT_PROVIDER])
    })
  }, [])

  useEffect(() => window.gllm.onAssistantCapabilitiesChanged((change) => {
    if (change.projectId !== activeProjectIdRef.current) return
    setAssistants(change.assistants)
    setSkills(change.skills)
  }), [])

  useEffect(() => {
    return window.gllm.onAppUpdateStatus((status) => {
      if (status.status !== 'available') return
      showToolNotice(status.message, 10_000, { settingsTab: 'about' })
    })
  }, [])

  useEffect(() => {
    return window.gllm.onDeepLinkHandoffStatus(({ status, reason }) => {
      if (status !== 'success' && status !== 'error') return
      if (status === 'success') {
        setSettingsOpen(false)
        setFirstRunSignInOpen(false)
        void checkThemeEntitlement().then((entitlement) => {
          void window.gllm.getState().then((state) => {
            applyAppState(state)
            if (shouldOfferGoldThemeAfterLogin(state.settings, entitlement.eligible)) {
              setGoldThemeOfferOpen(true)
            }
          })
        }).catch(() => {})
      }
      showToolNotice(t(status === 'success' ? 'account.connected' : `account.error.${reason ?? 'exchange'}`), 3600, {
        emphasis: status === 'error'
      })
    })
  }, [t])

  useEffect(() => {
    if (settings) applyDocumentTheme(settings.theme, true)
  }, [settings?.theme])

  useEffect(() => {
    if (settings) applyRendererLanguage(settings.language)
  }, [settings?.language])

  // Warm the overlay pipeline once per language so the first modal a user opens
  // does not pay the one-time shaping / layout / compositing cost.
  useEffect(() => {
    if (!settings) return
    primeOverlayPipeline((key) => String(t(key)), settings.language)
  }, [settings?.language, t])

  useEffect(() => {
    if (!appStateLoadedRef.current) return
    void window.gllm.setActiveAssistantId(activeAssistantId)
  }, [activeAssistantId])

  useEffect(() => {
    if (!appStateLoadedRef.current) return
    void window.gllm.setActiveSession({
      assistantId: activeAssistantId,
      conversationId: activeConversationId
    })
  }, [activeAssistantId, activeConversationId])

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId
  }, [activeConversationId])

  useEffect(() => {
    activeProjectIdRef.current = activeProjectId
  }, [activeProjectId])

  useEffect(() => {
    const legacyDraft = readComposerDraft(MAIN_COMPOSER_DRAFT_KEY)
    if (!activeProjectId || !legacyDraft) return
    const storageKey = getComposerDraftStorageKey(composerSessionKey)
    setComposerDrafts((current) => {
      if (current[composerSessionKey] !== undefined || readComposerDraft(storageKey)) return current
      return { ...current, [composerSessionKey]: legacyDraft }
    })
    persistComposerDraft(MAIN_COMPOSER_DRAFT_KEY, '')
  }, [activeProjectId, composerSessionKey])

  useEffect(() => {
    scheduleComposerDraftPersist(getComposerDraftStorageKey(composerSessionKey), draft)
  }, [composerSessionKey, draft])

  useEffect(() => {
    window.gllm.setMainComposerTarget({
      conversationId: activeConversationId ?? undefined,
      projectId: activeProjectId || undefined,
      assistantId: activeAssistantId
    })
  }, [activeAssistantId, activeConversationId, activeProjectId])

  useEffect(() => {
    const storageKey = getComposerDraftStorageKey(composerSessionKey)
    const refreshDraft = (event: StorageEvent) => {
      if (event.key !== storageKey) return
      setComposerDrafts((current) => ({ ...current, [composerSessionKey]: event.newValue ?? '' }))
    }
    window.addEventListener('storage', refreshDraft)
    return () => window.removeEventListener('storage', refreshDraft)
  }, [composerSessionKey])

  useEffect(() => {
    resizeComposerTextarea(composerTextareaRef.current)
  }, [draft])

  useEffect(() => {
    const flushChatChunks = () => {
      chatChunkFlushTimerRef.current = null
      const chunks = coalesceChatChunks(pendingChatChunksRef.current.splice(0))
      if (chunks.length === 0) return
      const completedAt = Date.now()
      const chunkTimings = new Map(chunks.map((chunk) => [chunk.conversationId, {
        startedAt: conversationRunStatesRef.current[chunk.conversationId]?.startedAt,
        completedAt: chunk.done ? completedAt : undefined
      }]))

      setConversations((current) => {
        let next = current

        for (const chunk of chunks) {
          const index = next.findIndex((conversation) => conversation.id === chunk.conversationId)
          const source = index >= 0
            ? next[index]
            : streamingConversationDraftsRef.current[chunk.conversationId]
          if (!source) continue

          const updatedConversation = applyChatChunkToConversation(source, chunk, chunkTimings.get(chunk.conversationId))
          streamingConversationDraftsRef.current[chunk.conversationId] = updatedConversation
          if (chunk.done) void window.gllm.saveConversation(updatedConversation)
          if (index < 0 && updatedConversation.projectId !== activeProjectIdRef.current) continue

          if (index >= 0) {
            if (next === current) next = [...current]
            next[index] = updatedConversation
          } else {
            next = [updatedConversation, ...next.filter((conversation) => conversation.id !== chunk.conversationId)]
          }
        }

        return next
      })

      for (const chunk of chunks) {
        if (!chunk.done) continue
        delete streamingConversationDraftsRef.current[chunk.conversationId]
        if (chunk.targetMessageId) {
          setTranslatingMessageIds((current) => current.filter((id) => id !== chunk.targetMessageId))
        } else {
          completeConversationRun(chunk.conversationId, chunk.error ? 'error' : 'completed')
        }
        if (chunk.warning) showToolNotice(chunk.warning, 9000)
      }
    }

    const unsubscribe = window.gllm.onChatChunk((chunk) => {
      pendingChatChunksRef.current.push(chunk)
      if (chunk.done) {
        if (chatChunkFlushTimerRef.current !== null) window.clearTimeout(chatChunkFlushTimerRef.current)
        flushChatChunks()
      } else if (chatChunkFlushTimerRef.current === null) {
        chatChunkFlushTimerRef.current = window.setTimeout(flushChatChunks, 32)
      }
    })

    return () => {
      unsubscribe()
      if (chatChunkFlushTimerRef.current !== null) window.clearTimeout(chatChunkFlushTimerRef.current)
      pendingChatChunksRef.current = []
    }
  }, [])

  useEffect(() => {
    return window.gllm.onChatActivity((activity) => {
      if (activity.active) {
        beginConversationRun(activity.conversationId, activity.startedAt)
      } else {
        completeConversationRun(activity.conversationId, activity.error ? 'error' : 'completed')
      }
    })
  }, [])

  // Unattended tasks interrupted by a restart: resume them once state is ready.
  useEffect(() => {
    return window.gllm.onAutoResume((conversationIds) => {
      if (!conversationIds.length) return
      autoResumeQueueRef.current = [...new Set(conversationIds)]
      const first = autoResumeQueueRef.current[0]
      selectConversation(first)
      setAutoResumeTick((tick) => tick + 1)
    })
  }, [])

  useEffect(() => {
    const queue = autoResumeQueueRef.current
    const target = queue[0]
    if (!target || !settings || isStreaming) return
    if (activeConversation?.id !== target) {
      selectConversation(target)
      return
    }
    // Consume before starting so a re-render cannot trigger a second run.
    autoResumeQueueRef.current = queue.slice(1)
    if (activeConversation.goalTask && ['paused', 'failed'].includes(activeConversation.goalTask.status)) {
      void resumeGoalTask()
    } else {
      resumeWorkspaceTask()
    }
  }, [autoResumeTick, activeConversation?.id, isStreaming, settings])

  useEffect(() => {
    return window.gllm.onConversationChanged((change) => {
      if (change.action === 'deleted') {
        delete streamingConversationDraftsRef.current[change.conversationId]
        discardConversationRun(change.conversationId)
        const mergedConversations = (change.conversations ?? []).map(
          (conversation) => streamingConversationDraftsRef.current[conversation.id] ?? conversation
        )
        for (const draftConversation of Object.values(streamingConversationDraftsRef.current)) {
          if (draftConversation.projectId !== activeProjectIdRef.current) continue
          if (!mergedConversations.some((conversation) => conversation.id === draftConversation.id)) {
            mergedConversations.push(draftConversation)
          }
        }
        setConversations(mergedConversations)
        setActiveConversationId((current) => {
          if (current !== change.conversationId) return current

          const next = sortConversationsForSidebar(
            mergedConversations.filter((conversation) => conversation.assistantId === activeAssistantId)
          )[0]
          activeConversationIdRef.current = next?.id ?? null
          return next?.id ?? null
        })
        return
      }

      const changedConversation = streamingConversationDraftsRef.current[change.conversationId] ?? change.conversation
      if (!changedConversation || changedConversation.projectId !== activeProjectIdRef.current) return
      setConversations((current) => mergeConversationChange(current, change, changedConversation))

      if (change.action === 'metadata') return

      if (activeConversationIdRef.current && activeConversationIdRef.current !== change.conversationId) return

      setActiveAssistantId(changedConversation.assistantId)
      selectConversation(change.conversationId)
    })
  }, [activeAssistantId])

  useEffect(() => {
    if (!selectionMenu && !imageAttachmentMenu && !renderedImageMenu && !workspaceArtifactMenu && !assistantContextMenu && !conversationContextMenu) return

    const closeMenu = () => {
      setSelectionMenu(null)
      setImageAttachmentMenu(null)
      setRenderedImageMenu(null)
      setWorkspaceArtifactMenu(null)
      setAssistantContextMenu(null)
      setConversationContextMenu(null)
    }
    const closeMenuOnPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Element && target.closest('.selection-context-menu')) return
      closeMenu()
    }
    const closeMenuOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu()
    }

    window.addEventListener('pointerdown', closeMenuOnPointerDown)
    window.addEventListener('resize', closeMenu)
    window.addEventListener('keydown', closeMenuOnEscape)
    return () => {
      window.removeEventListener('pointerdown', closeMenuOnPointerDown)
      window.removeEventListener('resize', closeMenu)
      window.removeEventListener('keydown', closeMenuOnEscape)
    }
  }, [selectionMenu, imageAttachmentMenu, renderedImageMenu, workspaceArtifactMenu, assistantContextMenu, conversationContextMenu])

  useEffect(() => window.gllm.onLocalTaskProgress(setLocalTaskProgress), [])

  useEffect(
    () => window.gllm.onWorkspaceAgentProgress((progress) => {
      setWorkspaceActivitiesByConversation((current) => {
        const activities = current[progress.conversationId] ?? []
        const existing = activities.findIndex((activity) => activity.id === progress.activity.id)
        const next = existing < 0
          ? [...activities, progress.activity].slice(-WORKSPACE_ACTIVITY_HISTORY)
          : activities.map((activity, index) => index === existing ? progress.activity : activity)
        workspaceActivitiesRef.current[progress.conversationId] = next
        return { ...current, [progress.conversationId]: next }
      })
      if (progress.changedFiles) {
        workspaceChangedFilesRef.current[progress.conversationId] = progress.changedFiles
        setWorkspaceChangedFilesByConversation((current) => ({
          ...current,
          [progress.conversationId]: progress.changedFiles ?? []
        }))
      }
      if (progress.plan) {
        setWorkspacePlanByConversation((current) => ({ ...current, [progress.conversationId]: progress.plan as AgentExecutionPlan }))
      }
    }),
    []
  )

  useEffect(
    () => window.gllm.onWorkspaceApprovalRequested((prompt) => {
      setWorkspaceApprovalPrompts((current) => [
        ...current.filter((item) => item.id !== prompt.id),
        prompt
      ])
    }),
    []
  )

  // Structured agent questions: live requests plus ones left pending by a
  // previous session, so reopening the app still shows what the agent waits on.
  useEffect(() => {
    const merge = (requests: WorkspaceInteractionRequest[]) => setWorkspaceInteractions((current) => {
      const next = [...current]
      for (const request of requests) {
        const index = next.findIndex((item) => item.id === request.id)
        if (index >= 0) next[index] = request
        else next.push(request)
      }
      return next
    })
    const offRequested = window.gllm.onWorkspaceInteractionRequested((request) => merge([request]))
    const offResolved = window.gllm.onWorkspaceInteractionResolved(({ id }) => {
      setWorkspaceInteractions((current) => current.filter((item) => item.id !== id))
    })
    void window.gllm.listPendingWorkspaceInteractions().then(merge).catch(() => undefined)
    return () => {
      offRequested()
      offResolved()
    }
  }, [])

  // The permission selector always shows the mode that is actually enforced:
  // the conversation's stored mode, or the configured default for a new task.
  useEffect(() => {
    setAgentPermissionMode(
      activeConversation?.workspace?.approvalMode
      ?? draftWorkspace?.approvalMode
      ?? settings?.agentPermissionMode
      ?? DEFAULT_APPROVAL_MODE
    )
  }, [activeConversation?.id, activeConversation?.workspace?.approvalMode, draftWorkspace?.approvalMode, settings?.agentPermissionMode])

  useEffect(() => setFullAccessAcknowledged(Boolean(settings?.fullAccessAcknowledged)), [settings?.fullAccessAcknowledged])

  // Another window (quick chat or settings) may change the mode too.
  useEffect(() => window.gllm.onAgentPermissionModeChanged((change) => {
    if (change.conversationId === activeConversationIdRef.current) setAgentPermissionMode(change.mode)
  }), [])

  useEffect(() => {
    setEditingMessageId(null)
    setEditingMessageContent('')
    setMessageAutoFollow(true)
    setIsNearMessageBottom(true)
    window.requestAnimationFrame(() => scrollToLatest('auto', { resumeAutoFollow: true }))
  }, [activeConversationId])

  useEffect(() => {
    if (!isStreaming || workspaceActivities.length === 0) return
    window.requestAnimationFrame(() => scrollToLatest('smooth', { requireAutoFollow: true }))
  }, [workspaceActivities])

  useEffect(() => {
    if (!autoFollowMessages) return
    window.requestAnimationFrame(() => scrollToLatest(isStreaming ? 'auto' : 'smooth', { requireAutoFollow: true, resumeAutoFollow: false }))
  }, [
    autoFollowMessages,
    isStreaming,
    activeConversation?.messages.length,
    activeConversation?.messages.at(-1)?.content,
    activeConversationTranslationSignature
  ])

  function showToolNotice(
    message: string,
    duration = 2600,
    options: {
      emphasis?: boolean
      requiresConfirmation?: boolean
      conversationId?: string
      settingsTab?: SettingsTab
    } = {}
  ) {
    setToolNotice({
      message,
      emphasis: Boolean(options.emphasis),
      requiresConfirmation: Boolean(options.requiresConfirmation),
      conversationId: options.conversationId,
      settingsTab: options.settingsTab
    })
    if (toolNoticeTimerRef.current) window.clearTimeout(toolNoticeTimerRef.current)
    toolNoticeTimerRef.current = null
    if (!options.requiresConfirmation) {
      toolNoticeTimerRef.current = window.setTimeout(() => setToolNotice(null), duration)
    }
  }

  function dismissToolNotice() {
    if (toolNoticeTimerRef.current) window.clearTimeout(toolNoticeTimerRef.current)
    toolNoticeTimerRef.current = null
    setToolNotice(null)
  }

  function openToolNoticeSettings(tab: SettingsTab) {
    dismissToolNotice()
    setSettingsInitialTab(tab)
    setSettingsOpen(true)
  }

  function openToolNoticeConversation(conversationId: string) {
    const conversation = conversations.find((item) => item.id === conversationId)
    if (!conversation) {
      showToolNotice(t('notices.conversationMissing'), 3200, { emphasis: true })
      return
    }
    setDraftWorkspace(undefined)
    setActiveAssistantId(conversation.assistantId)
    selectConversation(conversation.id)
    dismissToolNotice()
    window.requestAnimationFrame(() => scrollToLatest('auto', { resumeAutoFollow: true }))
  }

  function clearSpaceTransientState() {
    newConversationDraftRef.current = null
    setAssistantSearchQuery('')
    setSelectionMenu(null)
    setImageAttachmentMenu(null)
  }

  async function switchSpace(spaceId: string) {
    if (!spaceId || spaceId === activeProjectId) return

    const state = await window.gllm.setActiveProjectId(spaceId)
    applyAppState(state, { selectFirstConversation: true })
    clearSpaceTransientState()
    showToolNotice(t('notices.spaceSwitched', { space: getSpaceName(state.projects.find((project) => project.id === state.activeProjectId) ?? null) }))
  }

  async function runConversationSearch(query = conversationSearchQuery) {
    const normalizedQuery = query.trim().slice(0, 300)
    const requestId = conversationSearchRequestRef.current + 1
    conversationSearchRequestRef.current = requestId
    setConversationSearchQuery(normalizedQuery)
    setConversationSearchOpen(true)
    setConversationSearchLoading(true)
    setConversationSearchError('')
    setConversationSearchResponse(null)

    try {
      const response = await window.gllm.searchConversations({
        query: normalizedQuery,
        provider: activeProvider,
        limit: 20
      })
      if (conversationSearchRequestRef.current !== requestId) return
      setConversationSearchResponse(response)
    } catch (error) {
      if (conversationSearchRequestRef.current !== requestId) return
      setConversationSearchError(error instanceof Error ? error.message : t('notices.conversationSearchFailed'))
    } finally {
      if (conversationSearchRequestRef.current === requestId) setConversationSearchLoading(false)
    }
  }

  async function openConversationSearchResult(result: ConversationSearchResult) {
    try {
      if (result.projectId !== activeProjectId) {
        const state = await window.gllm.setActiveProjectId(result.projectId)
        applyAppState(state)
        clearSpaceTransientState()
      }
      setActiveAssistantId(result.assistantId)
      selectConversation(result.conversationId)
      setAssistantSearchQuery('')
      setConversationSearchOpen(false)
      showToolNotice(t('notices.conversationOpened', { title: result.title }))
    } catch (error) {
      setConversationSearchError(error instanceof Error ? error.message : t('notices.conversationOpenFailed'))
    }
  }

  async function createSpace(payload: SpaceFormPayload) {
    const name = payload.name.trim()
    if (!name) return

    const now = Date.now()
    const { saved } = await window.gllm.saveProject({
      id: createId('space'),
      name,
      description: payload.description.trim() || undefined,
      logoDataUrl: payload.logoDataUrl,
      // saveProject creates the managed space folder automatically.
      createdAt: now,
      updatedAt: now
    })
    const nextState = await window.gllm.setActiveProjectId(saved.id)
    applyAppState(nextState, { selectFirstConversation: true })
    clearSpaceTransientState()
    showToolNotice(t('notices.spaceCreated', { space: saved.name }))
  }

  async function renameSpace(spaceId: string, payload: SpaceFormPayload) {
    const space = projects.find((project) => project.id === spaceId)
    const name = payload.name.trim()
    if (!space || !name) return

    const { saved, state } = await window.gllm.saveProject({
      ...space,
      name,
      description: payload.description.trim() || undefined,
      logoDataUrl: space.id === defaultSpaceId ? undefined : payload.logoDataUrl,
      // Keep workspacePath/workspacePermission from ...space unchanged.
      updatedAt: Date.now()
    })
    applyAppState(state)
    showToolNotice(t('notices.spaceRenamed', { space: saved.name }))
  }

  async function deleteSpace(spaceId: string) {
    const space = projects.find(project => project.id === spaceId)
    if (!space || spaceId === defaultSpaceId) return
    try {
      const state = await window.gllm.deleteProject(spaceId)
      applyAppState(state, { selectFirstConversation: true })
      clearSpaceTransientState()
      showToolNotice(t('notices.spaceDeleted', { space: getSpaceName(space) }))
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('spaces.deleteFailed'))
    }
  }

  function getDistanceToMessageBottom() {
    const list = listRef.current
    if (!list) return 0
    return list.scrollHeight - list.scrollTop - list.clientHeight
  }

  function setMessageAutoFollow(enabled: boolean) {
    autoFollowMessagesRef.current = enabled
    setAutoFollowMessages(enabled)
  }

  function pauseMessageAutoFollow() {
    setSelectionMenu(null)
    setIsNearMessageBottom(false)
    setMessageAutoFollow(false)
  }

  function handleMessageWheel(event: ReactWheelEvent<HTMLDivElement>) {
    const list = listRef.current
    if (event.deltaY < 0 && list && list.scrollTop > 0) pauseMessageAutoFollow()
  }

  function updateMessageScrollState() {
    setSelectionMenu(null)
    updateOutlineActive()
    const distanceToBottom = getDistanceToMessageBottom()
    const isAtBottom = distanceToBottom <= 4
    const isNearBottom = distanceToBottom <= bottomFollowThreshold

    if (!autoFollowMessagesRef.current) {
      setIsNearMessageBottom(isAtBottom)
      if (isAtBottom) setMessageAutoFollow(true)
      return
    }

    setIsNearMessageBottom(isNearBottom)
    setMessageAutoFollow(isNearBottom)
  }

  function updateOutlineActive() {
    const list = listRef.current
    if (!list) return
    const threshold = list.getBoundingClientRect().top + 96
    const nodes = list.querySelectorAll<HTMLElement>('[data-message-id]')
    let active: string | null = null
    for (const node of nodes) {
      if (node.getBoundingClientRect().top <= threshold) active = node.dataset.messageId ?? active
      else break
    }
    setOutlineActiveId(active)
  }

  function jumpToMessage(messageId: string) {
    const node = listRef.current?.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`)
    if (!node) return
    setMessageAutoFollow(false)
    node.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function scrollToLatest(
    behavior: ScrollBehavior = 'smooth',
    options: { requireAutoFollow?: boolean; resumeAutoFollow?: boolean } = {}
  ) {
    if (options.requireAutoFollow && !autoFollowMessagesRef.current) return

    const list = listRef.current
    if (!list) return
    list.scrollTo({ top: list.scrollHeight, behavior })
    if (options.resumeAutoFollow ?? true) {
      setIsNearMessageBottom(true)
      setMessageAutoFollow(true)
    }
  }

  async function stageComposerAttachments(attachments: PreparedAttachment[]) {
    if (!attachments.length) return []
    const session = composerSessionKey
    const pending = newConversationDraftRef.current
    const base = activeConversation ?? (pending?.assistantId === activeAssistant.id && pending.projectId === activeProjectId ? pending : createConversation(activeAssistant, assistantDefaultProvider, activeProjectId))
    if (!activeConversation) newConversationDraftRef.current = base
    const workspace = currentWorkspace ?? await window.gllm.ensureConversationWorkspace(base.id, base.projectId)
    if (workspace.permission !== 'read-write') throw new Error(t('workspaceFiles.readOnly'))
    const imported = await window.gllm.importWorkspaceAttachments(workspace.rootPath, attachments)
    if (activeConversation && !activeConversation.workspace) {
      const saved = await window.gllm.saveConversation({ ...activeConversation, workspace })
      if (composerSessionKeyRef.current !== session) return []
      setConversations(current => [saved, ...current.filter(item => item.id !== saved.id)])
    }
    if (composerSessionKeyRef.current !== session) return []
    if (!activeConversation) setDraftWorkspace(workspace)
    setFilesOpen(true)
    return imported
  }

  async function dropComposerFiles(files: File[]) {
    if (!files.length || isPickingAttachment || isStreaming) return
    setIsPickingAttachment(true)
    try {
      const entries = await classifyDroppedFiles(files)
      const folders = entries.filter((entry): entry is { kind: 'directory'; path: string; name: string } => entry.kind === 'directory')
      const regularFiles = entries.filter((entry): entry is { kind: 'file'; file: File } => entry.kind === 'file').map(entry => entry.file)
      const rejected = entries.filter(entry => entry.kind === 'unsupported').length

      if (folders.length) await importDroppedFolders(folders.map(folder => folder.path))
      if (regularFiles.length) {
        const prepared = await window.gllm.preparePastedAttachments(await droppedFileInputs(regularFiles))
        const imported = await stageComposerAttachments(prepared)
        setPendingAttachments(current => [...current, ...imported].slice(0, 8))
        showToolNotice(t('workspaceFiles.imported', { count: imported.length }))
      }
      if (rejected) showToolNotice(t('workspaceFiles.dropRejected', { count: rejected }))
    } catch (error) {
      showToolNotice(dropErrorText(error))
    } finally { setIsPickingAttachment(false) }
  }

  function dropErrorText(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error)
    if (/could not be found at the time an operation was processed/i.test(message)) {
      return t('workspaceFiles.dropUnreadable')
    }
    return message
  }

  async function importDroppedFolders(sources: string[]) {
    if (!sources.length) return
    const session = composerSessionKey
    const pending = newConversationDraftRef.current
    const base = activeConversation ?? (pending?.assistantId === activeAssistant.id && pending.projectId === activeProjectId ? pending : createConversation(activeAssistant, assistantDefaultProvider, activeProjectId))
    if (!activeConversation) newConversationDraftRef.current = base
    const baseWorkspace = currentWorkspace ?? await window.gllm.ensureConversationWorkspace(base.id, base.projectId)
    if (baseWorkspace.permission !== 'read-write') throw new Error(t('workspaceFiles.readOnly'))
    const importedSources: string[] = []
    for (const source of sources) {
      const result = await window.gllm.importWorkspaceFolder(baseWorkspace.rootPath, source)
      if (result.sourcePath) {
        importedSources.push(result.sourcePath)
      }
    }
    if (composerSessionKeyRef.current !== session) return
    let workspace: ConversationWorkspace = {
      ...baseWorkspace,
      linkedFolders: mergeLinkedFolders(baseWorkspace.linkedFolders, importedSources)
    }
    if (activeConversation) {
      const saved = await window.gllm.saveConversation({ ...activeConversation, workspace, updatedAt: Date.now() })
      setConversations(current => [saved, ...current.filter(item => item.id !== saved.id)])
    } else {
      setDraftWorkspace(workspace)
    }
    // Do not expand a file tree after import. Just confirm the access grant:
    // who can read/write this folder and everything beneath it.
    const subject = workspaceGrantSubject(workspace, activeAssistant)
    const who = subject.kind === 'assistant'
      ? t('workspaceFiles.grantAssistant', { name: subject.name })
      : t('workspaceFiles.grantConversation')
    showToolNotice(t('workspaceFiles.folderAuthorized', {
      who,
      path: importedSources[0] ?? workspace.rootPath
    }))
  }

  async function pickWorkspaceFolder() {
    if (isPickingAttachment || isStreaming) return
    setIsPickingAttachment(true)
    try {
      const source = await window.gllm.chooseImportFolder()
      if (!source) return
      await importDroppedFolders([source])
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('workspaceFiles.folderPickFailed'))
    } finally {
      setIsPickingAttachment(false)
    }
  }

  async function pickComposerAttachments(kind: AttachmentKind) {
    if (isPickingAttachment || isStreaming) return

    setIsPickingAttachment(true)
    try {
      const selected = await window.gllm.pickAttachments(kind)
      const picked = selected.length ? await stageComposerAttachments(selected) : []
      if (picked.length === 0) return

      setPendingAttachments((current) => [...current, ...picked].slice(0, 8))
      const unreadableCount = picked.filter((attachment) => attachment.kind === 'file' && !attachment.text).length
      const imageWithoutDataCount = picked.filter((attachment) => attachment.kind === 'image' && !attachment.dataUrl).length

      if (imageWithoutDataCount) {
        showToolNotice(t('notices.attachmentsImageUnreadable'))
      } else if (unreadableCount) {
        showToolNotice(t('notices.attachmentsTextUnreadable'))
      } else {
        showToolNotice(t('notices.attachmentsAdded', { count: picked.length }))
      }
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('notices.attachmentPickFailed'))
    } finally {
      setIsPickingAttachment(false)
    }
  }

  function removePendingAttachment(id: string) {
    setPendingAttachments((current) => current.filter((attachment) => attachment.id !== id))
  }

  function openImageAttachmentMenu(event: ReactMouseEvent, attachment: PreparedAttachment) {
    if (attachment.kind !== 'image' || !attachment.dataUrl) return

    event.preventDefault()
    event.stopPropagation()
    setSelectionMenu(null)
    setRenderedImageMenu(null)
    setImageAttachmentMenu({
      x: Math.min(event.clientX, window.innerWidth - 156),
      y: Math.min(event.clientY, window.innerHeight - 94),
      attachment
    })
  }

  async function copyImageAttachmentToClipboard() {
    if (!imageAttachmentMenu?.attachment.dataUrl) return

    try {
      await window.gllm.copyImageToClipboard(imageAttachmentMenu.attachment.dataUrl)
      showToolNotice(t('notices.imageCopied'))
    } catch {
      showToolNotice(t('notices.imageCopyFailed'))
    } finally {
      setImageAttachmentMenu(null)
    }
  }

  async function saveImageSource(source: string, suggestedName?: string) {
    try {
      const savedPath = await window.gllm.saveImageAs({ source, suggestedName })
      if (savedPath) showToolNotice(t('notices.imageSaved'))
    } catch {
      showToolNotice(t('notices.imageSaveFailed'))
    }
  }

  async function saveImageAttachmentAs() {
    const attachment = imageAttachmentMenu?.attachment
    if (!attachment?.dataUrl) return

    setImageAttachmentMenu(null)
    await saveImageSource(attachment.dataUrl, attachment.name)
  }

  function openRenderedImageMenu(event: ReactMouseEvent): boolean {
    const target = event.target
    if (!(target instanceof HTMLImageElement)) return false

    const source = target.currentSrc || target.src
    if (!source) return false

    event.preventDefault()
    event.stopPropagation()
    setSelectionMenu(null)
    setImageAttachmentMenu(null)
    setRenderedImageMenu({
      x: Math.min(event.clientX, window.innerWidth - 174),
      y: Math.min(event.clientY, window.innerHeight - 58),
      source,
      suggestedName: target.alt || undefined
    })
    return true
  }

  async function saveRenderedImageAs() {
    const image = renderedImageMenu
    if (!image) return

    setRenderedImageMenu(null)
    await saveImageSource(image.source, image.suggestedName)
  }

  async function handleComposerPaste(event: ReactClipboardEvent<HTMLTextAreaElement>) {
    const files = getClipboardFiles(event.clipboardData).slice(0, 8)
    if (files.length === 0) return

    event.preventDefault()
    if (isPickingAttachment) return

    setIsPickingAttachment(true)
    try {
      const inputs: ClipboardAttachmentInput[] = await Promise.all(
        files.map(async (file, index) => {
          const mimeType = file.type || 'application/octet-stream'
          const extension = getFileExtensionFromMime(mimeType)
          const name = file.name || `${t(mimeType.startsWith('image/') ? 'notices.pastedImageName' : 'notices.pastedAttachmentName', { index: index + 1 })}.${extension}`
          const canReadContent = file.size <= maxPastedAttachmentBytes

          return {
            name,
            mimeType,
            size: file.size,
            kind: mimeType.startsWith('image/') ? 'image' : 'file',
            dataUrl: canReadContent ? await readFileAsDataUrl(file) : undefined
          }
        })
      )
      const pasted = await stageComposerAttachments(await window.gllm.preparePastedAttachments(inputs))
      if (pasted.length === 0) return

      setPendingAttachments((current) => [...current, ...pasted].slice(0, 8))
      const imageCount = pasted.filter((attachment) => attachment.kind === 'image').length
      const unreadableCount = pasted.filter((attachment) => attachment.kind === 'file' && !attachment.text).length
      const imageWithoutDataCount = pasted.filter((attachment) => attachment.kind === 'image' && !attachment.dataUrl).length

      if (imageWithoutDataCount > 0) {
        showToolNotice(t('notices.clipboardImageUnreadable'))
      } else if (unreadableCount > 0) {
        showToolNotice(t('notices.clipboardTextUnreadable'))
      } else if (imageCount > 0) {
        showToolNotice(t('notices.clipboardAttachmentsWithImages', { count: pasted.length }))
      } else {
        showToolNotice(t('notices.clipboardAttachmentsAdded', { count: pasted.length }))
      }
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('notices.clipboardAttachmentFailed'))
    } finally {
      setIsPickingAttachment(false)
    }
  }

  function referenceKnowledgeNote(note: KnowledgeNote) {
    const reference: KnowledgeReference = {
      id: note.id,
      title: note.title,
      content: note.content
    }

    setPendingKnowledgeRefs((current) => {
      if (current.some((item) => item.id === reference.id)) return current
      return [...current, reference].slice(0, 8)
    })
    showToolNotice(t('notices.knowledgeReferenced', { title: note.title }))
  }

  function removePendingKnowledgeRef(id: string) {
    setPendingKnowledgeRefs((current) => current.filter((reference) => reference.id !== id))
  }

  function addQuoteReference(content: string) {
    const normalized = content.replace(/\r\n/g, '\n').trim()
    if (!normalized) return

    setPendingQuoteRefs((current) => {
      if (current.some((reference) => reference.content.trim() === normalized)) return current

      return [
        ...current,
        {
          id: createId('quote'),
          title: getQuoteReferenceTitle(normalized),
          content: normalized
        }
      ].slice(-6)
    })
  }

  function removePendingQuoteRef(id: string) {
    setPendingQuoteRefs((current) => current.filter((reference) => reference.id !== id))
  }

  async function captureComposerScreenshot() {
    if (isPickingAttachment) return

    setIsPickingAttachment(true)
    try {
      showToolNotice(t('notices.screenshotOpened'))
      const screenshot = await window.gllm.captureScreenshot()
      if (!screenshot) {
        showToolNotice(t('notices.noScreenshot'))
        return
      }

      setPendingAttachments((current) => [...current, screenshot].slice(0, 8))
      showToolNotice(screenshot.dataUrl ? t('notices.screenshotAdded') : t('notices.screenshotUnreadable'))
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('notices.screenshotFailed'))
    } finally {
      setIsPickingAttachment(false)
    }
  }

  function openAssistant(assistant: Assistant) {
    setDraftWorkspace(undefined)
    setActiveAssistantId(assistant.id)
    const existing = sortConversationsForSidebar(
      conversations.filter((conversation) => conversation.assistantId === assistant.id)
    )[0]
    selectConversation(existing?.id ?? null)
  }

  function openAssistantContextMenu(event: ReactMouseEvent, assistant: Assistant) {
    event.preventDefault()
    event.stopPropagation()
    const menuHeight = 126
    setAssistantContextMenu({
      x: Math.min(event.clientX, window.innerWidth - 190),
      y: Math.min(event.clientY, window.innerHeight - menuHeight - 8),
      assistantId: assistant.id
    })
  }

  function openConversationContextMenu(event: ReactMouseEvent, conversation: Conversation) {
    event.preventDefault()
    event.stopPropagation()
    const menuHeight = 86
    setConversationContextMenu({
      x: Math.min(event.clientX, window.innerWidth - 190),
      y: Math.min(event.clientY, window.innerHeight - menuHeight - 8),
      conversationId: conversation.id
    })
  }

  async function toggleConversationPin(conversation: Conversation) {
    setConversationContextMenu(null)
    const saved = await window.gllm.setConversationPinned(conversation.id, !conversation.pinnedAt)
    setConversations((current) => current.map((item) => (item.id === saved.id ? saved : item)))
  }

  async function setAssistantHidden(assistant: Assistant, hidden: boolean) {
    setAssistantContextMenu(null)
    if (hidden && visibleAssistants.length <= 1) {
      window.alert(t('assistantActions.keepOneVisible'))
      return
    }

    const saved = await window.gllm.saveAssistant({ ...assistant, hidden })
    const nextAssistants = assistants.map((item) => (item.id === saved.id ? saved : item))
    setAssistants(nextAssistants)
    if (!hidden && nextAssistants.every((item) => !item.hidden)) setHiddenAssistantsOpen(false)

    if (hidden && activeAssistantId === saved.id) {
      const replacement = sortAssistantsForSidebar(
        nextAssistants.filter((item) => !item.hidden),
        conversations
      )[0]
      if (replacement) openAssistant(replacement)
    }
  }

  async function deleteAssistantWithConfirmation(assistant: Assistant) {
    setAssistantContextMenu(null)
    if (!assistant.hidden && visibleAssistants.length <= 1) {
      window.alert(t('assistantActions.keepOneVisible'))
      return
    }

    const conversationCount = conversations.filter((conversation) => conversation.assistantId === assistant.id).length
    const displayAssistant = localizeAssistant(assistant)
    const confirmed = window.confirm(
      t('assistantActions.deleteConfirm', { name: displayAssistant.name, count: conversationCount })
    )
    if (!confirmed) return

    const wasActive = activeAssistantId === assistant.id
    for (const conversation of conversations.filter((item) => item.assistantId === assistant.id)) {
      window.gllm.cancelResponse(conversation.id)
      delete streamingConversationDraftsRef.current[conversation.id]
      discardConversationRun(conversation.id)
    }
    const state = await window.gllm.deleteAssistant(assistant.id)
    applyAppState(state)

    if (wasActive) {
      const replacement = sortAssistantsForSidebar(
        state.assistants.filter((item) => !item.hidden),
        state.conversations
      )[0]
      if (replacement) {
        setActiveAssistantId(replacement.id)
        const nextConversation = sortConversationsForSidebar(
          state.conversations.filter((conversation) => conversation.assistantId === replacement.id)
        )[0]
        selectConversation(nextConversation?.id ?? null)
      }
    }

    if (state.assistants.every((item) => !item.hidden)) setHiddenAssistantsOpen(false)
  }

  function startNewChat() {
    const selectedConversation = conversations.find((conversation) => conversation.id === activeConversationIdRef.current)
    if (selectedConversation?.assistantId === activeAssistant.id && selectedConversation.messages.length === 0) {
      showToolNotice(t('notices.blankConversationReady'))
      window.requestAnimationFrame(() => composerTextareaRef.current?.focus())
      return
    }

    const pendingDraft = newConversationDraftRef.current
    if (
      pendingDraft?.assistantId === activeAssistant.id &&
      pendingDraft.projectId === activeProjectId
    ) {
      selectConversation(pendingDraft.id)
      showToolNotice(t('notices.blankConversationReady'))
      window.requestAnimationFrame(() => composerTextareaRef.current?.focus())
      return
    }

    const reusableDraft = sortConversationsForSidebar(
      conversations.filter((conversation) =>
        conversation.assistantId === activeAssistant.id &&
        conversation.projectId === activeProjectId &&
        isPristineConversationDraft(conversation)
      )
    )[0]
    if (reusableDraft) {
      newConversationDraftRef.current = reusableDraft
      setDraftWorkspace(undefined)
      selectConversation(reusableDraft.id)
      showToolNotice(t('notices.blankConversationReady'))
      window.requestAnimationFrame(() => composerTextareaRef.current?.focus())
      return
    }

    const conversation = createConversation(activeAssistant, assistantDefaultProvider, activeProjectId)
    newConversationDraftRef.current = conversation
    setDraftWorkspace(undefined)
    setConversations((current) => [conversation, ...current])
    selectConversation(conversation.id)
    window.requestAnimationFrame(() => composerTextareaRef.current?.focus())
  }

  function openConversationModelSettings() {
    if (activeConversation) {
      setConversationModelOpen(true)
      return
    }

    const conversation = attachDraftWorkspace(
      createConversation(activeAssistant, assistantDefaultProvider, activeProjectId),
      draftWorkspace
    )
    setConversations((current) => [conversation, ...current])
    moveComposerSessionToConversation(conversation.id)
    selectConversation(conversation.id)
    void window.gllm.saveConversation(conversation)
    setDraftWorkspace(undefined)
    setConversationModelOpen(true)
  }

  async function removeConversation(id: string) {
    setConversationContextMenu(null)
    if (newConversationDraftRef.current?.id === id) newConversationDraftRef.current = null
    window.gllm.cancelResponse(id)
    delete streamingConversationDraftsRef.current[id]
    discardConversationRun(id)
    clearWorkspaceActivities(id)
    setWorkspaceApprovalPrompts((current) => current.filter((prompt) => prompt.conversationId !== id))
    const sessionKey = getComposerSessionKey(id, activeProjectId, activeAssistantId)
    setComposerDrafts((current) => {
      const next = { ...current }
      delete next[sessionKey]
      return next
    })
    setComposerAttachments((current) => {
      const next = { ...current }
      delete next[sessionKey]
      return next
    })
    setComposerQuoteRefs((current) => {
      const next = { ...current }
      delete next[sessionKey]
      return next
    })
    setComposerKnowledgeRefs((current) => {
      const next = { ...current }
      delete next[sessionKey]
      return next
    })
    persistComposerDraft(getComposerDraftStorageKey(sessionKey), '')
    const nextConversations = conversations.filter((conversation) => conversation.id !== id)
    setConversations(nextConversations)
    if (activeConversationId === id) {
      const next = sortConversationsForSidebar(
        nextConversations.filter((conversation) => conversation.assistantId === activeAssistantId)
      )[0]
      selectConversation(next?.id ?? null)
    }
    await window.gllm.deleteConversation(id)
  }

  function saveConversationUpdate(conversation: Conversation) {
    const nextConversation = withConversationTokens({ ...conversation, projectId: conversation.projectId ?? activeProjectId })
    streamingConversationDraftsRef.current = syncConversationUpdateIntoStreamingDrafts(
      streamingConversationDraftsRef.current,
      nextConversation
    )
    setConversations((current) => [nextConversation, ...current.filter((item) => item.id !== nextConversation.id)])
    void window.gllm.saveConversation(nextConversation)
  }

  /**
   * Record an answered question as a line in the conversation.
   *
   * The main process also writes this message, but it writes from its own copy
   * of the conversation while the renderer keeps saving its own — the answer was
   * reliably overwritten a few seconds later and the user saw nothing. Writing
   * it here puts the record into the copy that survives, and the shared message
   * id makes both writes the same message instead of a duplicate.
   */
  function recordInteractionAnswer(request: WorkspaceInteractionRequest, response: WorkspaceInteractionResponse) {
    if (activeConversation?.id !== request.conversationId) return
    const message = interactionAnswerMessage(request, response, i18n.language.startsWith('en') ? 'en' : 'zh')
    if (!message || activeConversation.messages.some((item) => item.id === message.id)) return
    saveConversationUpdate({
      ...activeConversation,
      messages: [...activeConversation.messages, message],
      updatedAt: Date.now()
    })
  }

  function changeActiveConversationModel(modelId: string) {
    const nextModelId = modelId.trim()
    if (!nextModelId) return
    if (activeConversation?.modelProviderId === conversationProvider.id && activeConversation.modelId === nextModelId) return

    const conversation = activeConversation ?? attachDraftWorkspace(
      createConversation(activeAssistant, conversationProvider, activeProjectId),
      draftWorkspace
    )
    const nextConversation: Conversation = {
      ...conversation,
      modelProviderId: conversationProvider.id,
      modelId: nextModelId,
      updatedAt: Date.now()
    }

    saveConversationUpdate(nextConversation)
    if (!activeConversation) {
      setDraftWorkspace(undefined)
      moveComposerSessionToConversation(nextConversation.id)
      selectConversation(nextConversation.id)
    }
    showToolNotice(t('notices.modelSwitched', { provider: conversationProvider.name, model: nextModelId }))
  }

  function changeActiveConversationReasoningEffort(reasoningEffort: ReasoningEffort) {
    if (activeConversation?.reasoningEffort === reasoningEffort) return

    const conversation = activeConversation ?? attachDraftWorkspace(
      createConversation(activeAssistant, conversationProvider, activeProjectId),
      draftWorkspace
    )
    const nextConversation: Conversation = {
      ...conversation,
      reasoningEffort,
      updatedAt: Date.now()
    }

    saveConversationUpdate(nextConversation)
    if (!activeConversation) {
      setDraftWorkspace(undefined)
      moveComposerSessionToConversation(nextConversation.id)
      selectConversation(nextConversation.id)
    }
  }

  function changeActiveConversationModelAndReasoning(modelId: string, reasoningEffort: ReasoningEffort) {
    const nextModelId = modelId.trim()
    if (!nextModelId) return

    const conversation = activeConversation ?? attachDraftWorkspace(
      createConversation(activeAssistant, conversationProvider, activeProjectId),
      draftWorkspace
    )
    const nextConversation: Conversation = {
      ...conversation,
      modelProviderId: conversationProvider.id,
      modelId: nextModelId,
      reasoningEffort,
      updatedAt: Date.now()
    }

    saveConversationUpdate(nextConversation)
    if (!activeConversation) {
      setDraftWorkspace(undefined)
      moveComposerSessionToConversation(nextConversation.id)
      selectConversation(nextConversation.id)
    }
  }

  async function changeActiveConversationWebSearchMode(nextMode: WebSearchMode) {
    if (!settings || webSearchMode === nextMode) return

    await saveSettings({ ...settings, webSearchMode: nextMode })
    const labelKey = nextMode === 'auto'
      ? 'app.webSearchModeAuto'
      : nextMode === 'on'
        ? 'app.webSearchModeOn'
        : 'app.webSearchModeOff'
    showToolNotice(t('app.webSearchModeChanged', { mode: t(labelKey) }))
  }

  function getSelectedTextForMessage(messageId: string): string {
    return getMessageSelectionForMessage(messageId)?.text ?? ''
  }

  function getMessageSelectionForMessage(messageId: string): MessageSelectionSnapshot | null {
    return getMessageSelectionSnapshot(document.querySelector(`[data-message-id="${messageId}"]`))
  }

  async function copyMessage(content: string) {
    try {
      await writePlainTextToClipboard(content)
      showToolNotice(t('notices.markdownCopied'))
    } catch {
      showToolNotice(t('notices.copyFailed'))
    }
  }

  function quoteMessage(message: ChatMessage) {
    const selectedText = getSelectedTextForMessage(message.id)
    addQuoteReference(selectedText || message.content)
    showToolNotice(selectedText ? t('notices.selectionQuoted') : t('notices.messageQuoted'))
  }

  function openSelectionContextMenu(event: ReactMouseEvent, message: ChatMessage) {
    if (openRenderedImageMenu(event)) return

    const selection = getMessageSelectionForMessage(message.id)
    if (!selection) {
      setSelectionMenu(null)
      return
    }

    event.preventDefault()
    setSelectionMenu({
      x: Math.min(event.clientX, window.innerWidth - 156),
      y: Math.min(event.clientY, window.innerHeight - 94),
      text: selection.text,
      html: selection.html
    })
  }

  async function copySelectionMenuText() {
    if (!selectionMenu) return

    try {
      await writeRichTextToClipboard(selectionMenu)
      showToolNotice(t('notices.richTextCopied'))
    } catch {
      showToolNotice(t('notices.copyFailed'))
    } finally {
      setSelectionMenu(null)
    }
  }

  function quoteSelectionMenuText() {
    if (!selectionMenu) return
    addQuoteReference(selectionMenu.text)
    setSelectionMenu(null)
    showToolNotice(t('notices.selectionQuoted'))
  }

  async function saveMessageToNote(message: ChatMessage) {
    if (!activeConversation) return

    const content = [message.content, message.translation ? `${t('notices.translationLabel')}:\n${message.translation}` : ''].filter(Boolean).join('\n\n')
    const title = content
      .split('\n')
      .find((line) => line.trim())
      ?.trim()
      .slice(0, 36) || t('notices.chatNote')
    const now = Date.now()
    const saved = await window.gllm.saveNote({
      id: createId('note'),
      projectId: activeProjectId,
      title,
      content,
      assistantId: activeAssistant.id,
      conversationId: activeConversation.id,
      messageId: message.id,
      createdAt: now,
      updatedAt: now
    })

    setNotes((current) => [saved, ...current.filter((note) => note.id !== saved.id)])
    showToolNotice(t('notices.savedToKnowledge'))
  }

  async function deleteNote(id: string) {
    await window.gllm.deleteNote(id)
    setNotes((current) => current.filter((note) => note.id !== id))
  }

  async function saveAssistantMemory(memory: AssistantMemory) {
    const saved = await window.gllm.saveMemory({ ...memory, projectId: memory.projectId ?? activeProjectId })
    setMemories((current) => [saved, ...current.filter((item) => item.id !== saved.id)])
    return saved
  }

  async function deleteAssistantMemory(id: string) {
    await window.gllm.deleteMemory(id)
    setMemories((current) => current.filter((memory) => memory.id !== id))
  }

  async function saveToolConfig(tool: ToolConfig) {
    const saved = await window.gllm.saveTool({ ...tool, projectId: tool.projectId ?? activeProjectId })
    setTools((current) => [saved, ...current.filter((item) => item.id !== saved.id)])
    return saved
  }

  async function deleteToolConfig(id: string) {
    await window.gllm.deleteTool(id)
    setTools((current) => current.filter((tool) => tool.id !== id))
  }

  async function saveSkillConfig(skill: SkillConfig) {
    const saved = await window.gllm.saveSkill({ ...skill, projectId: skill.projectId ?? activeProjectId })
    setSkills((current) => [saved, ...current.filter((item) => item.id !== saved.id)])
    return saved
  }

  async function deleteSkillConfig(id: string) {
    await window.gllm.deleteSkill(id)
    setSkills((current) => current.filter((skill) => skill.id !== id))
    setAssistants((current) => current.map((assistant) => ({
      ...assistant,
      skillIds: assistant.skillIds?.filter((skillId) => skillId !== id)
    })))
  }

  function translateMessage(message: ChatMessage) {
    if (!settings || !activeConversation) return
    if (isStreaming) {
      showToolNotice(t('notices.translateAfterResponse'))
      return
    }
    if (translatingMessageIds.includes(message.id)) return
    if (needsApiKey) {
      setSettingsOpen(true)
      return
    }

    const source = message.content.trim()
    if (!source) return

    const nextConversation: Conversation = withConversationTokens({
      ...activeConversation,
      messages: activeConversation.messages.map((item) => (item.id === message.id ? { ...item, translation: '' } : item)),
      updatedAt: Date.now()
    })
    const translationAssistant: Assistant = {
      ...activeAssistant,
      id: `${activeAssistant.id}_translator`,
      name: '翻译助手',
      title: '消息翻译',
      tone: '准确、自然',
      systemPrompt:
        '你是专业翻译助手。请只输出译文，不要解释，不要添加标题。如果原文是中文，翻译成自然英文；如果原文不是中文，翻译成自然中文。保留原文的段落结构、列表结构和专有名词。'
    }

    setTranslatingMessageIds((current) => (current.includes(message.id) ? current : [...current, message.id]))
    setConversations((current) => [nextConversation, ...current.filter((item) => item.id !== nextConversation.id)])
    streamingConversationDraftsRef.current[nextConversation.id] = nextConversation
    window.gllm.streamChat({
      conversationId: nextConversation.id,
      assistant: translationAssistant,
      provider: conversationProvider,
      messages: [createMessage('user', source)],
      settings,
      purpose: 'translation',
      targetMessageId: message.id
    })
  }

  function deleteMessage(messageId: string) {
    if (!activeConversation) return

    const messages = activeConversation.messages.filter((message) => message.id !== messageId)
    const firstUserMessage = messages.find((message) => message.role === 'user')
    const nextConversation: Conversation = {
      ...activeConversation,
      title: firstUserMessage?.content.slice(0, 28) || activeConversation.title,
      messages,
      updatedAt: Date.now()
    }

    saveConversationUpdate(nextConversation)
    showToolNotice(t('notices.messageDeleted'))
  }

  function editMessage(message: ChatMessage) {
    if (!activeConversation || isStreaming || !canResendEditedMessage(activeConversation.messages, message.id)) return
    setEditingMessageId(message.id)
    setEditingMessageContent(message.content)
  }

  function copyMessageToDraft(message: ChatMessage) {
    if (!canEditTranscriptMessage(message)) return
    setDraft(message.content)
    showToolNotice(t('app.copyToDraftNotice'))
    focusComposerInput()
  }

  function cancelMessageEdit() {
    setEditingMessageId(null)
    setEditingMessageContent('')
  }

  function resendEditedMessage(messageId: string) {
    if (!settings || isStreaming || !activeConversation) return
    if (needsApiKey) {
      setSettingsOpen(true)
      return
    }

    const messageIndex = activeConversation.messages.findIndex((message) => message.id === messageId)
    const originalMessage = activeConversation.messages[messageIndex]
    const content = editingMessageContent.trim()
    if (messageIndex < 0 || originalMessage?.role !== 'user' || !content) return
    if (!canResendEditedMessage(activeConversation.messages, messageId)) return

    const editedMessage = createMessage(
      'user',
      content,
      originalMessage.attachments,
      originalMessage.knowledgeRefs
    )
    const editedBranch = replaceUserMessageBranch(activeConversation, messageId, editedMessage)
    if (!editedBranch) return
    const { messages, projectMemory } = editedBranch
    const firstUserMessage = messages.find((message) => message.role === 'user')
    const nextConversation = withConversationTokens({
      ...activeConversation,
      title: firstUserMessage?.content.slice(0, 28) || activeConversation.title,
      messages,
      projectMemory,
      updatedAt: Date.now()
    })

    cancelMessageEdit()
    beginConversationRun(nextConversation.id)
    setMessageAutoFollow(true)
    saveConversationUpdate(nextConversation)
    if (usesWorkspaceAgent(nextConversation)) {
      void executeWorkspaceConversation(nextConversation, nextConversation.workspace, conversationProvider)
      return
    }
    streamingConversationDraftsRef.current[nextConversation.id] = nextConversation
    window.gllm.streamChat({
      conversationId: nextConversation.id,
      assistant: activeAssistant,
      assistantMemories: enabledAssistantMemories,
      assistantSkills: activeAssistantSkills,
      projectMemory: nextConversation.projectMemory,
      provider: conversationProvider,
      messages: nextConversation.messages,
      settings,
      reasoningEffort: nextConversation.reasoningEffort,
      ...getWebSearchRequestSettings(webSearchMode, nextConversation)
    })
  }

  async function executeWorkspaceConversation(
    nextConversation: Conversation,
    workspace: ConversationWorkspace,
    provider: ApiProvider,
    retryAttempts: MessageRetryAttempt[] = []
  ) {
    if (!settings) return
    const conversationId = nextConversation.id
    const goalTask = nextConversation.goalTask?.status === 'running' ? nextConversation.goalTask : undefined
    streamingConversationDraftsRef.current[conversationId] = nextConversation
    const responseStartedAt = conversationRunStatesRef.current[conversationId]?.startedAt ?? Date.now()
    clearWorkspaceActivities(conversationId)
    let outcome: 'completed' | 'error' = 'completed'
    try {
      const completedConversation = await window.gllm.runWorkspaceAgent({
        conversationId: nextConversation.id,
        goalId: goalTask?.id,
        retryAttempts,
        assistant: activeAssistant,
        assistantSkills: activeAssistantSkills,
        assistantTools: activeAssistantTools,
        availableAssistants: assistants,
        workspace,
        provider,
        messages: selectGoalContextMessages(nextConversation.messages, goalTask),
        settings,
        reasoningEffort: nextConversation.reasoningEffort,
        ...getWebSearchRequestSettings(webSearchMode, nextConversation),
        projectMemory: goalTask?.resolvedContextMode === 'isolated' ? undefined : nextConversation.projectMemory
      })
      streamingConversationDraftsRef.current[conversationId] = completedConversation
      const settledConversation = withPendingChoice(completedConversation)
      if (settledConversation !== completedConversation) void window.gllm.saveConversation(settledConversation)
      setConversations((current) => [settledConversation, ...current.filter((item) => item.id !== settledConversation.id)])
      const changedFiles = completedConversation.messages.at(-1)?.workspaceChangedFiles?.length ?? 0
      if (changedFiles > 0) showToolNotice(t('workspace.filesChanged', { count: changedFiles }))
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : t('workspaceErrors.unknown')
      if (rawMessage.includes(WORKSPACE_ALREADY_RUNNING)) {
        showToolNotice(formatWorkspaceError(rawMessage.replace(`${WORKSPACE_ALREADY_RUNNING}:`, '')))
        return
      }
      if (/任务已停止|AbortError|aborted/i.test(rawMessage)) {
        showToolNotice(t('workspace.generationStopped'))
        return
      }
      outcome = 'error'
      const message = formatWorkspaceError(rawMessage)
      const currentActivities = workspaceActivitiesRef.current[conversationId] ?? []
      const currentChangedFiles = workspaceChangedFilesRef.current[conversationId] ?? []
      const currentAttempt: MessageRetryAttempt = {
        attemptedAt: Date.now(),
        error: message,
        activities: currentActivities
      }
      const failedConversation = withConversationTokens({
        ...nextConversation,
        workspace,
        goalTask: goalTask
          ? {
              ...goalTask,
              status: 'failed',
              lastError: message,
              updatedAt: Date.now()
            }
          : nextConversation.goalTask,
        messages: [...nextConversation.messages, {
          ...createMessage('assistant', t('workspace.taskFailed', { message })),
          responseStartedAt,
          responseCompletedAt: Date.now(),
          error: message,
          workspaceActivities: currentActivities,
          workspaceChangedFiles: currentChangedFiles,
          workspaceArtifactRoot: workspace.rootPath,
          retryAttempts: [...retryAttempts, currentAttempt]
        }],
        updatedAt: Date.now()
      })
      streamingConversationDraftsRef.current[conversationId] = failedConversation
      setConversations((current) => [failedConversation, ...current.filter((item) => item.id !== failedConversation.id)])
      void window.gllm.saveConversation(failedConversation)
    } finally {
      delete streamingConversationDraftsRef.current[conversationId]
      setWorkspaceApprovalPrompts((current) => current.filter((prompt) => prompt.conversationId !== conversationId))
      completeConversationRun(conversationId, outcome)
    }
  }

  function regenerateMessage(messageId: string) {
    if (!settings || isStreaming || !activeConversation) return
    if (needsApiKey) {
      setSettingsOpen(true)
      return
    }

    const messageIndex = activeConversation.messages.findIndex((message) => message.id === messageId)
    if (messageIndex <= 0) {
      showToolNotice(t('notices.noRegenerateContext'))
      return
    }

    const message = activeConversation.messages[messageIndex]
    const messages = messagesForRegeneration(activeConversation.messages, messageId)
    if (!messages.some((message) => message.role === 'user')) {
      showToolNotice(t('notices.noUserQuestion'))
      return
    }

    const baseConversation: Conversation = {
      ...activeConversation,
      messages,
      updatedAt: Date.now()
    }
    const workspaceRetry = shouldRegenerateWithWorkspace(baseConversation, message)
    // A paused/failed goal must be marked running before its retry, otherwise
    // the run drops goalId and loads the checkpoint under a different key.
    const nextConversation: Conversation = workspaceRetry
      ? { ...baseConversation, goalTask: goalTaskForWorkspaceRetry(baseConversation.goalTask) }
      : baseConversation

    beginConversationRun(nextConversation.id)
    saveConversationUpdate(nextConversation)
    if (workspaceRetry) {
      const retryAttempts: MessageRetryAttempt[] = message.error
        ? message.retryAttempts?.length
          ? message.retryAttempts
          : [{ attemptedAt: message.createdAt, error: formatWorkspaceError(message.error), activities: message.workspaceActivities }]
        : []
      void executeWorkspaceConversation(nextConversation, baseConversation.workspace, conversationProvider, retryAttempts)
      return
    }
    streamingConversationDraftsRef.current[nextConversation.id] = nextConversation
    window.gllm.streamChat({
      conversationId: nextConversation.id,
      assistant: activeAssistant,
      assistantMemories: enabledAssistantMemories,
      assistantSkills: activeAssistantSkills,
      projectMemory: nextConversation.projectMemory,
      provider: conversationProvider,
      messages: nextConversation.messages,
      settings,
      reasoningEffort: nextConversation.reasoningEffort,
      ...getWebSearchRequestSettings(webSearchMode, nextConversation)
    })
  }

  function shouldPrepareLocalTask(text: string): boolean {
    return pendingAttachments.some((attachment) => attachment.localExecutable) &&
      /压缩|文件太大|附件太大|超出.{0,6}(限制|大小)|上传.{0,6}限制|不超过\s*\d+|最多\s*\d+|2097152|帮我弄一下|compress|too\s+large|size\s+limit|under\s+\d+|no\s+more\s+than\s+\d+/i.test(text)
  }

  function resumeWorkspaceTask() {
    if (!settings || isStreaming || !activeConversation || !usesWorkspaceAgent(activeConversation) || !hasUnfinishedWorkspaceTask(activeConversation)) return
    if (needsApiKey) {
      setSettingsOpen(true)
      return
    }
    if ((activeAssistant.status ?? 'active') !== 'active') {
      showToolNotice(t('notices.inactiveAssistant'))
      return
    }
    const latest = activeConversation.messages.at(-1)
    if (latest?.role === 'assistant') {
      regenerateMessage(latest.id)
      return
    }
    beginConversationRun(activeConversation.id)
    setMessageAutoFollow(true)
    void executeWorkspaceConversation(activeConversation, activeConversation.workspace, conversationProvider)
  }

  function cancelWorkspaceTask() {
    if (!activeConversation || !hasUnfinishedWorkspaceTask(activeConversation)) return
    if (!window.confirm(t('workspace.cancelTaskConfirm'))) return
    const cancelMessage = createMessage('assistant', t('workspace.cancelledMessage'))
    const nextConversation: Conversation = {
      ...activeConversation,
      messages: [...activeConversation.messages, cancelMessage],
      updatedAt: Date.now()
    }
    void window.gllm.removeWorkspaceCheckpoint(activeConversation.id)
    saveConversationUpdate(nextConversation)
    showToolNotice(t('workspace.cancelledNotice'))
  }

  function openWorkspaceArtifactMenu(event: ReactMouseEvent, rootPath: string, relativePath: string) {
    event.preventDefault()
    event.stopPropagation()
    setSelectionMenu(null)
    setImageAttachmentMenu(null)
    setWorkspaceArtifactMenu({
      x: Math.min(event.clientX, window.innerWidth - 230),
      y: Math.min(event.clientY, window.innerHeight - 70),
      rootPath,
      relativePath
    })
  }

  async function openWorkspaceArtifact(rootPath: string, relativePath: string) {
    try {
      await window.gllm.revealWorkspaceFile(rootPath, relativePath)
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('workspace.fileRevealFailed'))
    }
  }

  async function revealWorkspaceArtifact() {
    if (!workspaceArtifactMenu) return
    try {
      await openWorkspaceArtifact(workspaceArtifactMenu.rootPath, workspaceArtifactMenu.relativePath)
    } finally {
      setWorkspaceArtifactMenu(null)
    }
  }

  async function preparePendingLocalTask(text: string) {
    try {
      const plan = await window.gllm.prepareLocalFileTask(text, pendingAttachments.map((attachment) => attachment.id))
      setLocalTaskPlan(plan)
      setLocalTaskProgress(null)
      setLocalTaskResult(null)
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('localTask.prepareFailed'))
    }
  }

  async function executePendingLocalTask() {
    if (!localTaskPlan || localTaskRunning) return
    setLocalTaskRunning(true)
    setLocalTaskResult(null)
    try {
      const result = await window.gllm.executeLocalFileTask(localTaskPlan.id)
      setLocalTaskResult(result)
      const baseConversation =
        activeConversation?.assistantId === activeAssistant.id
          ? activeConversation
          : attachDraftWorkspace(
              createConversation(activeAssistant, assistantDefaultProvider, activeProjectId),
              draftWorkspace
            )
      const userMessage = createMessage('user', localTaskPlan.request, pendingAttachments)
      const successCount = result.artifacts.filter((artifact) => artifact.success).length
      const resultLines = result.artifacts.map((artifact) => {
        const sizeChange = artifact.outputSize === undefined
          ? formatAttachmentSize(artifact.originalSize)
          : `${formatAttachmentSize(artifact.originalSize)} → ${formatAttachmentSize(artifact.outputSize)}`
        return t('localTask.resultLine', {
          icon: artifact.success ? '✓' : '⚠',
          name: artifact.outputName ?? artifact.sourceName,
          size: sizeChange,
          message: artifact.message
        })
      })
      const assistantMessage = createMessage(
        'assistant',
        t('localTask.conversationSummary', {
          status: t(`localTask.status.${result.status}`),
          success: successCount,
          total: result.artifacts.length,
          results: resultLines.join('\n')
        })
      )
      const nextConversation = withConversationTokens({
        ...baseConversation,
        assistantId: activeAssistant.id,
        title: baseConversation.messages.length === 0 ? localTaskPlan.request.slice(0, 28) : baseConversation.title,
        messages: [...baseConversation.messages, userMessage, assistantMessage],
        updatedAt: Date.now()
      })
      selectConversation(nextConversation.id)
      setConversations((current) => [nextConversation, ...current.filter((item) => item.id !== nextConversation.id)])
      void window.gllm.saveConversation(nextConversation)
      if (!activeConversation && draftWorkspace) setDraftWorkspace(undefined)
      setPendingAttachments([])
      setDraft('')
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('localTask.executeFailed'))
    } finally {
      setLocalTaskRunning(false)
    }
  }

  function closeLocalTask() {
    if (localTaskRunning) return
    setLocalTaskPlan(null)
    setLocalTaskProgress(null)
    setLocalTaskResult(null)
  }

  async function confirmConversationWorkspace(approvalMode: NonNullable<ConversationWorkspace['approvalMode']>) {
    const rootPath = pendingWorkspaceRoot
    if (!rootPath) return
    setPendingWorkspaceRoot(null)
    try {
      const displayName = rootPath.split(/[\\/]/).filter(Boolean).at(-1) || t('workspace.defaultName')
      const workspace: ConversationWorkspace = {
        rootPath,
        displayName,
        permission: 'read-write',
        approvalMode,
        grantedAt: Date.now(),
        lastVerifiedAt: Date.now()
      }
      clearWorkspaceActivities()
      if (!activeConversation) {
        setDraftWorkspace(workspace)
        return
      }
      const nextConversation = { ...activeConversation, workspace, updatedAt: Date.now() }
      const saved = await window.gllm.saveConversation(nextConversation)
      setConversations((current) => [saved, ...current.filter((item) => item.id !== saved.id)])
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('workspace.bindFailed'))
    }
  }

  async function saveDesktopWorkspace(workspace: ConversationWorkspace) {
    if (!activeConversation) { setDraftWorkspace(workspace); return }
    const saved = await window.gllm.saveConversation({ ...activeConversation, workspace, updatedAt: Date.now() })
    setConversations(current => [saved, ...current.filter(item => item.id !== saved.id)])
    if (!workspace.browserAccess) await window.gllm.closeAgentBrowser(activeConversation.id)
  }

  async function changeConversationWorkspaceApproval(approvalMode: NonNullable<ConversationWorkspace['approvalMode']>, agentSettings?: WorkspaceAgentSettings, rememberGlobally = true) {
    if (!currentWorkspace) return
    const workspace = { ...currentWorkspace, ...agentSettings, approvalMode, lastVerifiedAt: Date.now() }
    // Assistant-level defaults are scoped to that assistant. Do not also write
    // the global capability fallback, which would leak the choice to others.
    if (rememberGlobally && settings) {
      const remembered = rememberCapabilities(settings, workspace)
      if (remembered !== settings) await saveSettings(remembered)
    }
    if (!activeConversation) {
      setDraftWorkspace(workspace)
      return
    }
    await saveDesktopWorkspace(workspace)
  }

  /**
   * The global permission switch. The main process is authoritative: it updates
   * the runtime policy map first, then persists the conversation and, when the
   * user asked to remember it, the default for new tasks.
   */
  async function changeAgentPermissionMode(mode: AgentPermissionMode) {
    setAgentPermissionMode(mode)
    let persisted = false
    if (activeConversation) {
      try {
        const change = await window.gllm.setAgentPermissionMode(activeConversation.id, mode)
        persisted = change.persisted
      } catch (error) {
        showToolNotice(error instanceof Error ? error.message : t('agentPermission.changeFailed'))
        return
      }
    }
    // No bound workspace yet (or a plain chat): keep the draft aligned and, when
    // the user asked to remember the choice, update the default for new tasks.
    if (!persisted) {
      // Keep the draft workspace's mode aligned with the picker so the derived
      // selector value cannot disagree with what will be enforced on first send.
      setDraftWorkspace((current) => current ? { ...current, approvalMode: mode } : current)
      if (settings?.rememberAgentPermission) {
        try {
          await saveSettings({ ...settings, agentPermissionMode: mode })
        } catch {
          // The selector already reflects the choice; persistence can retry later.
        }
      }
    }
  }

  async function acknowledgeFullAccess() {
    setFullAccessAcknowledged(true)
    try {
      setSettings(await window.gllm.acknowledgeFullAccess())
    } catch {
      // Acknowledgement is advisory; the runtime still enforces the hard limits.
    }
  }

  async function unlinkSingleFolder(sourcePath: string) {
    if (!currentWorkspace) return
    const session = composerSessionKey
    const { workspace: next, copyRelativePath } = unlinkFolder(currentWorkspace, sourcePath)
    if (copyRelativePath) {
      try {
        await window.gllm.unlinkWorkspaceFolder(currentWorkspace.rootPath, sourcePath, copyRelativePath)
      } catch (error) {
        showToolNotice(error instanceof Error ? error.message : t('workspaceFiles.unlinkFailed'))
        return
      }
    }
    if (composerSessionKeyRef.current !== session) return
    if (activeConversation) {
      try {
        const saved = await window.gllm.saveConversation({ ...activeConversation, workspace: next, updatedAt: Date.now() })
        setConversations(current => [saved, ...current.filter(item => item.id !== saved.id)])
      } catch (error) {
        showToolNotice(error instanceof Error ? error.message : t('workspaceFiles.unlinkFailed'))
        return
      }
    } else {
      setDraftWorkspace(next)
    }
    showToolNotice(t('workspaceFiles.folderUnlinked', { path: sourcePath }))
  }

  async function unbindConversationWorkspace() {
    clearWorkspaceActivities()
    if (!activeConversation) {
      setDraftWorkspace(undefined)
      return
    }
    window.gllm.cancelResponse(activeConversation.id)
    void window.gllm.closeAgentBrowser(activeConversation.id)
    for (const prompt of workspaceApprovalPrompts.filter(item => item.conversationId === activeConversation.id)) window.gllm.respondWorkspaceApproval(prompt.id, false)
    setWorkspaceApprovalPrompts(current => current.filter(item => item.conversationId !== activeConversation.id))
    for (const request of workspaceInteractions.filter(item => item.conversationId === activeConversation.id)) window.gllm.cancelWorkspaceInteraction(request.id)
    setWorkspaceInteractions(current => current.filter(item => item.conversationId !== activeConversation.id))
    setDraftWorkspace(undefined)
    const nextConversation = { ...activeConversation, workspace: undefined, updatedAt: Date.now() }
    try {
      const saved = await window.gllm.saveConversation(nextConversation)
      setConversations((current) => [saved, ...current.filter((item) => item.id !== saved.id)])
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('workspace.unbindFailed'))
    }
  }

  async function openWorkspaceDirectory(rootPath: string) {
    try {
      await window.gllm.openWorkspaceDirectory(rootPath)
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('workspace.openDirectoryFailed'))
    }
  }

  async function chooseGoalWorkspaceDirectory(): Promise<string | null> {
    try {
      return await window.gllm.chooseWorkspaceDirectory()
    } catch (error) {
      showToolNotice(error instanceof Error ? error.message : t('workspace.bindFailed'))
      return null
    }
  }

  async function startGoalMode(value: GoalSetupValue) {
    if (!settings || isStreaming) return
    if ((activeAssistant.status ?? 'active') !== 'active') {
      showToolNotice(t('notices.inactiveAssistant'))
      return
    }
    if (needsApiKey) {
      setSettingsOpen(true)
      return
    }
    const now = Date.now()
    const displayName = value.rootPath.split(/[\\/]/).filter(Boolean).at(-1) || t('workspace.defaultName')
    const workspace: ConversationWorkspace = {
      ...(currentWorkspace?.rootPath === value.rootPath ? currentWorkspace : {}),
      rootPath: value.rootPath,
      displayName,
      permission: 'read-write',
      approvalMode: value.approvalMode,
      grantedAt: currentWorkspace?.rootPath === value.rootPath ? currentWorkspace.grantedAt : now,
      lastVerifiedAt: now
    }
    const goalTask: GoalTask = {
      id: createId('goal'),
      goal: value.goal,
      acceptanceCriteria: value.acceptanceCriteria,
      status: 'running',
      webSearchMode: value.webSearchMode,
      webSearchScope: value.webSearchScope,
      webSearchDomains: value.webSearchDomains,
      contextMode: value.contextMode,
      resolvedContextMode: resolveGoalContextMode(
        value.contextMode,
        value.goal,
        value.acceptanceCriteria,
        activeConversation?.goalTask,
        activeConversation?.messages ?? []
      ),
      runCount: 1,
      startedAt: now,
      lastRunStartedAt: now,
      updatedAt: now
    }
    const baseConversation = activeConversation ?? createConversation(activeAssistant, assistantDefaultProvider, activeProjectId)
    const goalMessage = createMessage('user', t('goalMode.executionPrompt', {
      goal: value.goal,
      criteria: value.acceptanceCriteria || t('goalMode.inferAcceptance')
    }))
    goalTask.contextStartMessageId = goalMessage.id
    const nextConversation = withConversationTokens({
      ...baseConversation,
      assistantId: activeAssistant.id,
      workspace,
      goalTask,
      title: value.goal.slice(0, 28),
      messages: [...baseConversation.messages, goalMessage],
      updatedAt: now
    })

    setGoalSetupOpen(false)
    setDraft('')
    setDraftWorkspace(undefined)
    if (!activeConversation) moveComposerSessionToConversation(nextConversation.id, true)
    beginConversationRun(nextConversation.id)
    selectConversation(nextConversation.id)
    setConversations((current) => [nextConversation, ...current.filter((item) => item.id !== nextConversation.id)])
    void window.gllm.saveConversation(nextConversation)
    await executeWorkspaceConversation(nextConversation, workspace, activeConversation ? conversationProvider : assistantDefaultProvider)
  }

  function setGoalTaskStatus(status: 'paused' | 'stopped') {
    if (!activeConversation?.goalTask) return
    if (isStreaming) window.gllm.cancelResponse(activeConversation.id)
    const nextConversation: Conversation = {
      ...activeConversation,
      goalTask: {
        ...activeConversation.goalTask,
        status,
        updatedAt: Date.now(),
        completedAt: status === 'stopped' ? Date.now() : undefined
      },
      updatedAt: Date.now()
    }
    discardConversationRun(activeConversation.id)
    saveConversationUpdate(nextConversation)
    showToolNotice(t(status === 'paused' ? 'goalMode.pausedNotice' : 'goalMode.stoppedNotice'))
  }

  function clearGoalTask() {
    if (!activeConversation?.goalTask || !window.confirm(t('goalMode.confirmClear'))) return
    const currentConversation = streamingConversationDraftsRef.current[activeConversation.id] ?? activeConversation
    if (isConversationRunning(conversationRunStatesRef.current, activeConversation.id)) {
      window.gllm.cancelResponse(activeConversation.id)
    }
    const nextConversation: Conversation = {
      ...currentConversation,
      goalTask: undefined,
      updatedAt: Date.now()
    }
    discardConversationRun(activeConversation.id)
    saveConversationUpdate(nextConversation)
    showToolNotice(t('goalMode.clearedNotice'))
  }

  async function resumeGoalTask() {
    if (!settings || isStreaming || !activeConversation?.goalTask || !activeConversation.workspace) return
    if ((activeAssistant.status ?? 'active') !== 'active') {
      showToolNotice(t('notices.inactiveAssistant'))
      return
    }
    if (needsApiKey) {
      setSettingsOpen(true)
      return
    }
    const now = Date.now()
    const goalTask: GoalTask = {
      ...activeConversation.goalTask,
      status: 'running',
      runCount: activeConversation.goalTask.runCount + 1,
      lastRunStartedAt: now,
      updatedAt: now,
      completedAt: undefined,
      lastError: undefined
    }
    const resumeMessage = createMessage('user', t('goalMode.resumePrompt', {
      goal: goalTask.goal,
      criteria: goalTask.acceptanceCriteria || t('goalMode.inferAcceptance')
    }))
    const nextConversation = withConversationTokens({
      ...activeConversation,
      goalTask,
      messages: [...activeConversation.messages, resumeMessage],
      updatedAt: now
    })
    beginConversationRun(nextConversation.id)
    setMessageAutoFollow(true)
    saveConversationUpdate(nextConversation)
    await executeWorkspaceConversation(nextConversation, activeConversation.workspace, conversationProvider)
  }

  async function launchGoalFromAssessment(
    conversation: Conversation,
    workspace: ConversationWorkspace,
    provider: ApiProvider,
    result: GoalAssessResult,
    assumptions: string[]
  ) {
    if (!settings) return
    const now = Date.now()
    const goal = result.goal.trim() || conversation.goalDraft?.latestInput || ''
    if (!goal) return
    const criteria = result.acceptanceCriteria.trim() || t('goalMode.inferAcceptance')
    const goalTask: GoalTask = {
      id: createId('goal'),
      goal,
      acceptanceCriteria: criteria,
      status: 'running',
      contextMode: 'auto',
      resolvedContextMode: resolveGoalContextMode('auto', goal, criteria, conversation.goalTask, conversation.messages),
      assumptions,
      runCount: 1,
      startedAt: now,
      lastRunStartedAt: now,
      updatedAt: now
    }
    const goalMessage = createMessage('user', t('goalMode.executionPrompt', { goal, criteria }))
    goalTask.contextStartMessageId = goalMessage.id
    const nextConversation = withConversationTokens({
      ...conversation,
      goalDraft: undefined,
      goalTask,
      workspace,
      title: conversation.messages.length === 0 ? goal.slice(0, 28) : conversation.title,
      messages: [...conversation.messages, goalMessage],
      updatedAt: now
    })
    const nextWithTask = escalateConversationTask(nextConversation, workspace, goal, {
      goalTaskId: goalTask.id,
      originMessageId: goalMessage.id,
      now
    })
    setGoalModeArmed(false)
    setDraft('')
    setDraftWorkspace(undefined)
    if (!activeConversation) moveComposerSessionToConversation(nextWithTask.id, true)
    beginConversationRun(nextWithTask.id)
    setMessageAutoFollow(true)
    selectConversation(nextWithTask.id)
    setConversations((current) => [nextWithTask, ...current.filter((item) => item.id !== nextWithTask.id)])
    void window.gllm.saveConversation(nextWithTask)
    if (assumptions.length > 0) showToolNotice(t('goalMode.launchedWithAssumptions', { count: assumptions.length }))
    await executeWorkspaceConversation(nextWithTask, workspace, provider)
  }

  async function runGoalFlow(
    nextConversation: Conversation,
    workspace: ConversationWorkspace,
    provider: ApiProvider,
    userText: string
  ) {
    if (!settings) return
    const token = ++goalFlowTokenRef.current
    const priorDraft = nextConversation.goalDraft
    const round = priorDraft?.status === 'clarifying' ? priorDraft.round + 1 : 0
    const askedQuestions = Array.from(new Set([
      ...(priorDraft?.askedQuestions ?? []),
      ...(priorDraft?.questions ?? [])
    ].map((question) => question.trim()).filter(Boolean)))
    setGoalAssessing(true)
    goalAssessingRef.current = true
    let launched = false
    try {
      const result = await window.gllm.assessGoal({
        provider,
        settings,
        messages: nextConversation.messages,
        latestInput: userText,
        round,
        alreadyAsked: askedQuestions,
        language: settings.language
      })
      if (token !== goalFlowTokenRef.current) { completeConversationRun(nextConversation.id, 'completed'); return }
      const assumptions = [...(result.assumptions ?? [])]
      if (result.error) assumptions.push(t('goalMode.assessmentFallback'))
      if (result.sufficient || result.error) {
        launched = true
        await launchGoalFromAssessment(nextConversation, workspace, provider, result, assumptions)
        return
      }
      const choices = result.choices ?? []
      const questions = result.questions.length > 0 ? result.questions : (choices.length > 0 ? [] : [t('goalMode.clarifyGeneric')])
      const lines = [
        t('goalMode.clarifyIntro'),
        ...questions.map((question, index) => `${index + 1}. ${question}`),
        ...choices.map((choice) => `• ${choice.text}${choice.options.length ? `（${choice.options.join(' / ')}）` : ''}`)
      ]
      const clarificationText = lines.filter(Boolean).join('\n')
      const assistantMessage = createMessage('assistant', clarificationText)
      const draft: GoalDraft = {
        status: 'clarifying',
        latestInput: userText,
        goal: result.goal || userText,
        acceptanceCriteria: result.acceptanceCriteria,
        scope: result.scope,
        constraints: result.constraints,
        questions,
        choices,
        askedQuestions: Array.from(new Set([...askedQuestions, ...questions, ...choices.map((choice) => choice.text)])),
        round,
        assumptions: result.assumptions,
        changed: result.changed,
        updatedAt: Date.now()
      }
      const updated = withConversationTokens({
        ...nextConversation,
        goalDraft: draft,
        messages: [...nextConversation.messages, assistantMessage],
        updatedAt: Date.now()
      })
      streamingConversationDraftsRef.current[updated.id] = updated
      setConversations((current) => [updated, ...current.filter((item) => item.id !== updated.id)])
      void window.gllm.saveConversation(updated)
      showToolNotice(t('goalMode.clarifyingNotice'))
    } catch (error) {
      if (token !== goalFlowTokenRef.current) return
      launched = true
      const fallback: GoalAssessResult = {
        sufficient: true,
        goal: userText,
        acceptanceCriteria: '',
        questions: [],
        assumptions: [],
        changed: false,
        error: error instanceof Error ? error.message : String(error)
      }
      await launchGoalFromAssessment(nextConversation, workspace, provider, fallback, [t('goalMode.assessmentFallback')])
    } finally {
      setGoalAssessing(false)
      goalAssessingRef.current = false
      if (!launched && token === goalFlowTokenRef.current) completeConversationRun(nextConversation.id, 'completed')
    }
  }

  function cancelGoalMode() {
    if (goalAssessingRef.current && activeConversation) {
      completeConversationRun(activeConversation.id, 'completed')
    }
    goalFlowTokenRef.current += 1
    setGoalModeArmed(false)
    setGoalAssessing(false)
    goalAssessingRef.current = false
    if (activeConversation?.goalDraft) {
      const updated = withConversationTokens({ ...activeConversation, goalDraft: undefined, updatedAt: Date.now() })
      saveConversationUpdate(updated)
    }
    showToolNotice(t('goalMode.modeCancelled'))
  }

  function answerGoalChoice(choice: GoalChoice, selection: string[]) {
    if (selection.length === 0) return
    const answer = selection.length === 1
      ? t('goalMode.choiceAnswer', { question: choice.text, option: selection[0] })
      : t('goalMode.choiceAnswerMulti', { question: choice.text, options: selection.join('、') })
    void sendMessage(answer)
  }

  function focusComposerInput() {
    const textarea = composerRef.current?.querySelector('textarea')
    textarea?.focus()
  }

  async function sendMessage(content = draft, queued?: QueuedDraft, baseOverride?: Conversation) {
    if (isConversationRunning(conversationRunStatesRef.current, activeConversation?.id)) {
      if (!settings || isPickingAttachment || preparingWorkspaceRef.current) return
      const text = content.trim()
      if (!text && !pendingAttachments.length && !pendingQuoteRefs.length && !pendingKnowledgeRefs.length) return
      updateQueuedMessages(enqueueMessage(queuedMessagesRef.current, queuedKeyFor(activeConversation?.id), {
        id: crypto.randomUUID(),
        text,
        payload: {
          attachments: queued?.attachments ?? pendingAttachments,
          quoteRefs: queued?.quoteRefs ?? pendingQuoteRefs,
          knowledgeRefs: queued?.knowledgeRefs ?? pendingKnowledgeRefs
        } as QueuedDraft
      }))
      setDraft('')
      setPendingAttachments([])
      setPendingQuoteRefs([])
      setPendingKnowledgeRefs([])
      showToolNotice(t('app.messageQueued'))
      return
    }
    if (!settings || isPickingAttachment || preparingWorkspaceRef.current) return
    flushComposerDraftPersist(getComposerDraftStorageKey(composerSessionKey))
    if (getSkillInstallIntent(content)) {
      await installConversationSkill(content.trim())
      return
    }
    if ((activeAssistant.status ?? 'active') !== 'active') {
      showToolNotice(t('assistantSettings.inactiveNotice'))
      setAssistantSettingsOpen(true)
      return
    }
    const candidateText = content.trim()
    if (shouldPrepareLocalTask(candidateText)) {
      await preparePendingLocalTask(candidateText)
      return
    }
    if (needsApiKey) {
      setSettingsOpen(true)
      return
    }

    const text = content.trim()
    const contextRefs = [...(queued?.quoteRefs ?? pendingQuoteRefs), ...(queued?.knowledgeRefs ?? pendingKnowledgeRefs)]
    if (!text && pendingAttachments.length === 0 && contextRefs.length === 0) return
    const messageText =
      text ||
      (pendingQuoteRefs.length > 0
        ? t('notices.answerWithQuote')
        : pendingKnowledgeRefs.length > 0
          ? t('notices.answerWithKnowledge')
        : pendingAttachments.some((attachment) => attachment.kind === 'image')
          ? t('notices.analyzeImage')
          : t('notices.analyzeAttachment'))

    const baseConversation = baseOverride
      ?? (activeConversation?.assistantId === activeAssistant.id
        ? activeConversation
        : newConversationDraftRef.current?.assistantId === activeAssistant.id && newConversationDraftRef.current.projectId === activeProjectId
          ? newConversationDraftRef.current : createConversation(activeAssistant, assistantDefaultProvider, activeProjectId))
    const queuedAttachments = queued?.attachments ?? pendingAttachments
    const decision = decideEscalation(baseConversation, text, {
      goalModeArmed,
      hasAttachments: queuedAttachments.length > 0
    })
    let requestWorkspace = baseOverride?.workspace ?? currentWorkspace
    if (!requestWorkspace && (decision.allocateWorkspace || queuedAttachments.length > 0)) {
      preparingWorkspaceRef.current = true
      try { requestWorkspace = await window.gllm.ensureConversationWorkspace(baseConversation.id, baseConversation.projectId) }
      catch (error) { showToolNotice(error instanceof Error ? error.message : String(error)); return }
      finally { preparingWorkspaceRef.current = false }
    }
    // The permission picker is the single source of truth for a run. A
    // project-derived workspace hardcodes 'ask', so carry the user's selected
    // mode into the workspace before it is persisted. Otherwise the toolbar
    // flips back to "request approval" and the agent downgrades on the first
    // message of a fresh conversation that had selected full access.
    requestWorkspace = withApprovalMode(requestWorkspace, agentPermissionMode) ?? requestWorkspace
    let attachments = queuedAttachments
    preparingWorkspaceRef.current = true
    try { if (requestWorkspace && attachments.length) attachments = await window.gllm.importWorkspaceAttachments(requestWorkspace.rootPath, attachments) }
    catch (error) { showToolNotice(error instanceof Error ? error.message : String(error)); return }
    finally { preparingWorkspaceRef.current = false }
    const knowledgeRefs = contextRefs
    const userMessage = createMessage('user', messageText, attachments, knowledgeRefs)
    let nextConversation: Conversation = withConversationTokens({
      ...baseConversation,
      workspace: requestWorkspace,
      assistantId: activeAssistant.id,
      title: baseConversation.messages.length === 0 ? messageText.slice(0, 28) : baseConversation.title,
      messages: [...baseConversation.messages, userMessage],
      pendingChoice: undefined,
      pendingEscalation: decision.askToEscalate
        ? { title: decision.title, messageId: userMessage.id, createdAt: Date.now() }
        : undefined,
      updatedAt: Date.now()
    })
    const isLegacyWorkspace = Boolean(!baseConversation.tasks?.length && !baseConversation.activeTaskId && requestWorkspace)
    if (requestWorkspace && !baseConversation.activeTaskId && !isLegacyWorkspace && !goalModeArmed && decision.allocateWorkspace) {
      nextConversation = escalateConversationTask(nextConversation, requestWorkspace, decision.title, {
        originMessageId: userMessage.id
      })
    } else if (isLegacyWorkspace) {
      nextConversation = { ...nextConversation, activeTaskId: 'legacy-workspace' }
    } else if (!requestWorkspace) {
      nextConversation = { ...nextConversation, activeTaskId: undefined, escalationDismissed: undefined }
    }

    if (!activeConversation) moveComposerSessionToConversation(nextConversation.id, true)
    setDraft('')
    setPendingAttachments([])
    setPendingQuoteRefs([])
    setPendingKnowledgeRefs([])
    if (!decision.askToEscalate) beginConversationRun(nextConversation.id)
    if (newConversationDraftRef.current?.id === nextConversation.id) newConversationDraftRef.current = null
    selectConversation(nextConversation.id)
    setConversations((current) => [nextConversation, ...current.filter((item) => item.id !== nextConversation.id)])
    void window.gllm.saveConversation(nextConversation)
    if (decision.askToEscalate) return
    const goalProvider = activeConversation?.assistantId === activeAssistant.id ? conversationProvider : assistantDefaultProvider
    if (goalModeArmed || nextConversation.goalDraft?.status === 'clarifying') {
      if (!requestWorkspace) return
      if (!activeConversation) setDraftWorkspace(undefined)
      await runGoalFlow(nextConversation, requestWorkspace, goalProvider, messageText)
      return
    }
    if (usesWorkspaceAgent(nextConversation)) {
      if (!activeConversation) setDraftWorkspace(undefined)
      await executeWorkspaceConversation(nextConversation, nextConversation.workspace, goalProvider)
      return
    }
    streamingConversationDraftsRef.current[nextConversation.id] = nextConversation
    window.gllm.streamChat({
      conversationId: nextConversation.id,
      assistant: activeAssistant,
      assistantMemories: enabledAssistantMemories,
      assistantSkills: activeAssistantSkills,
      projectMemory: nextConversation.projectMemory,
      provider: activeConversation?.assistantId === activeAssistant.id ? conversationProvider : assistantDefaultProvider,
      messages: nextConversation.messages,
      settings,
      reasoningEffort: nextConversation.reasoningEffort,
      ...getWebSearchRequestSettings(webSearchMode, nextConversation)
    })
  }

  sendMessageRef.current = sendMessage
  activeConversationRef.current = activeConversation ?? undefined
  if (!queuedPumpRef.current) {
    queuedPumpRef.current = createQueuedMessagePump<QueuedDraft>({
      getQueues: () => queuedMessagesRef.current,
      setQueues: (queues) => {
        queuedMessagesRef.current = queues
        setQueuedDrafts(queues)
      },
      getKey: () => activeConversationIdRef.current ?? newConversationDraftRef.current?.id ?? 'draft',
      isRunning: (key) => isConversationRunning(conversationRunStatesRef.current, key),
      loadAuthoritative: async (key) => {
        const localDraft = streamingConversationDraftsRef.current[key]
        for (let attempt = 0; attempt < 6; attempt += 1) {
          const state = await window.gllm.getState()
          const found = state.conversations.find((item) => item.id === key)
          if (found && (!localDraft || found.messages.length >= localDraft.messages.length)) return found
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        const state = await window.gllm.getState()
        return state.conversations.find((item) => item.id === key)
      },
      localConversation: (key) => streamingConversationDraftsRef.current[key]
        ?? (activeConversationRef.current?.id === key ? activeConversationRef.current : undefined),
      send: async (text, payload, base) => {
        const send = sendMessageRef.current
        if (!send) throw new Error('Composer is not ready')
        await send(text, payload, base)
      }
    })
  }

  async function resolveEscalationChoice(createWorkspace: boolean) {
    if (!activeConversation?.pendingEscalation || !settings || isStreaming) return
    const pending = activeConversation.pendingEscalation
    let conversation: Conversation = {
      ...activeConversation,
      pendingEscalation: undefined,
      escalationDismissed: createWorkspace ? undefined : true,
      updatedAt: Date.now()
    }
    if (createWorkspace) {
      preparingWorkspaceRef.current = true
      let workspace: ConversationWorkspace
      try { workspace = await window.gllm.ensureConversationWorkspace(conversation.id, conversation.projectId) }
      catch (error) { showToolNotice(error instanceof Error ? error.message : String(error)); return }
      finally { preparingWorkspaceRef.current = false }
      workspace = withApprovalMode(workspace, agentPermissionMode) ?? workspace
      conversation = escalateConversationTask(conversation, workspace, pending.title, { originMessageId: pending.messageId })
    }
    beginConversationRun(conversation.id)
    selectConversation(conversation.id)
    setConversations((current) => [conversation, ...current.filter((item) => item.id !== conversation.id)])
    void window.gllm.saveConversation(conversation)
    if (createWorkspace && conversation.workspace) {
      await executeWorkspaceConversation(conversation, conversation.workspace, conversationProvider)
      return
    }
    streamingConversationDraftsRef.current[conversation.id] = conversation
    window.gllm.streamChat({
      conversationId: conversation.id,
      assistant: activeAssistant,
      assistantMemories: enabledAssistantMemories,
      assistantSkills: activeAssistantSkills,
      projectMemory: conversation.projectMemory,
      provider: conversationProvider,
      messages: conversation.messages,
      settings,
      reasoningEffort: conversation.reasoningEffort,
      ...getWebSearchRequestSettings(webSearchMode, conversation)
    })
  }

  function handleActivateTask(taskId: string) {
    if (!activeConversation || isStreaming) return
    const next = activateConversationTask(activeConversation, taskId)
    setDraftWorkspace(undefined)
    setConversations((current) => [next, ...current.filter((item) => item.id !== next.id)])
    void window.gllm.saveConversation(next)
  }

  function handleBackToChat() {
    if (!activeConversation || isStreaming) return
    const next = deactivateConversationTask(activeConversation)
    setDraftWorkspace(undefined)
    setConversations((current) => [next, ...current.filter((item) => item.id !== next.id)])
    void window.gllm.saveConversation(next)
  }

  async function installConversationSkill(content: string) {
    if (skillInstallationRef.current) {
      showToolNotice(t('skillInstall.installing'))
      return
    }
    const base = activeConversation?.assistantId === activeAssistant.id
      ? activeConversation : createConversation(activeAssistant, assistantDefaultProvider, activeProjectId)
    const pending = prepareSkillInstallationConversation({
      ...base, workspace: currentWorkspace,
      title: base.messages.length ? base.title : content.slice(0, 28),
      messages: [...base.messages, createMessage('user', content, pendingAttachments, [...pendingQuoteRefs, ...pendingKnowledgeRefs])]
    })
    skillInstallationRef.current = pending
    if (!activeConversation) moveComposerSessionToConversation(pending.id, true)
    selectConversation(pending.id)
    if (newConversationDraftRef.current?.id === pending.id) newConversationDraftRef.current = null
    const updateConversation = (next: Conversation) => {
      if (next.projectId !== activeProjectIdRef.current) return
      setConversations((current) => [next, ...current.filter((item) => item.id !== next.id)])
    }
    updateConversation(pending)
    setDraft('')
    setPendingAttachments([])
    setPendingQuoteRefs([])
    setPendingKnowledgeRefs([])
    beginConversationRun(pending.id)
    let outcome: 'completed' | 'error' = 'error'
    try {
      const result = await window.gllm.installSkillFromConversation(pending)
      if (result.capabilities.projectId === activeProjectIdRef.current) {
        setAssistants(result.capabilities.assistants)
        setSkills(result.capabilities.skills)
      }
      updateConversation(result.conversation)
      outcome = 'completed'
    } catch (error) {
      updateConversation(await saveSkillInstallationFailure(pending, error))
    } finally {
      skillInstallationRef.current = null
      completeConversationRun(pending.id, outcome)
    }
  }

  function stopGenerating() {
    if (!isStreaming || !activeConversation) return
    if (skillInstallationRef.current?.id === activeConversation.id) {
      window.gllm.cancelResponse(activeConversation.id)
      return
    }
    window.gllm.cancelResponse(activeConversation.id)
    const responseStartedAt = conversationRunStatesRef.current[activeConversation.id]?.startedAt
    const stoppedWebSearchConversation = stopConversationWebSearch(activeConversation)
    const lastAssistantIndex = stoppedWebSearchConversation.messages.findLastIndex((message) => message.role === 'assistant')
    const stoppedConversation = lastAssistantIndex >= 0
      ? {
          ...stoppedWebSearchConversation,
          messages: stoppedWebSearchConversation.messages.map((message, index) => index === lastAssistantIndex
            ? {
                ...message,
                responseStartedAt: message.responseStartedAt ?? responseStartedAt,
                responseCompletedAt: message.responseCompletedAt ?? Date.now()
              }
            : message),
          updatedAt: Date.now()
        }
      : stoppedWebSearchConversation
    const finalConversation: Conversation = stoppedConversation.goalTask
      ? {
          ...stoppedConversation,
          goalTask: {
            ...stoppedConversation.goalTask,
            status: 'paused',
            updatedAt: Date.now()
          }
        }
      : stoppedConversation
    streamingConversationDraftsRef.current[activeConversation.id] = finalConversation
    setConversations((current) => current.map((conversation) =>
      conversation.id === finalConversation.id ? finalConversation : conversation
    ))
    void window.gllm.saveConversation(finalConversation)
    discardConversationRun(activeConversation.id)
    if (finalConversation.goalTask) showToolNotice(t('goalMode.pausedNotice'))
  }

  async function saveSettings(next: AppSettings) {
    const saved = await window.gllm.saveSettings(next)
    setSettings(saved)
    return saved
  }

  async function acceptUserAgreement() {
    if (!settings) return

    const saved = await saveSettings({
      ...settings,
      setupCompleted: true
    })
    setAgreementOpen(false)

    const provider = getProviderById(saved.activeProviderId, providers)
    if (!saved.loginPromptDismissed && isManagedGllmProvider(provider) && !provider.apiKey) {
      setFirstRunSignInOpen(true)
    } else if (isProviderApiKeyMissing(provider) && !isManagedGllmProvider(provider)) {
      setSettingsOpen(true)
    }
  }

  async function respondFirstRunSignIn(signIn: boolean) {
    if (!settings) return
    setFirstRunSignInOpen(false)
    await saveSettings({ ...settings, loginPromptDismissed: true })
    if (signIn) {
      void window.gllm.connectGllm().catch(() => {})
    }
  }

  async function respondGoldThemeOffer(switchToGold: boolean) {
    if (!settings) return
    setGoldThemeOfferOpen(false)
    if (switchToGold) {
      await saveSettings({ ...settings, theme: 'gold', goldThemeOfferDismissed: true })
      void checkThemeEntitlement().catch(() => {})
    } else {
      await saveSettings({ ...settings, goldThemeOfferDismissed: true })
    }
  }

  async function recoverExistingDataDirectory() {
    try {
      const result = await window.gllm.chooseExistingDataDirectory()
      if (!result) return

      setDataLocation(result.info)
      const shouldRestart = window.confirm(t('storage.confirmRecoverRestart', { message: result.message }))
      if (shouldRestart) {
        await window.gllm.relaunchApp()
      }
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error))
    }
  }

  async function saveProvider(next: ApiProvider) {
    const saved = await window.gllm.saveProvider(next)
    const nextProviders = [saved, ...providers.filter((provider) => provider.id !== saved.id)]
    setProviders(nextProviders)
    return saved
  }

  async function checkProvider(next: ApiProvider): Promise<ProviderCheckResult> {
    return window.gllm.checkProvider(next)
  }

  async function refreshProviderModels(next: ApiProvider) {
    const saved = await window.gllm.refreshProviderModels(next)
    const nextProviders = [saved, ...providers.filter((provider) => provider.id !== saved.id)]
    setProviders(nextProviders)
    return saved
  }

  async function deleteProvider(id: string) {
    await window.gllm.deleteProvider(id)
    const nextProviders = providers.filter((provider) => provider.id !== id)
    setProviders(nextProviders)
    setSettings((current) => (current?.activeProviderId === id ? { ...current, activeProviderId: DEFAULT_PROVIDER_ID } : current))
  }

  async function saveAssistant(next: Assistant) {
    const saved = await window.gllm.saveAssistant({ ...next, projectId: next.projectId ?? activeProjectId })
    setAssistants((current) => {
      if (current.some((assistant) => assistant.id === saved.id)) {
        return current.map((assistant) => (assistant.id === saved.id ? saved : assistant))
      }

      const builtIns = current.filter((assistant) => assistant.builtIn)
      const custom = current.filter((assistant) => !assistant.builtIn)
      return [...builtIns, saved, ...custom]
    })
    setActiveAssistantId(saved.id)
    return saved
  }

  async function exportAssistantTemplate(assistant: Assistant) {
    const path = await window.gllm.exportAssistantTemplate(assistant.id)
    if (path) showToolNotice(t('assistantTemplates.exported', { path }))
  }

  async function importAssistantTemplate() {
    const result = await window.gllm.importAssistantTemplate()
    if (!result) return
    applyAppState(result.state)
    setActiveAssistantId(result.assistantId)
    showToolNotice(t('assistantTemplates.imported'))
    if (result.warnings.length > 0) window.alert(result.warnings.join('\n'))
  }

  async function toggleAssistantPin(assistant: Assistant) {
    setAssistantContextMenu(null)
    const saved = await window.gllm.saveAssistant({
      ...assistant,
      pinnedAt: assistant.pinnedAt ? undefined : Date.now()
    })
    setAssistants((current) => current.map((item) => (item.id === saved.id ? saved : item)))
  }

  async function suggestAssistant(keyword: string, provider: ApiProvider): Promise<AssistantSuggestion> {
    if (!settings) throw new Error(t('notices.settingsNotLoaded'))
    return window.gllm.suggestAssistant({
      keyword,
      provider,
      settings
    })
  }

  if (!settings) {
    return (
      <div className={`boot ${isMac ? 'mac-window' : ''}`}>
        <img src={logo} alt="知言 · G-LLM Client" />
      </div>
    )
  }

  return (
    <div
      className={`app-shell ${isMac ? 'mac-window' : ''} ${isWindows ? 'windows-framed' : ''} ${railCollapsed ? 'rail-collapsed' : ''} ${historyCollapsed ? 'history-collapsed' : ''}`}
    >
      {isWindows && (
        <div className="windows-titlebar">
          <img src={logo} alt="" />
          <span>{t('about.productName')}</span>
        </div>
      )}
      {!railCollapsed && (
        <aside className="rail">
          <div className="brand">
            <button className="brand-space-button" onClick={() => setSpaceCenterOpen(true)} title={t('app.openSpaceCenter')} type="button">
              <SpaceLogo project={activeSpace} />
              <span>
                <strong className={!activeSpace || activeSpace.id === defaultSpaceId ? 'brand-product-name' : undefined}>{activeSpaceName}</strong>
                <small>{activeSpaceSubtitle}</small>
              </span>
            </button>
            <button className="icon-button compact" onClick={() => setRailCollapsed(true)} title={t('app.collapseAssistantRail')} type="button">
              <PanelLeftClose size={16} />
            </button>
          </div>

          <label className="assistant-search" title={t('app.searchTitle')}>
            <Search size={15} />
            <input
              value={assistantSearchQuery}
              placeholder={t('app.searchPlaceholder')}
              onChange={(event) => setAssistantSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                void runConversationSearch(assistantSearchQuery)
              }}
            />
            {assistantSearchQuery && (
              <button onClick={() => setAssistantSearchQuery('')} title={t('app.clearSearch')} type="button">
                <X size={14} />
              </button>
            )}
            <button
              className="assistant-smart-search-button"
              onClick={() => void runConversationSearch(assistantSearchQuery)}
              title={assistantSearchQuery.trim() ? t('app.smartSearchHistory') : t('app.recentConversations')}
              type="button"
            >
              <Sparkles size={14} />
            </button>
          </label>

          <div className="assistant-list">
            {filteredAssistants.map((assistant) => {
              const active = assistant.id === activeAssistantId
              const displayAssistant = localizeAssistant(assistant)
              const assistantRunStatuses = conversations
                .filter((conversation) => conversation.assistantId === assistant.id)
                .map((conversation) => conversationRunStates[conversation.id]?.status)
                .filter(Boolean)
              const assistantRunStatus = assistantRunStatuses.includes('running')
                ? 'running'
                : assistantRunStatuses.includes('error')
                  ? 'error'
                  : assistantRunStatuses.includes('completed')
                    ? 'completed'
                    : undefined
              const assistantRunLabel = assistantRunStatus
                ? t(`conversationActions.${assistantRunStatus === 'running' ? 'responding' : assistantRunStatus === 'completed' ? 'responseReady' : 'responseFailed'}`)
                : ''
              return (
                <button
                  key={assistant.id}
                  className={`assistant-card ${assistant.color} ${active ? 'active' : ''} ${assistant.pinnedAt ? 'pinned' : ''} ${assistantRunStatus ?? ''}`}
                  onClick={() => openAssistant(assistant)}
                  onContextMenu={(event) => openAssistantContextMenu(event, assistant)}
                  title={`${displayAssistant.name}\n${t(`assistantSettings.statuses.${assistant.status ?? 'active'}`)} · ${assistant.configSource?.type ?? (assistant.builtIn ? 'built-in' : 'local')} · v${assistant.configSource?.version ?? '1.0.0'}`}
                  type="button"
                >
                  <AssistantAvatar assistant={assistant} />
                  <span className="assistant-card-copy">
                    <span className="assistant-card-heading">
                      <strong>{displayAssistant.name}</strong>
                      {(assistant.status ?? 'active') !== 'active' && (
                        <span className={`assistant-status-badge ${assistant.status}`}>{t(`assistantSettings.statuses.${assistant.status}`)}</span>
                      )}
                      {assistant.pinnedAt && <Pin className="assistant-pin-badge" size={12} aria-label={t('assistantActions.pinned')} />}
                      {assistantRunStatus === 'running' && (
                        <span className="assistant-run-badge running" title={assistantRunLabel} aria-label={assistantRunLabel}>
                          <span className="mini-spinner" aria-hidden="true" />
                        </span>
                      )}
                      {assistantRunStatus === 'completed' && (
                        <CircleCheck className="assistant-run-badge completed" size={12} aria-label={assistantRunLabel} />
                      )}
                      {assistantRunStatus === 'error' && (
                        <CircleAlert className="assistant-run-badge error" size={12} aria-label={assistantRunLabel} />
                      )}
                    </span>
                    <small>{displayAssistant.title}</small>
                  </span>
                </button>
              )
            })}
            {filteredAssistants.length === 0 && (
              <div className="assistant-empty">
                <Search size={18} />
                <span>{t('app.noAssistants')}</span>
              </div>
            )}
          </div>

          <div className="rail-actions">
            <button className="icon-button" onClick={() => setAssistantCenterOpen(true)} title={t('app.addAssistant')}>
              <Plus size={18} />
            </button>
            {hiddenAssistants.length > 0 && (
              <button
                className="icon-button rail-hidden-assistants"
                onClick={() => setHiddenAssistantsOpen(true)}
                title={t('assistantActions.manageHidden', { count: hiddenAssistants.length })}
                type="button"
              >
                <EyeOff size={18} />
                <span>{hiddenAssistants.length}</span>
              </button>
            )}
            <button className="icon-button" onClick={() => setSettingsOpen(true)} title={t('app.settings')}>
              <Settings size={18} />
            </button>
          </div>
        </aside>
      )}

      {assistantContextMenu && (() => {
        const assistant = assistants.find((item) => item.id === assistantContextMenu.assistantId)
        if (!assistant) return null
        return (
          <div
            className="selection-context-menu assistant-context-menu"
            style={{ left: assistantContextMenu.x, top: assistantContextMenu.y }}
            onClick={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.preventDefault()}
          >
            <button
              type="button"
              onClick={() => void toggleAssistantPin(assistant)}
            >
              {assistant.pinnedAt ? <PinOff size={15} /> : <Pin size={15} />}
              {t(assistant.pinnedAt ? 'assistantActions.unpin' : 'assistantActions.pin')}
            </button>
            <button type="button" onClick={() => void setAssistantHidden(assistant, true)}>
              <EyeOff size={15} />
              {t('assistantActions.hide')}
            </button>
            <button className="danger" type="button" onClick={() => void deleteAssistantWithConfirmation(assistant)}>
              <Trash2 size={15} />
              {t('assistantActions.delete')}
            </button>
          </div>
        )
      })()}

      {conversationContextMenu && (() => {
        const conversation = conversations.find((item) => item.id === conversationContextMenu.conversationId)
        if (!conversation) return null
        return (
          <div
            className="selection-context-menu conversation-context-menu"
            style={{ left: conversationContextMenu.x, top: conversationContextMenu.y }}
            onClick={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.preventDefault()}
          >
            <button type="button" onClick={() => void toggleConversationPin(conversation)}>
              {conversation.pinnedAt ? <PinOff size={15} /> : <Pin size={15} />}
              {t(conversation.pinnedAt ? 'conversationActions.unpin' : 'conversationActions.pin')}
            </button>
            <button className="danger" type="button" onClick={() => void removeConversation(conversation.id)}>
              <Trash2 size={15} />
              {t('conversationActions.delete')}
            </button>
          </div>
        )
      })()}

      <main className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            {railCollapsed && (
              <button className="icon-button compact" onClick={() => setRailCollapsed(false)} title={t('app.expandAssistantRail')} type="button">
                <PanelLeftOpen size={16} />
              </button>
            )}
            <div className="topbar-title">
              <div className="topbar-heading">
                <h1 title={activeAssistantDisplay.name}>{activeAssistantDisplay.name}</h1>
                <span className="topbar-assistant-description" title={activeAssistantDisplay.title}>
                  {activeAssistantDisplay.title}
                </span>
              </div>
              <div className="topbar-session-row">
                <span className="topbar-conversation-title" title={topbarConversationTitle}>
                  {topbarConversationTitle}
                </span>
                <span className="topbar-token-summary" title={activeConversationTokenDetail}>
                  {activeConversationTokenSummary}
                </span>
              </div>
            </div>
          </div>
          <div className="topbar-actions">
            {activeConversation?.projectMemory && (
              <button
                className="icon-button compact project-memory-button"
                onClick={() => showToolNotice(t('workspace.projectMemoryNotice', { summary: projectMemorySummary.slice(0, 700) }), 9000)}
                title={`${t('app.projectMemory')}\n${projectMemorySummary}`}
                type="button"
              >
                <Brain size={16} />
              </button>
            )}
            <button className="icon-button compact" onClick={() => setAssistantSettingsOpen(true)} title={t('app.assistantSettings')} type="button">
              <Pencil size={16} />
            </button>
            <button className="icon-button compact" disabled={isStreaming} onClick={openConversationModelSettings} title={t('app.conversationModel')}>
              <SlidersHorizontal size={16} />
            </button>
            {historyCollapsed && (
              <button className="icon-button compact" onClick={() => setHistoryCollapsed(false)} title={t('app.expandConversationRail')} type="button">
                <PanelRightOpen size={16} />
              </button>
            )}
          </div>
        </header>

        <section className={`chat-panel${filesOpen ? ' has-workspace-files' : ''}${isDragOver ? ' is-drag-over' : ''}`}
          onDragEnter={event => {
            if (!transferHasFiles(event.dataTransfer)) return
            event.preventDefault()
            dragDepthRef.current += 1
            setIsDragOver(true)
          }}
          onDragOver={event => {
            if (!transferHasFiles(event.dataTransfer)) return
            // Calling preventDefault on dragover is required for the browser to
            // fire drop at all. Windows Explorer reports directories through
            // items rather than a plain 'Files' type, so check both.
            event.preventDefault()
            event.dataTransfer.dropEffect = isStreaming ? 'none' : 'copy'
            if (!isDragOver) setIsDragOver(true)
          }}
          onDragLeave={event => {
            if (!transferHasFiles(event.dataTransfer)) return
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
            if (dragDepthRef.current === 0) setIsDragOver(false)
          }}
          onDrop={event => {
            const files = droppedFilesFromTransfer(event.dataTransfer)
            dragDepthRef.current = 0
            setIsDragOver(false)
            if (!files.length) return
            event.preventDefault(); event.stopPropagation(); void dropComposerFiles(files)
          }}>
          {filesOpen && <WorkspaceFilesPanel workspace={currentWorkspace} assistantName={activeAssistant?.name} busy={isPickingAttachment || isStreaming} dragOver={isDragOver}
            conversationId={activeConversationId} running={isStreaming}
            onPickFolder={() => void pickWorkspaceFolder()} onManage={() => setSpaceCenterOpen(true)}
            onOpenDirectory={() => { if (currentWorkspace) void openWorkspaceDirectory(currentWorkspace.rootPath) }}
            onOpenFolder={folder => void openWorkspaceDirectory(folder)}
            onUnbind={() => void unbindConversationWorkspace()}
            onUnlinkFolder={sourcePath => void unlinkSingleFolder(sourcePath)}
            onAgentSettingsChange={async (settings) => {
              await changeConversationWorkspaceApproval(currentWorkspace?.approvalMode ?? DEFAULT_APPROVAL_MODE, settings, false)
              if (activeAssistant) await saveAssistant({ ...activeAssistant, workspaceAgentDefaults: settings })
            }} />}
          <div className={`message-viewport${showActivityPanel ? ' has-activity-panel' : ''}`}>
          <div className="messages" ref={listRef} onScroll={updateMessageScrollState} onWheel={handleMessageWheel}>
            {isManagedGllmProvider(conversationProvider) && <GllmAccountPanel provider={conversationProvider} onManualConfiguration={() => setSettingsOpen(true)} />}
            {needsApiKey && !isManagedGllmProvider(conversationProvider) && (
              <div className="setup-banner">
                <KeyRound size={18} />
                <span>{t('app.apiKeyRequired', { provider: conversationProvider.name })}</span>
                <button onClick={() => setSettingsOpen(true)}>{t('app.configure')}</button>
              </div>
            )}
            {!activeConversation || activeConversation.messages.length === 0 ? (
              <div className="starter-grid">
                {activeAssistantDisplay.starterPrompts.map((prompt) => (
                  <button key={prompt} onClick={() => sendMessage(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
            ) : (
              <>
              {activeConversation.messages.map((message, messageIndex) => {
                const isTranslating = translatingMessageIds.includes(message.id)
                const isEditing = editingMessageId === message.id
                const isMessageStreaming = Boolean(
                  isStreaming &&
                  messageIndex === activeConversation.messages.length - 1 &&
                  message.role === 'assistant'
                )
                const isReasoningInProgress = Boolean(
                  message.reasoningContent &&
                  isMessageStreaming
                )
                const messageTokens = estimateMessageTokenUsage(message)
                const messageTimestamp = formatMessageTimestamp(
                  message.createdAt,
                  i18n.resolvedLanguage ?? 'zh-CN',
                  settings.timeZone
                )

                return (
                  <article
                    key={message.id}
                    className={`message ${message.role} ${message.error ? 'message-error' : ''}${isInteractionAnswerMessageId(message.id) ? ' message-answer' : ''}`}
                    data-message-id={message.id}
                    onContextMenu={(event) => openSelectionContextMenu(event, message)}
                  >
                    <div className="message-stack">
                      <div className="message-bubble">
                        {message.webSearch && (
                          <WebSearchActivityCard
                            activity={message.webSearch}
                            model={conversationProvider.defaultModel}
                            running={isMessageStreaming && !message.content.trim() && !message.reasoningContent}
                            startedAt={activeRunStartedAt}
                          />
                        )}
                        {((message.workspaceActivities?.length ?? 0) > 0 || (message.workspaceChangedFiles?.length ?? 0) > 0 || message.agentPlan) && (
                          <WorkspaceActivityLog
                            activities={message.workspaceActivities ?? []}
                            plan={message.agentPlan}
                            changedFiles={message.workspaceChangedFiles}
                            artifactRoot={message.workspaceArtifactRoot}
                            onArtifactOpen={(rootPath, relativePath) => void openWorkspaceArtifact(rootPath, relativePath)}
                            onArtifactContextMenu={openWorkspaceArtifactMenu}
                          />
                        )}
                        {message.reasoningContent && (
                          isReasoningInProgress ? (
                            <div className="message-reasoning running">
                              <div className="message-reasoning-label">
                                <Brain size={15} />
                                <span>{t('app.reasoningInProgress')}</span>
                                <span className="typing-dots compact" aria-hidden="true"><i /><i /><i /></span>
                              </div>
                              <div className="message-reasoning-content markdown-body">
                                <MarkdownMessage content={message.reasoningContent} />
                              </div>
                            </div>
                          ) : (
                            <details className="message-reasoning">
                              <summary>
                                <Brain size={15} />
                                <span>{t('app.reasoningProcess')}</span>
                              </summary>
                              <div className="message-reasoning-content markdown-body">
                                <MarkdownMessage content={message.reasoningContent} />
                              </div>
                            </details>
                          )
                        )}
                        {isEditing ? (
                          <div className="message-edit-panel">
                            <textarea
                              autoFocus
                              aria-label={t('app.editMessage')}
                              value={editingMessageContent}
                              onChange={(event) => setEditingMessageContent(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Escape') {
                                  event.preventDefault()
                                  cancelMessageEdit()
                                } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                                  event.preventDefault()
                                  resendEditedMessage(message.id)
                                }
                              }}
                            />
                            <small>{t('app.editMessageBranchHint')}</small>
                            <div className="message-edit-actions">
                              <button type="button" onClick={cancelMessageEdit}>{t('common.cancel')}</button>
                              <button
                                className="primary"
                                disabled={!editingMessageContent.trim()}
                                type="button"
                                onClick={() => resendEditedMessage(message.id)}
                              >
                                <Send size={14} />
                                {t('app.resendEditedMessage')}
                              </button>
                            </div>
                          </div>
                        ) : (message.content.trim() || !message.webSearch) && (
                          <div className="message-content markdown-body">
                            <MarkdownMessage content={message.content} />
                          </div>
                        )}
                        {message.error && (
                          <ChatErrorRetry
                            error={message.error}
                            retryAt={messageIndex === activeConversation.messages.length - 1 && !message.workspaceArtifactRoot ? message.retryAt : undefined}
                            disabled={isStreaming}
                            endpointBaseUrl={conversationProvider.apiBaseUrl}
                            onRetry={() => regenerateMessage(message.id)}
                          />
                        )}
                        {(message.retryAttempts?.length ?? 0) > 0 && (
                          <details className="message-retry-history">
                            <summary>{t('app.attemptHistory', { count: message.retryAttempts!.length })}</summary>
                            <ol>
                              {message.retryAttempts!.map((attempt, index) => (
                                <li key={`${attempt.attemptedAt}_${index}`}>
                                  <time>{new Date(attempt.attemptedAt).toLocaleString()}</time>
                                  <span>{formatWorkspaceError(attempt.error)}</span>
                                </li>
                              ))}
                            </ol>
                          </details>
                        )}
                        {message.attachments && message.attachments.length > 0 && (
                          <div className="message-attachments">
                            {message.attachments.map((attachment) => (
                              <span
                                key={attachment.id}
                                className={`attachment-chip ${attachment.kind === 'image' && attachment.dataUrl ? 'image-chip' : ''}`}
                                title={`${attachment.name} · ${formatAttachmentSize(attachment.size)}`}
                                onContextMenu={(event) => openImageAttachmentMenu(event, attachment)}
                              >
                                {attachment.kind === 'image' && attachment.dataUrl ? (
                                  <button
                                    aria-label={t('app.imagePreview')}
                                    className="attachment-image-preview"
                                    onClick={() => setImagePreview({ dataUrl: attachment.dataUrl!, name: attachment.name })}
                                    type="button"
                                  >
                                    <img alt={attachment.name} src={attachment.dataUrl} />
                                  </button>
                                ) : attachment.kind === 'image' ? (
                                  <ImagePlus size={14} />
                                ) : (
                                  <Paperclip size={14} />
                                )}
                                <span>{attachment.name}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        {message.knowledgeRefs && message.knowledgeRefs.length > 0 && (
                          <div className="message-attachments">
                            {message.knowledgeRefs.map((reference) => {
                              const isQuote = isQuoteReference(reference)
                              return (
                                <span
                                  key={reference.id}
                                  className={`attachment-chip ${isQuote ? 'quote-chip' : 'knowledge-chip'}`}
                                  title={reference.content}
                                >
                                  {isQuote ? <AtSign size={14} /> : <BookOpen size={14} />}
                                  {reference.title}
                                </span>
                              )
                            })}
                          </div>
                        )}
                        {!isEditing && (message.translation !== undefined || isTranslating) && (
                          <div className="translation-block">
                            <div className="translation-divider">
                              <span />
                              <Languages size={16} />
                              <span />
                            </div>
                            <div className={`message-translation markdown-body ${!message.translation ? 'pending' : ''}`}>
                              {message.translation ? <MarkdownMessage content={message.translation} /> : t('app.translating')}
                            </div>
                          </div>
                        )}
                      </div>
                      {!isEditing && <div className="message-footer">
                        <div className="message-actions" onMouseDown={(event) => event.preventDefault()}>
                          <button title={t('app.copyMarkdown')} type="button" onClick={() => void copyMessage(message.content)}>
                            <Copy size={16} />
                          </button>
                          {canResendEditedMessage(activeConversation.messages, message.id) ? (
                            <button
                              disabled={isStreaming}
                              title={t('app.editAndResend')}
                              type="button"
                              onClick={() => editMessage(message)}
                            >
                              <Pencil size={16} />
                            </button>
                          ) : canEditTranscriptMessage(message) ? (
                            <button
                              title={t('app.copyToDraft')}
                              type="button"
                              onClick={() => copyMessageToDraft(message)}
                            >
                              <ClipboardCopy size={16} />
                            </button>
                          ) : null}
                          {message.role === 'assistant' && !message.error && (
                            <button
                              disabled={isStreaming}
                              title={t('app.regenerate')}
                              type="button"
                              onClick={() => regenerateMessage(message.id)}
                            >
                              <RefreshCw size={16} />
                            </button>
                          )}
                          <button title={t('app.quoteMessage')} type="button" onClick={() => quoteMessage(message)}>
                            <AtSign size={16} />
                          </button>
                          <button
                            disabled={isStreaming || isTranslating}
                            title={isTranslating ? t('app.translating') : t('app.translate')}
                            type="button"
                            onClick={() => translateMessage(message)}
                          >
                            <Languages size={16} />
                          </button>
                          <button title={t('app.saveToKnowledge')} type="button" onClick={() => void saveMessageToNote(message)}>
                            <NotebookPen size={16} />
                          </button>
                          <button title={t('common.delete')} type="button" onClick={() => deleteMessage(message.id)}>
                            <Trash2 size={16} />
                          </button>
                        </div>
                        <div className="message-meta">
                          {message.role === 'assistant' && (
                            <ResponseDuration
                              completedAt={message.responseCompletedAt}
                              running={isMessageStreaming}
                              startedAt={message.responseStartedAt}
                            />
                          )}
                          <time dateTime={messageTimestamp.iso} title={messageTimestamp.full}>{messageTimestamp.short}</time>
                          <span
                            className="message-token"
                            title={t('app.tokenBreakdown', {
                              total: formatTokenUnit(messageTokens.total),
                              input: formatTokenUnit(messageTokens.input),
                              output: formatTokenUnit(messageTokens.output)
                            })}
                          >
                            {t('app.tokenCount', { count: formatTokenUnit(messageTokens.total) })}
                            <span>↑{formatTokenUnit(messageTokens.input)}</span>
                            <span>↓{formatTokenUnit(messageTokens.output)}</span>
                          </span>
                          {message.contextSavings && (
                            <span
                              className="message-context-saving"
                              title={t('app.contextSavingsDetail', {
                                original: formatTokenUnit(message.contextSavings.originalCharacters),
                                sent: formatTokenUnit(message.contextSavings.sentCharacters),
                                items: message.contextSavings.compactedItems
                              })}
                            >
                              {t('app.contextSavings', { percent: message.contextSavings.savedPercent })}
                            </span>
                          )}
                        </div>
                      </div>}
                    </div>
                  </article>
                )
              })
              }
              {waitingForAssistantResponse && (
                <article className="message assistant pending-response" aria-live="polite">
                  <div className="message-stack">
                    <div className="message-bubble pending-response-bubble">
                      {currentWorkspace ? (
                        <WorkspaceActivityLog
                          activities={workspaceActivities}
                          changedFiles={workspaceChangedFiles}
                          plan={workspacePlan}
                          artifactRoot={currentWorkspace.rootPath}
                          model={conversationProvider.defaultModel}
                          onArtifactOpen={(rootPath, relativePath) => void openWorkspaceArtifact(rootPath, relativePath)}
                          onArtifactContextMenu={openWorkspaceArtifactMenu}
                          running
                          startedAt={activeRunStartedAt}
                        />
                      ) : (
                        <ModelResponseWait model={conversationProvider.defaultModel} startedAt={activeRunStartedAt} />
                      )}
                    </div>
                  </div>
                </article>
              )}
              </>
            )}
          </div>
          {showActivityPanel && (
            <AgentActivityPanel
              activities={panelActivities}
              changedFiles={panelChangedFiles}
              plan={isStreaming ? workspacePlan ?? outlinePlan : outlinePlan}
              running={Boolean(isStreaming)}
              startedAt={activeRunStartedAt}
              goal={panelGoal}
              pendingApproval={workspaceApprovalPrompt
                ? { id: workspaceApprovalPrompt.id, purpose: workspaceApprovalPrompt.purpose, tool: workspaceApprovalPrompt.tool }
                : null}
              pendingQuestion={activeInteraction
                ? { id: activeInteraction.id, title: activeInteraction.title, kind: activeInteraction.kind }
                : null}
              entries={outlineEntries}
              activeId={outlineActiveId}
              onJump={jumpToMessage}
              onCollapse={() => setOutlineOpen(false)}
              onOpenFile={(relativePath) => {
                if (currentWorkspace) void openWorkspaceArtifact(currentWorkspace.rootPath, relativePath)
              }}
            />
          )}
          {!outlineOpen && hasPanelContent && (
            <button
              type="button"
              className={`conversation-outline-expand${isStreaming ? ' is-running' : ''}`}
              title={t('activityPanel.expand')}
              onClick={() => setOutlineOpen(true)}
            >
              <span className="coe-dot" />
              <span className="coe-label">{t('activityPanel.title')}</span>
              <span className="coe-chevron" aria-hidden>‹</span>
            </button>
          )}
          {selectionMenu && (
            <div
              className="selection-context-menu"
              style={{ left: selectionMenu.x, top: selectionMenu.y }}
              onClick={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.preventDefault()}
            >
              <button type="button" onClick={() => void copySelectionMenuText()}>
                <Copy size={15} />
                {t('common.copy')}
              </button>
              <button type="button" onClick={quoteSelectionMenuText}>
                <AtSign size={15} />
                {t('common.quote')}
              </button>
            </div>
          )}
          {imageAttachmentMenu && (
            <div
              className="selection-context-menu"
              style={{ left: imageAttachmentMenu.x, top: imageAttachmentMenu.y }}
              onClick={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.preventDefault()}
            >
              <button type="button" onClick={() => void copyImageAttachmentToClipboard()}>
                <Copy size={15} />
                {t('app.copyImage')}
              </button>
              <button type="button" onClick={() => void saveImageAttachmentAs()}>
                <Download size={15} />
                {t('app.saveImageAs')}
              </button>
            </div>
          )}
          {renderedImageMenu && (
            <div
              className="selection-context-menu image-context-menu"
              style={{ left: renderedImageMenu.x, top: renderedImageMenu.y }}
              onClick={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.preventDefault()}
            >
              <button type="button" onClick={() => void saveRenderedImageAs()}>
                <Download size={15} />
                {t('app.saveImageAs')}
              </button>
            </div>
          )}
          {imagePreview && (
            <ImagePreviewDialog
              image={imagePreview}
              onClose={() => setImagePreview(null)}
              onImageContextMenu={openRenderedImageMenu}
            />
          )}
          {workspaceArtifactMenu && (
            <div
              className="selection-context-menu workspace-artifact-context-menu"
              style={{ left: workspaceArtifactMenu.x, top: workspaceArtifactMenu.y }}
              onClick={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.preventDefault()}
            >
              <button type="button" onClick={() => void revealWorkspaceArtifact()}>
                <FolderOpen size={15} />
                {isMac ? t('app.revealFinder') : t('app.revealExplorer')}
              </button>
            </div>
          )}
          {showScrollToLatest && (
            <button
              className="scroll-latest-button"
              type="button"
              onClick={() => scrollToLatest('smooth')}
            >
              <ShimmeringText active={isStreaming}>{isStreaming ? `${t('app.aiResponding')} · ↓` : `↓ ${t('app.scrollLatest')}`}</ShimmeringText>
            </button>
          )}
          </div>

          <form
            className="composer"
            ref={composerRef}
            onSubmit={(event) => {
              event.preventDefault()
              sendMessage()
            }}
          >
            {activeInteraction && (
              <WorkspaceInteractionDialog
                variant="inline"
                request={activeInteraction}
                onRespond={(response: WorkspaceInteractionResponse) => {
                  recordInteractionAnswer(activeInteraction, response)
                  window.gllm.respondWorkspaceInteraction(response)
                  setWorkspaceInteractions((current) => current.filter((item) => item.id !== response.id))
                }}
                onCancel={() => {
                  window.gllm.cancelWorkspaceInteraction(activeInteraction.id)
                  setWorkspaceInteractions((current) => current.filter((item) => item.id !== activeInteraction.id))
                }}
              />
            )}
            {(goalModeArmed || goalAssessing || activeConversation?.goalDraft?.status === 'clarifying') && (
              <section className="goal-intake-status" aria-live="polite" role="status">
                <Target size={14} />
                <span className="goal-intake-text">
                  {goalAssessing
                    ? t('goalMode.assessing')
                    : activeConversation?.goalDraft?.status === 'clarifying'
                      ? t('goalMode.clarifyingRound', { round: activeConversation.goalDraft.round + 1 })
                      : t('goalMode.armedHint')}
                </span>
                <button className="goal-intake-advanced" type="button" onClick={() => setGoalSetupOpen(true)} title={t('goalMode.advancedSetup')}>{t('goalMode.advancedSetup')}</button>
                <button className="goal-intake-cancel" type="button" onClick={cancelGoalMode} title={t('goalMode.cancelMode')}><X size={14} /></button>
              </section>
            )}
            {activeConversation?.goalDraft?.status === 'clarifying' && (activeConversation.goalDraft.choices?.length ?? 0) > 0 && (
              <GoalChoiceCards
                choices={activeConversation.goalDraft.choices ?? []}
                disabled={goalAssessing || isStreaming}
                onAnswer={answerGoalChoice}
                onCustom={focusComposerInput}
              />
            )}
            {activeConversation?.pendingChoice && activeConversation.goalDraft?.status !== 'clarifying' && !isStreaming && activeConversation.messages.at(-1)?.role === 'assistant' && (
              <GoalChoiceCards
                choices={[{
                  text: activeConversation.pendingChoice.prompt,
                  options: activeConversation.pendingChoice.options,
                  allowsCustom: true
                }]}
                disabled={isStreaming || goalAssessing}
                onAnswer={(choice, selection) => {
                  if (selection.length === 0) return
                  void sendMessage(t('goalMode.choiceAnswer', { question: choice.text, option: selection.join('、') }))
                }}
                onCustom={focusComposerInput}
              />
            )}
            {activeConversation?.pendingEscalation && !isStreaming && (
              <section className="goal-choice-card escalation-prompt" aria-live="polite">
                <p className="goal-choice-question">{t('taskEscalation.askTitle', { title: activeConversation.pendingEscalation.title })}</p>
                <p className="escalation-description">{t('taskEscalation.askDescription')}</p>
                <div className="goal-choice-options">
                  <button type="button" className="goal-choice-option" onClick={() => void resolveEscalationChoice(true)}>{t('taskEscalation.createAndContinue')}</button>
                  <button type="button" className="goal-choice-option" onClick={() => void resolveEscalationChoice(false)}>{t('taskEscalation.keepChatting')}</button>
                </div>
              </section>
            )}
            <AgentTaskBar
              tasks={conversationTasks(activeConversation)}
              activeTaskId={activeConversation?.activeTaskId}
              disabled={isStreaming}
              onActivate={handleActivateTask}
              onBackToChat={handleBackToChat}
            />
            <AgentBrowserPagesBar conversationId={activeConversation?.id} />
            {isStreaming && !currentWorkspace && (
              <section className="composer-run-status" aria-live="polite" role="status">
                <ShimmeringText>{t('app.waitingForModel', { model: conversationProvider.defaultModel })}</ShimmeringText>
                <ResponseDuration running startedAt={activeRunStartedAt} />
              </section>
            )}
            {activeConversation?.goalTask && (
              <GoalTaskPanel
                task={activeConversation.goalTask}
                running={isStreaming}
                onNewGoal={() => setGoalModeArmed(true)}
                onPause={() => setGoalTaskStatus('paused')}
                onResume={() => void resumeGoalTask()}
                onClear={clearGoalTask}
              />
            )}
            {!isStreaming && hasUnfinishedWorkspaceTask(activeConversation) && <WorkspaceResumeNotice onResume={resumeWorkspaceTask} onCancel={cancelWorkspaceTask} />}
            {toolNotice && (
              <div
                className={`composer-notice ${toolNotice.emphasis ? 'emphasis' : ''}`}
                role={toolNotice.emphasis ? 'alert' : 'status'}
              >
                <span>{toolNotice.message}</span>
                {(toolNotice.conversationId || toolNotice.settingsTab || toolNotice.requiresConfirmation) && (
                  <div className="composer-notice-actions">
                    {toolNotice.conversationId && (
                      <button type="button" onClick={() => openToolNoticeConversation(toolNotice.conversationId!)}>
                        {t('app.goToConversation')}
                      </button>
                    )}
                    {toolNotice.settingsTab && (
                      <button type="button" onClick={() => openToolNoticeSettings(toolNotice.settingsTab!)}>
                        {toolNotice.settingsTab === 'about' ? t('about.viewUpdate') : t('app.settings')}
                      </button>
                    )}
                    {toolNotice.requiresConfirmation && (
                      <button className="secondary" type="button" onClick={dismissToolNotice}>{t('app.confirm')}</button>
                    )}
                  </div>
                )}
              </div>
            )}
            <QueuedMessagesPanel
              items={visibleQueuedDrafts}
              title={t('app.queuedMessages.title')}
              editLabel={t('app.queuedMessages.edit')}
              removeLabel={t('app.queuedMessages.remove')}
              moveUpLabel={t('app.queuedMessages.moveUp')}
              moveDownLabel={t('app.queuedMessages.moveDown')}
              saveLabel={t('app.queuedMessages.save')}
              cancelLabel={t('app.queuedMessages.cancel')}
              emptyLabel={t('app.queuedMessages.empty')}
              onEdit={(id, text) => updateQueuedMessages(updateQueuedMessage(queuedMessagesRef.current, visibleQueueKey, id, text))}
              onRemove={(id) => updateQueuedMessages(removeQueuedMessage(queuedMessagesRef.current, visibleQueueKey, id))}
              onMove={(id, delta) => updateQueuedMessages(moveQueuedMessage(queuedMessagesRef.current, visibleQueueKey, id, delta))}
            />
            {pendingQuoteRefs.length > 0 && (
              <div className="composer-quote-cards">
                {pendingQuoteRefs.map((reference) => (
                  <div key={reference.id} className="composer-quote-card">
                    <div className="composer-quote-card-header">
                      <span className="composer-quote-card-title">
                        <AtSign size={14} />
                        <span>{reference.title}</span>
                      </span>
                      <button onClick={() => removePendingQuoteRef(reference.id)} title={t('app.removeQuote')} type="button">
                        <X size={13} />
                      </button>
                    </div>
                    <p>{reference.content}</p>
                  </div>
                ))}
              </div>
            )}
            {pendingAttachments.length > 0 && (
              <div className="composer-attachments">
                {pendingAttachments.map((attachment) => (
                  <span
                    key={attachment.id}
                    className={`attachment-chip ${attachment.kind === 'image' && attachment.dataUrl ? 'image-chip' : ''} ${attachment.kind === 'image' && !attachment.dataUrl ? 'warning' : ''} ${attachment.localExecutable ? 'local-executable' : ''}`}
                    title={`${attachment.name} · ${formatAttachmentSize(attachment.size)} · ${attachment.localExecutable
                      ? t('attachments.localExecutable')
                      : attachment.kind === 'image'
                        ? !attachment.dataUrl
                          ? t('attachments.imageUnreadable')
                          : modelCapabilities.imageInput
                            ? t('attachments.imageSupported')
                            : t('attachments.imageVisualInput')
                        : attachment.text
                          ? t('attachments.textExtracted')
                          : t('attachments.textUnavailable')}`}
                    onContextMenu={(event) => openImageAttachmentMenu(event, attachment)}
                  >
                    {attachment.kind === 'image' && attachment.dataUrl ? (
                      <button
                        aria-label={t('app.imagePreview')}
                        className="attachment-image-preview"
                        onClick={() => setImagePreview({ dataUrl: attachment.dataUrl!, name: attachment.name })}
                        type="button"
                      >
                        <img alt={attachment.name} src={attachment.dataUrl} />
                      </button>
                    ) : attachment.kind === 'image' ? (
                      <ImagePlus size={14} />
                    ) : (
                      <Paperclip size={14} />
                    )}
                    <span>{attachment.name}</span>
                    <button onClick={() => removePendingAttachment(attachment.id)} title={t('common.remove')} type="button">
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {pendingKnowledgeRefs.length > 0 && (
              <div className="composer-attachments">
                {pendingKnowledgeRefs.map((reference) => (
                  <span key={reference.id} className="attachment-chip knowledge-chip" title={reference.content}>
                    <BookOpen size={14} />
                    <span>{reference.title}</span>
                    <button onClick={() => removePendingKnowledgeRef(reference.id)} title={t('app.removeQuote')} type="button">
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="composer-input-row">
              <textarea
                ref={composerTextareaRef}
                value={draft}
                onChange={(event) => {
                  // Persisting happens in the draft effect, batched to one write per burst.
                  setDraft(event.target.value)
                }}
                onPaste={(event) => void handleComposerPaste(event)}
                onKeyDown={(event) => {
                  if (shouldSendMessageFromKeyboard(event, messageSendShortcut)) {
                    event.preventDefault()
                    sendMessage()
                  }
                }}
                placeholder={needsApiKey ? t(isManagedGllmProvider(conversationProvider) ? 'account.signInFirst' : 'app.configureApiKey') : isStreaming ? t('app.queuedMessagePlaceholder') : t('app.messageAssistant', { assistant: activeAssistantDisplay.name })}
                rows={1}
              />
            </div>
            <div className="composer-toolbar">
              <div className="composer-tools">
                <button
                  className={pendingAttachments.some((attachment) => attachment.kind === 'file') ? 'active' : ''}
                  disabled={isPickingAttachment || isStreaming}
                  title={t('app.uploadAttachmentDetailed')}
                  type="button"
                  onClick={() => void pickComposerAttachments('file')}
                >
                  <Paperclip size={16} />
                </button>
                <button
                  className={pendingAttachments.some((attachment) => attachment.kind === 'image') ? 'active' : ''}
                  disabled={isPickingAttachment}
                  title={t('app.captureScreenshot')}
                  type="button"
                  onClick={() => void captureComposerScreenshot()}
                >
                  <ImagePlus size={16} />
                </button>
                <button
                  className={currentWorkspace ? 'active' : ''}
                  title={t('app.workspaceFolder')}
                  type="button"
                  onClick={() => setFilesOpen(value => !value)}
                >
                  <FolderOpen size={16} />
                </button>
                <button aria-label={t('workspace.desktopAccess')} title={t('workspace.desktopAccess')} disabled={isStreaming} className={currentWorkspace?.computerAccess || currentWorkspace?.browserAccess || currentWorkspace?.computerWindowAccess || currentWorkspace?.browserWindowAccess ? 'active' : ''} type="button" onClick={() => setDesktopSetupOpen(true)}><MonitorCog size={16} /></button>
                <button
                  className={goalModeArmed || goalSetupOpen || Boolean(activeConversation?.goalDraft) || Boolean(activeConversation?.goalTask) ? 'active' : ''}
                  disabled={isStreaming}
                  title={t('goalMode.title')}
                  type="button"
                  onClick={() => {
                    if (goalModeArmed || activeConversation?.goalDraft?.status === 'clarifying') cancelGoalMode()
                    else setGoalModeArmed(true)
                  }}
                >
                  <Target size={16} />
                </button>
                <button
                  className={knowledgeOpen || pendingKnowledgeRefs.length > 0 ? 'active' : ''}
                  title={t('app.knowledgeBase')}
                  type="button"
                  onClick={() => setKnowledgeOpen(true)}
                >
                  <BookOpen size={16} />
                </button>
                <WebSearchModePicker
                  disabled={isStreaming}
                  mode={webSearchMode}
                  onChange={changeActiveConversationWebSearchMode}
                />
                <AgentPermissionPicker
                  acknowledged={fullAccessAcknowledged}
                  mode={agentPermissionMode}
                  onChange={(mode) => void changeAgentPermissionMode(mode)}
                  onAcknowledge={() => void acknowledgeFullAccess()}
                />
              </div>
              <div className="composer-input-actions">
                <ModelPickerMenu
                  className="composer-model-picker"
                  compactTrigger
                  provider={conversationProvider}
                  value={conversationProvider.defaultModel}
                  variant="dropdown"
                  placement="top"
                  showTriggerCapabilities={false}
                  disabled={isStreaming}
                  busy={isStreaming}
                  reasoningEffort={activeReasoningEffort}
                  onReasoningEffortChange={changeActiveConversationReasoningEffort}
                  onModelReasoningChange={changeActiveConversationModelAndReasoning}
                  onChange={changeActiveConversationModel}
                />
                {isStreaming && Boolean(draft.trim()) && (
                  <button className="icon-button compact queue-send-button" type="button" onClick={() => void sendMessage()} title={t('app.queueSend')}><Send size={15} /></button>
                )}
                <button
                  className={`send-button${isStreaming ? ' stop' : ''}`}
                  disabled={
                    !isStreaming && (isPickingAttachment ||
                    !draft.trim() &&
                    pendingAttachments.length === 0 &&
                    pendingQuoteRefs.length === 0 &&
                    pendingKnowledgeRefs.length === 0)
                  }
                  onClick={isStreaming ? stopGenerating : undefined}
                  title={isStreaming ? t('app.stopGenerating') : t('app.send', { shortcut: messageSendShortcutLabel })}
                  type={isStreaming ? 'button' : 'submit'}
                >
                  {isStreaming ? <Square size={15} fill="currentColor" /> : <Send size={18} />}
                </button>
              </div>
            </div>
          </form>
        </section>
      </main>

      {!historyCollapsed && (
        <aside className="history">
          <div className="history-title">
            <div>
              <PanelRightOpen size={17} />
              <span>{t('app.currentAssistantConversations')}</span>
            </div>
            <div className="history-title-actions">
              <button className="icon-button compact" onClick={startNewChat} title={t('app.newConversation')}>
                <MessageSquarePlus size={16} />
              </button>
              <button className="icon-button compact" onClick={() => setHistoryCollapsed(true)} title={t('app.collapseConversationRail')} type="button">
                <PanelRightClose size={16} />
              </button>
            </div>
          </div>
          <div className="history-list">
            {activeAssistantConversations.length === 0 && <div className="history-empty">{t('app.noConversations')}</div>}
            {(() => {
              const renderItem = (conversation: Conversation, nested = false) => {
                const runState = conversationRunStates[conversation.id]
                const runStatusLabel = runState
                  ? t(`conversationActions.${runState.status === 'running' ? 'responding' : runState.status === 'completed' ? 'responseReady' : 'responseFailed'}`)
                  : ''
                const delegated = isDelegatedConversation(conversation)
                const parentAssistantName = conversation.delegation?.parentAssistantId
                  ? getAssistantById(conversation.delegation.parentAssistantId, assistants)?.name
                  : undefined
                const delegatedByLabel = parentAssistantName
                  ? t('conversationActions.delegatedBy', { assistant: parentAssistantName })
                  : t('conversationActions.delegated')
                const childAssistantName = nested && conversation.assistantId !== activeAssistantId
                  ? getAssistantById(conversation.assistantId, assistants)?.name
                  : undefined
                const delegatedCount = nested ? 0 : (delegatedChildrenByParent.get(conversation.id)?.length ?? 0)
                return (
                <div
                  key={conversation.id}
                  className={`history-item ${nested ? 'delegated-nested' : ''} ${conversation.id === activeConversationId ? 'active' : ''} ${conversation.pinnedAt ? 'pinned' : ''} ${runState?.status ?? ''}`}
                  onClick={() => selectSidebarConversation(conversation)}
                  onContextMenu={(event) => openConversationContextMenu(event, conversation)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    selectSidebarConversation(conversation)
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <span className="history-item-main">
                    <span className="history-item-title">
                      {nested && <GitBranch className="history-delegation-branch" size={12} aria-hidden="true" />}
                      <span>{conversation.title}</span>
                      {conversation.workspace && (
                        <FolderOpen
                          className="history-workspace-badge"
                          size={13}
                          aria-label={t('app.workspaceAuthorized')}
                        />
                      )}
                      {delegated && (
                        <span className="history-delegation-icon" title={delegatedByLabel}>
                          <GitBranch className="history-delegation-badge" size={13} aria-label={delegatedByLabel} />
                        </span>
                      )}
                      {delegatedCount > 0 && (
                        <span className="history-delegation-count" title={t('conversationActions.delegations', { count: delegatedCount })}>
                          {delegatedCount}
                        </span>
                      )}
                      {runState?.status === 'running' && (
                        <span className="history-run-badge running" title={runStatusLabel} aria-label={runStatusLabel}>
                          <span className="mini-spinner" aria-hidden="true" />
                        </span>
                      )}
                      {runState?.status === 'completed' && (
                        <CircleCheck className="history-run-badge completed" size={13} aria-label={runStatusLabel} />
                      )}
                      {runState?.status === 'error' && (
                        <CircleAlert className="history-run-badge error" size={13} aria-label={runStatusLabel} />
                      )}
                    </span>
                    <small>
                      <time>{formatSidebarConversationTime(conversation.updatedAt, i18n.resolvedLanguage ?? 'zh-CN')}</time>
                      {delegated && <span className="history-delegation-label" title={delegatedByLabel}>{delegatedByLabel}</span>}
                      {childAssistantName && <span className="history-delegation-assistant">{childAssistantName}</span>}
                      {conversation.pinnedAt && <span>{t('conversationActions.pinned')}</span>}
                      {runState && <span className={`history-run-label ${runState.status}`}>{runStatusLabel}</span>}
                    </small>
                  </span>
                  <span className="history-item-actions">
                    <button
                      className={conversation.pinnedAt ? 'active' : ''}
                      onClick={(event) => {
                        event.stopPropagation()
                        void toggleConversationPin(conversation)
                      }}
                      title={t(conversation.pinnedAt ? 'conversationActions.unpin' : 'conversationActions.pin')}
                      type="button"
                    >
                      <Pin size={14} fill={conversation.pinnedAt ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      onClick={(event) => {
                        event.stopPropagation()
                        void removeConversation(conversation.id)
                      }}
                      title={t('conversationActions.delete')}
                      type="button"
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </div>
                )
              }
              return activeAssistantConversations.map((conversation) => (
                <Fragment key={conversation.id}>
                  {renderItem(conversation)}
                  {(delegatedChildrenByParent.get(conversation.id) ?? []).map((child) => renderItem(child, true))}
                </Fragment>
              ))
            })()}
          </div>
        </aside>
      )}

      {hiddenAssistantsOpen && (
        <HiddenAssistantsDialog
          assistants={hiddenAssistants}
          onClose={() => setHiddenAssistantsOpen(false)}
          onDelete={deleteAssistantWithConfirmation}
          onRestore={(assistant) => setAssistantHidden(assistant, false)}
        />
      )}
      {assistantCenterOpen && (
        <AddAssistantDialog
          globalProviderId={settings.activeProviderId}
          providers={providers}
          onClose={() => setAssistantCenterOpen(false)}
          onSave={saveAssistant}
          onSuggest={suggestAssistant}
          onImport={importAssistantTemplate}
        />
      )}
      {desktopSetupOpen && <DesktopAccessSetupDialog workspace={currentWorkspace} onClose={() => setDesktopSetupOpen(false)} onSave={saveDesktopWorkspace} />}
      {pendingWorkspaceRoot && (
        <WorkspaceApprovalDialog
          rootPath={pendingWorkspaceRoot}
          onCancel={() => setPendingWorkspaceRoot(null)}
          onSelect={(mode) => void confirmConversationWorkspace(mode)}
        />
      )}
      {currentWorkspace && workspaceApprovalPrompt && (
        <WorkspaceOperationApprovalDialog
          key={workspaceApprovalPrompt.id}
          prompt={workspaceApprovalPrompt}
          onRespond={(approved, remember, grantScope) => {
            window.gllm.respondWorkspaceApproval(workspaceApprovalPrompt.id, approved, remember, grantScope)
            setWorkspaceApprovalPrompts((current) => current.filter((prompt) => prompt.id !== workspaceApprovalPrompt.id))
          }}
        />
      )}
      {goalSetupOpen && (
        <GoalSetupDialog
          currentWorkspace={currentWorkspace}
          defaultWebSearchMode={webSearchMode}
          initialGoal={draft}
          onChooseDirectory={chooseGoalWorkspaceDirectory}
          onClose={() => setGoalSetupOpen(false)}
          onStart={(value) => void startGoalMode(value)}
        />
      )}
      {assistantSettingsOpen && (
        <AssistantSettingsDialog
          assistant={activeAssistant}
          assistants={assistants}
          skills={skills}
          tools={tools}
          onClose={() => setAssistantSettingsOpen(false)}
          onSave={saveAssistant}
          onExport={exportAssistantTemplate}
          onOpenExtensions={() => {
            setAssistantSettingsOpen(false)
            setSettingsInitialTab('extensions')
            setSettingsOpen(true)
          }}
        />
      )}
      {conversationModelOpen && activeConversation && (
        <ConversationModelDialog
          conversation={activeConversation}
          assistant={activeAssistant}
          globalProviderId={settings.activeProviderId}
          providers={providers}
          onClose={() => setConversationModelOpen(false)}
          onSaveAssistant={saveAssistant}
          onSaveConversation={saveConversationUpdate}
        />
      )}
      {knowledgeOpen && (
        <KnowledgeBaseDialog
          assistant={activeAssistant}
          memories={activeAssistantMemories}
          notes={activeAssistantNotes}
          onClose={() => setKnowledgeOpen(false)}
          onCopy={copyMessage}
          onDelete={deleteNote}
          onDeleteMemory={deleteAssistantMemory}
          onReference={referenceKnowledgeNote}
          onSaveMemory={saveAssistantMemory}
        />
      )}
      {spaceCenterOpen && (
        <SpaceCenterDialog
          activeSpaceId={activeProjectId}
          spaces={projects}
          dataLocation={dataLocation}
          onClose={() => setSpaceCenterOpen(false)}
          onCreate={createSpace}
          onRename={renameSpace}
          onSwitch={switchSpace}
          onDelete={deleteSpace}
        />
      )}
      {conversationSearchOpen && (
        <ConversationSearchDialog
          error={conversationSearchError}
          loading={conversationSearchLoading}
          query={conversationSearchQuery}
          response={conversationSearchResponse}
          onClose={() => setConversationSearchOpen(false)}
          onQueryChange={setConversationSearchQuery}
          onSearch={runConversationSearch}
          onSelect={openConversationSearchResult}
        />
      )}
      {agreementOpen && settings && (
        <UserAgreementDialog
          onAccept={() => void acceptUserAgreement()}
          onRecoverData={() => void recoverExistingDataDirectory()}
        />
      )}
      {firstRunSignInOpen && (
        <FirstRunSignInDialog
          onSignIn={() => void respondFirstRunSignIn(true)}
          onSkip={() => void respondFirstRunSignIn(false)}
        />
      )}
      {goldThemeOfferOpen && (
        <GoldThemeOfferDialog
          onAccept={() => void respondGoldThemeOffer(true)}
          onDecline={() => void respondGoldThemeOffer(false)}
        />
      )}
      {settingsOpen && (
        <SettingsPanel
          appVersion={appVersion}
          appBuildCode={appBuildCode}
          initialTab={settingsInitialTab}
          dataLocation={dataLocation}
          settings={settings}
          providers={providers}
          assistants={assistants}
          conversations={conversations}
          skills={skills}
          tools={tools}
          goldThemeEntitled={goldThemeEntitled}
          goldThemeEntitlementChecked={goldThemeEntitlementChecked}
          onClose={() => {
            setSettingsOpen(false)
            setSettingsInitialTab('providers')
          }}
          onSaveSettings={saveSettings}
          onSaveProvider={saveProvider}
          onCheckProvider={checkProvider}
          onCheckThemeEntitlement={checkThemeEntitlement}
          onRefreshProviderModels={refreshProviderModels}
          onDeleteProvider={deleteProvider}
          onDataLocationChange={setDataLocation}
          onSaveTool={saveToolConfig}
          onDeleteTool={deleteToolConfig}
          onSaveSkill={saveSkillConfig}
          onDeleteSkill={deleteSkillConfig}
        />
      )}
      {localTaskPlan && (
        <LocalTaskPanel
          plan={localTaskPlan}
          progress={localTaskProgress}
          result={localTaskResult}
          running={localTaskRunning}
          onApprove={() => void executePendingLocalTask()}
          onCancel={() => void window.gllm.cancelLocalFileTask(localTaskPlan.id)}
          onClose={closeLocalTask}
          onOpenOutput={(planId) => void window.gllm.openLocalTaskOutput(planId)}
        />
      )}
    </div>
  )
}

function HiddenAssistantsDialog({
  assistants,
  onClose,
  onDelete,
  onRestore
}: {
  assistants: Assistant[]
  onClose: () => void
  onDelete: (assistant: Assistant) => Promise<void>
  onRestore: (assistant: Assistant) => Promise<void>
}) {
  const { t } = useTranslation()
  const [pendingId, setPendingId] = useState<string | null>(null)

  async function runAction(assistant: Assistant, action: 'restore' | 'delete') {
    setPendingId(assistant.id)
    try {
      if (action === 'restore') await onRestore(assistant)
      else await onDelete(assistant)
    } finally {
      setPendingId(null)
    }
  }

  return (
    <ModalBackdrop onClose={onClose}>
      <section className="hidden-assistants-modal" onClick={stopModalClick}>
        <header>
          <div>
            <p>{t('about.productName')}</p>
            <h2>{t('assistantActions.hiddenTitle')}</h2>
          </div>
          <button className="icon-button compact" onClick={onClose} title={t('common.close')} type="button">
            <X size={16} />
          </button>
        </header>
        <p className="hidden-assistants-description">{t('assistantActions.hiddenDescription')}</p>
        <div className="hidden-assistants-list">
          {assistants.length === 0 && <div className="assistant-empty">{t('assistantActions.noHidden')}</div>}
          {assistants.map((assistant) => {
            const displayAssistant = localizeAssistant(assistant)
            const pending = pendingId === assistant.id
            return (
              <article className="hidden-assistant-row" key={assistant.id}>
                <AssistantAvatar assistant={assistant} />
                <span>
                  <strong>{displayAssistant.name}</strong>
                  <small>{displayAssistant.title}</small>
                </span>
                <div>
                  <button className="secondary-action" disabled={pending} onClick={() => void runAction(assistant, 'restore')} type="button">
                    <Eye size={15} />
                    {t('assistantActions.restore')}
                  </button>
                  <button className="danger-action" disabled={pending} onClick={() => void runAction(assistant, 'delete')} type="button">
                    <Trash2 size={15} />
                    {t('assistantActions.delete')}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      </section>
    </ModalBackdrop>
  )
}

function formatConversationSearchDate(timestamp: number, locale: string): string {
  return cachedDateTimeFormat(locale, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(timestamp)
}

function ConversationSearchDialog({
  error,
  loading,
  query,
  response,
  onClose,
  onQueryChange,
  onSearch,
  onSelect
}: {
  error: string
  loading: boolean
  query: string
  response: ConversationSearchResponse | null
  onClose: () => void
  onQueryChange: (query: string) => void
  onSearch: (query: string) => Promise<void>
  onSelect: (result: ConversationSearchResult) => Promise<void>
}) {
  const { t, i18n } = useTranslation()

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onSearch(query)
  }

  const statusText = loading
    ? t('conversationSearch.searching')
    : response?.mode === 'semantic'
      ? t('conversationSearch.semanticStatus', { count: response.searchedCount })
      : response?.mode === 'local'
        ? t('conversationSearch.localStatus', { count: response.searchedCount })
        : response
          ? t('conversationSearch.recentStatus', { count: response.searchedCount })
          : ''

  return (
    <ModalBackdrop onClose={onClose}>
      <section className="conversation-search-modal" onClick={stopModalClick}>
        <header>
          <div>
            <p>{t('conversationSearch.eyebrow')}</p>
            <h2>{t('conversationSearch.title')}</h2>
          </div>
          <button className="icon-button compact" onClick={onClose} title={t('common.close')} type="button">
            <X size={16} />
          </button>
        </header>

        <form className="conversation-search-form" onSubmit={submitSearch}>
          <Search size={17} />
          <input
            autoFocus
            value={query}
            maxLength={300}
            placeholder={t('conversationSearch.placeholder')}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          {query && (
            <button className="conversation-search-clear" onClick={() => onQueryChange('')} title={t('common.clear')} type="button">
              <X size={14} />
            </button>
          )}
          <button className="primary-button conversation-search-submit" disabled={loading} type="submit">
            <Sparkles size={15} />
            <span>{t('conversationSearch.submit')}</span>
          </button>
        </form>

        <div className="conversation-search-status" aria-live="polite">
          <span>{error || statusText}</span>
        </div>

        <div className="conversation-search-results">
          {!loading && response?.results.length === 0 && (
            <div className="conversation-search-empty">
              <Search size={22} />
              <strong>{t('conversationSearch.emptyTitle')}</strong>
              <span>{t('conversationSearch.emptyDescription')}</span>
            </div>
          )}
          {response?.results.map((result) => (
            <button
              className="conversation-search-result"
              key={result.conversationId}
              onClick={() => void onSelect(result)}
              type="button"
            >
              <span className="conversation-search-result-heading">
                <strong>{result.title || t('conversationSearch.untitled')}</strong>
                <time>{formatConversationSearchDate(result.updatedAt, i18n.resolvedLanguage ?? 'zh-CN')}</time>
              </span>
              <span className="conversation-search-result-meta">
                {result.projectName} · {result.assistantName}
              </span>
              <span className="conversation-search-result-snippet">{result.snippet}</span>
              {result.reason && <span className="conversation-search-result-reason">{result.reason}</span>}
            </button>
          ))}
        </div>
      </section>
    </ModalBackdrop>
  )
}

function SpaceCenterDialog({
  spaces,
  activeSpaceId,
  dataLocation,
  onClose,
  onCreate,
  onRename,
  onSwitch,
  onDelete
}: {
  spaces: Project[]
  activeSpaceId: string
  dataLocation: DataLocationInfo | null
  onClose: () => void
  onCreate: (payload: SpaceFormPayload) => Promise<void>
  onRename: (spaceId: string, payload: SpaceFormPayload) => Promise<void>
  onSwitch: (spaceId: string) => Promise<void>
  onDelete: (spaceId: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const [creating, setCreating] = useState(spaces.length <= 1)
  const [deletingId, setDeletingId] = useState('')
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [newName, setNewName] = useState(() => t('spaces.initialName'))
  const [newDescription, setNewDescription] = useState('')
  const [newLogoDataUrl, setNewLogoDataUrl] = useState('')
  // Space folder paths are read-only; no form state needed.
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editLogoDataUrl, setEditLogoDataUrl] = useState('')
  // Space folder paths are read-only; no form state needed.
  const [savingAction, setSavingAction] = useState<string | null>(null)
  const [error, setError] = useState('')
  const newLogoInputRef = useRef<HTMLInputElement>(null)
  const editLogoInputRef = useRef<HTMLInputElement>(null)
  const activeSpace = spaces.find((space) => space.id === activeSpaceId) ?? spaces[0] ?? null
  const deletingTarget = spaces.find((space) => space.id === deletingId) ?? null
  const hasMultipleSpaces = spaces.length > 1

  function startRename(space: Project) {
    setRenamingId(space.id)
    setEditName(getSpaceName(space))
    setEditDescription(space.description ?? '')
    setEditLogoDataUrl(space.logoDataUrl ?? '')
    // The space folder is displayed read-only from the saved space.
    setError('')
  }

  async function handleDelete(spaceId: string) {
    if (spaceId === defaultSpaceId) return
    setDeleting(true)
    try {
      await onDelete(spaceId)
      closeDeleteConfirm()
    } finally {
      setDeleting(false)
    }
  }

  function closeDeleteConfirm() {
    setDeletingId('')
    setDeleteConfirmText('')
  }

  // Space folders are auto-created under the data directory; users cannot bind one here.

  async function chooseSpaceLogo(event: ChangeEvent<HTMLInputElement>, target: 'create' | 'edit') {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setError(t('spaces.errors.imageOnly'))
      return
    }

    if (file.size > 8 * 1024 * 1024) {
      setError(t('spaces.errors.imageTooLarge'))
      return
    }

    try {
      const source = await readFileAsDataUrl(file)
      const cropped = await cropImageToSquareDataUrl(source, 1)
      if (target === 'create') {
        setNewLogoDataUrl(cropped)
      } else {
        setEditLogoDataUrl(cropped)
      }
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('spaces.errors.imageRead'))
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newName.trim()
    if (!name) {
      setError(t('spaces.errors.nameRequired'))
      return
    }

    setSavingAction('create')
    setError('')
    try {
      await onCreate({ name, description: newDescription, logoDataUrl: newLogoDataUrl || undefined })
      setCreating(false)
      setNewName(t('spaces.newSpace'))
      setNewDescription('')
      setNewLogoDataUrl('')
      // No path state to reset.
    } catch (err) {
      setError(err instanceof Error ? err.message : t('spaces.errors.create'))
    } finally {
      setSavingAction(null)
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!renamingId) return

    const name = editName.trim()
    if (!name) {
      setError(t('spaces.errors.nameRequired'))
      return
    }

    setSavingAction(renamingId)
    setError('')
    try {
      await onRename(renamingId, { name, description: editDescription, logoDataUrl: editLogoDataUrl || undefined })
      setRenamingId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('spaces.errors.save'))
    } finally {
      setSavingAction(null)
    }
  }

  async function openDataDirectory() {
    try {
      await window.gllm.openDataDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function handleSwitch(spaceId: string) {
    setSavingAction(`switch:${spaceId}`)
    setError('')
    try {
      await onSwitch(spaceId)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('spaces.errors.switch'))
    } finally {
      setSavingAction(null)
    }
  }

  return (
    <ModalBackdrop onClose={onClose}>
      <section className="space-center-modal" onClick={stopModalClick}>
        <header>
          <div>
            <p>{t('spaces.title')}</p>
            <h2>{getSpaceName(activeSpace)}</h2>
          </div>
          <button className="icon-button compact" onClick={onClose} title={t('common.close')} type="button">
            <X size={16} />
          </button>
        </header>

        <div className="space-center-body">
        <div className="space-current-card">
          <SpaceLogo className="large" project={activeSpace} />
          <div>
            <span>{t('spaces.currentSpace')}</span>
            <strong>{getSpaceName(activeSpace)}</strong>
            <p>{getSpaceDescription(activeSpace)}</p>
          </div>
          <em>{activeSpace?.id === defaultSpaceId ? t('app.defaultSpace') : t('app.independentSpace')}</em>
        </div>

        <section className="space-guidance">
          <div>
            <h3>{hasMultipleSpaces ? t('spaces.whySpaces') : t('spaces.whySecondSpace')}</h3>
            <p>{t('spaces.guidance')}</p>
          </div>
          <div className="space-insight-grid">
            <article>
              <Database size={17} />
              <strong>{t('spaces.isolatedContent')}</strong>
              <span>{t('spaces.isolatedContentDescription')}</span>
            </article>
            <article>
              <KeyRound size={17} />
              <strong>{t('spaces.sharedSettings')}</strong>
              <span>{t('spaces.sharedSettingsDescription')}</span>
            </article>
            <article>
              <FolderOpen size={17} />
              <strong>{t('spaces.useCases')}</strong>
              <span>{t('spaces.useCasesDescription')}</span>
            </article>
          </div>
          {hasMultipleSpaces && (
            <div className="space-switch-note">
              <CircleCheck size={15} />
              <span>{t('spaces.switchNote', { space: getSpaceName(activeSpace) })}</span>
            </div>
          )}
        </section>

        {hasMultipleSpaces && (
          <section className="space-list-section">
            <div className="space-section-heading">
              <h3>{t('spaces.allSpaces')}</h3>
              <button className="secondary-action" onClick={() => setCreating((current) => !current)} type="button">
                <Plus size={15} />
                {t('spaces.createNew')}
              </button>
            </div>
            <div className="space-list">
              {spaces.map((space) => {
                const active = space.id === activeSpaceId
                const saving = savingAction === space.id || savingAction === `switch:${space.id}`

                return (
                  <article className={`space-row ${active ? 'active' : ''}`} key={space.id}>
                    {renamingId === space.id ? (
                      <form className="space-edit-form" onSubmit={handleRename}>
                        <div className="space-logo-editor">
                          <SpaceLogo className="editable" project={{ ...space, logoDataUrl: editLogoDataUrl || undefined }} />
                          <div>
                            <strong>{space.id === defaultSpaceId ? t('spaces.defaultLogo') : t('spaces.logo')}</strong>
                            <span>
                              {space.id === defaultSpaceId
                                ? t('spaces.defaultLogoDescription')
                                : t('spaces.logoDescription')}
                            </span>
                            {space.id !== defaultSpaceId && (
                              <div className="space-logo-actions">
                                <input
                                  ref={editLogoInputRef}
                                  accept="image/*"
                                  hidden
                                  type="file"
                                  onChange={(event) => void chooseSpaceLogo(event, 'edit')}
                                />
                                <button className="secondary-action" onClick={() => editLogoInputRef.current?.click()} type="button">
                                  {t('spaces.uploadLogo')}
                                </button>
                                <button
                                  className="secondary-action"
                                  disabled={!editLogoDataUrl}
                                  onClick={() => setEditLogoDataUrl('')}
                                  type="button"
                                >
                                  {t('common.remove')}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                        <label>
                          <span>{t('spaces.name')}</span>
                          <input value={editName} onChange={(event) => setEditName(event.target.value)} />
                        </label>
                        <label>
                          <span>{t('spaces.description')}</span>
                          <textarea
                            value={editDescription}
                            onChange={(event) => setEditDescription(event.target.value)}
                            placeholder={t('spaces.description')}
                            rows={2}
                          />
                        </label>
                        <div className="space-workspace-field">
                          <span>{t('spaces.workspace')}</span>
                          <strong title={space.workspacePath}>{space.workspacePath || t('spaces.workspaceOptional')}</strong>
                          <small>{t('spaces.workspaceDescription')}</small>
                          <div className="space-data-directory">
                            <span>{t('spaces.dataDirectory')}</span>
                            <strong title={dataLocation?.effectivePath}>{dataLocation?.effectivePath || '—'}</strong>
                            <button className="secondary-action" onClick={() => void openDataDirectory()} type="button"><FolderOpen size={14} />{t('storage.openDirectory')}</button>
                          </div>
                        </div>
                        <div className="space-form-actions">
                          <button className="secondary-action" onClick={() => setRenamingId(null)} type="button">
                            {t('common.cancel')}
                          </button>
                          <button className="primary-action" disabled={saving || !editName.trim()} type="submit">
                            {t('common.save')}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <SpaceLogo project={space} />
                        <div className="space-row-main">
                          <strong>{getSpaceName(space)}</strong>
                          <span>{getSpaceDescription(space)}</span>
                        </div>
                        <div className="space-row-actions">
                          {active && (
                            <span className="space-active-badge">
                              <CircleCheck size={14} />
                              {t('common.current')}
                            </span>
                          )}
                          {!active && (
                            <button
                              className="secondary-action"
                              disabled={saving}
                              onClick={() => void handleSwitch(space.id)}
                              type="button"
                            >
                              {t('spaces.switch')}
                            </button>
                          )}
                          <button className="icon-button compact" onClick={() => startRename(space)} title={t('spaces.rename')} type="button">
                            <Pencil size={15} />
                          </button>
                          {space.id !== defaultSpaceId && (
                            <button
                              className="icon-button compact danger"
                              disabled={deleting}
                              onClick={() => { setDeletingId(space.id); setDeleteConfirmText('') }}
                              title={t('spaces.delete')}
                              type="button"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </article>
                )
              })}
            </div>
          </section>
        )}

        {(creating || !hasMultipleSpaces) && (
          <form className="space-create-form" onSubmit={handleCreate}>
            <div>
              <h3>{hasMultipleSpaces ? t('spaces.createNew') : t('spaces.createSecond')}</h3>
              <p>{t('spaces.createDescription')}</p>
            </div>
            <div className="space-logo-editor">
              <SpaceLogo
                className="editable"
                project={{
                  id: 'space_preview',
                  name: newName || t('spaces.newSpace'),
                  description: newDescription,
                  logoDataUrl: newLogoDataUrl || undefined,
                  createdAt: 0,
                  updatedAt: 0
                }}
              />
              <div>
                <strong>{t('spaces.logo')}</strong>
                <span>{t('spaces.optionalLogoDescription')}</span>
                <div className="space-logo-actions">
                  <input
                    ref={newLogoInputRef}
                    accept="image/*"
                    hidden
                    type="file"
                    onChange={(event) => void chooseSpaceLogo(event, 'create')}
                  />
                  <button className="secondary-action" onClick={() => newLogoInputRef.current?.click()} type="button">
                    {t('spaces.uploadLogo')}
                  </button>
                  <button className="secondary-action" disabled={!newLogoDataUrl} onClick={() => setNewLogoDataUrl('')} type="button">
                    {t('common.remove')}
                  </button>
                </div>
              </div>
            </div>
            <label>
              <span>{t('spaces.name')}</span>
              <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder={t('spaces.namePlaceholder')} />
            </label>
            <label>
              <span>{t('spaces.description')}</span>
              <textarea
                value={newDescription}
                onChange={(event) => setNewDescription(event.target.value)}
                placeholder={t('spaces.optional')}
                rows={2}
              />
            </label>
            <div className="space-workspace-field">
              <span>{t('spaces.workspace')}</span>
              <strong>{t('spaces.workspaceOptional')}</strong>
              <small>{t('spaces.localPathDescription')}</small>
              <div className="space-data-directory">
                <span>{t('spaces.dataDirectory')}</span>
                <strong title={dataLocation?.effectivePath}>{dataLocation?.effectivePath || '—'}</strong>
                <button className="secondary-action" onClick={() => void openDataDirectory()} type="button"><FolderOpen size={14} />{t('storage.openDirectory')}</button>
              </div>
            </div>
            {error && <p className="space-error">{error}</p>}
            <div className="space-form-actions">
              {hasMultipleSpaces && (
                <button className="secondary-action" onClick={() => setCreating(false)} type="button">
                  {t('common.cancel')}
                </button>
              )}
              <button className="primary-action" disabled={savingAction === 'create' || !newName.trim()} type="submit">
                {savingAction === 'create' ? t('spaces.creating') : t('spaces.create')}
              </button>
            </div>
          </form>
        )}

        {error && hasMultipleSpaces && !creating && <p className="space-error">{error}</p>}
        </div>
      </section>
      {deletingTarget && (
        <ModalBackdrop
          className="assistant-modal-backdrop space-delete-backdrop"
          closeOnBackdropClick={!deleting}
          onClose={() => { if (!deleting) closeDeleteConfirm() }}
        >
          <section className="space-delete-modal" onClick={stopModalClick}>
            <header>
              <div>
                <p>{t('spaces.title')}</p>
                <h2>{t('spaces.deleteTitle')}</h2>
              </div>
              <button
                className="icon-button compact"
                disabled={deleting}
                onClick={closeDeleteConfirm}
                title={t('common.close')}
                type="button"
              >
                <X size={16} />
              </button>
            </header>
            <div className="space-delete-modal-body">
              <strong>{t('spaces.deleteConfirmNamed', { space: getSpaceName(deletingTarget) })}</strong>
              <p>{t('spaces.deleteWarning')}</p>
              <label className="space-delete-input">
                <span>{t('spaces.deleteTypeHint', { space: getSpaceName(deletingTarget) })}</span>
                <input
                  autoFocus
                  disabled={deleting}
                  value={deleteConfirmText}
                  onChange={(event) => setDeleteConfirmText(event.target.value)}
                  placeholder={getSpaceName(deletingTarget)}
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="space-delete-modal-actions">
              <button
                className="secondary-action"
                disabled={deleting}
                onClick={closeDeleteConfirm}
                type="button"
              >
                {t('spaces.deleteCancel')}
              </button>
              <button
                className="primary-action danger"
                disabled={deleting || deleteConfirmText.trim().toLocaleLowerCase() !== getSpaceName(deletingTarget).toLocaleLowerCase()}
                onClick={() => void handleDelete(deletingTarget.id)}
                type="button"
              >
                {deleting ? t('spaces.deleting') : t('spaces.deleteConfirm')}
              </button>
            </div>
          </section>
        </ModalBackdrop>
      )}
    </ModalBackdrop>
  )
}

function UserAgreementDialog({ onAccept, onRecoverData }: { onAccept: () => void; onRecoverData: () => void }) {
  const { t } = useTranslation()
  const [recoverHintVisible, setRecoverHintVisible] = useState(false)

  return (
    <div className="assistant-modal-backdrop agreement-backdrop">
      <section className="agreement-modal" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <p>{t('about.productName')}</p>
            <h2>{t('agreement.title')}</h2>
          </div>
        </header>

        <div className="agreement-content">
          <p>{t('agreement.intro')}</p>
          <section>
            <strong>{t('agreement.localDataTitle')}</strong>
            <p>{t('agreement.localData')}</p>
            {recoverHintVisible && (
              <p className="agreement-recover-hint">
                {t('agreement.recoverHint')}
              </p>
            )}
          </section>
          <section>
            <strong>{t('agreement.modelServiceTitle')}</strong>
            <p>{t('agreement.modelService')}</p>
          </section>
          <section>
            <strong>{t('agreement.responsibilityTitle')}</strong>
            <p>{t('agreement.responsibility')}</p>
          </section>
          <section>
            <strong>{t('agreement.telemetryTitle')}</strong>
            <p>{t('agreement.telemetry')}</p>
          </section>
        </div>

        <div className="agreement-actions">
          <button
            className="secondary-action"
            onClick={() => {
              setRecoverHintVisible(true)
              onRecoverData()
            }}
            type="button"
          >
            {t('agreement.recover')}
          </button>
          <button className="primary-action" onClick={onAccept} type="button">
            {t('agreement.accept')}
          </button>
        </div>
      </section>
    </div>
  )
}

function CapabilityBindingList({
  label,
  emptyLabel,
  emptyActionLabel,
  items,
  selectedIds,
  onChange,
  onEmptyAction
}: {
  label: string
  emptyLabel: string
  emptyActionLabel?: string
  items: Array<{ id: string; name: string; detail: string }>
  selectedIds: string[]
  onChange: (ids: string[]) => void
  onEmptyAction?: () => void
}) {
  return (
    <fieldset className="capability-binding-list">
      <legend>{label}</legend>
      {items.length === 0 ? (
        <div className="capability-empty-state">
          <p>{emptyLabel}</p>
          {onEmptyAction && emptyActionLabel && (
            <button className="capability-empty-action" onClick={onEmptyAction} type="button">
              <Wrench size={14} />
              {emptyActionLabel}
            </button>
          )}
        </div>
      ) : items.map((item) => {
        const checked = selectedIds.includes(item.id)
        return (
          <label key={item.id}>
            <input
              checked={checked}
              type="checkbox"
              onChange={() => onChange(checked
                ? selectedIds.filter((id) => id !== item.id)
                : [...selectedIds, item.id])}
            />
            <span><strong>{item.name}</strong><small>{item.detail}</small></span>
          </label>
        )
      })}
    </fieldset>
  )
}

function AssistantDelegationList({
  assistants,
  selectedIds,
  onChange
}: {
  assistants: Assistant[]
  selectedIds: string[]
  onChange: (ids: string[]) => void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const visible = useMemo(() => filterDelegationCandidates(assistants, query), [assistants, query])
  const groups = useMemo(() => groupDelegationCandidates(visible), [visible])
  const visibleIds = visible.map((item) => item.id)
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id))
  const toggleVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds)
      onChange(selectedIds.filter((id) => !visibleSet.has(id)))
    } else {
      onChange(selectVisibleDelegates(selectedIds, visibleIds))
    }
  }

  return (
    <fieldset className="assistant-delegation-list">
      <legend>{t('assistantSettings.delegates')}</legend>
      <p className="assistant-delegation-help">
        {t('assistantSettings.delegatesDescription')}
        {' '}
        {t('assistantSettings.delegatesBudgetNote')}
      </p>
      {assistants.length === 0 ? (
        <div className="capability-empty-state"><p>{t('assistantSettings.noDelegates')}</p></div>
      ) : (
        <>
          <div className="assistant-delegation-toolbar">
            <input
              aria-label={t('assistantSettings.delegatesSearch')}
              className="assistant-delegation-search"
              placeholder={t('assistantSettings.delegatesSearch')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button
              className="secondary-action"
              disabled={visible.length === 0}
              type="button"
              onClick={toggleVisible}
            >
              {t(allVisibleSelected ? 'assistantSettings.delegatesClearVisible' : 'assistantSettings.delegatesSelectAll')}
            </button>
            <span className="assistant-delegation-count">
              {t('assistantSettings.delegatesCount', { count: selectedIds.length })}
            </span>
          </div>
          {visible.length === 0 ? (
            <div className="capability-empty-state"><p>{t('assistantSettings.delegatesNoMatch')}</p></div>
          ) : (
            groups.map((group) => (
              <div className="assistant-delegation-group" key={group.key}>
                <h4>{t(`assistantSettings.delegateGroups.${group.key}`)}</h4>
                <div className="assistant-delegation-grid">
                  {group.assistants.map((item) => {
                    const checked = selectedIds.includes(item.id)
                    return (
                      <label className={checked ? 'selected' : ''} key={item.id}>
                        <input
                          checked={checked}
                          type="checkbox"
                          onChange={() => onChange(checked
                            ? selectedIds.filter((id) => id !== item.id)
                            : selectVisibleDelegates(selectedIds, [item.id]))}
                        />
                        <AssistantAvatar assistant={item} />
                        <span>
                          <strong>{item.name}</strong>
                          <small>{item.title}</small>
                        </span>
                        <span className="assistant-delegation-check"><CircleCheck size={17} /></span>
                      </label>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </>
      )}
    </fieldset>
  )
}

function AssistantSettingsDialog({
  assistant,
  assistants,
  skills,
  tools,
  onClose,
  onSave,
  onExport,
  onOpenExtensions
}: {
  assistant: Assistant
  assistants: Assistant[]
  skills: SkillConfig[]
  tools: ToolConfig[]
  onClose: () => void
  onSave: (assistant: Assistant) => Promise<Assistant>
  onExport: (assistant: Assistant) => Promise<void>
  onOpenExtensions: () => void
}) {
  const { t } = useTranslation()
  const builtInAssistant = DEFAULT_ASSISTANTS.find((item) => item.id === assistant.id)
  const [name, setName] = useState(assistant.name)
  const [title, setTitle] = useState(assistant.title)
  const [tone, setTone] = useState(assistant.tone)
  const [avatarDataUrl, setAvatarDataUrl] = useState(assistant.avatarDataUrl ?? '')
  const [avatarSourceDataUrl, setAvatarSourceDataUrl] = useState('')
  const [avatarZoom, setAvatarZoom] = useState(1)
  const [systemPrompt, setSystemPrompt] = useState(assistant.systemPrompt)
  const [starterPromptText, setStarterPromptText] = useState(assistant.starterPrompts.join('\n'))
  const [assistantStatus, setAssistantStatus] = useState(assistant.status ?? 'active')
  const [sourceLocator, setSourceLocator] = useState(assistant.configSource?.locator ?? '')
  const [configVersion, setConfigVersion] = useState(assistant.configSource?.version ?? '1.0.0')
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(assistant.skillIds ?? [])
  const [selectedToolIds, setSelectedToolIds] = useState<string[]>(assistant.toolIds ?? [])
  const [delegateAssistantIds, setDelegateAssistantIds] = useState<string[]>(assistant.delegateAssistantIds ?? [])
  const [workspacePath, setWorkspacePath] = useState(assistant.workspacePath ?? '')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const previewAssistant: Assistant = { ...assistant, name, title, tone, avatarDataUrl: avatarDataUrl || undefined }
  const starterPrompts = starterPromptText
    .split('\n')
    .map((prompt) => prompt.trim())
    .filter(Boolean)
    .slice(0, 6)
  const changed =
    name.trim() !== assistant.name ||
    title.trim() !== assistant.title ||
    tone.trim() !== assistant.tone ||
    (avatarDataUrl || undefined) !== (assistant.avatarDataUrl || undefined) ||
    systemPrompt.trim() !== assistant.systemPrompt ||
    starterPrompts.join('\n') !== assistant.starterPrompts.join('\n') ||
    assistantStatus !== (assistant.status ?? 'active') ||
    sourceLocator.trim() !== (assistant.configSource?.locator ?? '') ||
    configVersion.trim() !== (assistant.configSource?.version ?? '1.0.0') ||
    selectedSkillIds.join('|') !== (assistant.skillIds ?? []).join('|') ||
    selectedToolIds.join('|') !== (assistant.toolIds ?? []).join('|') ||
    delegateAssistantIds.join('|') !== (assistant.delegateAssistantIds ?? []).join('|') ||
    (workspacePath || undefined) !== (assistant.workspacePath || undefined)

  useEffect(() => {
    if (!avatarSourceDataUrl) return

    let disposed = false
    cropImageToSquareDataUrl(avatarSourceDataUrl, avatarZoom)
      .then((dataUrl) => {
        if (!disposed) setAvatarDataUrl(dataUrl)
      })
      .catch((error) => {
        if (!disposed) setStatus(error instanceof Error ? error.message : t('assistantSettings.errors.crop'))
      })

    return () => {
      disposed = true
    }
  }, [avatarSourceDataUrl, avatarZoom])

  useEffect(() => {
    const availableIds = new Set(assistants
      .filter((item) => item.id !== assistant.id && (item.status ?? 'active') === 'active')
      .map((item) => item.id))
    setDelegateAssistantIds((current) => current.filter((id) => availableIds.has(id)))
  }, [assistant.id, assistants])

  async function chooseAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setStatus(t('assistantSettings.errors.imageOnly'))
      return
    }

    if (file.size > 8 * 1024 * 1024) {
      setStatus(t('assistantSettings.errors.imageTooLarge'))
      return
    }

    try {
      const source = await readFileAsDataUrl(file)
      const cropped = await cropImageToSquareDataUrl(source, 1)
      setAvatarZoom(1)
      setAvatarSourceDataUrl(source)
      setAvatarDataUrl(cropped)
      setStatus(t('assistantSettings.previewReady'))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : t('assistantSettings.errors.imageRead'))
    }
  }

  async function save() {
    const nextPrompt = systemPrompt.trim()
    if (!nextPrompt) {
      setStatus(t('assistantSettings.errors.promptRequired'))
      return
    }

    setSaving(true)
    setStatus(t('assistantSettings.saving'))
    try {
      await onSave({
        ...assistant,
        name: name.trim() || assistant.name,
        title: title.trim() || assistant.title,
        tone: tone.trim() || assistant.tone,
        systemPrompt: nextPrompt,
        starterPrompts: starterPrompts.length > 0 ? starterPrompts : assistant.starterPrompts,
        avatarDataUrl: avatarDataUrl || undefined,
        status: assistantStatus,
        configSource: {
          type: assistant.configSource?.type ?? (assistant.builtIn ? 'built-in' : 'local'),
          locator: sourceLocator.trim() || undefined,
          version: configVersion.trim() || '1.0.0'
        },
        skillIds: selectedSkillIds,
        toolIds: selectedToolIds,
        delegateAssistantIds,
        workspacePath: workspacePath || undefined,
        updatedAt: Date.now()
      })
      setStatus(t('assistantSettings.saved'))
      onClose()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  function restoreBuiltInPrompt() {
    if (!builtInAssistant) return
    setSystemPrompt(builtInAssistant.systemPrompt)
    setStatus(t('assistantSettings.promptRestored'))
  }

  function restoreDefaultAvatar() {
    setAvatarSourceDataUrl('')
    setAvatarDataUrl('')
    setAvatarZoom(1)
    setStatus(t('assistantSettings.avatarRestored'))
  }

  return (
    <ModalBackdrop onClose={onClose}>
      <section className="assistant-settings-modal" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <p>{assistant.builtIn ? t('assistantSettings.builtIn') : t('assistantSettings.custom')}</p>
            <h2>{t('assistantSettings.title')}</h2>
          </div>
          <button className="icon-button" onClick={onClose} title={t('common.close')} type="button">
            <X size={18} />
          </button>
        </header>

        <div className="assistant-settings-form">
          <div className="assistant-avatar-editor">
            <AssistantAvatar assistant={previewAssistant} className="large" />
            <div>
              <strong>{t('assistantSettings.avatar')}</strong>
              <p>{t('assistantSettings.avatarDescription')}</p>
              <input ref={avatarInputRef} accept="image/*" hidden type="file" onChange={(event) => void chooseAvatar(event)} />
              <div className="assistant-avatar-actions">
                <button className="secondary-action" disabled={saving} onClick={() => avatarInputRef.current?.click()} type="button">
                  {t('assistantSettings.uploadImage')}
                </button>
                <button className="secondary-action" disabled={saving || !avatarDataUrl} onClick={restoreDefaultAvatar} type="button">
                  {t('assistantSettings.restoreAvatar')}
                </button>
              </div>
              {avatarSourceDataUrl && (
                <label className="assistant-avatar-zoom">
                  <span>{t('assistantSettings.cropZoom')}</span>
                  <input
                    max="2.5"
                    min="1"
                    step="0.01"
                    type="range"
                    value={avatarZoom}
                    onChange={(event) => setAvatarZoom(Number(event.target.value))}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="form-row two">
            <label>
              <span>{t('assistantSettings.name')}</span>
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label>
              <span>{t('assistantSettings.tone')}</span>
              <input value={tone} onChange={(event) => setTone(event.target.value)} />
            </label>
          </div>

          <label>
            <span>{t('assistantSettings.description')}</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>

          <div className="form-row two">
            <label>
              <span>{t('assistantSettings.status')}</span>
              <select value={assistantStatus} onChange={(event) => setAssistantStatus(event.target.value as NonNullable<Assistant['status']>)}>
                <option value="active">{t('assistantSettings.statuses.active')}</option>
                <option value="draft">{t('assistantSettings.statuses.draft')}</option>
                <option value="paused">{t('assistantSettings.statuses.paused')}</option>
              </select>
            </label>
            <label>
              <span>{t('assistantSettings.configVersion')}</span>
              <input value={configVersion} onChange={(event) => setConfigVersion(event.target.value)} />
            </label>
          </div>

          <label>
            <span>{t('assistantSettings.configSource')}</span>
            <input
              placeholder={t('assistantSettings.configSourcePlaceholder')}
              value={sourceLocator}
              onChange={(event) => setSourceLocator(event.target.value)}
            />
          </label>

          <CapabilityBindingList
            emptyLabel={t('assistantSettings.noSkills')}
            emptyActionLabel={t('assistantSettings.openExtensions')}
            items={skills.map((skill) => ({ id: skill.id, name: skill.name, detail: `${skill.version} · ${t(`assistantSettings.statuses.${skill.status}`)}` }))}
            label={t('assistantSettings.skills')}
            selectedIds={selectedSkillIds}
            onChange={setSelectedSkillIds}
            onEmptyAction={onOpenExtensions}
          />

          <CapabilityBindingList
            emptyLabel={t('assistantSettings.noTools')}
            items={tools.map((tool) => ({ id: tool.id, name: tool.name, detail: t(`tools.types.${tool.type}`) }))}
            label={t('assistantSettings.tools')}
            selectedIds={selectedToolIds}
            onChange={setSelectedToolIds}
          />

          <AssistantDelegationList
            assistants={assistants.filter((item) => item.id !== assistant.id && (item.status ?? 'active') === 'active')}
            selectedIds={delegateAssistantIds}
            onChange={setDelegateAssistantIds}
          />

          <label>
            <span>{t('assistantSettings.workspacePath')}</span>
            <div className="assistant-workspace-picker">
              <input
                value={workspacePath}
                placeholder={t('assistantSettings.workspacePathPlaceholder')}
                readOnly
                aria-label={t('assistantSettings.workspacePath')}
              />
              <button className="secondary-action" type="button" onClick={() => void window.gllm.chooseWorkspaceDirectory().then((path) => {
                if (path) { setWorkspacePath(path); setStatus('') }
              }).catch((error) => setStatus(error instanceof Error ? error.message : String(error)))}>
                {t('assistantSettings.chooseWorkspace')}
              </button>
              <button className="secondary-action" type="button" disabled={!workspacePath} onClick={() => setWorkspacePath('')}>
                {t('common.clear')}
              </button>
            </div>
            <small>{t('assistantSettings.workspacePathNote')}</small>
          </label>

          <label>
            <span>{t('assistantSettings.systemPrompt')}</span>
            <textarea
              className="assistant-prompt-textarea"
              value={systemPrompt}
              onChange={(event) => setSystemPrompt(event.target.value)}
            />
          </label>

          <label>
            <span>{t('assistantSettings.starters')}</span>
            <textarea
              className="assistant-starters-textarea"
              value={starterPromptText}
              onChange={(event) => setStarterPromptText(event.target.value)}
            />
          </label>

          <div className="assistant-settings-note">
            {t('assistantSettings.promptNote')}
          </div>

          {status && <div className="assistant-status">{status}</div>}
        </div>

        <div className="form-actions assistant-settings-actions">
          <button className="secondary-action" disabled={saving} onClick={() => void onExport(assistant)} type="button">
            {t('assistantTemplates.export')}
          </button>
          <button className="secondary-action" disabled={!builtInAssistant || saving} onClick={restoreBuiltInPrompt} type="button">
            {t('assistantSettings.restorePrompt')}
          </button>
          <button className="secondary-action" disabled={saving} onClick={onClose} type="button">
            {t('settings.closeWithoutSaving')}
          </button>
          <button className="primary-action" disabled={saving || !changed} onClick={() => void save()} type="button">
            <Save size={17} />
            {t('assistantSettings.save')}
          </button>
        </div>
      </section>
    </ModalBackdrop>
  )
}

function AddAssistantDialog({
  globalProviderId,
  providers,
  onClose,
  onSave,
  onSuggest,
  onImport
}: {
  globalProviderId: string
  providers: ApiProvider[]
  onClose: () => void
  onSave: (assistant: Assistant) => Promise<Assistant>
  onSuggest: (keyword: string, provider: ApiProvider) => Promise<AssistantSuggestion>
  onImport: () => Promise<void>
}) {
  const { t } = useTranslation()
  const [keyword, setKeyword] = useState('')
  const [activePresetCategory, setActivePresetCategory] = useState(ASSISTANT_PRESET_CATEGORIES[0])
  const [providerId, setProviderId] = useState(globalProviderId)
  const selectedProvider = getProviderById(providerId, providers)
  const [modelId, setModelId] = useState(selectedProvider.defaultModel)
  const [assistantStatus, setAssistantStatus] = useState('')
  const [isWorking, setIsWorking] = useState(false)
  const modelOptions = getModelOptions(selectedProvider, modelId)
  const selectedModel = modelId.trim() || selectedProvider.defaultModel.trim()
  const aiGenerateUnavailableReason = !selectedModel
    ? t('addAssistant.selectModel')
    : isProviderApiKeyMissing(selectedProvider)
      ? t('addAssistant.apiKeyRequired', { provider: selectedProvider.name })
      : ''
  const canGenerateAssistant = !isWorking && Boolean(keyword.trim()) && !aiGenerateUnavailableReason
  const visiblePresets = keyword.trim()
    ? searchLocalizedAssistantPresets(keyword, '')
    : searchLocalizedAssistantPresets('', activePresetCategory)

  function selectProvider(nextProviderId: string) {
    const nextProvider = getProviderById(nextProviderId, providers)
    setProviderId(nextProvider.id)
    setModelId(nextProvider.defaultModel)
  }

  function createAssistantFromSuggestion(suggestion: AssistantSuggestion): Assistant {
    const now = Date.now()

    return {
      id: createId('assistant'),
      name: suggestion.name,
      title: suggestion.title,
      tone: suggestion.tone,
      color: suggestion.color,
      icon: suggestion.icon,
      systemPrompt: suggestion.systemPrompt,
      starterPrompts: suggestion.starterPrompts,
      modelProviderId: selectedProvider.id,
      modelId: selectedModel,
      builtIn: false,
      createdAt: now,
      updatedAt: now
    }
  }

  async function addAssistant(suggestion: AssistantSuggestion, pendingMessage: string) {
    if (isWorking) return
    setIsWorking(true)
    setAssistantStatus(pendingMessage)

    try {
      const saved = await onSave(createAssistantFromSuggestion(suggestion))
      setAssistantStatus(t('addAssistant.added', { assistant: saved.name }))
      onClose()
    } catch (error) {
      setAssistantStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setIsWorking(false)
    }
  }

  async function usePresetAssistant(preset: AssistantPreset) {
    await addAssistant(preset, t('addAssistant.adding', { assistant: preset.name }))
  }

  async function generateAssistant(nextKeyword = keyword) {
    const text = nextKeyword.trim()
    if (!text) {
      setAssistantStatus(t('addAssistant.keywordRequired'))
      return
    }

    if (aiGenerateUnavailableReason) {
      setAssistantStatus(aiGenerateUnavailableReason)
      return
    }

    const matchedPreset = findLocalizedAssistantPreset(text)
    if (matchedPreset) {
      setActivePresetCategory(matchedPreset.featured ? '精选' : matchedPreset.category)
      await usePresetAssistant(matchedPreset)
      return
    }

    if (isWorking) return
    setIsWorking(true)
    setAssistantStatus(t('addAssistant.generating', { keyword: text }))

    try {
      const suggestion = await onSuggest(text, {
        ...selectedProvider,
        defaultModel: selectedModel,
        models: getModelOptions(selectedProvider, selectedModel)
      })
      const saved = await onSave(createAssistantFromSuggestion(suggestion))
      setAssistantStatus(t('addAssistant.added', { assistant: saved.name }))
      onClose()
    } catch (error) {
      setAssistantStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setIsWorking(false)
    }
  }

  return (
    <ModalBackdrop onClose={onClose}>
      <section className="add-assistant-modal" onClick={stopModalClick}>
        <header>
          <div>
            <p>{t('about.productName')}</p>
            <h2>{t('addAssistant.title')}</h2>
          </div>
          <div className="header-actions">
            <button className="secondary-action" onClick={() => void onImport()} type="button">
              {t('assistantTemplates.import')}
            </button>
            <button className="icon-button" onClick={onClose} title={t('common.close')}>
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="assistant-simple-search">
          <input
            autoFocus
            placeholder={t('addAssistant.searchPlaceholder')}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void generateAssistant()
              }
            }}
          />
          <button
            className="assistant-ai-generate-button"
            disabled={!canGenerateAssistant}
            onClick={() => void generateAssistant()}
            title={
              aiGenerateUnavailableReason ||
              (keyword.trim()
                ? t('addAssistant.generateTitle', { provider: selectedProvider.name, model: selectedModel })
                : t('addAssistant.keywordRequired'))
            }
            type="button"
          >
            <Sparkles size={16} />
            {t('addAssistant.generate')}
          </button>
        </div>

        <div className="assistant-create-model">
          <label>
            <span>{t('addAssistant.provider')}</span>
            <select value={providerId} onChange={(event) => selectProvider(event.target.value)}>
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t('modelPicker.model')}</span>
            <select value={modelId} onChange={(event) => setModelId(event.target.value)}>
              {modelOptions.map((model) => (
                <option key={model.id} value={model.id}>
                  {getModelDisplayLabel(model)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!keyword.trim() && (
          <div className="preset-category-tabs">
            {ASSISTANT_PRESET_CATEGORIES.map((category) => (
              <button
                key={category}
                className={category === activePresetCategory ? 'active' : ''}
                onClick={() => setActivePresetCategory(category)}
                type="button"
              >
                {localizeAssistantPresetCategory(category)}
              </button>
            ))}
          </div>
        )}

        <div className="assistant-preset-results">
          {visiblePresets.slice(0, 12).map((preset) => {
            const Icon = iconMap[preset.icon]

            return (
              <button
                key={preset.id}
                className={`assistant-preset-card ${preset.color}`}
                disabled={isWorking}
                onClick={() => void usePresetAssistant(preset)}
                type="button"
              >
                <span className={`assistant-icon ${preset.color}`}>
                  <Icon size={18} />
                </span>
                <span>
                  <strong>{preset.name}</strong>
                  <small>{preset.title}</small>
                  <em>{preset.description}</em>
                </span>
                <b>{t('common.add')}</b>
              </button>
            )
          })}

          {visiblePresets.length === 0 && (
            <div className="preset-empty">{t('addAssistant.empty')}</div>
          )}
        </div>

        {assistantStatus && <div className="assistant-status">{assistantStatus}</div>}
      </section>
    </ModalBackdrop>
  )
}

function ConversationModelDialog({
  conversation,
  assistant,
  globalProviderId,
  providers,
  onClose,
  onSaveAssistant,
  onSaveConversation
}: {
  conversation: Conversation
  assistant: Assistant
  globalProviderId: string
  providers: ApiProvider[]
  onClose: () => void
  onSaveAssistant: (assistant: Assistant) => Promise<Assistant>
  onSaveConversation: (conversation: Conversation) => void
}) {
  const { t } = useTranslation()
  const displayAssistant = localizeAssistant(assistant)
  const globalProvider = getProviderById(globalProviderId, providers)
  const assistantProvider = getEffectiveProvider(assistant, globalProvider, providers)
  const initialProviderId =
    conversation.modelProviderId && providers.some((provider) => provider.id === conversation.modelProviderId)
      ? conversation.modelProviderId
      : assistantProvider.id
  const [providerId, setProviderId] = useState(initialProviderId)
  const selectedProvider = getProviderById(providerId, providers)
  const [modelId, setModelId] = useState(conversation.modelId || assistantProvider.defaultModel)
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)

  function selectProvider(nextProviderId: string) {
    const nextProvider = getProviderById(nextProviderId, providers)
    setProviderId(nextProvider.id)
    setModelId(nextProvider.defaultModel)
  }

  function saveConversationModel(useAssistantDefault = false) {
    setSaving(true)
    setStatus(useAssistantDefault ? t('conversationModel.usingDefault') : t('conversationModel.savingConversation'))

    try {
      const nextProvider = useAssistantDefault ? assistantProvider : selectedProvider
      onSaveConversation({
        ...conversation,
        modelProviderId: nextProvider.id,
        modelId: useAssistantDefault ? assistantProvider.defaultModel : modelId,
        updatedAt: Date.now()
      })
      setStatus(
        useAssistantDefault
          ? t('conversationModel.defaultApplied', { model: assistantProvider.defaultModel })
          : t('conversationModel.conversationApplied', { provider: selectedProvider.name, model: modelId })
      )
      onClose()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  async function saveAsAssistantDefault() {
    setSaving(true)
    setStatus(t('conversationModel.savingDefault'))

    try {
      const saved = await onSaveAssistant({
        ...assistant,
        modelProviderId: selectedProvider.id,
        modelId
      })
      setStatus(t('conversationModel.defaultSaved', { assistant: saved.name, provider: selectedProvider.name, model: modelId }))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalBackdrop onClose={onClose}>
      <section className="assistant-model-modal" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <p>{displayAssistant.name}</p>
            <h2>{t('conversationModel.title')}</h2>
          </div>
          <button className="icon-button" onClick={onClose} title={t('common.close')}>
            <X size={18} />
          </button>
        </header>

        <div className="assistant-model-note">
          {t('conversationModel.note', {
            conversation: conversation.title,
            provider: assistantProvider.name,
            model: assistantProvider.defaultModel
          })}
        </div>

        <label>
          <span>{t('addAssistant.provider')}</span>
          <select value={providerId} onChange={(event) => selectProvider(event.target.value)}>
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name}
              </option>
            ))}
          </select>
        </label>

        <ModelPickerMenu provider={selectedProvider} value={modelId} onChange={setModelId} />

        <div className="form-actions">
          <button className="secondary-action" disabled={saving} onClick={() => saveConversationModel(true)} type="button">
            {t('conversationModel.useDefault')}
          </button>
          <button className="secondary-action" disabled={saving || !modelId.trim()} onClick={() => void saveAsAssistantDefault()} type="button">
            {t('conversationModel.saveDefault')}
          </button>
          <button className="primary-action" disabled={saving || !modelId.trim()} onClick={() => saveConversationModel()} type="button">
            <Save size={17} />
            {t('conversationModel.saveConversation')}
          </button>
        </div>

        {status && <div className="assistant-status">{status}</div>}
      </section>
    </ModalBackdrop>
  )
}

function KnowledgeBaseDialog({
  assistant,
  memories,
  notes,
  onClose,
  onCopy,
  onDelete,
  onDeleteMemory,
  onReference,
  onSaveMemory
}: {
  assistant: Assistant
  memories: AssistantMemory[]
  notes: KnowledgeNote[]
  onClose: () => void
  onCopy: (content: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onDeleteMemory: (id: string) => Promise<void>
  onReference: (note: KnowledgeNote) => void
  onSaveMemory: (memory: AssistantMemory) => Promise<AssistantMemory>
}) {
  const { t, i18n } = useTranslation()
  const displayAssistant = localizeAssistant(assistant)
  const [query, setQuery] = useState('')
  const [activeTab, setActiveTab] = useState<'knowledge' | 'memory'>('knowledge')
  const [memoryDraft, setMemoryDraft] = useState('')
  const [status, setStatus] = useState('')
  const normalizedQuery = query.trim().toLowerCase()
  const visibleNotes = normalizedQuery
    ? notes.filter((note) => `${note.title}\n${note.content}`.toLowerCase().includes(normalizedQuery))
    : notes
  const visibleMemories = normalizedQuery
    ? memories.filter((memory) => memory.content.toLowerCase().includes(normalizedQuery))
    : memories

  async function addMemory(content: string, source?: Pick<AssistantMemory, 'sourceNoteId' | 'sourceMessageId'>) {
    const text = content.trim()
    if (!text) {
      setStatus(t('knowledge.memoryRequired'))
      return
    }

    const now = Date.now()
    try {
      const saved = await onSaveMemory({
        id: createId('memory'),
        assistantId: assistant.id,
        content: text,
        enabled: true,
        sourceNoteId: source?.sourceNoteId,
        sourceMessageId: source?.sourceMessageId,
        createdAt: now,
        updatedAt: now
      })
      setStatus(t('knowledge.memoryAdded', { content: saved.content.slice(0, 28) }))
      setMemoryDraft('')
      setActiveTab('memory')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    }
  }

  async function toggleMemory(memory: AssistantMemory) {
    try {
      const saved = await onSaveMemory({ ...memory, enabled: !memory.enabled, updatedAt: Date.now() })
      setStatus(saved.enabled ? t('knowledge.memoryEnabled') : t('knowledge.memoryDisabled'))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    }
  }

  async function removeMemory(memory: AssistantMemory) {
    try {
      await onDeleteMemory(memory.id)
      setStatus(t('knowledge.memoryDeleted'))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <ModalBackdrop onClose={onClose}>
      <section className="knowledge-modal" onClick={stopModalClick}>
        <header>
          <div>
            <p>{displayAssistant.name}</p>
            <h2>{t('knowledge.title')}</h2>
          </div>
          <button className="icon-button" onClick={onClose} title={t('common.close')}>
            <X size={18} />
          </button>
        </header>

        <div className="knowledge-tabs">
          <button className={activeTab === 'knowledge' ? 'active' : ''} onClick={() => setActiveTab('knowledge')} type="button">
            {t('knowledge.knowledgeTab')}
          </button>
          <button className={activeTab === 'memory' ? 'active' : ''} onClick={() => setActiveTab('memory')} type="button">
            {t('knowledge.memoryTab')}
          </button>
        </div>

        <div className="knowledge-search">
          <input
            autoFocus
            placeholder={activeTab === 'knowledge' ? t('knowledge.searchKnowledge') : t('knowledge.searchMemory')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        {activeTab === 'knowledge' ? (
          <div className="knowledge-list">
            {visibleNotes.length === 0 && <div className="knowledge-empty">{t('knowledge.emptyKnowledge')}</div>}
            {visibleNotes.map((note) => (
              <article className="knowledge-item" key={note.id}>
                <div>
                  <strong>{note.title}</strong>
                  <time>{new Date(note.createdAt).toLocaleString(i18n.resolvedLanguage)}</time>
                </div>
                <p>{note.content}</p>
                <div className="knowledge-actions">
                  <button
                    type="button"
                    onClick={() => {
                      onReference(note)
                      setStatus(t('knowledge.referenced', { title: note.title }))
                    }}
                  >
                    <AtSign size={15} />
                    {t('common.quote')}
                  </button>
                  <button type="button" onClick={() => void addMemory(note.content, { sourceNoteId: note.id, sourceMessageId: note.messageId })}>
                    <Brain size={15} />
                    {t('knowledge.remember')}
                  </button>
                  <button type="button" onClick={() => void onCopy(note.content)}>
                    <Copy size={15} />
                    {t('common.copy')}
                  </button>
                  <button type="button" onClick={() => void onDelete(note.id)}>
                    <Trash2 size={15} />
                    {t('common.delete')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <>
            <div className="memory-form">
              <textarea
                placeholder={t('knowledge.memoryPlaceholder')}
                value={memoryDraft}
                onChange={(event) => setMemoryDraft(event.target.value)}
                rows={3}
              />
              <button className="primary-action" type="button" onClick={() => void addMemory(memoryDraft)}>
                <Plus size={16} />
                {t('knowledge.addMemory')}
              </button>
            </div>

            <div className="knowledge-list">
              {visibleMemories.length === 0 && <div className="knowledge-empty">{t('knowledge.emptyMemory')}</div>}
              {visibleMemories.map((memory) => (
                <article className={`memory-item ${memory.enabled ? 'enabled' : ''}`} key={memory.id}>
                  <div>
                    <strong>{memory.enabled ? t('common.enabled') : t('common.disabled')}</strong>
                    <time>{new Date(memory.updatedAt).toLocaleString(i18n.resolvedLanguage)}</time>
                  </div>
                  <p>{memory.content}</p>
                  <div className="knowledge-actions">
                    <button type="button" onClick={() => void toggleMemory(memory)}>
                      <CircleCheck size={15} />
                      {memory.enabled ? t('knowledge.disable') : t('knowledge.enable')}
                    </button>
                    <button type="button" onClick={() => void onCopy(memory.content)}>
                      <Copy size={15} />
                      {t('common.copy')}
                    </button>
                    <button type="button" onClick={() => void removeMemory(memory)}>
                      <Trash2 size={15} />
                      {t('common.delete')}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        {status && <div className="assistant-status">{status}</div>}
      </section>
    </ModalBackdrop>
  )
}

function parseKeyValueLines(raw: string, separator: '=' | ':'): Record<string, string> | undefined {
  const entries: Array<[string, string]> = []
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf(separator)
    const fallbackIdx = idx === -1 && separator === ':' ? trimmed.indexOf('=') : idx
    if (fallbackIdx <= 0) continue
    const key = trimmed.slice(0, fallbackIdx).trim()
    const value = trimmed.slice(fallbackIdx + 1).trim()
    if (key) entries.push([key, value])
  }
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

function formatKeyValueLines(record: Record<string, string> | undefined, separator: '=' | ':'): string {
  if (!record) return ''
  return Object.entries(record).map(([key, value]) => `${key}${separator === ':' ? ': ' : '='}${value}`).join('\n')
}

function ToolConfigDialog({
  embedded = false,
  skills,
  tools,
  onClose,
  onDelete,
  onSave,
  onDeleteSkill,
  onSaveSkill
}: {
  embedded?: boolean
  skills: SkillConfig[]
  tools: ToolConfig[]
  onClose: () => void
  onDelete: (id: string) => Promise<void>
  onSave: (tool: ToolConfig) => Promise<ToolConfig>
  onDeleteSkill: (id: string) => Promise<void>
  onSaveSkill: (skill: SkillConfig) => Promise<SkillConfig>
}) {
  const { t } = useTranslation()
  const [editingToolId, setEditingToolId] = useState<string | null>(null)
  const [type, setType] = useState<ToolConfigType>('function')
  const [name, setName] = useState('')
  const [endpoint, setEndpoint] = useState('')
  const [mcpTransport, setMcpTransport] = useState<McpTransportType>('auto')
  const [mcpEnvText, setMcpEnvText] = useState('')
  const [mcpHeadersText, setMcpHeadersText] = useState('')
  const [mcpDiscoveredTools, setMcpDiscoveredTools] = useState<McpDiscoveredTool[]>([])
  const [testingMcpId, setTestingMcpId] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [activeSection, setActiveSection] = useState<'skills' | 'tools'>('skills')
  const [skillName, setSkillName] = useState('')
  const [skillDescription, setSkillDescription] = useState('')
  const [skillInstructions, setSkillInstructions] = useState('')
  const [skillImportSource, setSkillImportSource] = useState('')
  const skillFileInputRef = useRef<HTMLInputElement>(null)

  async function saveNewSkill() {
    if (!skillName.trim() || !skillInstructions.trim()) {
      setStatus(t('skills.required'))
      return
    }
    setSaving(true)
    const now = Date.now()
    try {
      const saved = await onSaveSkill({
        id: createId('skill'),
        name: skillName.trim(),
        description: skillDescription.trim(),
        instructions: skillInstructions.trim(),
        version: '1.0.0',
        status: 'active',
        sourceType: skillImportSource ? 'imported' : 'local',
        sourceLocator: skillImportSource || undefined,
        toolIds: [],
        createdAt: now,
        updatedAt: now
      })
      setStatus(t('skills.saved', { skill: saved.name }))
      setSkillName('')
      setSkillDescription('')
      setSkillInstructions('')
      setSkillImportSource('')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  async function chooseSkillMarkdown(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!/\.(?:md|markdown)$/i.test(file.name)) {
      setStatus(t('skills.markdownOnly'))
      return
    }
    if (file.size > 1024 * 1024) {
      setStatus(t('skills.fileTooLarge'))
      return
    }

    try {
      const parsed = parseSkillMarkdown(await file.text(), file.name)
      if (!parsed.instructions) {
        setStatus(t('skills.emptyFile'))
        return
      }
      setSkillName(parsed.name)
      setSkillDescription(parsed.description)
      setSkillInstructions(parsed.instructions)
      setSkillImportSource(file.name)
      setStatus(t('skills.fileReady', { file: file.name }))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : t('skills.fileReadFailed'))
    }
  }

  async function toggleSkill(skill: SkillConfig) {
    setSaving(true)
    try {
      const saved = await onSaveSkill({ ...skill, status: skill.status === 'active' ? 'paused' : 'active' })
      setStatus(t(saved.status === 'active' ? 'skills.enabled' : 'skills.disabled', { skill: saved.name }))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  async function createSkillRevision(skill: SkillConfig) {
    const instructions = window.prompt(t('skills.revisionPrompt'), skill.instructions)
    if (instructions === null || !instructions.trim() || instructions.trim() === skill.instructions) return
    const reason = window.prompt(t('skills.revisionReasonPrompt'), '') ?? ''
    const saved = await onSaveSkill(evolveSkill(skill, instructions, reason))
    setStatus(t('skills.revisionSaved', { skill: saved.name, version: saved.version }))
  }

  async function rollbackLatestSkillRevision(skill: SkillConfig) {
    const revision = skill.revisions?.at(-1)
    if (!revision || !window.confirm(t('skills.rollbackConfirm', { version: revision.version }))) return
    const saved = await onSaveSkill(rollbackSkill(skill, revision.version))
    setStatus(t('skills.rolledBack', { skill: saved.name, version: saved.version }))
  }

  async function addSkillFeedbackCase(skill: SkillConfig) {
    const input = window.prompt(t('skills.evalInputPrompt'), '')
    if (!input?.trim()) return
    const expected = window.prompt(t('skills.evalExpectedPrompt'), '')
    if (!expected?.trim()) return
    const output = window.prompt(t('skills.evalOutputPrompt'), '') ?? ''
    const saved = await onSaveSkill(addSkillEvalCase(skill, input, expected.split(/[,，\n]/), output))
    setStatus(t('skills.evalAdded', { skill: saved.name }))
  }

  async function runSkillRegression(skill: SkillConfig) {
    const saved = await onSaveSkill(evaluateSkillRegression(skill))
    setStatus(t('skills.evalResult', {
      passed: saved.lastEvaluation?.passed ?? 0,
      failed: saved.lastEvaluation?.failed ?? 0
    }))
  }

  function resetToolForm(nextType: ToolConfigType = type) {
    setEditingToolId(null)
    setType(nextType)
    setName('')
    setEndpoint('')
    setMcpTransport('auto')
    setMcpEnvText('')
    setMcpHeadersText('')
    setMcpDiscoveredTools([])
    setDescription('')
  }

  function loadToolIntoForm(tool: ToolConfig) {
    setEditingToolId(tool.id)
    setType(tool.type)
    setName(tool.name)
    setEndpoint(tool.mcpCommand ? formatMcpCommandLine(tool.mcpCommand, tool.mcpArgs ?? []) : (tool.endpoint ?? ''))
    setMcpTransport(tool.mcpTransport ?? 'auto')
    setMcpEnvText(formatKeyValueLines(tool.mcpEnv, '='))
    setMcpHeadersText(formatKeyValueLines(tool.mcpHeaders, ':'))
    setMcpDiscoveredTools(tool.mcpTools ?? [])
    setDescription(tool.description ?? '')
  }

  function buildDraftTool(existing?: ToolConfig): ToolConfig {
    const now = Date.now()
    const trimmedEndpoint = endpoint.trim()
    const isUrl = isHttpUrl(trimmedEndpoint)
    const isMcp = type === 'mcp'
    const isStdio = isMcp && (mcpTransport === 'stdio' || (mcpTransport === 'auto' && !isUrl))
    return {
      ...(existing ?? {}),
      id: existing?.id ?? editingToolId ?? createId('tool'),
      type,
      name: name.trim() || existing?.name || '',
      endpoint: trimmedEndpoint || undefined,
      mcpTransport: isMcp ? mcpTransport : undefined,
      mcpCommand: isMcp && isStdio ? (trimmedEndpoint || undefined) : undefined,
      mcpArgs: undefined,
      mcpEnv: isMcp && isStdio ? parseKeyValueLines(mcpEnvText, '=') : undefined,
      mcpHeaders: isMcp && !isStdio ? parseKeyValueLines(mcpHeadersText, ':') : undefined,
      mcpTools: isMcp ? (mcpDiscoveredTools.length > 0 ? mcpDiscoveredTools : existing?.mcpTools) : undefined,
      mcpLastTestedAt: existing?.mcpLastTestedAt,
      mcpLastError: existing?.mcpLastError,
      description: description.trim() || undefined,
      enabled: existing?.enabled ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    }
  }

  async function saveNewTool() {
    const trimmedName = name.trim()
    if (!trimmedName) {
      setStatus(t('tools.nameRequired'))
      return
    }

    setSaving(true)
    setStatus(t('tools.saving'))
    const existing = editingToolId ? tools.find((item) => item.id === editingToolId) : undefined

    try {
      const saved = await onSave(buildDraftTool(existing))
      setStatus(t('tools.saved', { tool: saved.name }))
      resetToolForm(saved.type)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  async function testMcpDraft() {
    const draft = buildDraftTool(editingToolId ? tools.find((item) => item.id === editingToolId) : undefined)
    setTestingMcpId('draft')
    setStatus(t('tools.mcpTesting', { tool: draft.name || 'MCP' }))
    try {
      const result = await window.gllm.testMcpTool(draft)
      if (result.ok) {
        setMcpDiscoveredTools(result.tools)
        setStatus(t('tools.mcpTestPassed', { count: result.tools.length, transport: result.transport }))
      } else {
        setStatus(t('tools.mcpTestFailed', { error: result.error || 'Unknown error' }))
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setTestingMcpId(null)
    }
  }

  async function testSavedMcp(tool: ToolConfig) {
    setTestingMcpId(tool.id)
    setStatus(t('tools.mcpTesting', { tool: tool.name }))
    try {
      const result = await window.gllm.testMcpTool(tool)
      const updated = await onSave({
        ...tool,
        mcpTransport: tool.mcpTransport && tool.mcpTransport !== 'auto' ? tool.mcpTransport : result.transport,
        mcpTools: result.ok ? result.tools : tool.mcpTools,
        mcpLastTestedAt: result.testedAt,
        mcpLastError: result.ok ? undefined : result.error,
        updatedAt: Date.now()
      })
      if (result.ok) {
        setStatus(t('tools.mcpTestPassed', { count: updated.mcpTools?.length ?? result.tools.length, transport: result.transport }))
      } else {
        setStatus(t('tools.mcpTestFailed', { error: result.error || 'Unknown error' }))
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setTestingMcpId(null)
    }
  }

  async function toggleTool(tool: ToolConfig) {
    setSaving(true)
    try {
      const saved = await onSave({ ...tool, enabled: !tool.enabled, updatedAt: Date.now() })
      setStatus(saved.enabled ? t('tools.enabled', { tool: saved.name }) : t('tools.disabled', { tool: saved.name }))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  async function removeTool(tool: ToolConfig) {
    setSaving(true)
    try {
      await onDelete(tool.id)
      setStatus(t('tools.deleted', { tool: tool.name }))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  const content = (
      <section className={`tool-center-modal${embedded ? ' tool-center-embedded' : ''}`} onClick={stopModalClick}>
        <header>
          <div>
            <p>{t('about.productName')}</p>
            <h2>{t('tools.title')}</h2>
          </div>
          <button className="icon-button" onClick={onClose} title={t('common.close')}>
            <X size={18} />
          </button>
        </header>

        <div className="tool-center-note">
          {t('tools.note')}
        </div>

        <div className="tool-center-tabs" role="tablist">
          <button className={activeSection === 'skills' ? 'active' : ''} onClick={() => setActiveSection('skills')} role="tab" type="button">
            <Brain size={16} />
            {t('skills.title')}
            <span>{skills.length}</span>
          </button>
          <button className={activeSection === 'tools' ? 'active' : ''} onClick={() => setActiveSection('tools')} role="tab" type="button">
            <Wrench size={16} />
            {t('tools.workspaceTools')}
            <span>{tools.length}</span>
          </button>
        </div>

        <div className="tool-center-content">
        {activeSection === 'skills' && <>
        <div className="tool-config-form skill-config-form">
          <h3>{t('skills.title')}</h3>
          <label>
            <span>{t('skills.name')}</span>
            <input value={skillName} onChange={(event) => setSkillName(event.target.value)} />
          </label>
          <label>
            <span>{t('skills.description')}</span>
            <input value={skillDescription} onChange={(event) => setSkillDescription(event.target.value)} />
          </label>
          <label>
            <span>{t('skills.instructions')}</span>
            <textarea rows={4} value={skillInstructions} onChange={(event) => setSkillInstructions(event.target.value)} />
          </label>
          {skillImportSource && <div className="skill-import-source"><FileText size={14} />{t('skills.importedFrom', { file: skillImportSource })}</div>}
          <input ref={skillFileInputRef} accept=".md,.markdown,text/markdown" hidden type="file" onChange={(event) => void chooseSkillMarkdown(event)} />
          <div className="skill-form-actions">
            <button className="secondary-action" disabled={saving} onClick={() => skillFileInputRef.current?.click()} type="button">
              <Upload size={16} />
              {t('skills.uploadMarkdown')}
            </button>
            <button className="primary-action" disabled={saving} onClick={() => void saveNewSkill()} type="button">
              <Plus size={16} />
              {t('skills.add')}
            </button>
          </div>
          <div className="tool-card-list skill-card-list">
            {skills.length === 0 && <div className="tool-empty">{t('skills.empty')}</div>}
            {skills.map((skill) => (
              <article key={skill.id} className={`tool-card ${skill.status === 'active' ? 'enabled' : ''}`}>
                <span className="tool-card-icon"><Brain size={18} /></span>
                <div>
                  <strong>{skill.name}</strong>
                  <p>v{skill.version} · {t(`assistantSettings.statuses.${skill.status}`)}</p>
                  {skill.description && <em>{skill.description}</em>}
                  {skill.lastEvaluation && (
                    <small>{t('skills.lastEvaluation', {
                      passed: skill.lastEvaluation.passed,
                      failed: skill.lastEvaluation.failed
                    })}</small>
                  )}
                </div>
                <div className="tool-card-actions">
                  <button disabled={saving} type="button" onClick={() => void createSkillRevision(skill)}>{t('skills.newVersion')}</button>
                  <button disabled={saving || !skill.revisions?.length} type="button" onClick={() => void rollbackLatestSkillRevision(skill)}>{t('skills.rollback')}</button>
                  <button disabled={saving} type="button" onClick={() => void addSkillFeedbackCase(skill)}>{t('skills.addEval')}</button>
                  <button disabled={saving || !skill.evalCases?.length} type="button" onClick={() => void runSkillRegression(skill)}>{t('skills.runEval')}</button>
                  <button disabled={saving} type="button" onClick={() => void toggleSkill(skill)}>
                    {skill.status === 'active' ? t('knowledge.disable') : t('knowledge.enable')}
                  </button>
                  <button disabled={saving} type="button" onClick={() => void onDeleteSkill(skill.id)}>
                    {t('common.delete')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
        </>}

        {activeSection === 'tools' && <>
        <div className="tool-config-form">
          <h3>{editingToolId ? t('tools.editTitle') : t('tools.workspaceTools')}</h3>
          <div className="tool-type-tabs">
            {(['function', 'mcp', 'plugin'] as ToolConfigType[]).map((item) => (
              <button key={item} className={item === type ? 'active' : ''} onClick={() => setType(item)} type="button">
                {t(`tools.types.${item}`)}
              </button>
            ))}
          </div>
          {type === 'mcp' && (
            <div className="tool-type-tabs">
              {(['auto', 'stdio', 'streamable-http', 'sse'] as McpTransportType[]).map((transport) => (
                <button
                  key={transport}
                  className={transport === mcpTransport ? 'active' : ''}
                  onClick={() => setMcpTransport(transport)}
                  type="button"
                >
                  {t(`tools.mcpTransports.${transport}`)}
                </button>
              ))}
            </div>
          )}
          <label>
            <span>{t('tools.name')}</span>
            <input
              placeholder={t(`tools.namePlaceholders.${type}`)}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            <span>{t(`tools.endpointLabels.${type}`)}</span>
            <input
              placeholder={t(`tools.endpointPlaceholders.${type}`)}
              value={endpoint}
              onChange={(event) => setEndpoint(event.target.value)}
            />
          </label>
          {type === 'mcp' && (mcpTransport === 'stdio' || (mcpTransport === 'auto' && !isHttpUrl(endpoint))) && (
            <label>
              <span>{t('tools.mcpEnvLabel')}</span>
              <textarea
                placeholder={t('tools.mcpEnvPlaceholder')}
                value={mcpEnvText}
                onChange={(event) => setMcpEnvText(event.target.value)}
                rows={2}
              />
            </label>
          )}
          {type === 'mcp' && (mcpTransport === 'streamable-http' || mcpTransport === 'sse' || (mcpTransport === 'auto' && isHttpUrl(endpoint))) && (
            <label>
              <span>{t('tools.mcpHeadersLabel')}</span>
              <textarea
                placeholder={t('tools.mcpHeadersPlaceholder')}
                value={mcpHeadersText}
                onChange={(event) => setMcpHeadersText(event.target.value)}
                rows={2}
              />
            </label>
          )}
          <label>
            <span>{t('tools.description')}</span>
            <textarea
              placeholder={t('tools.descriptionPlaceholder')}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
            />
          </label>
          {type === 'mcp' && mcpDiscoveredTools.length > 0 && (
            <div className="mcp-discovered-tools">
              <span>{t('tools.mcpDiscoveredCount', { count: mcpDiscoveredTools.length })}</span>
              <div className="mcp-tool-chips">
                {mcpDiscoveredTools.slice(0, 12).map((item) => (
                  <span key={item.name} className="mcp-tool-chip" title={item.description || item.name}>{item.name}</span>
                ))}
                {mcpDiscoveredTools.length > 12 && (
                  <span className="mcp-tool-chip">+{mcpDiscoveredTools.length - 12}</span>
                )}
              </div>
            </div>
          )}
          <div className="tool-form-actions">
            {type === 'mcp' && (
              <button className="secondary-action" disabled={saving || testingMcpId !== null} onClick={() => void testMcpDraft()} type="button">
                <RefreshCw size={15} />
                {testingMcpId === 'draft' ? t('tools.mcpTestingShort') : t('tools.mcpTest')}
              </button>
            )}
            {editingToolId && (
              <button className="secondary-action" disabled={saving} onClick={() => resetToolForm()} type="button">
                {t('common.cancel')}
              </button>
            )}
            <button className="primary-action" disabled={saving} onClick={() => void saveNewTool()} type="button">
              <Plus size={16} />
              {editingToolId ? t('tools.saveEdit') : t('tools.add')}
            </button>
          </div>
        </div>

        <div className="tool-card-list">
          {tools.length === 0 && <div className="tool-empty">{t('tools.empty')}</div>}
          {tools.map((tool) => (
            <article key={tool.id} className={`tool-card ${tool.enabled ? 'enabled' : ''}`}>
              <span className="tool-card-icon">
                {tool.type === 'mcp' ? <Plug size={18} /> : tool.type === 'plugin' ? <Wrench size={18} /> : <Code2 size={18} />}
              </span>
              <div>
                <strong>{tool.name}</strong>
                <p>
                  {t(`tools.types.${tool.type}`)}
                  {tool.type === 'mcp' && tool.mcpTransport ? ` · ${t(`tools.mcpTransports.${tool.mcpTransport}`)}` : ''}
                  {(tool.mcpCommand || tool.endpoint) ? ` · ${tool.mcpCommand || tool.endpoint}` : ''}
                </p>
                {tool.description && <em>{tool.description}</em>}
                {tool.type === 'mcp' && (tool.mcpTools?.length ?? 0) > 0 && (
                  <div className="mcp-tool-chips">
                    {tool.mcpTools!.slice(0, 8).map((item) => (
                      <span key={item.name} className="mcp-tool-chip" title={item.description || item.name}>{item.name}</span>
                    ))}
                    {tool.mcpTools!.length > 8 && <span className="mcp-tool-chip">+{tool.mcpTools!.length - 8}</span>}
                  </div>
                )}
                {tool.type === 'mcp' && tool.mcpLastError && (
                  <small className="mcp-tool-error">{tool.mcpLastError}</small>
                )}
              </div>
              <div className="tool-card-actions">
                {tool.type === 'mcp' && (
                  <button disabled={saving || testingMcpId !== null} type="button" onClick={() => void testSavedMcp(tool)}>
                    {testingMcpId === tool.id ? t('tools.mcpTestingShort') : t('tools.mcpTest')}
                  </button>
                )}
                <button disabled={saving} type="button" onClick={() => loadToolIntoForm(tool)}>
                  {t('common.edit')}
                </button>
                <button disabled={saving} type="button" onClick={() => void toggleTool(tool)}>
                  {tool.enabled ? t('knowledge.disable') : t('knowledge.enable')}
                </button>
                <button disabled={saving} type="button" onClick={() => void removeTool(tool)}>
                  {t('common.delete')}
                </button>
              </div>
            </article>
          ))}
        </div>
        </>}

        {status && <div className="assistant-status">{status}</div>}
        </div>
      </section>
  )
  return embedded ? content : <ModalBackdrop onClose={onClose}>{content}</ModalBackdrop>
}

function ParameterToggle({
  children,
  description,
  enabled,
  label,
  valueLabel,
  onEnabledChange
}: {
  children: ReactNode
  description: string
  enabled: boolean
  label: string
  valueLabel: string
  onEnabledChange: (enabled: boolean) => void
}) {
  return (
    <div className={`parameter-card ${enabled ? 'enabled' : ''}`}>
      <div className="parameter-card-head">
        <div>
          <strong>{label}</strong>
          <small>{description}</small>
        </div>
        <div className="parameter-actions">
          <span>{valueLabel}</span>
          <input checked={enabled} type="checkbox" onChange={(event) => onEnabledChange(event.target.checked)} />
        </div>
      </div>
      {enabled && <div className="parameter-control">{children}</div>}
    </div>
  )
}

function AddProviderDialog({
  onClose,
  onCreate,
  localEngine,
  onLocalEngineSnapshot
}: {
  onClose: () => void
  onCreate: (provider: ApiProvider) => Promise<void>
  localEngine: LocalEngineSnapshot | null
  onLocalEngineSnapshot: (snapshot: LocalEngineSnapshot) => void
}) {
  const { t } = useTranslation()
  const [selectedTemplateId, setSelectedTemplateId] = useState<ProviderTemplateId>('openai-compatible')
  const [draft, setDraft] = useState(() => ({
    ...createProviderFromTemplate('openai-compatible'),
    name: t('provider.templates.openai-compatible.name')
  }))
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [authRequirementEdited, setAuthRequirementEdited] = useState(false)
  const selectedTemplate = PROVIDER_TEMPLATES.find((template) => template.id === selectedTemplateId) ?? PROVIDER_TEMPLATES[0]
  const normalizedQuery = query.trim().toLowerCase()
  const modelOptions = getModelOptions(draft)
  const engineAction = <T extends LocalEngineSnapshot | null, A extends unknown[]>(action: (...args: A) => Promise<T>) => async (...args: A): Promise<T> => {
    const next = await action(...args)
    if (next) onLocalEngineSnapshot(next)
    return next
  }

  function matchesTemplate(template: (typeof PROVIDER_TEMPLATES)[number]) {
    if (!normalizedQuery) return true
    return [
      template.name,
      template.description,
      t(`provider.templates.${template.id}.name`),
      t(`provider.templates.${template.id}.description`),
      template.id,
      t(`provider.categories.${template.category}`)
    ]
      .join(' ')
      .toLowerCase()
      .includes(normalizedQuery)
  }

  function selectTemplate(templateId: ProviderTemplateId) {
    const provider = {
      ...createProviderFromTemplate(templateId),
      name: t(`provider.templates.${templateId}.name`)
    }
    setSelectedTemplateId(templateId)
    setDraft(provider)
    setAuthRequirementEdited(false)
    setStatus('')
  }

  async function addProvider() {
    setSaving(true)
    setStatus(t('provider.adding'))

    try {
      await onCreate(draft)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
      setSaving(false)
    }
  }

  const hasVisibleTemplates = PROVIDER_TEMPLATES.some(matchesTemplate)
  const visibleTemplates = PROVIDER_TEMPLATES.filter(matchesTemplate)
  const onlineTemplates = visibleTemplates.filter((template) => template.category !== 'local')
  const localGpuTemplates = visibleTemplates.filter((template) => template.category === 'local')

  function renderTemplateButton(template: (typeof PROVIDER_TEMPLATES)[number]) {
    return (
      <button
        className={template.id === selectedTemplateId ? 'active' : ''}
        key={template.id}
        onClick={() => selectTemplate(template.id)}
        type="button"
      >
        <Plug size={16} />
        <span>
          <strong>
            {t(`provider.templates.${template.id}.name`)}
            {template.id === 'local-engine' && <span className="model-card-beta inline-beta">{t('provider.beta')}</span>}
          </strong>
          <small>{t(`provider.templates.${template.id}.description`)}</small>
        </span>
      </button>
    )
  }

  return (
    <ModalBackdrop className="provider-add-backdrop" onClose={onClose}>
      <section className="provider-add-modal" onClick={stopModalClick}>
        <header>
          <div>
            <p>{t('about.productName')}</p>
            <h2>{t('provider.addDialogTitle')}</h2>
          </div>
          <button className="icon-button" onClick={onClose} title={t('common.close')} type="button">
            <X size={18} />
          </button>
        </header>

        <div className="provider-add-grid">
          <aside className="provider-template-panel">
            <label className="provider-template-search">
              <Search size={17} />
              <input
                autoFocus
                placeholder={t('provider.searchPlaceholder')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>

            <div className="provider-template-scroll">
              {!hasVisibleTemplates && <div className="provider-template-empty">{t('provider.noTemplates')}</div>}
              {onlineTemplates.length > 0 && (
                <div className="provider-template-list">
                  {onlineTemplates.map(renderTemplateButton)}
                </div>
              )}
              {localGpuTemplates.length > 0 && (
                <div className="template-group">
                  <span>{t('provider.localGpuGroup')}</span>
                  <div className="provider-template-list">
                    {localGpuTemplates.map(renderTemplateButton)}
                  </div>
                </div>
              )}
            </div>
          </aside>

          <div className="provider-add-form">
            <div className="provider-add-summary">
              <Plug size={18} />
              <span>
                <strong>
                  {t(`provider.templates.${selectedTemplate.id}.name`)}
                  {selectedTemplate.id === 'local-engine' && <span className="model-card-beta inline-beta">{t('provider.beta')}</span>}
                </strong>
                <small>{t(`provider.templates.${selectedTemplate.id}.description`)}</small>
              </span>
            </div>

            {selectedTemplate.id === 'local-engine' && localEngine && (
              <LocalEnginePanel
                snapshot={localEngine}
                onInstallEngine={engineAction(window.gllm.installLocalEngine)}
                onRefresh={engineAction(window.gllm.refreshLocalEngine)}
                onDownload={(id) => engineAction(() => window.gllm.downloadLocalModel(id))()}
                onCancel={(id) => window.gllm.cancelLocalDownload(id)}
                onDelete={(id) => engineAction(() => window.gllm.deleteLocalModel(id))()}
                onActive={(id) => engineAction(() => window.gllm.setLocalEngineActiveModel(id))()}
                onResident={(enabled) => engineAction(() => window.gllm.setLocalEngineResident(enabled))()}
                onPickDirectory={engineAction(window.gllm.pickLocalModelsDirectory)}
                onOpenDirectory={window.gllm.openLocalModelsDirectory}
                onAddCustom={engineAction(window.gllm.addCustomLocalModel)}
                onPickCustom={engineAction(window.gllm.pickCustomLocalModel)}
              />
            )}

            <label>
              <span>{t('provider.name')}</span>
              <input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>

            <label>
              <span>API Base URL</span>
              <input
                value={draft.apiBaseUrl}
                onChange={(event) => {
                  const apiBaseUrl = event.target.value
                  setDraft({
                    ...draft,
                    apiBaseUrl,
                    requiresApiKey: authRequirementEdited
                      ? draft.requiresApiKey
                      : selectedTemplate.requiresApiKey && !isLocalNetworkApiBaseUrl(apiBaseUrl)
                  })
                }}
              />
            </label>

            <label>
              <span>API Key</span>
              <input
                placeholder={draft.requiresApiKey ? t('provider.enterApiKeyLater') : t('provider.localKeyOptional')}
                type="password"
                value={draft.apiKey}
                onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
              />
            </label>

            <label>
              <span>{t('provider.globalDefaultModel')}</span>
              <select value={draft.defaultModel} onChange={(event) => setDraft({ ...draft, defaultModel: event.target.value })}>
                {modelOptions.map((model) => (
                  <option key={model.id} value={model.id}>
                    {getModelDisplayLabel(model)}
                  </option>
                ))}
              </select>
            </label>

            <label className="switch-row provider-add-switch">
              <span>{t('provider.requiresApiKey')}</span>
              <input
                checked={draft.requiresApiKey}
                type="checkbox"
                onChange={(event) => {
                  setAuthRequirementEdited(true)
                  setDraft({ ...draft, requiresApiKey: event.target.checked })
                }}
              />
            </label>

            <div className="provider-add-note">{t('provider.addNote')}</div>
            {status && <div className="provider-status">{status}</div>}

            <div className="form-actions">
              <button className="secondary-action" disabled={saving} onClick={onClose} type="button">
                {t('common.cancel')}
              </button>
              <button className="primary-action" disabled={saving} onClick={() => void addProvider()} type="button">
                <Plus size={17} />
                {t('provider.addProvider')}
              </button>
            </div>
          </div>
        </div>
      </section>
    </ModalBackdrop>
  )
}

function SettingsPanel({
  appVersion,
  appBuildCode,
  initialTab,
  dataLocation,
  settings,
  providers,
  assistants,
  conversations,
  skills,
  tools,
  goldThemeEntitled,
  goldThemeEntitlementChecked,
  onClose,
  onSaveSettings,
  onSaveProvider,
  onCheckProvider,
  onCheckThemeEntitlement,
  onRefreshProviderModels,
  onDeleteProvider,
  onDataLocationChange,
  onSaveTool,
  onDeleteTool,
  onSaveSkill,
  onDeleteSkill
}: {
  appVersion: string
  appBuildCode: string
  initialTab: SettingsTab
  dataLocation: DataLocationInfo | null
  settings: AppSettings
  providers: ApiProvider[]
  assistants: Assistant[]
  conversations: Conversation[]
  skills: SkillConfig[]
  tools: ToolConfig[]
  goldThemeEntitled: boolean
  goldThemeEntitlementChecked: boolean
  onClose: () => void
  onSaveSettings: (settings: AppSettings) => Promise<AppSettings>
  onSaveProvider: (provider: ApiProvider) => Promise<ApiProvider>
  onCheckProvider: (provider: ApiProvider) => Promise<ProviderCheckResult>
  onCheckThemeEntitlement: () => Promise<ThemeEntitlementResult>
  onRefreshProviderModels: (provider: ApiProvider) => Promise<ApiProvider>
  onDeleteProvider: (id: string) => Promise<void>
  onDataLocationChange: (info: DataLocationInfo) => void
  onSaveTool: (tool: ToolConfig) => Promise<ToolConfig>
  onDeleteTool: (id: string) => Promise<void>
  onSaveSkill: (skill: SkillConfig) => Promise<SkillConfig>
  onDeleteSkill: (id: string) => Promise<void>
}) {
  const { t, i18n } = useTranslation()
  const [settingsDraft, setSettingsDraft] = useState(settings)
  const [providerDraft, setProviderDraft] = useState(() => getProviderById(settings.activeProviderId, providers))
  const [providerStatus, setProviderStatus] = useState('')
  const [dataLocationInfo, setDataLocationInfo] = useState<DataLocationInfo | null>(dataLocation)
  const [dataLocationStatus, setDataLocationStatus] = useState('')
  const [newModelId, setNewModelId] = useState('')
  const [modelSearchQuery, setModelSearchQuery] = useState('')
  const [addProviderOpen, setAddProviderOpen] = useState(false)
  const [isChecking, setIsChecking] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isCheckingThemeEntitlement, setIsCheckingThemeEntitlement] = useState(false)
  const [themeEntitlementStatus, setThemeEntitlementStatus] = useState('')
  const [isChangingDataLocation, setIsChangingDataLocation] = useState(false)
  const [isArchivingData, setIsArchivingData] = useState(false)
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null)
  const [dataArchiveNeedsRestart, setDataArchiveNeedsRestart] = useState(false)
  const [apiKeyVisible, setApiKeyVisible] = useState(false)
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTab>(initialTab)
  const [agentRuns, setAgentRuns] = useState<import('../../shared/types').AgentRunSnapshot | null>(null)
  const [approvalGrants, setApprovalGrants] = useState<Array<{ root: string; rules: Array<{ action: string; resource: string; scope?: string }> }>>([])
  const [confirmClearGrants, setConfirmClearGrants] = useState(false)
  useEffect(() => {
    let alive = true
    void window.gllm.listApprovalGrants().then((entries) => {
      if (alive) setApprovalGrants(entries)
    }).catch(() => {})
    return () => { alive = false }
  }, [])
  const grantCount = approvalGrants.reduce((sum, entry) => sum + entry.rules.length, 0)
  const revokeApprovalGrantEntry = async (root: string, rule: { action: string; resource: string; scope?: string }) => {
    await window.gllm.revokeApprovalGrant(root, { action: rule.action, resource: rule.resource, scope: rule.scope })
    setApprovalGrants(await window.gllm.listApprovalGrants())
  }
  const clearApprovalGrantEntries = async () => {
    await window.gllm.clearApprovalGrants()
    setConfirmClearGrants(false)
    setApprovalGrants(await window.gllm.listApprovalGrants())
  }
  const [agentRunsPage, setAgentRunsPage] = useState(0)
  const [agentRunsPageSize, setAgentRunsPageSize] = useState(18)
  const agentRunsPanelRef = useRef<HTMLElement | null>(null)
  const [localEngine, setLocalEngine] = useState<LocalEngineSnapshot | null>(null)
  useEffect(() => {
    let alive = true
    void window.gllm.getLocalEngine().then((snapshot) => {
      if (alive) setLocalEngine(snapshot)
    }).catch(() => {})
    const unsubscribe = window.gllm.onLocalEngineProgress((snapshot) => {
      if (alive) setLocalEngine(snapshot)
    })
    return () => { alive = false; unsubscribe() }
  }, [])
  const engineAction = <T extends LocalEngineSnapshot | null, A extends unknown[]>(action: (...args: A) => Promise<T>) => async (...args: A): Promise<T> => {
    const next = await action(...args)
    if (next) setLocalEngine(next)
    return next
  }
  const agentRunPage = agentRuns
    ? paginateAgentRuns(agentRuns.runs, agentRunsPage, agentRunsPageSize)
    : null
  const goToAgentRunsPage = (nextPage: number) => {
    setAgentRunsPage(nextPage)
    agentRunsPanelRef.current?.scrollTo({ top: 0 })
  }
  useEffect(() => {
    if (activeSettingsTab !== 'agentRuns') return
    const panel = agentRunsPanelRef.current
    if (!panel || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const row = panel.querySelector('.agent-run-row')
      if (!row) return
      const styles = getComputedStyle(panel)
      const heading = panel.querySelector('h3')?.getBoundingClientRect().height ?? 24
      const navigation = panel.querySelector('.agent-runs-pagination')?.getBoundingClientRect().height ?? 36
      const padding = parseFloat(styles.paddingTop || '0') + parseFloat(styles.paddingBottom || '0')
      const rowHeight = row.getBoundingClientRect().height || 26
      const available = panel.clientHeight - heading - navigation - padding - 8
      const nextSize = Math.max(5, Math.floor(available / rowHeight))
      setAgentRunsPageSize(previous => previous === nextSize ? previous : nextSize)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [activeSettingsTab, agentRuns?.runs.length])
  useEffect(() => {
    if (activeSettingsTab !== 'analytics' && activeSettingsTab !== 'agentRuns') return
    let alive = true
    void window.gllm.getAgentRuns().then((snapshot) => { if (alive) setAgentRuns(snapshot) }).catch(() => undefined)
    return () => { alive = false }
  }, [activeSettingsTab])
  const providerNeedsKey = isProviderApiKeyMissing(providerDraft)
  const modelOptions = getModelOptions(providerDraft)
  const normalizedModelSearch = modelSearchQuery.trim().toLocaleLowerCase()
  const filteredModelOptions = normalizedModelSearch
    ? modelOptions.filter((model) => [
        model.id,
        model.name,
        model.type,
        ...normalizeModelCapabilities(model)
      ].some((value) => String(value ?? '').toLocaleLowerCase().includes(normalizedModelSearch)))
    : modelOptions
  const providerSaved = providers.some((provider) => provider.id === providerDraft.id)
  const savedProvider = providers.find((provider) => provider.id === providerDraft.id) ?? null
  const visibleProviders = providerSaved ? providers : [providerDraft, ...providers]
  const defaultModelLabel = providerDraft.defaultModel || t('common.notSet')
  const settingsChanged =
    JSON.stringify(getComparableSettings(settingsDraft)) !== JSON.stringify(getComparableSettings(settings))
  const providerChanged =
    !savedProvider ||
    JSON.stringify(getComparableProvider(providerDraft)) !== JSON.stringify(getComparableProvider(savedProvider))
  const configChanged = settingsChanged || providerChanged
  const localUsageStats = useMemo(
    // Keep a full year of daily buckets so the analytics heatmap can switch
    // between day / month / year views without recollecting conversations.
    () => calculateLocalUsageStats(conversations, assistants, resolveTimeZone(settingsDraft.timeZone), Date.now(), 366),
    [assistants, conversations, settingsDraft.timeZone]
  )

  useEffect(() => {
    if (dataLocation) setDataLocationInfo(dataLocation)
  }, [dataLocation])

  useEffect(() => {
    let mounted = true
    void window.gllm.getAppUpdateState().then((status) => {
      if (!mounted) return
      setUpdateInfo(status)
      setIsCheckingUpdate(status.status === 'checking')
    })
    const unsubscribe = window.gllm.onAppUpdateStatus((status) => {
      if (!mounted) return
      setUpdateInfo(status)
      setIsCheckingUpdate(status.status === 'checking')
    })
    return () => {
      mounted = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    setSettingsDraft((current) =>
      current.floatingMascotVisible === settings.floatingMascotVisible
        ? current
        : { ...current, floatingMascotVisible: settings.floatingMascotVisible }
    )
  }, [settings.floatingMascotVisible])

  useEffect(() => {
    if (!dataLocationInfo) {
      void window.gllm.getDataLocation().then((info) => {
        setDataLocationInfo(info)
        onDataLocationChange(info)
      })
    }
  }, [dataLocationInfo, onDataLocationChange])

  function selectProvider(provider: ApiProvider) {
    setProviderDraft(provider)
    setSettingsDraft({ ...settingsDraft, activeProviderId: provider.id })
    setProviderStatus('')
    setNewModelId('')
    setModelSearchQuery('')
    setApiKeyVisible(false)
  }

  async function createProvider(provider: ApiProvider) {
    const savedProvider = await onSaveProvider(provider)
    setProviderDraft(savedProvider)
    setSettingsDraft({ ...settingsDraft, activeProviderId: savedProvider.id })
    setProviderStatus(t('provider.added', { provider: savedProvider.name }))
    setNewModelId('')
    setApiKeyVisible(false)
    setAddProviderOpen(false)
  }

  function setDefaultModel(modelId: string) {
    setProviderDraft({ ...providerDraft, defaultModel: modelId })
    setProviderStatus(t('provider.defaultSelected', { model: modelId }))
  }

  function addManualModel() {
    const id = newModelId.trim()
    if (!id) return

    const models = providerDraft.models.some((model) => model.id === id)
      ? providerDraft.models
      : [{ id, name: id, capabilities: inferModelCapabilities(id), type: inferModelType(id) }, ...providerDraft.models]

    setProviderDraft({
      ...providerDraft,
      models,
      defaultModel: providerDraft.defaultModel || id
    })
    setNewModelId('')
    setProviderStatus(t('provider.modelAdded', { model: id }))
  }

  function deleteModel(id: string) {
    const nextModels = providerDraft.models.filter((model) => model.id !== id)
    const nextDefaultModel =
      providerDraft.defaultModel === id ? nextModels[0]?.id || providerDraft.defaultModel : providerDraft.defaultModel

    setProviderDraft({
      ...providerDraft,
      models: nextModels,
      defaultModel: nextDefaultModel
    })
    setProviderStatus(t('provider.modelRemoved', { model: id }))
  }

  async function saveAll() {
    if (!configChanged) return

    const savedProvider = await onSaveProvider(providerDraft)
    const savedSettings = await onSaveSettings({
      ...settingsDraft,
      activeProviderId: savedProvider.id,
      setupCompleted: true
    })
    setProviderDraft(savedProvider)
    setSettingsDraft(savedSettings)
    onClose()
  }

  async function deleteCurrentProvider() {
    if (providerDraft.id === DEFAULT_PROVIDER_ID) return
    const confirmed = window.confirm(t('provider.confirmDelete', { provider: providerDraft.name }))
    if (!confirmed) return

    await onDeleteProvider(providerDraft.id)
    const nextProvider = getProviderById(DEFAULT_PROVIDER_ID, providers)
    setProviderDraft(nextProvider)
    setSettingsDraft({ ...settingsDraft, activeProviderId: DEFAULT_PROVIDER_ID })
    setProviderStatus('')
  }

  async function testConnection() {
    setIsChecking(true)
    setProviderStatus(t('provider.testing'))
    const result = await onCheckProvider(providerDraft)
    setProviderStatus(result.message)
    if (result.ok && result.models?.length) {
      setProviderDraft({
        ...providerDraft,
        models: result.models,
        defaultModel: providerDraft.defaultModel || result.models[0].id,
        modelsUpdatedAt: Date.now()
      })
    }
    setIsChecking(false)
  }

  async function selectGoldTheme() {
    if (isCheckingThemeEntitlement) return

    setIsCheckingThemeEntitlement(true)
    setThemeEntitlementStatus('')
    try {
      const entitlement = await onCheckThemeEntitlement()
      setThemeEntitlementStatus(entitlement.message)
      if (entitlement.eligible) {
        setSettingsDraft((current) => ({ ...current, theme: 'gold' }))
      }
    } catch (error) {
      setThemeEntitlementStatus(error instanceof Error ? error.message : t('provider.goldCheckFailed'))
    } finally {
      setIsCheckingThemeEntitlement(false)
    }
  }

  async function refreshModels() {
    setIsRefreshing(true)
    setProviderStatus(t('provider.fetching'))
    try {
      const saved = await onRefreshProviderModels(providerDraft)
      setProviderDraft(saved)
      setSettingsDraft({ ...settingsDraft, activeProviderId: saved.id })
      setProviderStatus(t('provider.fetched', { count: saved.models.length }))
    } catch (error) {
      setProviderStatus(error instanceof Error ? error.message : String(error))
    }
    setIsRefreshing(false)
  }

  async function openDataDirectory() {
    setDataLocationStatus('')
    try {
      await window.gllm.openDataDirectory()
    } catch (error) {
      setDataLocationStatus(error instanceof Error ? error.message : String(error))
    }
  }

  async function openLogDirectory() {
    setDataLocationStatus('')
    try {
      await window.gllm.openLogDirectory()
    } catch (error) {
      setDataLocationStatus(error instanceof Error ? error.message : String(error))
    }
  }

  async function exportDiagnostics() {
    setDataLocationStatus('')
    try {
      const path = await window.gllm.exportDiagnostics()
      setDataLocationStatus(path
        ? t('storage.diagnosticsExported', { path })
        : t('storage.diagnosticsExportCancelled'))
    } catch (error) {
      setDataLocationStatus(error instanceof Error ? error.message : String(error))
    }
  }

  async function chooseDataDirectory() {
    try { await window.gllm.assertDataDirectoryIdle() }
    catch (error) { setDataLocationStatus(error instanceof Error ? error.message : String(error)); return }
    const confirmed = window.confirm(t('storage.confirmChoose'))
    if (!confirmed) return

    setIsChangingDataLocation(true)
    setDataLocationStatus(t('storage.choosing'))
    try {
      const result = await window.gllm.chooseDataDirectory()
      if (!result) {
        setDataLocationStatus(t('storage.chooseCancelled'))
        return
      }

      setDataLocationInfo(result.info)
      onDataLocationChange(result.info)
      setDataLocationStatus(result.message)
    } catch (error) {
      setDataLocationStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setIsChangingDataLocation(false)
    }
  }

  async function resetDataDirectory() {
    try { await window.gllm.assertDataDirectoryIdle() }
    catch (error) { setDataLocationStatus(error instanceof Error ? error.message : String(error)); return }
    const confirmed = window.confirm(t('storage.confirmReset'))
    if (!confirmed) return

    setIsChangingDataLocation(true)
    setDataLocationStatus(t('storage.resetting'))
    try {
      const result = await window.gllm.resetDataDirectory()
      setDataLocationInfo(result.info)
      onDataLocationChange(result.info)
      setDataLocationStatus(result.message)
    } catch (error) {
      setDataLocationStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setIsChangingDataLocation(false)
    }
  }

  async function exportDataArchive() {
    setIsArchivingData(true)
    setDataLocationStatus(t('storage.exporting'))
    try {
      const result = await window.gllm.exportDataArchive()
      if (!result) {
        setDataLocationStatus(t('storage.exportCancelled'))
        return
      }

      setDataLocationStatus(result.message)
    } catch (error) {
      setDataLocationStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setIsArchivingData(false)
    }
  }

  async function importDataArchive() {
    const confirmed = window.confirm(t('storage.confirmImport'))
    if (!confirmed) return

    setIsArchivingData(true)
    setDataLocationStatus(t('storage.importing'))
    try {
      const result = await window.gllm.importDataArchive()
      if (!result) {
        setDataLocationStatus(t('storage.importCancelled'))
        return
      }

      setDataArchiveNeedsRestart(Boolean(result.restartRequired))
      setDataLocationStatus(
        result.backupPath ? t('storage.importBackup', { message: result.message, path: result.backupPath }) : result.message
      )
    } catch (error) {
      setDataLocationStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setIsArchivingData(false)
    }
  }

  async function relaunchApp() {
    await window.gllm.relaunchApp()
  }

  async function checkForUpdates() {
    setIsCheckingUpdate(true)
    setUpdateInfo(null)
    try {
      setUpdateInfo(await window.gllm.checkForUpdates())
    } catch (error) {
      setUpdateInfo({
        currentVersion: appVersion,
        updateAvailable: false,
        status: 'unavailable',
        automaticUpdateSupported: false,
        downloadPageUrl: updateInfo?.downloadPageUrl ?? 'https://llm.gprophet.com/download',
        message: error instanceof Error ? error.message : t('about.updateCheckFailed')
      })
    } finally {
      setIsCheckingUpdate(false)
    }
  }

  async function downloadUpdate() {
    try {
      setUpdateInfo(await window.gllm.downloadAppUpdate())
    } catch (error) {
      setUpdateInfo({
        currentVersion: appVersion,
        updateAvailable: true,
        status: 'error',
        automaticUpdateSupported: true,
        downloadPageUrl: updateInfo?.downloadPageUrl ?? 'https://llm.gprophet.com/download',
        message: error instanceof Error ? error.message : t('about.updateCheckFailed')
      })
    }
  }

  async function installUpdate() {
    const installing = await window.gllm.installAppUpdate()
    if (!installing) setUpdateInfo(await window.gllm.getAppUpdateState())
  }

  async function openDownloadPage() {
    await window.gllm.openDownloadPage()
  }

  async function openLegalDocument(document: LegalDocument) {
    try {
      await window.gllm.openLegalDocument(document)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : t('about.legalOpenFailed'))
    }
  }

  const isWindows = window.gllm.platform === 'win32'

  async function quitApp() {
    const confirmed = window.confirm(t('about.confirmQuit'))
    if (!confirmed) return

    await window.gllm.quitApp()
  }

  return (
    <ModalBackdrop className="drawer-backdrop" onClose={onClose}>
      <section className="settings-drawer provider-drawer" onClick={(event) => event.stopPropagation()}>
        <div className="settings-tabs-row">
          <div className="settings-tabs" role="tablist" aria-label={t('settings.tabsLabel')}>
            {settingsTabs.map((tab) => (
              <button
                aria-selected={activeSettingsTab === tab}
                className={activeSettingsTab === tab ? 'active' : ''}
                key={tab}
                onClick={() => setActiveSettingsTab(tab)}
                role="tab"
                type="button"
              >
                {t(`settings.tabs.${tab}`)}
              </button>
            ))}
          </div>
        </div>

        {activeSettingsTab === 'providers' && providerNeedsKey && (
          <div className="setup-warning">
            <KeyRound size={18} />
            <span>{t('provider.apiKeyIntro')}</span>
          </div>
        )}
        {activeSettingsTab === 'extensions' && <ToolConfigDialog embedded skills={skills} tools={tools} onClose={onClose}
          onSave={onSaveTool} onDelete={onDeleteTool} onSaveSkill={onSaveSkill} onDeleteSkill={onDeleteSkill} />}

        {activeSettingsTab === 'providers' && (
          <div className="provider-manager">
            <div className="provider-sidebar">
              <div className="provider-list">
                <div className="provider-list-head">
                  <div className="provider-list-title">
                    <strong>{t('provider.providers')}</strong>
                    <button onClick={() => setAddProviderOpen(true)} type="button">
                      <Plus size={15} />
                      {t('provider.add')}
                    </button>
                  </div>
                  <small>{t('provider.globalHint')}</small>
                </div>
                {visibleProviders.map((provider) => {
                  const isActiveProvider = provider.id === providerDraft.id
                  const displayProvider = isActiveProvider ? providerDraft : provider

                  return (
                    <button
                      key={provider.id}
                      className={`provider-item ${isActiveProvider ? 'active' : ''}`}
                      onClick={() => selectProvider(displayProvider)}
                    >
                      <Plug size={17} />
                      <span>
                        <strong>
                          {displayProvider.name}
                          {displayProvider.templateId === 'local-engine' && <span className="model-card-beta inline-beta">{t('provider.beta')}</span>}
                          {isActiveProvider && !providerSaved ? ` (${t('provider.unsaved')})` : ''}
                        </strong>
                        <small>{displayProvider.apiBaseUrl}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="provider-form">
              {providerDraft.templateId === 'local-engine' && localEngine && (
                <LocalEnginePanel
                  snapshot={localEngine}
                  onInstallEngine={engineAction(window.gllm.installLocalEngine)}
                  onRefresh={engineAction(window.gllm.refreshLocalEngine)}
                  onDownload={(id) => engineAction(() => window.gllm.downloadLocalModel(id))()}
                  onCancel={(id) => window.gllm.cancelLocalDownload(id)}
                  onDelete={(id) => engineAction(() => window.gllm.deleteLocalModel(id))()}
                  onActive={(id) => engineAction(() => window.gllm.setLocalEngineActiveModel(id))()}
                  onResident={(enabled) => engineAction(() => window.gllm.setLocalEngineResident(enabled))()}
                  onPickDirectory={engineAction(window.gllm.pickLocalModelsDirectory)}
                  onOpenDirectory={window.gllm.openLocalModelsDirectory}
                  onAddCustom={engineAction(window.gllm.addCustomLocalModel)}
                  onPickCustom={engineAction(window.gllm.pickCustomLocalModel)}
                />
              )}
              <GllmAccountPanel provider={providerDraft} />
              <div className="form-row two provider-default-model-row">
                <label>
                  <span>{t('provider.name')}</span>
                  <input
                    value={providerDraft.name}
                    onChange={(event) => setProviderDraft({ ...providerDraft, name: event.target.value })}
                  />
                </label>
                <div className="settings-model-field">
                  <span>{t('provider.globalDefaultModel')}</span>
                  <ModelPickerMenu
                    provider={providerDraft}
                    value={providerDraft.defaultModel}
                    variant="dropdown"
                    onChange={setDefaultModel}
                  />
                </div>
              </div>

              <label>
                <span>API Base URL</span>
                <input
                  value={providerDraft.apiBaseUrl}
                  onChange={(event) => {
                    const apiBaseUrl = event.target.value
                    setProviderDraft({
                      ...providerDraft,
                      apiBaseUrl,
                      requiresApiKey: !providerDraft.apiKey.trim() && isLocalNetworkApiBaseUrl(apiBaseUrl)
                        ? false
                        : providerDraft.requiresApiKey
                    })
                  }}
                />
              </label>

              <label>
                <span>API Key</span>
                <div className="secret-input-row">
                  <input
                    placeholder={providerDraft.requiresApiKey ? t('provider.enterApiKey') : t('provider.localKeyOptional')}
                    type={apiKeyVisible ? 'text' : 'password'}
                    value={providerDraft.apiKey}
                    onChange={(event) => setProviderDraft({ ...providerDraft, apiKey: event.target.value })}
                  />
                  <button
                    aria-label={apiKeyVisible ? t('provider.hideApiKey') : t('provider.showApiKey')}
                    aria-pressed={apiKeyVisible}
                    className="secret-toggle-button"
                    onClick={() => setApiKeyVisible((visible) => !visible)}
                    title={apiKeyVisible ? t('provider.hideApiKey') : t('provider.showApiKey')}
                    type="button"
                  >
                    {apiKeyVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>

              <label className="switch-row">
                <span>{t('provider.requiresApiKey')}</span>
                <input
                  checked={providerDraft.requiresApiKey}
                  type="checkbox"
                  onChange={(event) => setProviderDraft({ ...providerDraft, requiresApiKey: event.target.checked })}
                />
              </label>

              <div className="provider-tools">
                <button disabled={isChecking} onClick={testConnection} type="button">
                  <CircleCheck size={16} />
                  {t('provider.testConnection')}
                </button>
                <button disabled={isRefreshing} onClick={refreshModels} type="button">
                  <RefreshCw size={16} />
                  {t('provider.fetchModels')}
                </button>
                {providerDraft.modelsUpdatedAt && <span>{new Date(providerDraft.modelsUpdatedAt).toLocaleString(i18n.resolvedLanguage)}</span>}
              </div>

              {providerStatus && <div className="provider-status">{providerStatus}</div>}

              <section className="model-manager">
                <div className="default-model-card">
                  <span>{t('provider.currentDefaultModel')}</span>
                  <strong>{defaultModelLabel}</strong>
                  <small>{t('provider.defaultModelHint')}</small>
                </div>
                <div className="model-manager-head">
                  <div>
                    <strong>{t('provider.modelManager')}</strong>
                    <small>{t('provider.capabilitiesHint')}</small>
                  </div>
                </div>
                <div className="model-manager-search">
                  <Search size={15} />
                  <input
                    aria-label={t('provider.modelSearchPlaceholder')}
                    placeholder={t('provider.modelSearchPlaceholder')}
                    type="search"
                    value={modelSearchQuery}
                    onChange={(event) => setModelSearchQuery(event.target.value)}
                  />
                  {modelSearchQuery && (
                    <button aria-label={t('common.clear')} onClick={() => setModelSearchQuery('')} title={t('common.clear')} type="button">
                      <X size={14} />
                    </button>
                  )}
                </div>
                <div className="model-chip-list">
                  {filteredModelOptions.map((model) => (
                    <div
                      key={model.id}
                      className={model.id === providerDraft.defaultModel ? 'active' : ''}
                    >
                      <button className="model-name-button" onClick={() => setDefaultModel(model.id)} type="button">
                        <span>{model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id}</span>
                        {model.id === providerDraft.defaultModel && <small>{t('provider.defaultBadge')}</small>}
                      </button>
                      <span className="model-capability-list">
                        <ModelAccessTierBadge model={model} provider={providerDraft} />
                        {normalizeModelCapabilities(model).map((capability) => (
                          <span key={capability} className={`model-capability-badge type-${capability}`}>
                            {t(`modelPicker.capability.${capability}`)}
                          </span>
                        ))}
                      </span>
                      {model.id !== providerDraft.defaultModel && (
                        <button className="model-delete-button" onClick={() => deleteModel(model.id)} title={t('provider.deleteModel')} type="button">
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                  {filteredModelOptions.length === 0 && (
                    <div className="model-search-empty">
                      <Search size={18} />
                      <span>{t('provider.modelSearchNoResults', { query: modelSearchQuery.trim() })}</span>
                    </div>
                  )}
                </div>
                <div className="model-add-fallback">
                  <div>
                    <strong>{t('provider.manualAdd')}</strong>
                    <small>{t('provider.manualAddHint')}</small>
                  </div>
                  <div className="model-add-row">
                    <input
                      placeholder={t('provider.modelIdPlaceholder')}
                      value={newModelId}
                      onChange={(event) => setNewModelId(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          addManualModel()
                        }
                      }}
                    />
                    <button onClick={addManualModel} type="button">
                      <Plus size={16} />
                      {t('provider.addModel')}
                    </button>
                  </div>
                </div>
              </section>

              <section className="parameter-section">
                <ParameterToggle
                  description={t('knowledge.autoRetrievalHint')}
                  enabled={settingsDraft.knowledgeAutoRetrieval}
                  label={t('knowledge.autoRetrieval')}
                  valueLabel={
                    settingsDraft.knowledgeAutoRetrieval ? t('common.enabled') : t('common.disabled')
                  }
                  onEnabledChange={(enabled) =>
                    setSettingsDraft({ ...settingsDraft, knowledgeAutoRetrieval: enabled })
                  }
                >
                  <small>{t('knowledge.autoRetrievalDetail')}</small>
                </ParameterToggle>
              </section>

              <section className="parameter-section">
                <ParameterToggle
                  description={t('provider.temperatureHint')}
                  enabled={settingsDraft.enableTemperature}
                  label={t('provider.temperature')}
                  valueLabel={settingsDraft.enableTemperature ? settingsDraft.temperature.toFixed(1) : t('common.defaultValue')}
                  onEnabledChange={(enabled) => setSettingsDraft({ ...settingsDraft, enableTemperature: enabled })}
                >
                  <div className="temperature-control">
                    <input
                      max={2}
                      min={0}
                      step={0.1}
                      type="range"
                      value={settingsDraft.temperature}
                      onChange={(event) =>
                        setSettingsDraft({ ...settingsDraft, temperature: Number(event.target.value) })
                      }
                    />
                    <div className="range-marks">
                      <span>{t('provider.precise')}</span>
                      <span>1</span>
                      <span>{t('provider.creative')}</span>
                    </div>
                  </div>
                </ParameterToggle>

                <ParameterToggle
                  description={t('provider.maxTokensHint')}
                  enabled={settingsDraft.enableMaxTokens}
                  label={t('provider.maxTokens')}
                  valueLabel={settingsDraft.enableMaxTokens ? settingsDraft.maxTokens.toLocaleString(i18n.resolvedLanguage) : t('common.defaultValue')}
                  onEnabledChange={(enabled) => setSettingsDraft({ ...settingsDraft, enableMaxTokens: enabled })}
                >
                  <input
                    min={1}
                    step={1}
                    type="number"
                    value={settingsDraft.maxTokens}
                    onChange={(event) => setSettingsDraft({ ...settingsDraft, maxTokens: Number(event.target.value) })}
                  />
                </ParameterToggle>
              </section>

              <div className="form-actions provider-form-actions">
                <div className="provider-footer-actions">
                  <button
                    className="danger-action"
                    disabled={providerDraft.id === DEFAULT_PROVIDER_ID}
                    onClick={deleteCurrentProvider}
                    type="button"
                  >
                    <Trash2 size={17} />
                    {t('provider.deleteProvider')}
                  </button>
                  <button className="secondary-action" onClick={onClose} type="button">
                    <X size={17} />
                    {t('settings.closeWithoutSaving')}
                  </button>
                  <button className="primary-action" disabled={!configChanged} onClick={saveAll} type="button">
                    <Save size={17} />
                    {t('settings.saveConfiguration')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeSettingsTab === 'personalization' && (
          <div className="settings-tab-panel personalization-settings-panel">
            <div className="locale-preference-grid">
              <section className="preference-section language-preference-section">
                <div className="data-location-head">
                  <div>
                    <strong>{t('language.label')}</strong>
                    <small>{t('language.description')}</small>
                  </div>
                </div>
                <select
                  className="language-select"
                  value={settingsDraft.language}
                  onChange={(event) => {
                    const language = event.target.value as AppSettings['language']
                    setSettingsDraft({ ...settingsDraft, language })
                  }}
                >
                  <option value="system">{t('language.system')}</option>
                  <option value="zh-CN">{t('language.zhCN')}</option>
                  <option value="en-US">{t('language.enUS')}</option>
                </select>
              </section>

              <section className="preference-section timezone-preference-section">
                <div className="data-location-head">
                  <div>
                    <strong>{t('settings.timeZone.title')}</strong>
                    <small>{t('settings.timeZone.description')}</small>
                  </div>
                </div>
                <select
                  className="language-select"
                  value={settingsDraft.timeZone}
                  onChange={(event) => setSettingsDraft({ ...settingsDraft, timeZone: event.target.value })}
                >
                  <option value="system">
                    {t('settings.timeZone.system', { zone: resolveTimeZone('system') })}
                  </option>
                  {TIME_ZONE_OPTIONS.map((timeZone) => (
                    <option key={timeZone} value={timeZone}>{getTimeZoneOptionLabel(timeZone)}</option>
                  ))}
                </select>
              </section>
            </div>

            <section className="preference-section theme-preference-section">
              <div className="data-location-head">
                <div>
                  <strong>{t('settings.theme.title')}</strong>
                  <small>{t('settings.theme.description')}</small>
                </div>
                {goldThemeEntitled && <span>{t('settings.theme.exclusive')}</span>}
              </div>

              <div className="theme-option-list">
                <label className={`theme-option ${settingsDraft.theme === 'auto' ? 'active' : ''}`}>
                  <input
                    checked={settingsDraft.theme === 'auto'}
                    name="app-theme"
                    type="radio"
                    value="auto"
                    onChange={() => setSettingsDraft({ ...settingsDraft, theme: 'auto' })}
                  />
                  <span className="theme-preview auto"><MonitorCog size={19} /></span>
                  <span>
                    <strong>{t('settings.theme.auto')}</strong>
                    <small>{t('settings.theme.autoDescription')}</small>
                  </span>
                </label>

                <label className={`theme-option ${settingsDraft.theme === 'light' ? 'active' : ''}`}>
                  <input
                    checked={settingsDraft.theme === 'light'}
                    name="app-theme"
                    type="radio"
                    value="light"
                    onChange={() => setSettingsDraft({ ...settingsDraft, theme: 'light' })}
                  />
                  <span className="theme-preview light"><Sun size={19} /></span>
                  <span>
                    <strong>{t('settings.theme.light')}</strong>
                    <small>{t('settings.theme.lightDescription')}</small>
                  </span>
                </label>

                <label className={`theme-option ${settingsDraft.theme === 'dark' ? 'active' : ''}`}>
                  <input
                    checked={settingsDraft.theme === 'dark'}
                    name="app-theme"
                    type="radio"
                    value="dark"
                    onChange={() => setSettingsDraft({ ...settingsDraft, theme: 'dark' })}
                  />
                  <span className="theme-preview dark"><Moon size={19} /></span>
                  <span>
                    <strong>{t('settings.theme.dark')}</strong>
                    <small>{t('settings.theme.darkDescription')}</small>
                  </span>
                </label>

                <label
                  aria-disabled={goldThemeEntitlementChecked && !goldThemeEntitled}
                  className={`theme-option gold ${settingsDraft.theme === 'gold' ? 'active' : ''} ${goldThemeEntitlementChecked && !goldThemeEntitled ? 'disabled' : ''}`}
                  title={goldThemeEntitlementChecked && !goldThemeEntitled ? themeEntitlementStatus : t('settings.theme.eligibilityHint')}
                  onClick={goldThemeEntitlementChecked && !goldThemeEntitled
                    ? (event) => {
                        event.preventDefault()
                        void selectGoldTheme()
                      }
                    : undefined}
                >
                  <input
                    checked={settingsDraft.theme === 'gold'}
                    disabled={isCheckingThemeEntitlement || (goldThemeEntitlementChecked && !goldThemeEntitled)}
                    name="app-theme"
                    type="radio"
                    value="gold"
                    onChange={() => void selectGoldTheme()}
                  />
                  <span className="theme-preview gold"><Crown size={19} /></span>
                  <span>
                    <strong>{t('settings.theme.gold')}</strong>
                    <small>{goldThemeEntitlementChecked && !goldThemeEntitled ? t('settings.theme.eligibilityRequired') : t('settings.theme.goldDescription')}</small>
                  </span>
                </label>
              </div>
              {(isCheckingThemeEntitlement || themeEntitlementStatus) && (
                <small className="theme-entitlement-status">
                  {isCheckingThemeEntitlement ? t('settings.theme.checkingEligibility') : themeEntitlementStatus}
                </small>
              )}
            </section>

            <section className="preference-section">
              <div className="data-location-head">
                <div>
                  <strong>{t('settings.delegationBudget.title')}</strong>
                  <small>{t('settings.delegationBudget.description')}</small>
                </div>
                <label className="delegation-budget-field">
                  <input
                    aria-label={t('settings.delegationBudget.title')}
                    min={1}
                    step={1}
                    type="number"
                    value={settingsDraft.maxDelegationCallsPerRun}
                    onChange={(event) => setSettingsDraft({
                      ...settingsDraft,
                      maxDelegationCallsPerRun: normalizeDelegationCallBudget(Number(event.target.value))
                    })}
                  />
                  <span>{t('settings.delegationBudget.unit')}</span>
                </label>
              </div>
              <div className="data-location-head">
                <div>
                  <strong>{t('settings.delegationParallel.title')}</strong>
                  <small>{t('settings.delegationParallel.description')}</small>
                </div>
                <label className="delegation-budget-field">
                  <input
                    aria-label={t('settings.delegationParallel.title')}
                    max={HARD_MAX_PARALLEL_DELEGATIONS}
                    min={1}
                    step={1}
                    type="number"
                    value={settingsDraft.maxParallelDelegations}
                    onChange={(event) => setSettingsDraft({
                      ...settingsDraft,
                      maxParallelDelegations: normalizeParallelDelegationLimit(Number(event.target.value))
                    })}
                  />
                  <span>{t('settings.delegationParallel.unit')}</span>
                </label>
              </div>
              <div className="data-location-head">
                <div>
                  <strong>{t('settings.delegationDepth.title')}</strong>
                  <small>{t('settings.delegationDepth.description')}</small>
                </div>
                <label className="delegation-budget-field">
                  <input
                    aria-label={t('settings.delegationDepth.title')}
                    min={1}
                    step={1}
                    type="number"
                    value={settingsDraft.maxDelegationDepth}
                    onChange={(event) => setSettingsDraft({
                      ...settingsDraft,
                      maxDelegationDepth: normalizeDelegationDepth(Number(event.target.value))
                    })}
                  />
                  <span>{t('settings.delegationDepth.unit')}</span>
                </label>
              </div>
            </section>

            <section className="preference-section">
              <div className="data-location-head">
                <div>
                  <strong>{t('settings.sendShortcut.title')}</strong>
                  <small>{t('settings.sendShortcut.description')}</small>
                </div>
                <span>{getMessageSendShortcutLabel(settingsDraft.messageSendShortcut)}</span>
              </div>

              <div className="shortcut-option-list">
                <label className={`shortcut-option ${settingsDraft.messageSendShortcut === 'enter' ? 'active' : ''}`}>
                  <input
                    checked={settingsDraft.messageSendShortcut === 'enter'}
                    name="message-send-shortcut"
                    type="radio"
                    value="enter"
                    onChange={() => setSettingsDraft({ ...settingsDraft, messageSendShortcut: 'enter' })}
                  />
                  <span>
                    <strong>{t('settings.sendShortcut.enter')}</strong>
                    <small>{t('settings.sendShortcut.enterDescription')}</small>
                  </span>
                </label>

                <label className={`shortcut-option ${settingsDraft.messageSendShortcut === 'ctrl-enter' ? 'active' : ''}`}>
                  <input
                    checked={settingsDraft.messageSendShortcut === 'ctrl-enter'}
                    name="message-send-shortcut"
                    type="radio"
                    value="ctrl-enter"
                    onChange={() => setSettingsDraft({ ...settingsDraft, messageSendShortcut: 'ctrl-enter' })}
                  />
                  <span>
                    <strong>{t('settings.sendShortcut.ctrlEnter')}</strong>
                    <small>{t('settings.sendShortcut.ctrlEnterDescription')}</small>
                  </span>
                </label>
              </div>
            </section>

            <section className="preference-section agent-permission-section">
              <div className="data-location-head">
                <div>
                  <strong>{t('agentPermission.defaultTitle')}</strong>
                  <small>{t('agentPermission.defaultDescription')}</small>
                </div>
              </div>
              <div className="shortcut-option-list">
                {AGENT_PERMISSION_MODES.map((mode) => (
                  <label className={`shortcut-option agent-permission-choice mode-${mode} ${settingsDraft.agentPermissionMode === mode ? 'active' : ''}`} key={mode}>
                    <input
                      checked={settingsDraft.agentPermissionMode === mode}
                      name="agent-permission-mode"
                      type="radio"
                      value={mode}
                      onChange={() => setSettingsDraft({ ...settingsDraft, agentPermissionMode: mode })}
                    />
                    <span>
                      <strong>{t(`agentPermission.${mode}`)}</strong>
                      <small>{t(`agentPermission.${mode}Description`)}</small>
                    </span>
                  </label>
                ))}
              </div>
              <label className="switch-row agent-permission-remember">
                <span>
                  <strong>{t('agentPermission.rememberTitle')}</strong>
                  <small>{t('agentPermission.rememberDescription')}</small>
                </span>
                <input
                  checked={settingsDraft.rememberAgentPermission}
                  type="checkbox"
                  onChange={(event) => setSettingsDraft({ ...settingsDraft, rememberAgentPermission: event.target.checked })}
                />
              </label>
              <label className="switch-row agent-permission-remember">
                <span>
                  <strong>{t('agentPermission.quietFullAccessTitle')}</strong>
                  <small>{t('agentPermission.quietFullAccessDescription')}</small>
                </span>
                <input
                  checked={settingsDraft.quietFullAccess}
                  type="checkbox"
                  onChange={(event) => setSettingsDraft({ ...settingsDraft, quietFullAccess: event.target.checked })}
                />
              </label>
              <label className="switch-row agent-permission-remember">
                <span>
                  <strong>{t('agentPermission.rememberCapabilitiesTitle')}</strong>
                  <small>{t('agentPermission.rememberCapabilitiesDescription')}</small>
                </span>
                <input
                  checked={settingsDraft.rememberWorkspaceCapabilities}
                  type="checkbox"
                  onChange={(event) => setSettingsDraft({ ...settingsDraft, rememberWorkspaceCapabilities: event.target.checked })}
                />
              </label>
            </section>

            <section className="preference-section approval-grants-section">
              <div className="data-location-head">
                <div>
                  <strong>{t('settings.approvalGrants.title')}</strong>
                  <small>{t('settings.approvalGrants.description')}</small>
                </div>
                {grantCount > 0 && (
                  <button className="secondary-action" onClick={() => setConfirmClearGrants(true)} type="button">
                    {t('settings.approvalGrants.clear')}
                  </button>
                )}
              </div>
              {confirmClearGrants && (
                <div className="approval-grants-confirm">
                  <small>{t('settings.approvalGrants.clearConfirm')}</small>
                  <button className="secondary-action" onClick={() => setConfirmClearGrants(false)} type="button">
                    {t('settings.approvalGrants.clearCancel')}
                  </button>
                  <button className="primary-action" onClick={() => void clearApprovalGrantEntries()} type="button">
                    {t('settings.approvalGrants.clearConfirmAction')}
                  </button>
                </div>
              )}
              {grantCount === 0 ? (
                <p className="approval-grants-empty">{t('settings.approvalGrants.empty')}</p>
              ) : (
                <div className="approval-grants-list">
                  <small className="approval-grants-count">{t('settings.approvalGrants.count', { count: grantCount })}</small>
                  {approvalGrants.map(({ root, rules }) => (
                    <div className="approval-grants-group" key={root}>
                      <div className="approval-grants-root" title={root}>{root}</div>
                      {rules.map((rule) => {
                        const scope = rule.scope ?? 'workspace'
                        const assistantId = scope.startsWith('assistant:') ? scope.slice('assistant:'.length) : ''
                        const assistantName = assistantId ? assistants.find((item) => item.id === assistantId)?.name : undefined
                        const scopeLabel = assistantId
                          ? assistantName
                            ? t('settings.approvalGrants.assistant', { name: assistantName })
                            : t('settings.approvalGrants.deletedAssistant', { id: assistantId })
                          : t('settings.approvalGrants.workspace')
                        return (
                          <div className="approval-grants-row" key={`${root}|${rule.action}|${rule.resource}|${scope}`}>
                            <span className="approval-grants-scope">{scopeLabel}</span>
                            <span className="approval-grants-rule">
                              <small>{t('settings.approvalGrants.action')}</small> <code>{rule.action}</code>
                              <small>{t('settings.approvalGrants.resource')}</small> <code title={rule.resource}>{rule.resource}</code>
                            </span>
                            <button
                              className="secondary-action"
                              onClick={() => void revokeApprovalGrantEntry(root, rule)}
                              type="button"
                            >
                              {t('settings.approvalGrants.revoke')}
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="form-actions settings-panel-actions">
              <button className="secondary-action" onClick={onClose} type="button">
                <X size={17} />
                {t('settings.closeWithoutSaving')}
              </button>
              <button className="primary-action" disabled={!configChanged} onClick={saveAll} type="button">
                <Save size={17} />
                {t('settings.saveConfiguration')}
              </button>
            </div>
          </div>
        )}

        {activeSettingsTab === 'storage' && (
          <div className="settings-tab-panel storage-settings-panel">
            <section className="data-location-section">
              <div className="data-location-head">
                <div>
                  <strong>{t('storage.title')}</strong>
                  <small>{t('storage.description')}</small>
                </div>
                <span>{dataLocationInfo?.mode === 'portable' ? t('storage.portable') : t('storage.standard')}</span>
              </div>

              {dataLocationInfo ? (
                <div className="data-location-card">
                  <Database size={19} />
                  <div className="data-location-content">
                    <div className="data-location-row">
                      <span>{t('storage.currentDirectory')}</span>
                      <strong title={dataLocationInfo.effectivePath}>{dataLocationInfo.effectivePath}</strong>
                    </div>
                    <div className="data-location-row">
                      <span>{t('storage.defaultDirectory')}</span>
                      <strong title={dataLocationInfo.defaultPath}>{dataLocationInfo.defaultPath}</strong>
                    </div>
                    {dataLocationInfo.customPath && (
                      <div className="data-location-row">
                        <span>{t('storage.customDirectory')}</span>
                        <strong title={dataLocationInfo.customPath}>{dataLocationInfo.customPath}</strong>
                      </div>
                    )}
                    {dataLocationInfo.pendingRestart && (
                      <div className="data-location-pending">
                        <span>{t('storage.pending')}</span>
                        <strong>{t('storage.pendingDescription')}</strong>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="data-location-card loading">{t('storage.loading')}</div>
              )}

              <div className="data-location-actions">
                <button onClick={openDataDirectory} type="button">
                  <FolderOpen size={15} />
                  {t('storage.openDirectory')}
                </button>
                <button onClick={openLogDirectory} type="button">
                  <FileText size={15} />
                  {t('storage.openLogs')}
                </button>
                <button onClick={exportDiagnostics} type="button">
                  <Download size={15} />
                  {t('storage.exportDiagnostics')}
                </button>
                <button disabled={isChangingDataLocation} onClick={chooseDataDirectory} type="button">
                  <Database size={15} />
                  {t('storage.changeDirectory')}
                </button>
                <button disabled={isChangingDataLocation || !dataLocationInfo?.isCustom} onClick={resetDataDirectory} type="button">
                  <RotateCcw size={15} />
                  {t('storage.restoreDefault')}
                </button>
                <button disabled={!(dataLocationInfo?.pendingRestart || dataArchiveNeedsRestart)} onClick={relaunchApp} type="button">
                  <Power size={15} />
                  {t('storage.restartToApply')}
                </button>
              </div>
              {dataLocationStatus && <p>{dataLocationStatus}</p>}
            </section>

            <section className="data-archive-section">
              <div className="data-location-head">
                <div>
                  <strong>{t('storage.archiveTitle')}</strong>
                  <small>{t('storage.archiveDescription')}</small>
                </div>
                <span>ZIP</span>
              </div>
              <div className="data-archive-actions">
                <button disabled={isArchivingData} onClick={exportDataArchive} type="button">
                  <Download size={16} />
                  {t('storage.export')}
                </button>
                <button disabled={isArchivingData} onClick={importDataArchive} type="button">
                  <Upload size={16} />
                  {t('storage.import')}
                </button>
              </div>
            </section>

            <div className="form-actions settings-panel-actions">
              <button className="secondary-action" onClick={onClose} type="button">
                <X size={17} />
                {t('settings.closeWithoutSaving')}
              </button>
              <button className="primary-action" disabled={!configChanged} onClick={saveAll} type="button">
                <Save size={17} />
                {t('settings.saveConfiguration')}
              </button>
            </div>
          </div>
        )}

        {activeSettingsTab === 'memory' && (
          <PreferenceSignalsPanel
            settings={settingsDraft}
            conversations={conversations}
            assistants={assistants}
            onSaveSettings={async (next) => {
              const saved = await onSaveSettings(next)
              setSettingsDraft(saved)
              return saved
            }}
          />
        )}

        {activeSettingsTab === 'analytics' && (
          <UsageAnalyticsPanel
            assistantCount={assistants.filter((assistant) => !assistant.hidden).length}
            conversationCount={conversations.length}
            skillCount={skills.length}
            stats={localUsageStats}
            toolCount={tools.length}
          />
        )}

        {activeSettingsTab === 'agentRuns' && (
          <section className="settings-tab-panel agent-runs-panel" ref={agentRunsPanelRef}>
            <h3>{t('agentRuns.title')}</h3>
            {agentRunPage && agentRunPage.total > 0 ? (
              <>
                <div className="agent-runs-list">
                  {agentRunPage.items.map((run) => (
                    <div className="agent-run-row" key={run.id}>
                      <span className={`agent-run-status ${run.status}`}>{t(`agentRuns.status.${run.status}`)}</span>
                      <span className="agent-run-main">
                        <strong>{run.providerId}{run.modelId ? ` · ${run.modelId}` : ''}</strong>
                        <small>{new Date(run.startedAt).toLocaleString()}{run.changedFiles ? ` · ${t('agentRuns.changedFiles', { count: run.changedFiles })}` : ''}</small>
                      </span>
                      {run.errorCategory && <span className="agent-run-error">{t('agentRuns.error', { category: run.errorCategory })}</span>}
                    </div>
                  ))}
                </div>
                <nav className="agent-runs-pagination" aria-label={t('agentRuns.title')}>
                  <button
                    type="button"
                    className="agent-runs-page-button"
                    disabled={agentRunPage.page === 0}
                    onClick={() => goToAgentRunsPage(agentRunPage.page - 1)}
                  >
                    {t('agentRuns.previousPage')}
                  </button>
                  <span className="agent-runs-page-info">
                    {t('agentRuns.pageInfo', {
                      page: agentRunPage.page + 1,
                      pages: agentRunPage.pageCount,
                      start: agentRunPage.start,
                      end: agentRunPage.end,
                      total: agentRunPage.total
                    })}
                  </span>
                  <button
                    type="button"
                    className="agent-runs-page-button"
                    disabled={agentRunPage.page >= agentRunPage.pageCount - 1}
                    onClick={() => goToAgentRunsPage(agentRunPage.page + 1)}
                  >
                    {t('agentRuns.nextPage')}
                  </button>
                </nav>
              </>
            ) : (
              <p className="usage-ranking-empty">{t('analytics.noActivity')}</p>
            )}
          </section>
        )}

        {activeSettingsTab === 'about' && (
          <div className="settings-tab-panel about-settings-panel">
            <section className="about-system-section">
              <div className="about-system-card">
                <img alt="知言 · G-LLM Client" src={logo} />
                <div>
                  <strong>{t('about.productName')}</strong>
                  <span>{t('about.tagline')}</span>
                </div>
              </div>
              <p>{t('about.description')}</p>
              <div className="about-system-meta">
                <div>
                  <span>{t('about.version')}</span>
                  <strong>V{appVersion}{appBuildCode ? `(${appBuildCode})` : ''}</strong>
                </div>
                <div className="about-update-actions">
                  <button
                    className="about-release-link"
                    disabled={isCheckingUpdate}
                    onClick={() => void checkForUpdates()}
                    type="button"
                  >
                    <RefreshCw className={isCheckingUpdate ? 'spin' : ''} size={15} />
                    {isCheckingUpdate ? t('about.checking') : t('about.checkUpdates')}
                  </button>
                  <button className="about-release-link" onClick={() => void openDownloadPage()} type="button">
                    <ExternalLink size={15} />
                    {t(updateInfo?.storeKind === 'mac' ? 'about.openMacAppStore' : updateInfo?.storeManaged ? 'about.openMicrosoftStore' : 'about.downloadAndChangelog')}
                  </button>
                </div>
              </div>
              {updateInfo && (
                <div className={`about-update-result ${updateInfo.status}`} role="status">
                  <strong>{updateInfo.message}</strong>
                  <small>
                    {t(updateInfo.storeKind === 'mac' ? 'about.macStoreUpdates' : updateInfo.storeManaged ? 'about.storeUpdates' : updateInfo.automaticUpdateSupported ? 'about.automaticUpdates' : 'about.manualUpdateOnly')}
                  </small>
                  {updateInfo.updatedAt && <small>{t('about.releaseDate', { date: updateInfo.updatedAt })}</small>}
                  {updateInfo.releaseNotes && <p>{updateInfo.releaseNotes}</p>}
                  {updateInfo.status === 'downloading' && (
                    <progress max={100} value={updateInfo.downloadProgress ?? 0} />
                  )}
                  {updateInfo.status === 'available' && updateInfo.automaticUpdateSupported && (
                    <button onClick={() => void downloadUpdate()} type="button">
                      {t('about.downloadUpdate')}
                    </button>
                  )}
                  {updateInfo.status === 'downloading' && (
                    <button disabled type="button">
                      {t('about.downloadingUpdate', { progress: updateInfo.downloadProgress ?? 0 })}
                    </button>
                  )}
                  {updateInfo.status === 'downloaded' && (
                    <>
                      <small>{t('about.installOnQuit')}</small>
                      <button onClick={() => void installUpdate()} type="button">
                        {t('about.restartToInstall')}
                      </button>
                    </>
                  )}
                  {((updateInfo.updateAvailable && !updateInfo.automaticUpdateSupported) ||
                    updateInfo.status === 'unavailable' ||
                    updateInfo.status === 'unsupported' ||
                    updateInfo.status === 'error') && (
                    <button onClick={() => void openDownloadPage()} type="button">
                      {t(updateInfo.storeKind === 'mac' ? 'about.openMacAppStore' : updateInfo.storeManaged ? 'about.openMicrosoftStore' : 'about.openDownloadPage')}
                      <ExternalLink size={14} />
                    </button>
                  )}
                </div>
              )}
              <div className="about-legal-summary">
                <div>
                  <strong>{t('about.sourceAndCommercial')}</strong>
                  <span>{t('about.licenseSummary', { version: appVersion })}</span>
                </div>
                <div className="about-legal-actions">
                  <button className="about-release-link" onClick={() => void openLegalDocument('license')} type="button">
                    <Scale size={15} />
                    {t('about.sourceLicense')}
                  </button>
                  <button className="about-release-link" onClick={() => void openLegalDocument('third-party')} type="button">
                    <BookOpen size={15} />
                    {t('about.thirdParty')}
                  </button>
                  <button className="about-release-link" onClick={() => void openLegalDocument('commercial')} type="button">
                    <Briefcase size={15} />
                    {t('about.commercialLicense')}
                  </button>
                  <button className="about-release-link" onClick={() => void openLegalDocument('trademarks')} type="button">
                    <FileText size={15} />
                    {t('about.trademarkPolicy')}
                  </button>
                </div>
              </div>
            </section>

            <section className="privacy-section">
              <label className="switch-row telemetry-switch">
                <span>
                  <strong>{t('about.telemetry')}</strong>
                  <small>{t('about.telemetryDescription')}</small>
                </span>
                <input
                  checked={settingsDraft.telemetryEnabled}
                  type="checkbox"
                  onChange={(event) => setSettingsDraft({ ...settingsDraft, telemetryEnabled: event.target.checked })}
                />
              </label>
              <p>{t('about.telemetryDisabledDescription')}</p>
            </section>

            {isWindows && (
              <section className="app-lifecycle-section">
                <div className="data-location-head">
                  <div>
                    <strong>{t('about.lifecycle')}</strong>
                    <small>{t('about.lifecycleDescription')}</small>
                  </div>
                </div>
                <button className="danger-action app-quit-button" onClick={quitApp} type="button">
                  <Power size={16} />
                  {t('about.quit')}
                </button>
              </section>
            )}

            <div className="form-actions settings-panel-actions">
              <button className="secondary-action" onClick={onClose} type="button">
                <X size={17} />
                {t('settings.closeWithoutSaving')}
              </button>
              <button className="primary-action" disabled={!configChanged} onClick={saveAll} type="button">
                <Save size={17} />
                {t('settings.saveConfiguration')}
              </button>
            </div>
          </div>
        )}
      </section>
      {addProviderOpen && (
        <div onClick={(event) => event.stopPropagation()}>
          <AddProviderDialog
            onClose={() => setAddProviderOpen(false)}
            onCreate={(provider) => createProvider(provider)}
            localEngine={localEngine}
            onLocalEngineSnapshot={setLocalEngine}
          />
        </div>
      )}
    </ModalBackdrop>
  )
}
