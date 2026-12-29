/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { setApplicationSettingsListener } from './applicationConfiguration'
import { getAppIconPath } from './appIcon'
import { GllmConnection } from './gllmConnection'
import { fetchGllmAccount } from './gllmAccount'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  net,
  nativeImage,
  nativeTheme,
  Notification,
  powerSaveBlocker,
  protocol,
  screen,
  shell,
  systemPreferences,
  Tray,
  type Point,
  type Rectangle,
  type WebContents
} from 'electron'
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { extname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DEFAULT_APPROVAL_MODE } from '../shared/autonomyPolicy.ts'
import { createAssistantTemplateBundle, importAssistantTemplateBundle } from '../shared/assistantTemplates'
import { buildDelegationApprovalPrompt } from '../shared/delegationApproval.ts'
import { getSuggestedImageSaveName } from '../shared/imageSaveName'
import { getSvgClipboardFormat } from '../shared/svgClipboard'
import { copyMermaidSvgAsPng } from './mermaidPng'
import { closeAgentBrowser, isAgentBrowserOpen, setAgentBrowserStateListener, showAgentBrowser } from './agentBrowser'
import { commandBrowserAgent, getBrowserAgentControl, latestBrowserAgentControl, onBrowserAgentControlChanged, setBrowserAgentHooks, setBrowserAgentStatus } from './browserAgentControl'
import { browserConnectionStatus, configureBrowserRuntime, disposeAllBrowserCdpSessions, hasBrowserOverlaySession, launchUserBrowser, openChromeRemoteDebugging, syncBrowserOverlayLanguage } from './browserCdp'
import { createWebPageTextRenderer } from './webPageRenderer.ts'
import { setPageTextRenderer } from './webPageReader.ts'
import { mcpRuntimeManager } from './mcpClient'
import { formatBuildCode, resolveBuildCode } from './buildCode'
import { isWindowControlTool } from './windowControlPolicy'
import { shouldRefreshTitleBarOverlay, type TitleBarDisplayState } from './titleBarDisplay'
import { getConversationSkillInstallIntent, resolveSkillInstallationSource, SkillInstallationError } from './skillInstallation'

import type {
  AgentPermissionMode,
  AgentPermissionModeChange,
  ApiProvider,
  AppSettings,
  AppUpdateInfo,
  ChatActivityEvent,
  ComposerSessionTarget,
  ContextSavings,
  ChatRequest,
  Conversation,
  ConversationChangeEvent,
  FloatingMascotAppearance,
  FloatingMascotHintEvent,
  FloatingMascotSkin,
  ImageSaveRequest,
  LegalDocument,
  MainConversationOpenRequest,
  PreparedAttachment,
  ConversationWorkspace,
  WorkspaceAgentProgress,
  WorkspaceAgentRequest,
  WorkspaceApprovalPrompt,
  WorkspaceInteractionResponse,
  WorkspaceRunSnapshot
} from '../shared/types'
import {
  normalizeComposerSessionTarget,
  normalizeMainConversationOpenRequest,
  shouldRestoreMainWindowFromStatusIcon
} from '../shared/conversationHandoff'
import {
  DEFAULT_PROVIDER_ID,
  applyFetchedProviderModels,
  isOfficialGllmApiProvider,
  resolveProviderModelId,
  shouldRefreshProviderModels
} from '../shared/providers'
import { ActiveResponseRegistry } from './activeResponse'
import { AgentRunLedger } from './agentRunLedger'
import { WorkspaceCheckpointStore, workspaceTaskId } from './workspaceCheckpoint'
import { buildResumeSnapshot, loadResumeSnapshot, removeResumeSnapshot, rebuildRequestFromSnapshot, saveResumeSnapshot } from './workspaceResume'
import { buildRunNotification, type RunNotificationStatus } from './runNotification'
import { WorkspaceInteractionStore, persistInteractionAnswer } from './workspaceInteractions'
import { interactionAnswerMessage, latestUserRequestMessage } from '../shared/interactionTranscript'
import { buildUsageHabitProfile, createManualPreferenceSignal, type PreferenceSignal } from '../shared/preferenceSignals.ts'
import { getLocalEngineRuntime, initLocalEngineRuntime } from './localEngineRuntime.ts'
import { WindowBoundsStore, resolveWindowBounds } from './windowBounds.ts'
import {
  LOCAL_ENGINE_BUILD,
  LOCAL_ENGINE_CUDA_LABEL,
  LOCAL_ENGINE_PORT,
  LOCAL_ENGINE_PROVIDER_ID,
  type LocalEngineSnapshot
} from '../shared/localEngine.ts'
import { WORKSPACE_ACTIVITY_HISTORY, WORKSPACE_ALREADY_RUNNING } from '../shared/goalMode'
import { StorageTasks } from './storageTasks'
import { DOWNLOAD_PAGE_URL } from './appUpdate'
import { AutoUpdateManager } from './autoUpdateManager'
import {
  GLLM_DEEP_LINK_SCHEME,
  inspectGllmDeepLinkArguments,
  parseGllmDeepLink,
  redactGllmDeepLinkArguments,
  type GllmDeepLink
} from './deepLink'
import { exchangeGllmHandoff, resolveGllmHandoffExchangeUrl } from './deepLinkHandoff'
import { mainT } from './i18n'
import { redactMainLogText } from './logRedaction'
import {
  assessGoal,
  checkProviderConnection,
  fetchProviderModels,
  generateAssistantSuggestion,
  searchConversations,
  shouldUpdateConversationProjectMemory,
  streamGllmChat,
  updateConversationProjectMemory
} from './gllmClient'
import {
  adoptExistingDataRoot,
  deleteAssistant,
  deleteConversation,
  deleteMemory,
  deleteNote,
  deleteProject,
  deleteProvider,
  deleteSkill,
  deleteTool,
  exportDataArchive,
  getActiveProjectId,
  getActiveSession,
  setActiveSession,
  getAssistants,
  getConversationById,
  getConversationSearchSources,
  getConversations,
  getWorkspaceRunConversation,
  getDataResourceFilePathFromUrl,
  getDataResourceProtocol,
  getDataLocationInfo,
  ensureConversationWorkspace,
  resolveCurrentDataPath,
  getGoldThemeEntitlement,
  getMemories,
  getDismissedPreferenceKeys,
  getPreferenceSignals,
  savePreferenceSignals,
  dismissPreferenceSignal,
  syncPreferenceSignalsFromConversations,
  getNotes,
  getProjects,
  getProviders,
  getSettings,
  getSkills,
  getTools,
  importDataArchive,
  migrateAutonomyOnStartup,
  migrateDataRoot,
  resetDataRoot,
  recordThemeRequestUsage,
  saveAssistant,
  reorderAssistants,
  saveConversation,
  saveWorkspaceAgentResult,
  saveMemory,
  saveNote,
  saveProject,
  saveProvider,
  saveSkill,
  commitConversationSkillInstallation,
  saveTool,
  setActiveProjectId,
  setSettings
} from './storage'
import { configureGitWriteGrantStorage } from './workspaceGitApproval'
import { assistantGrantScope, configureApprovalGrantStorage, forgetApprovalGrant, forgetApprovalGrants, listAllApprovalGrants, normalizeApprovalGrantScope, type ApprovalGrantScope } from './approvalGrantStore'
import {
  getChatTelemetryProperties,
  getErrorCategory,
  getProviderTelemetryProperties,
  trackTelemetryEvent
} from './telemetry'

// Substituted at bundle time by electron.vite.config.ts. It is absent in a
// development run, and in any build that bypasses that config, in which
// case a packaged app shows no build code rather than a guessed one.
declare const __BUILD_CODE__: string | undefined

function getTrayIconPath(useDarkBackground = false): string {
  if (process.platform === 'win32') {
    const filename = useDarkBackground ? 'tray-icon-win-dark.ico' : 'tray-icon-win-light.ico'
    return is.dev ? join(process.cwd(), 'resources', filename) : join(process.resourcesPath, 'resources', filename)
  }

  return is.dev
    ? join(process.cwd(), 'resources/tray-icon-template.png')
    : join(process.resourcesPath, 'resources/tray-icon-template.png')
}

let mainWindow: BrowserWindow | null = null
let quickWindow: BrowserWindow | null = null
let quickWindowReady = false
let quickWindowShowPending = false
let floatingLogoWindow: BrowserWindow | null = null
let floatingMascotHintWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
let autoUpdateManager: AutoUpdateManager | null = null
let activeAssistantId = getActiveSession().assistantId
let mainHiddenMode: 'none' | 'tray' | 'floating' = 'none'
let statusIconTarget: 'main' | 'quick' = 'quick'
let mainComposerTarget: ComposerSessionTarget | null = null
let quickComposerTarget: ComposerSessionTarget | null = null
const conversationMemoryUpdates = new Set<string>()
const activeResponses = new ActiveResponseRegistry()
const activeWorkspaceRuns = new Map<string, WorkspaceRunSnapshot>()
const storageTasks = new StorageTasks()

/**
 * Live permission mode per conversation. The composer can change it while a
 * task is still running, so the runtime reads this map on every tool call
 * instead of trusting the snapshot captured when the run started.
 */
const conversationPermissionModes = new Map<string, AgentPermissionMode>()

function resolveAgentPermissionMode(conversationId: string, workspace?: Pick<ConversationWorkspace, 'approvalMode'>): AgentPermissionMode {
  const live = conversationPermissionModes.get(conversationId)
  if (live) return live
  const stored = (workspace ?? getConversationById(conversationId)?.workspace)?.approvalMode
  if (stored) return stored
  return getSettings().agentPermissionMode
}

function broadcastAgentPermissionMode(change: AgentPermissionModeChange): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send('workspace-agent:permission-mode', change)
  }
}

function assertDataLocationIdle(): void {
  const count = activeResponses.activeConversationIds.length + storageTasks.count + conversationMemoryUpdates.size
  if (count) throw new Error(mainT('main.storage.tasksRunning', getSettings().language, { count }))
}

function publishDataLocationChange(previousRoot: string): void {
  const state = getAppStateSnapshot()
  for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send('storage:location-changed', state, previousRoot)
}
let agentRunLedger: AgentRunLedger | null = null
const pendingWorkspaceApprovals = new Map<string, { senderId: number; resolve: (outcome: import('./workspaceAgent').WorkspaceToolApprovalOutcome) => void }>()
const browserApprovalIds = new Map<string, string>()

function syncBrowserAgentProgress(progress: import('../shared/types').WorkspaceAgentProgress): void {
  const conversationId = progress.conversationId
  if (!hasBrowserOverlaySession(conversationId)) return
  const activity = progress.activity
  const entry: import('../shared/browserAgentEvents').BrowserAgentTrailEntry = {
    id: activity.id,
    label: activity.label,
    status: activity.status === 'running' ? 'running' : activity.status === 'failed' ? 'failed' : 'completed',
    detail: activity.detail ? activity.detail.slice(0, 160) : undefined
  }
  const steps = progress.plan?.steps
  const step = steps && steps.length ? {
    current: steps.filter(item => item.status === 'completed' || item.status === 'failed' || item.status === 'skipped').length + (steps.some(item => item.status === 'running') ? 1 : 0),
    total: steps.length,
    title: steps.find(item => item.status === 'running')?.title
  } : undefined
  const current = getBrowserAgentControl(conversationId)
  const locked = current.status === 'paused' || current.status === 'human_control' || current.status === 'approval_required'
  setBrowserAgentStatus(conversationId, locked ? current.status : (activity.status === 'running' ? 'active' : 'waiting'), {
    task: current.task || activity.label,
    ...(step ? { step } : {}),
    trail: [entry]
  })
}

function syncBrowserAgentRuntime(runtimeEvent: { type: string }, conversationId: string): void {
  if (!hasBrowserOverlaySession(conversationId)) return
  const current = getBrowserAgentControl(conversationId)
  if (current.status === 'paused' || current.status === 'human_control' || current.status === 'approval_required') return
  if (runtimeEvent.type === 'model_request_started') setBrowserAgentStatus(conversationId, 'thinking')
  else if ((runtimeEvent.type === 'model_request_completed' || runtimeEvent.type === 'model_request_failed') && current.status === 'thinking') setBrowserAgentStatus(conversationId, 'waiting')
}
const pendingWorkspaceInteractions = new Map<string, { senderId: number; resolve: (response: WorkspaceInteractionResponse) => void }>()

function workspaceInteractionStore(): WorkspaceInteractionStore {
  return new WorkspaceInteractionStore(getDataLocationInfo().activePath)
}

/** Collect the windows that can render an interaction, newest first. */
function interactionTargets(preferred?: WebContents): WebContents[] {
  const targets = [preferred, mainWindow?.webContents, quickWindow?.webContents]
  return [...new Set(targets.filter(
    (sender): sender is WebContents => Boolean(sender && !sender.isDestroyed() && !sender.isCrashed() && !sender.isLoadingMainFrame())
  ))]
}
const providerModelCatalogRefreshes = new Map<string, Promise<ApiProvider>>()

function localEngineSnapshot(): LocalEngineSnapshot {
  return getLocalEngineRuntime()?.snapshot() ?? {
    engineStatus: 'missing',
    engineVersion: LOCAL_ENGINE_BUILD,
    engineLabel: 'CUDA-13',
    cudaVersion: LOCAL_ENGINE_CUDA_LABEL,
    resident: false,
    running: false,
    port: LOCAL_ENGINE_PORT,
    activeModelId: null,
    modelsDirectory: join(getDataLocationInfo().activePath, 'local-models'),
    gpuName: null,
    vramGb: null,
    installedModels: [],
    customModels: [],
    downloading: null,
    error: null
  }
}

function emitLocalEngineProgress(event: LocalEngineSnapshot): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('local-engine:progress', event)
  }
}

function syncLocalEngineProvider(): void {
  const manager = getLocalEngineRuntime()
  const provider = manager?.provider() ?? null
  const existing = getProviders().some((item) => item.id === LOCAL_ENGINE_PROVIDER_ID)
  if (provider) {
    saveProvider(provider)
  } else if (existing) {
    deleteProvider(LOCAL_ENGINE_PROVIDER_ID)
  }
  broadcastProvidersChange(getProviders())
}

async function refreshOfficialProviderCatalog(provider: ApiProvider, force = false): Promise<ApiProvider> {
  const savedProvider = getProviders().find((item) => item.id === provider.id) ?? provider
  if (!isOfficialGllmApiProvider(savedProvider) || !savedProvider.apiKey.trim()) return savedProvider
  if (!force && !shouldRefreshProviderModels(savedProvider)) return savedProvider

  const inFlight = providerModelCatalogRefreshes.get(savedProvider.id)
  if (inFlight) return inFlight

  const refresh = (async () => {
    try {
      const models = await fetchProviderModels(savedProvider, getSettings().language)
      const current = getProviders().find(item => item.id === savedProvider.id)
      if (!current || current.apiKey !== savedProvider.apiKey || current.apiBaseUrl !== savedProvider.apiBaseUrl) return current ?? savedProvider
      const refreshed = saveProvider(applyFetchedProviderModels(current, models))
      broadcastProvidersChange(getProviders())
      void trackTelemetryEvent('provider_models_refreshed', getProviderTelemetryProperties(refreshed))
      return refreshed
    } catch (error) {
      void trackTelemetryEvent('provider_models_refresh_failed', {
        ...getProviderTelemetryProperties(savedProvider),
        error_category: getErrorCategory(error)
      })
      throw error
    } finally {
      providerModelCatalogRefreshes.delete(savedProvider.id)
    }
  })()

  providerModelCatalogRefreshes.set(savedProvider.id, refresh)
  return refresh
}

async function refreshStaleOfficialProviderCatalogs(): Promise<void> {
  await Promise.allSettled(
    getProviders()
      .filter((provider) => shouldRefreshProviderModels(provider))
      .map((provider) => refreshOfficialProviderCatalog(provider))
  )
}

async function prepareProviderRequestModel<T extends { provider: ApiProvider }>(
  request: T,
  forceRefresh = false
): Promise<{ request: T; fallbackFrom?: string }> {
  if (!isOfficialGllmApiProvider(request.provider)) return { request }

  let provider = request.provider
  try {
    provider = await refreshOfficialProviderCatalog(provider, forceRefresh)
  } catch (error) {
    if (forceRefresh) throw error
  }

  const requestedModel = request.provider.defaultModel
  const resolvedModel = resolveProviderModelId(provider, requestedModel)
  return {
    request: {
      ...request,
      provider: { ...provider, defaultModel: resolvedModel }
    },
    fallbackFrom: resolvedModel !== requestedModel ? requestedModel : undefined
  }
}

function isModelNotFoundError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /model_not_found|无可用渠道|no available channel/i.test(message)
}

function registerActiveResponse(
  kind: 'chat' | 'workspace',
  conversationId: string,
  requestKey = 'main'
): { key: string; controller: AbortController } {
  return activeResponses.register(kind, conversationId, requestKey)
}

function releaseActiveResponse(key: string, controller: AbortController): void {
  activeResponses.release({ key, controller })
}

function isCurrentActiveResponse(key: string, controller: AbortController): boolean {
  return activeResponses.isCurrent({ key, controller })
}

function cancelActiveResponse(conversationId: string): void {
  activeResponses.cancelConversation(conversationId)
}

async function maybeUpdateProjectMemory(conversation: Conversation): Promise<void> {
  if (conversationMemoryUpdates.has(conversation.id)) return
  if (!shouldUpdateConversationProjectMemory(conversation.messages, conversation.projectMemory)) return
  const providers = getProviders()
  const settings = getSettings()
  const baseProvider = providers.find((provider) => provider.id === (conversation.modelProviderId || settings.activeProviderId)) ?? providers[0]
  if (!baseProvider) return
  const provider = { ...baseProvider, defaultModel: conversation.modelId || baseProvider.defaultModel }
  conversationMemoryUpdates.add(conversation.id)
  try {
    const projectMemory = await updateConversationProjectMemory(provider, conversation.messages, conversation.projectMemory)
    const latest = getConversations(conversation.projectId).find((item) => item.id === conversation.id)
    if (!latest) return
    const saved = saveConversation({ ...latest, projectMemory, updatedAt: latest.updatedAt }, conversation.projectId)
    broadcastConversationChange(saved.id, 'saved', saved)
  } catch {
    // 项目记忆是后台增强能力，失败不影响正常会话。
  } finally {
    conversationMemoryUpdates.delete(conversation.id)
  }
}
let lastMainWindowBounds: Rectangle | null = null
let windowBoundsStore: WindowBoundsStore | null = null
let windowBoundsSaveTimer: ReturnType<typeof setTimeout> | null = null
// Windows paints the native title-bar buttons at the physical height implied by
// the display's scale when setTitleBarOverlay runs. Track which display the
// window was on so a cross-DPI move can re-apply the overlay (otherwise the
// stale physical height covers the web separator on the right).
let lastTitleBarDisplay: TitleBarDisplayState | null = null
let floatingLogoBounds: Rectangle | null = null
let floatingLogoDragOffset: Point | null = null
let floatingMascotHintTimer: ReturnType<typeof setTimeout> | null = null
let floatingMascotHintHideTimer: ReturnType<typeof setTimeout> | null = null
let currentFloatingMascotHint: FloatingMascotHintEvent | null = null
let pendingFloatingMascotHint: Omit<FloatingMascotHintEvent, 'placement'> | null = null
let floatingMascotHintIndex = 0

function broadcastChatActivity(activity: ChatActivityEvent): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isCrashed()) window.webContents.send('chat:activity', activity)
  }
  if (!activity.active && activity.error) {
    pendingFloatingMascotHint = {
      message: mainT('main.floating.requestFailed', getSettings().language),
      tone: 'error'
    }
  }
}

const FLOATING_LOGO_BASE_SIZE = 88
const FLOATING_LOGO_MIN_SIZE = 72
const FLOATING_LOGO_MAX_SIZE = 112
const FLOATING_LOGO_EDGE_GAP = 8
const FLOATING_HINT_WIDTH = 246
const FLOATING_HINT_HEIGHT = 98
const FLOATING_HINT_GAP = 8
const SCREENSHOT_WINDOW_HIDE_DELAY_MS = 180
const APP_USER_MODEL_ID = 'com.gprophet.gllmclient'
const supportsFloatingMascot = process.platform === 'win32' || process.platform === 'darwin'
const gotSingleInstanceLock = app.requestSingleInstanceLock()
const startupDeepLinkResult = inspectGllmDeepLinkArguments(process.argv)
redactGllmDeepLinkArguments(process.argv)
let pendingDeepLink: GllmDeepLink | null =
  startupDeepLinkResult.kind === 'valid' ? startupDeepLinkResult.link : null
let isMainProcessReady = false
const gllmConnection = new GllmConnection({
  openBrowser: url => shell.openExternal(url),
  exchange: (code, signal) => exchangeGllmHandoff(code, {
    endpoint: resolveGllmHandoffExchangeUrl(is.dev, process.env.GLLM_HANDOFF_EXCHANGE_URL),
    request: (url, init) => net.fetch(url, init), signal
  }),
  getProvider: () => getProviders().find(provider => provider.id === DEFAULT_PROVIDER_ID),
  saveProvider: provider => { const saved = saveProvider(provider); broadcastProvidersChange(getProviders()); return saved },
  fetchModels: (provider, signal) => fetchProviderModels(provider, getSettings().language, signal),
  activate: () => {
    const saved = setSettings({ ...getSettings(), activeProviderId: DEFAULT_PROVIDER_ID })
    broadcastSettingsChange(saved)
  },
  notify: state => broadcastDeepLinkHandoffStatus(state)
})
let accountPending: { fingerprint: string; promise: Promise<import('../shared/types').GllmAccountState> } | undefined
let accountRetryAt = 0
const legalDocumentPaths = {
  license: { development: 'LICENSE', packaged: 'LICENSE.txt' },
  'third-party': { development: 'THIRD_PARTY_NOTICES.md', packaged: 'THIRD_PARTY_NOTICES.md' },
  commercial: { development: 'COMMERCIAL_LICENSE.md', packaged: 'COMMERCIAL_LICENSE.md' },
  trademarks: { development: 'TRADEMARKS.md', packaged: 'TRADEMARKS.md' }
} satisfies Record<LegalDocument, { development: string; packaged: string }>

function isLegalDocument(value: unknown): value is LegalDocument {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(legalDocumentPaths, value)
}

function getLegalDocumentPath(document: LegalDocument): string {
  const fileName = legalDocumentPaths[document]
  return is.dev ? join(process.cwd(), fileName.development) : join(process.resourcesPath, 'legal', fileName.packaged)
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: getDataResourceProtocol(),
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true
    }
  }
])

if (!gotSingleInstanceLock) {
  app.quit()
}

if (gotSingleInstanceLock) registerGllmDeepLinkProtocol()

app.on('open-url', (event, url) => {
  event.preventDefault()
  if (gotSingleInstanceLock) receiveDeepLink(url, 'macOS open-url event')
})

if (process.platform === 'win32' && !process.windowsStore) {
  app.setAppUserModelId(APP_USER_MODEL_ID)
}

function readOwnMtime(): number | undefined {
  try {
    return statSync(__filename).mtime.getTime()
  } catch {
    return undefined
  }
}

function getAppBuildCode(): string {
  return resolveBuildCode({
    envCode: process.env.GLLM_BUILD_CODE,
    // Injected by electron.vite.config.ts. Absent here means the bundle was not
    // built through that path, and a packaged app then shows no code at all.
    injectedCode: typeof __BUILD_CODE__ === 'string' ? __BUILD_CODE__ : undefined,
    isPackaged: app.isPackaged,
    scriptMtimeMs: readOwnMtime()
  })
}

function getMainLogDirectory(): string {
  return join(app.getPath('appData'), 'G-LLM', 'logs')
}

function getAgentRunLedger(): AgentRunLedger {
  agentRunLedger ??= new AgentRunLedger(getMainLogDirectory())
  return agentRunLedger
}

/**
 * Find workspace tasks interrupted by a restart that are safe to auto-resume.
 * A task qualifies only when its credential-free snapshot still rebuilds (the
 * provider/assistant still exist) and it was running unattended (approvalMode
 * full). Interactive modes stay manual so no approval prompt is ever orphaned.
 */
function findAutoResumableConversations(): string[] {
  const interrupted = getAgentRunLedger().list(100).filter((run) => run.status === 'interrupted')
  const dataRoot = getDataLocationInfo().activePath
  const providers = getProviders()
  const assistants = getAssistants()
  const skills = getSkills()
  const tools = getTools()
  const settings = getSettings()
  const ids = new Set<string>()
  for (const run of interrupted) {
    if (run.kind !== 'workspace' || activeResponses.activeConversationIds.includes(run.conversationId)) continue
    const snapshot = loadResumeSnapshot(dataRoot, run.conversationId)
    if (!snapshot) continue
    // A snapshot whose workspace needs interactive approval is not unattended-safe.
    if (snapshot.workspace.approvalMode !== 'full' && resolveAgentPermissionMode(run.conversationId, snapshot.workspace) !== 'full') continue
    const rebuilt = rebuildRequestFromSnapshot(snapshot, { providers, assistants, skills, tools, settings })
    if (!rebuilt) continue
    ids.add(run.conversationId)
  }
  return [...ids]
}

function removeWorkspaceCheckpoint(conversationId: string, taskId?: string): void {
  try { new WorkspaceCheckpointStore(getDataLocationInfo().activePath, conversationId).remove(taskId) }
  catch (error) { writeMainLog('Could not remove a workspace checkpoint', error) }
}

function notifyRunOutcome(kind: RunNotificationStatus, language: import('../shared/types.ts').AppSettings['language'], detail?: string, changedFiles = 0): void {
  if (!Notification.isSupported()) return
  try {
    const base = 'main.workspace.notify.'
    const text = {
      title: mainT(base + 'title', language),
      succeeded: mainT(base + 'succeeded', language),
      failed: mainT(base + 'failed', language),
      waiting: mainT(base + 'waiting', language)
    }
    const notification = buildRunNotification(kind, text, detail, changedFiles)
    new Notification({ title: notification.title, body: notification.body, silent: false }).show()
  } catch (error) {
    writeMainLog('Could not show task notification', error)
  }
}

function writeMainLog(message: string, error?: unknown): void {
  try {
    const logDirectory = getMainLogDirectory()
    mkdirSync(logDirectory, { recursive: true })
    const detail =
      error instanceof Error
        ? `${error.stack ?? error.message}`
        : error === undefined
          ? ''
          : String(error)

    const safeMessage = redactMainLogText(message)
    const safeDetail = detail ? redactMainLogText(detail) : ''
    appendFileSync(join(logDirectory, 'main.log'), `[${new Date().toISOString()}] ${safeMessage}${safeDetail ? `\n${safeDetail}` : ''}\n`)
  } catch {
    // Logging must never crash the app.
  }
}

function exportDiagnosticReport(outputPath: string): void {
  const logPath = join(getMainLogDirectory(), 'main.log')
  let mainLogTail: string[] = []
  try {
    mainLogTail = readFileSync(logPath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-500)
      .map((line) => redactMainLogText(line))
  } catch {
    // The structured run ledger remains useful when main.log does not exist yet.
  }
  writeFileSync(outputPath, JSON.stringify({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    app: {
      version: app.getVersion(),
      buildCode: getAppBuildCode(),
      platform: process.platform,
      arch: process.arch
    },
    agentRuns: getAgentRunLedger().snapshot(),
    mainLogTail
  }, null, 2), 'utf8')
}

function buildTruncationWarning(request: ChatRequest, finishReason: string): string {
  const reason = finishReason ? ` (finish_reason=${finishReason})` : ''
  const tokenAdvice = request.settings.enableMaxTokens
    ? mainT('main.chat.maxTokensAdvice', request.settings.language, { tokens: request.settings.maxTokens.toLocaleString() })
    : mainT('main.chat.noMaxTokensAdvice', request.settings.language)
  return mainT('main.chat.truncated', request.settings.language, { reason, advice: tokenAdvice })
}

function canOpenExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol)
  } catch {
    return false
  }
}

function loadRenderer(window: BrowserWindow, hash?: string): void {
  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    const url = hash ? `${process.env.ELECTRON_RENDERER_URL}#${hash}` : process.env.ELECTRON_RENDERER_URL
    void window.loadURL(url)
  } else {
    if (hash) {
      void window.loadFile(join(__dirname, '../renderer/index.html'), { hash })
    } else {
      void window.loadFile(join(__dirname, '../renderer/index.html'))
    }
  }
}

function registerExternalLinkHandler(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (canOpenExternalUrl(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })
}

function registerDataResourceProtocol(): void {
  protocol.handle(getDataResourceProtocol(), (request) => {
    const filePath = getDataResourceFilePathFromUrl(request.url)
    if (!filePath) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(filePath).toString())
  })
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function showExistingInstance(): void {
  writeMainLog('Second instance requested; showing existing main window.')
  createWindow()
}

function showMainWindowForDeepLink(link: GllmDeepLink, origin: string): void {
  const source = link.source ? `, source=${link.source}` : ''
  const requestedTheme = link.theme ? `, theme=${link.theme}` : ''
  writeMainLog(`Accepted G-LLM deep link from ${origin}: action=${link.action}${source}${requestedTheme}.`)

  let deepLinkSettings: AppSettings | undefined
  if (link.theme === 'gold' && !link.handoffCode) {
    deepLinkSettings = setSettings({ ...getSettings(), theme: 'gold' })
  }

  const window = createWindow()
  if (deepLinkSettings) broadcastSettingsChange(deepLinkSettings)
  if (process.platform === 'darwin') app.focus({ steal: true })
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
  if (link.handoffCode) void importGllmHandoff(link.handoffCode)
}

function receiveDeepLink(url: string, origin: string): void {
  const link = parseGllmDeepLink(url)
  if (!link) {
    // Never include the raw rejected URL in logs; it may contain credentials
    // even though the public contract explicitly forbids them.
    writeMainLog(`Rejected invalid G-LLM deep link from ${origin}.`)
    return
  }

  if (!isMainProcessReady) {
    pendingDeepLink = link
    return
  }

  showMainWindowForDeepLink(link, origin)
}

function registerGllmDeepLinkProtocol(): void {
  if (process.windowsStore) {
    writeMainLog('Store package registers the G-LLM protocol through its manifest.')
    return
  }
  let registered = false

  if (process.defaultApp) {
    const appEntry = process.argv[1]
    if (!appEntry) {
      writeMainLog('Skipped development G-LLM protocol registration: Electron app entry was not available.')
      return
    }
    registered = app.setAsDefaultProtocolClient(GLLM_DEEP_LINK_SCHEME, process.execPath, [resolve(appEntry)])
  } else {
    registered = app.setAsDefaultProtocolClient(GLLM_DEEP_LINK_SCHEME)
  }

  writeMainLog(`G-LLM protocol registration ${registered ? 'succeeded' : 'failed'}.`)
}

function setupLinuxAppImageDeepLinkProtocol(): void {
  if (process.platform !== 'linux' || !process.env.APPIMAGE) return

  try {
    const applicationsDirectory = join(app.getPath('home'), '.local', 'share', 'applications')
    const desktopFile = join(applicationsDirectory, 'g-llm-client-url-handler.desktop')
    const appImagePath = resolve(process.env.APPIMAGE)
    const escapedAppImagePath = appImagePath
      .replaceAll('\\', '\\\\')
      .replaceAll('"', '\\"')
      .replaceAll('$', '\\$')
      .replaceAll('`', '\\`')

    mkdirSync(applicationsDirectory, { recursive: true })
    writeFileSync(
      desktopFile,
      `[Desktop Entry]\nName=知言 · G-LLM Client\nExec="${escapedAppImagePath}" %U\nTerminal=false\nType=Application\nMimeType=x-scheme-handler/${GLLM_DEEP_LINK_SCHEME};\nNoDisplay=true\n`,
      { encoding: 'utf8', mode: 0o644 }
    )
    execFile('update-desktop-database', [applicationsDirectory], (error) => {
      if (error) writeMainLog('Failed to refresh Linux desktop protocol database.', error)
    })
  } catch (error) {
    writeMainLog('Failed to install Linux AppImage protocol handler.', error)
  }
}

async function importGllmHandoff(code: string): Promise<void> {
  await gllmConnection.receive(code)
}

function getWindowBackgroundColor(settings: Pick<AppSettings, 'theme'>): string {
  if (settings.theme === 'dark') return '#0f172a'
  if (settings.theme === 'gold') return '#1c1008'
  if (settings.theme === 'auto' && nativeTheme.shouldUseDarkColors) return '#0f172a'
  return '#f4f7f6'
}

function getTitleBarOverlay(settings: Pick<AppSettings, 'theme'>): { color: string; symbolColor: string; height: number } {
  const effectiveTheme = settings.theme === 'auto'
    ? nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
    : settings.theme

  if (effectiveTheme === 'gold') {
    return { color: '#1c1008', symbolColor: '#f7d774', height: 44 }
  }
  if (effectiveTheme === 'dark') {
    return { color: '#0b1220', symbolColor: '#f8fafc', height: 44 }
  }
  return { color: '#f8fafc', symbolColor: '#0f172a', height: 44 }
}

function applyNativeWindowColors(settings: Pick<AppSettings, 'theme'>): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.setBackgroundColor(getWindowBackgroundColor(settings))
  if (process.platform === 'win32') mainWindow.setTitleBarOverlay(getTitleBarOverlay(settings))
}

function syncNativeTheme(settings: Pick<AppSettings, 'theme'>): void {
  nativeTheme.themeSource = settings.theme === 'auto'
    ? 'system'
    : settings.theme === 'light'
      ? 'light'
      : 'dark'

  applyNativeWindowColors(settings)
}

function persistMainWindowBounds(immediate = false): void {
  if (!windowBoundsStore) return
  const bounds = mainWindow && !mainWindow.isDestroyed()
    ? (mainWindow.isMaximized() ? mainWindow.getNormalBounds() : mainWindow.getBounds())
    : lastMainWindowBounds
  if (!bounds) return
  const display = screen.getDisplayMatching(bounds)
  const maximized = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized())
  const write = () => {
    windowBoundsSaveTimer = null
    windowBoundsStore?.save(bounds, display, maximized)
  }
  if (immediate) {
    if (windowBoundsSaveTimer) clearTimeout(windowBoundsSaveTimer)
    write()
    return
  }
  if (windowBoundsSaveTimer) clearTimeout(windowBoundsSaveTimer)
  windowBoundsSaveTimer = setTimeout(write, 300)
}

function createWindow(): BrowserWindow {
  quickWindowShowPending = false
  quickWindow?.hide()
  mainHiddenMode = 'none'
  statusIconTarget = 'main'

  if (mainWindow && !mainWindow.isDestroyed()) {
    if (process.platform === 'darwin') app.focus({ steal: true })
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    hideFloatingLogo()
    return mainWindow
  }

  const settings = getSettings()
  syncNativeTheme(settings)
  const restoredBounds = resolveWindowBounds(
    windowBoundsStore?.load() ?? null,
    screen.getAllDisplays(),
    screen.getPrimaryDisplay().id,
    { minWidth: 1100, minHeight: 680, defaultWidth: 1280, defaultHeight: 820 }
  )

  mainWindow = new BrowserWindow({
    x: restoredBounds.x,
    y: restoredBounds.y,
    width: restoredBounds.width,
    height: restoredBounds.height,
    minWidth: 1100,
    minHeight: 680,
    title: mainT('about.productName', settings.language),
    backgroundColor: getWindowBackgroundColor(settings),
    autoHideMenuBar: true,
    skipTaskbar: false,
    icon: getAppIconPath(),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : process.platform === 'win32' ? 'hidden' : 'default',
    titleBarOverlay: process.platform === 'win32' ? getTitleBarOverlay(settings) : undefined,
    trafficLightPosition: process.platform === 'darwin' ? { x: 18, y: 10 } : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true
    }
  })

  mainWindow.setMenu(null)
  mainWindow.setMenuBarVisibility(false)
  mainWindow.setSkipTaskbar(false)
  mainWindow.on('move', () => {
    if (mainWindow && !mainWindow.isMinimized()) {
      const bounds = mainWindow.getBounds()
      lastMainWindowBounds = bounds
      persistMainWindowBounds()
      if (process.platform === 'win32') {
        const display = screen.getDisplayMatching(bounds)
        const current: TitleBarDisplayState = { displayId: display.id, scaleFactor: display.scaleFactor }
        if (shouldRefreshTitleBarOverlay(lastTitleBarDisplay, current)) {
          applyNativeWindowColors(getSettings())
        }
        lastTitleBarDisplay = current
      }
    }
  })
  mainWindow.on('resize', () => {
    if (mainWindow && !mainWindow.isMinimized()) {
      lastMainWindowBounds = mainWindow.getBounds()
      persistMainWindowBounds()
    }
  })
  mainWindow.on('minimize', () => {
    if (process.platform !== 'win32' || isQuitting) return

    if (mainWindow) lastMainWindowBounds = mainWindow.getNormalBounds()
    persistMainWindowBounds(true)
    const mascotVisible = getSettings().floatingMascotVisible
    mainHiddenMode = mascotVisible ? 'floating' : 'tray'
    statusIconTarget = 'main'
    mainWindow?.hide()
    quickWindow?.hide()
    if (mascotVisible) showFloatingLogo()
    else hideFloatingLogo()
  })
  mainWindow.on('close', (event) => {
    if (process.platform !== 'win32' || isQuitting) return

    event.preventDefault()
    if (mainWindow) lastMainWindowBounds = mainWindow.getNormalBounds()
    persistMainWindowBounds(true)
    const mascotVisible = getSettings().floatingMascotVisible
    mainHiddenMode = mascotVisible ? 'floating' : 'tray'
    statusIconTarget = 'quick'
    quickComposerTarget = mainComposerTarget
    mainWindow?.hide()
    quickWindow?.hide()
    if (mascotVisible) showFloatingLogo()
    else hideFloatingLogo()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
    mainComposerTarget = null
    showFloatingLogo()
  })

  registerExternalLinkHandler(mainWindow)
  loadRenderer(mainWindow)
  lastMainWindowBounds = mainWindow.getBounds()
  if (process.platform === 'win32') {
    const display = screen.getDisplayMatching(lastMainWindowBounds)
    lastTitleBarDisplay = { displayId: display.id, scaleFactor: display.scaleFactor }
  }
  if (process.platform === 'darwin') app.focus({ steal: true })
  return mainWindow
}

function showMainWindowForConversation(requestValue?: unknown, composerTargetValue?: unknown): void {
  const window = createWindow()
  const request = normalizeMainConversationOpenRequest(requestValue)
  const composerTarget = normalizeComposerSessionTarget(composerTargetValue)
  if (!request && !composerTarget) return

  const notify = () => {
    if (window.isDestroyed()) return
    if (request) window.webContents.send('conversation:open-in-main', request)
    if (composerTarget) window.webContents.send('composer:open-in-main', composerTarget)
  }
  if (window.webContents.isLoadingMainFrame()) window.webContents.once('did-finish-load', notify)
  else notify()
}

function getFloatingLogoBounds(): Rectangle {
  if (floatingLogoBounds) {
    floatingLogoBounds = normalizeFloatingLogoBounds(floatingLogoBounds)
    return floatingLogoBounds
  }

  const display =
    lastMainWindowBounds
      ? screen.getDisplayMatching(lastMainWindowBounds)
      : mainWindow && !mainWindow.isDestroyed()
        ? screen.getDisplayMatching(mainWindow.getBounds())
      : screen.getPrimaryDisplay()
  const workArea = display.workArea
  const size = getAdaptiveFloatingLogoSize(display)

  return {
    x: workArea.x + workArea.width - size - 20,
    y: workArea.y + workArea.height - size - 20,
    width: size,
    height: size
  }
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(Math.max(value, min), max)
}

function getFloatingLogoDisplay(bounds: Rectangle): Electron.Display {
  return screen.getDisplayNearestPoint({
    x: Math.round(bounds.x + bounds.width / 2),
    y: Math.round(bounds.y + bounds.height / 2)
  })
}

function getAdaptiveFloatingLogoSize(display: Electron.Display): number {
  const physicalWidth = display.workArea.width * display.scaleFactor
  const physicalHeight = display.workArea.height * display.scaleFactor
  const resolutionScale = Math.sqrt((physicalWidth * physicalHeight) / (1920 * 1080))
  return Math.round(clamp(
    FLOATING_LOGO_BASE_SIZE * resolutionScale,
    FLOATING_LOGO_MIN_SIZE,
    FLOATING_LOGO_MAX_SIZE
  ))
}

function normalizeFloatingLogoBounds(bounds: Rectangle): Rectangle {
  const display = getFloatingLogoDisplay(bounds)
  const workArea = display.workArea
  const width = getAdaptiveFloatingLogoSize(display)
  const height = width

  return {
    x: clamp(bounds.x, workArea.x + FLOATING_LOGO_EDGE_GAP, workArea.x + workArea.width - width - FLOATING_LOGO_EDGE_GAP),
    y: clamp(bounds.y, workArea.y + FLOATING_LOGO_EDGE_GAP, workArea.y + workArea.height - height - FLOATING_LOGO_EDGE_GAP),
    width,
    height
  }
}

function getFloatingMascotHintBounds(logoBounds: Rectangle): { bounds: Rectangle; placement: 'left' | 'right' } {
  const display = getFloatingLogoDisplay(logoBounds)
  const workArea = display.workArea
  const hasRoomOnLeft = logoBounds.x - FLOATING_HINT_GAP - FLOATING_HINT_WIDTH >= workArea.x + FLOATING_LOGO_EDGE_GAP
  const placement = hasRoomOnLeft ? 'left' : 'right'
  const preferredX = placement === 'left'
    ? logoBounds.x - FLOATING_HINT_GAP - FLOATING_HINT_WIDTH
    : logoBounds.x + logoBounds.width + FLOATING_HINT_GAP
  const x = clamp(
    preferredX,
    workArea.x + FLOATING_LOGO_EDGE_GAP,
    workArea.x + workArea.width - FLOATING_HINT_WIDTH - FLOATING_LOGO_EDGE_GAP
  )
  const y = clamp(
    Math.round(logoBounds.y + (logoBounds.height - FLOATING_HINT_HEIGHT) / 2),
    workArea.y + FLOATING_LOGO_EDGE_GAP,
    workArea.y + workArea.height - FLOATING_HINT_HEIGHT - FLOATING_LOGO_EDGE_GAP
  )

  return {
    bounds: { x, y, width: FLOATING_HINT_WIDTH, height: FLOATING_HINT_HEIGHT },
    placement
  }
}

function sendFloatingMascotHint(): void {
  if (!currentFloatingMascotHint || !floatingMascotHintWindow || floatingMascotHintWindow.isDestroyed()) return
  floatingMascotHintWindow.webContents.send('floating-mascot:hint', currentFloatingMascotHint)
}

function positionFloatingMascotHint(): void {
  if (!floatingMascotHintWindow || floatingMascotHintWindow.isDestroyed()) return
  const logoBounds = floatingLogoBounds ?? floatingLogoWindow?.getBounds()
  if (!logoBounds) return
  const { bounds, placement } = getFloatingMascotHintBounds(logoBounds)
  floatingMascotHintWindow.setBounds(bounds, false)
  if (currentFloatingMascotHint && currentFloatingMascotHint.placement !== placement) {
    currentFloatingMascotHint = { ...currentFloatingMascotHint, placement }
    sendFloatingMascotHint()
  }
}

function snapFloatingLogoBounds(bounds: Rectangle): Rectangle {
  const normalized = normalizeFloatingLogoBounds(bounds)
  const display = getFloatingLogoDisplay(normalized)
  const workArea = display.workArea
  const distances = [
    { edge: 'left', value: Math.abs(normalized.x - workArea.x) },
    { edge: 'right', value: Math.abs(workArea.x + workArea.width - (normalized.x + normalized.width)) },
    { edge: 'top', value: Math.abs(normalized.y - workArea.y) },
    { edge: 'bottom', value: Math.abs(workArea.y + workArea.height - (normalized.y + normalized.height)) }
  ].sort((a, b) => a.value - b.value)
  const snapped = { ...normalized }

  switch (distances[0]?.edge) {
    case 'left':
      snapped.x = workArea.x + FLOATING_LOGO_EDGE_GAP
      break
    case 'right':
      snapped.x = workArea.x + workArea.width - snapped.width - FLOATING_LOGO_EDGE_GAP
      break
    case 'top':
      snapped.y = workArea.y + FLOATING_LOGO_EDGE_GAP
      break
    case 'bottom':
      snapped.y = workArea.y + workArea.height - snapped.height - FLOATING_LOGO_EDGE_GAP
      break
  }

  return snapped
}

function setFloatingLogoBounds(bounds: Rectangle): void {
  floatingLogoBounds = normalizeFloatingLogoBounds(bounds)
  if (floatingLogoWindow && !floatingLogoWindow.isDestroyed()) {
    floatingLogoWindow.setBounds(floatingLogoBounds, false)
  }
  if (floatingMascotHintWindow?.isVisible()) positionFloatingMascotHint()
}

function beginFloatingLogoDrag(): void {
  if (!floatingLogoWindow || floatingLogoWindow.isDestroyed()) return

  hideFloatingMascotHint()
  const cursor = screen.getCursorScreenPoint()
  const bounds = floatingLogoWindow.getBounds()
  floatingLogoDragOffset = {
    x: cursor.x - bounds.x,
    y: cursor.y - bounds.y
  }
}

function moveFloatingLogoDrag(): void {
  if (!floatingLogoDragOffset || !floatingLogoWindow || floatingLogoWindow.isDestroyed()) return

  const cursor = screen.getCursorScreenPoint()
  setFloatingLogoBounds({
    x: cursor.x - floatingLogoDragOffset.x,
    y: cursor.y - floatingLogoDragOffset.y,
    width: floatingLogoWindow.getBounds().width,
    height: floatingLogoWindow.getBounds().height
  })
}

function endFloatingLogoDrag(): void {
  if (!floatingLogoWindow || floatingLogoWindow.isDestroyed()) {
    floatingLogoDragOffset = null
    return
  }

  const currentBounds = floatingLogoBounds ?? floatingLogoWindow.getBounds()
  floatingLogoDragOffset = null
  setFloatingLogoBounds(snapFloatingLogoBounds(currentBounds))
}

function createFloatingLogoWindow(): BrowserWindow {
  if (floatingLogoWindow && !floatingLogoWindow.isDestroyed()) {
    floatingLogoWindow.setBounds(getFloatingLogoBounds(), false)
    return floatingLogoWindow
  }

  floatingLogoWindow = new BrowserWindow({
    ...getFloatingLogoBounds(),
    show: false,
    frame: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    paintWhenInitiallyHidden: true,
    transparent: true,
    type: process.platform === 'darwin' ? 'panel' : undefined,
    acceptFirstMouse: process.platform === 'darwin',
    hiddenInMissionControl: process.platform === 'darwin',
    title: mainT('about.productName', getSettings().language),
    backgroundColor: '#00000000',
    icon: getAppIconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true
    }
  })

  floatingLogoWindow.setMenu(null)
  floatingLogoWindow.setMenuBarVisibility(false)
  floatingLogoWindow.setAlwaysOnTop(true, 'floating')
  floatingLogoWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      floatingLogoWindow?.hide()
    }
  })
  floatingLogoWindow.on('closed', () => {
    floatingLogoWindow = null
  })

  registerExternalLinkHandler(floatingLogoWindow)
  loadRenderer(floatingLogoWindow, 'floating-logo')
  return floatingLogoWindow
}

function createFloatingMascotHintWindow(): BrowserWindow {
  if (floatingMascotHintWindow && !floatingMascotHintWindow.isDestroyed()) return floatingMascotHintWindow

  const { bounds } = getFloatingMascotHintBounds(getFloatingLogoBounds())
  floatingMascotHintWindow = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    hasShadow: false,
    paintWhenInitiallyHidden: true,
    transparent: true,
    type: process.platform === 'darwin' ? 'panel' : undefined,
    acceptFirstMouse: process.platform === 'darwin',
    hiddenInMissionControl: process.platform === 'darwin',
    title: mainT('about.productName', getSettings().language),
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true
    }
  })

  floatingMascotHintWindow.setMenu(null)
  floatingMascotHintWindow.setMenuBarVisibility(false)
  floatingMascotHintWindow.setAlwaysOnTop(true, 'floating')
  floatingMascotHintWindow.setIgnoreMouseEvents(true, { forward: true })
  floatingMascotHintWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      floatingMascotHintWindow?.hide()
    }
  })
  floatingMascotHintWindow.on('closed', () => {
    floatingMascotHintWindow = null
  })

  registerExternalLinkHandler(floatingMascotHintWindow)
  loadRenderer(floatingMascotHintWindow, 'floating-hint')
  return floatingMascotHintWindow
}

function hideFloatingMascotHint(): void {
  if (floatingMascotHintHideTimer) {
    clearTimeout(floatingMascotHintHideTimer)
    floatingMascotHintHideTimer = null
  }
  currentFloatingMascotHint = null
  floatingMascotHintWindow?.hide()
}

function clearFloatingMascotHintSchedule(): void {
  if (!floatingMascotHintTimer) return
  clearTimeout(floatingMascotHintTimer)
  floatingMascotHintTimer = null
}

function showFloatingMascotHint(
  message: string,
  tone: FloatingMascotHintEvent['tone'] = 'idle',
  duration = 6500
): void {
  if (!getSettings().floatingMascotHints || !floatingLogoWindow?.isVisible()) return

  const hintWindow = createFloatingMascotHintWindow()
  const { bounds, placement } = getFloatingMascotHintBounds(floatingLogoBounds ?? floatingLogoWindow.getBounds())
  currentFloatingMascotHint = { message, placement, tone }
  hintWindow.setBounds(bounds, false)
  hintWindow.setAlwaysOnTop(true, 'floating')
  hintWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  hintWindow.showInactive()
  hintWindow.moveTop()
  if (hintWindow.webContents.isLoading()) {
    hintWindow.webContents.once('did-finish-load', sendFloatingMascotHint)
  } else {
    sendFloatingMascotHint()
  }

  if (floatingMascotHintHideTimer) clearTimeout(floatingMascotHintHideTimer)
  floatingMascotHintHideTimer = setTimeout(hideFloatingMascotHint, duration)
}

const floatingMascotIdleHintKeys = [
  'main.floating.idle1',
  'main.floating.idle2',
  'main.floating.idle3',
  'main.floating.idle4',
  'main.floating.idle5'
]

function scheduleFloatingMascotHint(initial = false): void {
  clearFloatingMascotHintSchedule()
  if (!getSettings().floatingMascotHints || !floatingLogoWindow?.isVisible()) return

  const delay = initial ? 9000 : 52000 + Math.round(Math.random() * 36000)
  floatingMascotHintTimer = setTimeout(() => {
    const key = floatingMascotIdleHintKeys[floatingMascotHintIndex % floatingMascotIdleHintKeys.length]
    const message = mainT(key, getSettings().language)
    floatingMascotHintIndex += 1
    showFloatingMascotHint(message)
    scheduleFloatingMascotHint(false)
  }, delay)
}

function revealFloatingLogoWindow(window: BrowserWindow): void {
  window.setBounds(getFloatingLogoBounds(), false)
  window.setAlwaysOnTop(true, 'floating')
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  window.showInactive()
  window.moveTop()
  scheduleFloatingMascotHint(true)
  if (pendingFloatingMascotHint) {
    const hint = pendingFloatingMascotHint
    pendingFloatingMascotHint = null
    setTimeout(() => showFloatingMascotHint(hint.message, hint.tone, 7600), 350)
  }
}

function shouldRevealFloatingLogo(): boolean {
  return Boolean(
    getSettings().floatingMascotVisible &&
    (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) &&
    !quickWindowShowPending &&
    (!quickWindow || quickWindow.isDestroyed() || !quickWindow.isVisible())
  )
}

function showFloatingLogo(): void {
  if (!supportsFloatingMascot || isQuitting || !shouldRevealFloatingLogo()) return

  const window = createFloatingLogoWindow()
  if (window.webContents.isLoading()) {
    window.webContents.once('did-finish-load', () => {
      if (!window.isDestroyed() && shouldRevealFloatingLogo()) {
        revealFloatingLogoWindow(window)
      }
    })
    return
  }

  revealFloatingLogoWindow(window)
}

function hideFloatingLogo(): void {
  clearFloatingMascotHintSchedule()
  hideFloatingMascotHint()
  if (floatingLogoWindow && !floatingLogoWindow.isDestroyed()) {
    floatingLogoWindow.hide()
  }
}

function hideFloatingLogoToTray(): void {
  if (mainHiddenMode === 'floating') mainHiddenMode = 'tray'
  const saved = setSettings({ ...getSettings(), floatingMascotVisible: false })
  hideFloatingLogo()
  broadcastSettingsChange(saved)
}

function showFloatingLogoFromTray(): void {
  if (!supportsFloatingMascot) return

  if (mainHiddenMode === 'tray' && (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible())) {
    mainHiddenMode = 'floating'
  }
  const saved = setSettings({ ...getSettings(), floatingMascotVisible: true })
  broadcastSettingsChange(saved)
  showFloatingLogo()
}

function getQuickWindowBounds(anchorBounds?: Rectangle): Rectangle {
  const width = 760
  const height = 680
  const display = anchorBounds
    ? screen.getDisplayNearestPoint({
        x: Math.round(anchorBounds.x + anchorBounds.width / 2),
        y: Math.round(anchorBounds.y + anchorBounds.height / 2)
      })
    : screen.getPrimaryDisplay()
  const workArea = display.workArea
  const preferredX = anchorBounds ? Math.round(anchorBounds.x + anchorBounds.width / 2 - width / 2) : Math.round(workArea.x + (workArea.width - width) / 2)
  const x = Math.min(Math.max(preferredX, workArea.x + 10), workArea.x + workArea.width - width - 10)
  const y = anchorBounds ? Math.min(anchorBounds.y + anchorBounds.height + 8, workArea.y + workArea.height - height - 10) : Math.round(workArea.y + 40)

  return {
    x,
    y: Math.max(y, workArea.y + 8),
    width,
    height
  }
}

function createQuickWindow(anchorBounds?: Rectangle): BrowserWindow {
  if (quickWindow && !quickWindow.isDestroyed()) {
    quickWindow.setBounds(getQuickWindowBounds(anchorBounds), false)
    return quickWindow
  }

  quickWindowReady = false
  const window = new BrowserWindow({
    ...getQuickWindowBounds(anchorBounds),
    show: false,
    frame: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: process.platform !== 'win32',
    transparent: true,
    title: mainT('quickChat.title', getSettings().language),
    backgroundColor: '#00000000',
    icon: getAppIconPath(),
    // The panel paints its own opaque rounded surface (quick-shell). On macOS
    // a vibrancy layer behind an already-opaque surface adds no visible blur,
    // but forces the whole window to re-composite on every frame animation,
    // which shows up as flicker under alwaysOnTop/floating. Keep transparency
    // for the rounded corners, drop the redundant system material.
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true
    }
  })
  quickWindow = window

  window.setMenu(null)
  window.setMenuBarVisibility(false)
  window.setAlwaysOnTop(true, 'floating')
  window.webContents.on('did-start-navigation', (_event, _navigationUrl, isInPlace, isMainFrame) => {
    if (!isMainFrame || isInPlace || quickWindow !== window || window.isDestroyed()) return
    quickWindowReady = false
  })
  window.webContents.on('did-finish-load', () => {
    if (quickWindow !== window || window.isDestroyed()) return
    quickWindowReady = true
    const target = quickComposerTarget ?? mainComposerTarget
    if (target) window.webContents.send('composer:open-in-quick', target)
    if (!quickWindowShowPending) return
    quickWindowShowPending = false
    window.show()
    window.focus()
  })
  window.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      hideQuickWindow()
    }
  })
  window.on('closed', () => {
    if (quickWindow !== window) return
    quickWindow = null
    quickWindowReady = false
    quickWindowShowPending = false
  })

  registerExternalLinkHandler(window)
  loadRenderer(window, `quick?theme=${encodeURIComponent(getSettings().theme)}`)
  return window
}

function showQuickWindow(anchorBounds?: Rectangle): void {
  if (mainWindow?.isVisible()) quickComposerTarget = mainComposerTarget
  statusIconTarget = 'quick'
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide()
  }
  hideFloatingLogo()

  // createQuickWindow already applies the bounds both on first creation and
  // when reusing an existing window. Calling setBounds again every time the
  // panel opens makes macOS redraw the transparent window and reads as a flash.
  const window = createQuickWindow(anchorBounds)
  quickWindowShowPending = true
  if (quickWindowReady) {
    quickWindowShowPending = false
    const target = quickComposerTarget ?? mainComposerTarget
    if (target) window.webContents.send('composer:open-in-quick', target)
    window.show()
    window.focus()
  }
}

function hideQuickWindow(): void {
  quickWindowShowPending = false
  quickWindow?.hide()
  showFloatingLogo()
}

function resolveFloatingMascotSkin(settings: Pick<AppSettings, 'theme' | 'floatingMascotSkin'>): FloatingMascotSkin {
  if (settings.floatingMascotSkin === 'blue' || settings.floatingMascotSkin === 'gold') {
    return settings.floatingMascotSkin
  }
  return settings.theme === 'gold' ? 'gold' : 'blue'
}

function broadcastFloatingMascotSkin(settings: AppSettings): void {
  if (floatingLogoWindow && !floatingLogoWindow.isDestroyed()) {
    floatingLogoWindow.webContents.send('floating-mascot:skin-changed', resolveFloatingMascotSkin(settings))
  }
}

function setFloatingMascotAppearance(appearance: FloatingMascotAppearance): void {
  const saved = setSettings({ ...getSettings(), floatingMascotSkin: appearance })
  broadcastSettingsChange(saved)
  broadcastFloatingMascotSkin(saved)
}

function setFloatingMascotHints(enabled: boolean): void {
  const saved = setSettings({ ...getSettings(), floatingMascotHints: enabled })
  broadcastSettingsChange(saved)
  if (enabled) {
    scheduleFloatingMascotHint(true)
  } else {
    clearFloatingMascotHintSchedule()
    hideFloatingMascotHint()
  }
}

function setAppLanguage(language: AppSettings['language']): void {
  const saved = setSettings({ ...getSettings(), language })
  broadcastSettingsChange(saved)
}

function buildAppStatusMenu(anchorBounds?: Rectangle): Menu {
  const settings = getSettings()
  const floatingLogoEnabled = settings.floatingMascotVisible
  const t = (key: string) => mainT(key, settings.language)

  return Menu.buildFromTemplate([
    { label: t('native.openQuickChat'), click: () => showQuickWindow(anchorBounds) },
    { label: t('native.openMainWindow'), click: () => createWindow() },
    {
      label: t('native.language'),
      submenu: [
        {
          label: t('language.system'),
          type: 'radio' as const,
          checked: settings.language === 'system',
          click: () => setAppLanguage('system')
        },
        {
          label: t('language.zhCN'),
          type: 'radio' as const,
          checked: settings.language === 'zh-CN',
          click: () => setAppLanguage('zh-CN')
        },
        {
          label: t('language.enUS'),
          type: 'radio' as const,
          checked: settings.language === 'en-US',
          click: () => setAppLanguage('en-US')
        }
      ]
    },
    ...(supportsFloatingMascot
      ? [
          {
            label: t(floatingLogoEnabled ? 'native.hideFloating' : 'native.showFloating'),
            click: () => {
              if (floatingLogoEnabled) {
                hideFloatingLogoToTray()
              } else {
                showFloatingLogoFromTray()
              }
            }
          },
          {
            label: t('native.mascotAppearance'),
            submenu: [
              {
                label: t('native.appearanceAuto'),
                type: 'radio' as const,
                checked: settings.floatingMascotSkin === 'auto',
                click: () => setFloatingMascotAppearance('auto')
              },
              {
                label: t('native.appearanceBlue'),
                type: 'radio' as const,
                checked: settings.floatingMascotSkin === 'blue',
                click: () => setFloatingMascotAppearance('blue')
              },
              {
                label: t('native.appearanceGold'),
                type: 'radio' as const,
                checked: settings.floatingMascotSkin === 'gold',
                click: () => setFloatingMascotAppearance('gold')
              }
            ]
          },
          {
            label: t('native.showMascotHints'),
            type: 'checkbox' as const,
            checked: settings.floatingMascotHints,
            click: (menuItem) => setFloatingMascotHints(menuItem.checked)
          }
        ]
      : []),
    { type: 'separator' },
    {
      label: t('native.quit'),
      click: () => quitApp()
    }
  ])
}

function showFloatingLogoContextMenu(): void {
  if (!floatingLogoWindow || floatingLogoWindow.isDestroyed()) return

  buildAppStatusMenu(floatingLogoWindow.getBounds()).popup({ window: floatingLogoWindow })
}

function toggleQuickWindow(anchorBounds?: Rectangle): void {
  if (quickWindow?.isVisible() || quickWindowShowPending) {
    hideQuickWindow()
    return
  }

  showQuickWindow(anchorBounds)
}

function handleStatusIconClick(anchorBounds?: Rectangle): void {
  const hasHiddenMainWindow = Boolean(mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible())
  if (shouldRestoreMainWindowFromStatusIcon(statusIconTarget, hasHiddenMainWindow)) {
    createWindow()
    return
  }
  toggleQuickWindow(anchorBounds)
}

function handleTrayClick(anchorBounds?: Rectangle): void {
  handleStatusIconClick(anchorBounds)
}

function windowsUsesDarkTaskbar(): boolean {
  if (process.platform !== 'win32') return false
  // Use Electron's native theme instead of shelling out to reg.exe: the tray
  // icon only needs a contrasting color, and spawning a system binary makes
  // startup depend on command-line policies.
  return nativeTheme.shouldUseDarkColors
}

function createTrayIcon(_settings: Pick<AppSettings, 'theme'>) {
  const useDarkBackground = windowsUsesDarkTaskbar()
  const sourceIcon = nativeImage.createFromPath(getTrayIconPath(useDarkBackground))
  if (process.platform !== 'darwin') return sourceIcon

  const icon = sourceIcon.resize({ height: 19, quality: 'best' })
  icon.setTemplateImage(true)
  return icon
}

function setupTray(): void {
  if (!['darwin', 'win32'].includes(process.platform) || tray) return

  tray = new Tray(createTrayIcon(getSettings()))
  tray.setToolTip(mainT('quickChat.title', getSettings().language))
  tray.on('click', (_, bounds) => handleTrayClick(bounds))
  tray.on('right-click', () => {
    tray?.popUpContextMenu(buildAppStatusMenu(tray.getBounds()))
  })
}

function quitApp(): void {
  isQuitting = true
  mainHiddenMode = 'none'
  app.quit()
}

function broadcastActiveAssistantChange(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send('assistant:active-changed', activeAssistantId)
    }
  }
}

function broadcastSettingsChange(settings: AppSettings): void {
  syncNativeTheme(settings)
  syncBrowserOverlayLanguage(settings.language)
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('settings:changed', settings)
  }
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle(mainT('about.productName', settings.language))
  if (quickWindow && !quickWindow.isDestroyed()) quickWindow.setTitle(mainT('quickChat.title', settings.language))
  if (tray) {
    tray.setToolTip(mainT('quickChat.title', settings.language))
    if (process.platform === 'win32') tray.setImage(createTrayIcon(settings))
  }
}

function broadcastProvidersChange(providers: ApiProvider[]): void {
  for (const window of [mainWindow, quickWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send('providers:changed', providers)
  }
}

function broadcastDeepLinkHandoffStatus(status: import('../shared/types').DeepLinkHandoffStatusEvent): void {
  for (const window of [mainWindow, quickWindow]) {
    if (!window || window.isDestroyed()) continue
    const notify = () => {
      if (!window.isDestroyed()) window.webContents.send('deep-link:handoff-status', status)
    }
    if (window.webContents.isLoadingMainFrame()) window.webContents.once('did-finish-load', notify)
    else notify()
  }
}

function broadcastAppUpdateStatus(status: AppUpdateInfo): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('app:update-status', status)
  }
}

function broadcastConversationChange(
  conversationId: string,
  action: ConversationChangeEvent['action'],
  conversation?: Conversation
): void {
  const change: ConversationChangeEvent = action === 'deleted'
    ? { action, conversationId, conversations: getConversations() }
    : { action, conversationId, conversation }

  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isCrashed()) {
      window.webContents.send('conversation:changed', change)
    }
  }
}

function getAppStateSnapshot() {
  const activeProjectId = getActiveProjectId()

  return {
    appVersion: app.getVersion(),
    appBuildCode: getAppBuildCode(),
    dataLocation: getDataLocationInfo(),
    activeProjectId,
    activeSession: getActiveSession(),
    projects: getProjects(),
    settings: getSettings(),
    providers: getProviders(),
    assistants: getAssistants(activeProjectId),
    conversations: getConversations(activeProjectId),
    workspaceRuns: [...activeWorkspaceRuns.values()],
    notes: getNotes(activeProjectId),
    memories: getMemories(activeProjectId),
    preferenceSignals: getPreferenceSignals(),
    localEngine: localEngineSnapshot(),
    tools: getTools(activeProjectId),
    skills: getSkills(activeProjectId)
  }
}

async function captureScreenshotForWindow(owner: BrowserWindow | null): Promise<PreparedAttachment | null> {
  const shouldHideOwner = (process.platform === 'win32' || process.platform === 'darwin')
    && owner
    && !owner.isDestroyed()
    && owner.isVisible()

  if (shouldHideOwner) {
    owner.hide()
    await sleep(SCREENSHOT_WINDOW_HIDE_DELAY_MS)
  }

  try {
    const { captureScreenshot } = await import('./screenshot')
    return await captureScreenshot()
  } finally {
    if (shouldHideOwner && owner && !owner.isDestroyed()) {
      if (owner.isMinimized()) owner.restore()
      owner.show()
      owner.focus()
    }
  }
}

function copyImageDataUrlToClipboard(dataUrl: string): void {
  const image = nativeImage.createFromDataURL(dataUrl)
  if (image.isEmpty()) throw new Error('Invalid image data')

  clipboard.writeImage(image)
}

function copySvgToClipboard(svg: string): void {
  const trimmed = typeof svg === 'string' ? svg.trim() : ''
  if (!trimmed.startsWith('<svg') || trimmed.length > 20 * 1024 * 1024) {
    throw new Error('Invalid SVG data')
  }

  // Use the native SVG image clipboard format so compatible apps paste a vector,
  // rather than receiving the SVG source as plain text or an HTML fragment.
  clipboard.writeBuffer(getSvgClipboardFormat(process.platform), Buffer.from(trimmed, 'utf8'))
}

const imageSaveExtensions = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif'])
const imageSaveExtensionByMimeType: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
}
const maximumImageSaveBytes = 64 * 1024 * 1024

function normalizeImageSaveExtension(value: string): string | null {
  const normalized = value.toLowerCase().replace(/^\./, '')
  if (!imageSaveExtensions.has(normalized)) return null
  return normalized === 'jpeg' ? 'jpg' : normalized
}

function getImageSavePayload(request: ImageSaveRequest): { buffer: Buffer; extension: string } {
  if (!request || typeof request.source !== 'string' || !request.source) {
    throw new Error('Invalid image source')
  }

  const dataUrlMatch = request.source.match(/^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i)
  if (dataUrlMatch) {
    if (request.source.length > maximumImageSaveBytes * 1.5) throw new Error('Image is too large to save')
    const extension = imageSaveExtensionByMimeType[dataUrlMatch[1].toLowerCase()]
    const buffer = Buffer.from(dataUrlMatch[2].replace(/\s+/g, ''), 'base64')
    if (!extension || buffer.byteLength === 0 || buffer.byteLength > maximumImageSaveBytes) {
      throw new Error('Invalid image data')
    }
    return { buffer, extension }
  }

  let filePath: string | null = null
  try {
    filePath = getDataResourceFilePathFromUrl(request.source)
  } catch {
    filePath = null
  }
  const extension = filePath ? normalizeImageSaveExtension(extname(filePath)) : null
  if (!filePath || !extension) throw new Error('Unsupported image source')

  const fileInfo = statSync(filePath)
  if (!fileInfo.isFile() || fileInfo.size <= 0 || fileInfo.size > maximumImageSaveBytes) {
    throw new Error('Invalid image file')
  }
  return { buffer: readFileSync(filePath), extension }
}

async function saveImageAsForWindow(owner: BrowserWindow | null, request: ImageSaveRequest): Promise<string | null> {
  const image = getImageSavePayload(request)
  const language = getSettings().language
  const options: Electron.SaveDialogOptions = {
    title: mainT('native.saveImage', language),
    buttonLabel: mainT('native.saveImageButton', language),
    defaultPath: getSuggestedImageSaveName(request.suggestedName, image.extension),
    filters: [{ name: mainT('native.images', language), extensions: [image.extension] }]
  }
  const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return null
  writeFileSync(result.filePath, image.buffer)
  return result.filePath
}

if (gotSingleInstanceLock) {
  app.on('second-instance', (_event, argv) => {
    const result = inspectGllmDeepLinkArguments(argv)
    redactGllmDeepLinkArguments(argv)
    if (result.kind === 'valid') {
      if (isMainProcessReady) showMainWindowForDeepLink(result.link, 'second-instance arguments')
      else pendingDeepLink = result.link
      return
    }
    if (result.kind === 'invalid') {
      writeMainLog('Rejected invalid G-LLM deep link from second-instance arguments.')
      return
    }

    if (isMainProcessReady) showExistingInstance()
  })
}

nativeTheme.on('updated', () => {
  const settings = getSettings()
  if (settings.theme === 'auto') applyNativeWindowColors(settings)
  if (process.platform === 'win32' && tray) tray.setImage(createTrayIcon(settings))
})

process.on('uncaughtException', (error) => {
  writeMainLog('Uncaught exception', error)
})

process.on('unhandledRejection', (reason) => {
  writeMainLog('Unhandled rejection', reason)
})

app.whenReady().then(() => {
  // Let web research render JavaScript-built pages when a plain fetch is only a shell.
  setPageTextRenderer(createWebPageTextRenderer())
  // Remember approved git operations per conversation, across restarts.
  configureGitWriteGrantStorage(() => getDataLocationInfo().activePath)
  configureBrowserRuntime(getSettings().browserConnection)
  configureApprovalGrantStorage(() => getDataLocationInfo().activePath)
  migrateAutonomyOnStartup()
  windowBoundsStore = new WindowBoundsStore(join(getDataLocationInfo().activePath, 'window-bounds.json'))
  app.on('before-quit', () => persistMainWindowBounds(true))
  initLocalEngineRuntime(getDataLocationInfo().activePath, emitLocalEngineProgress)
  // Derive preference signals from existing local conversations on startup so
  // the user's history becomes an immediately usable personal profile.
  try {
    syncPreferenceSignalsFromConversations()
  } catch {
    // A corrupt signal store must not block app start.
  }
  // Expire questions that were left unanswered beyond their TTL before the UI
  // asks for the pending list.
  try {
    const store = workspaceInteractionStore()
    store.settleExpired(store.list())
  } catch {
    // A corrupt queue must not block app start.
  }
  setApplicationSettingsListener((saved, previous) => {
    broadcastSettingsChange(saved)
    broadcastFloatingMascotSkin(saved)
    if (saved.floatingMascotVisible !== previous.floatingMascotVisible) {
      if (saved.floatingMascotVisible) showFloatingLogoFromTray()
      else hideFloatingLogoToTray()
    }
    if (saved.floatingMascotHints !== previous.floatingMascotHints) setFloatingMascotHints(saved.floatingMascotHints)
    if (saved.browserConnection.mode !== previous.browserConnection.mode || saved.browserConnection.port !== previous.browserConnection.port) {
      configureBrowserRuntime(saved.browserConnection)
    }
  })
  if (!gotSingleInstanceLock) return

  if (!process.windowsStore) electronApp.setAppUserModelId(APP_USER_MODEL_ID)
  Menu.setApplicationMenu(null)
  registerDataResourceProtocol()
  setupLinuxAppImageDeepLinkProtocol()

  const interruptedRuns = getAgentRunLedger().recoverInterruptedRuns()
  if (interruptedRuns.length > 0) {
    writeMainLog(`Recovered ${interruptedRuns.length} interrupted agent run(s) from the previous app session.`)
  }

  // Unattended tasks: re-launch full-mode workspace tasks that were interrupted
  // by a restart. The renderer rebuilds the request from the saved conversation;
  // the snapshot above only gates which conversations are safe to resume.
  const autoResumeIds = findAutoResumableConversations()
  if (autoResumeIds.length > 0) {
    writeMainLog(`Auto-resuming ${autoResumeIds.length} interrupted workspace task(s): ${autoResumeIds.join(', ')}`)
    for (const window of [mainWindow, quickWindow]) {
      if (window && !window.isDestroyed() && !window.webContents.isCrashed()) window.webContents.send('workspace-agent:auto-resume', autoResumeIds)
    }
  }

  if (startupDeepLinkResult.kind === 'invalid') {
    writeMainLog('Rejected invalid G-LLM deep link from startup arguments.')
  }

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })
  setAgentBrowserStateListener((conversationId, open) => {
    for (const window of [mainWindow, quickWindow]) {
      if (window && !window.isDestroyed()) window.webContents.send('desktop:browser-changed', conversationId, open)
    }
  })
  onBrowserAgentControlChanged(state => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send('browser-agent:control-changed', state)
    }
  })
  setBrowserAgentHooks({
    onStop: conversationId => cancelActiveResponse(conversationId),
    onApprovalResponse: (conversationId, approved) => {
      const id = browserApprovalIds.get(conversationId)
      if (!id) return
      const pending = pendingWorkspaceApprovals.get(id)
      if (!pending) return
      browserApprovalIds.delete(conversationId)
      pending.resolve({ approved, remember: false })
    }
  })
  ipcMain.handle('browser-agent:control-state', (_event, conversationId?: string) =>
    conversationId ? getBrowserAgentControl(conversationId) : latestBrowserAgentControl() ?? null)
  ipcMain.handle('browser-agent:control', (_event, payload: { conversationId?: string; command: import('../shared/browserAgentEvents').BrowserAgentCommand }) => {
    if (!payload || !['pause', 'resume', 'takeover', 'return_control', 'stop', 'approve', 'deny'].includes(payload.command)) throw new Error('Invalid browser control command')
    const conversationId = payload.conversationId ?? latestBrowserAgentControl()?.conversationId
    if (!conversationId) throw new Error('No active browser task')
    return commandBrowserAgent(conversationId, payload.command)
  })
  ipcMain.handle('browser-connection:status', () => browserConnectionStatus())
  ipcMain.handle('browser-connection:open-chrome-debugging', () => { openChromeRemoteDebugging(); return true })
  ipcMain.handle('browser-connection:launch-user-browser', (_event, port?: number) => launchUserBrowser(port))

  app.on('render-process-gone', (_, webContents, details) => {
    writeMainLog(`Render process gone: reason=${details.reason}, exitCode=${details.exitCode}, url=${webContents.getURL()}`)
  })

  app.on('child-process-gone', (_, details) => {
    writeMainLog(`Child process gone: type=${details.type}, reason=${details.reason}, exitCode=${details.exitCode}`)
  })

  autoUpdateManager = new AutoUpdateManager({
    getLanguage: () => getSettings().language,
    onStatus: broadcastAppUpdateStatus,
    beforeInstall: () => {
      isQuitting = true
      mainHiddenMode = 'none'
    },
    log: writeMainLog
  })

  ipcMain.handle('app:get-state', () => getAppStateSnapshot())
  ipcMain.handle('gllm:connection-state', () => gllmConnection.getState())
  ipcMain.handle('gllm:connect', () => gllmConnection.begin())
  ipcMain.handle('gllm:connect-retry', () => gllmConnection.retry())
  ipcMain.handle('gllm:connect-cancel', () => gllmConnection.cancel())
  ipcMain.handle('gllm:account', async () => {
    const provider = getProviders().find(item => item.id === DEFAULT_PROVIDER_ID)
    const fingerprint = createHash('sha256').update(`${provider?.apiBaseUrl ?? ''}\0${provider?.apiKey ?? ''}`).digest('hex')
    if (accountPending?.fingerprint === fingerprint) return accountPending.promise
    const promise = fetchGllmAccount(provider, (url, init) => net.fetch(url, init), AbortSignal.timeout(10_000), accountRetryAt)
      .then(state => {
        if (state.status === 'rate-limited') accountRetryAt = Math.max(accountRetryAt, state.retryAt)
        return state
      })
    accountPending = { fingerprint, promise }
    try { return await promise } finally { if (accountPending?.promise === promise) accountPending = undefined }
  })
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('app:get-update-state', () => autoUpdateManager?.getState())
  ipcMain.handle('app:check-for-updates', () => autoUpdateManager?.checkForUpdates())
  ipcMain.handle('app:download-update', () => autoUpdateManager?.downloadUpdate())
  ipcMain.handle('app:install-update', () => autoUpdateManager?.installUpdate() ?? false)
  ipcMain.handle('app:open-download-page', async () => {
    await shell.openExternal(autoUpdateManager?.getState().downloadPageUrl ?? DOWNLOAD_PAGE_URL)
  })
  ipcMain.handle('app:open-legal-document', async (_event, document: unknown) => {
    if (!isLegalDocument(document)) throw new Error('Unsupported legal document')
    const result = await shell.openPath(getLegalDocumentPath(document))
    if (result) throw new Error(result)
  })

  ipcMain.handle('storage:get-data-location', () => getDataLocationInfo())
  ipcMain.handle('storage:assert-idle', () => assertDataLocationIdle())
  ipcMain.handle('storage:open-data-directory', async () => {
    const result = await shell.openPath(getDataLocationInfo().activePath)
    if (result) throw new Error(result)
  })
  ipcMain.handle('app:open-log-directory', async () => {
    const logDirectory = getMainLogDirectory()
    mkdirSync(logDirectory, { recursive: true })
    const result = await shell.openPath(logDirectory)
    if (result) throw new Error(result)
  })
  ipcMain.handle('app:export-diagnostics', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    const language = getSettings().language
    const options: Electron.SaveDialogOptions = {
      title: mainT('native.exportDiagnostics', language),
      buttonLabel: mainT('native.exportDiagnosticsButton', language),
      defaultPath: `G-LLM-Diagnostics-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [
        { name: mainT('native.diagnosticReport', language), extensions: ['json'] }
      ]
    }
    const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    exportDiagnosticReport(result.filePath)
    return result.filePath
  })
  ipcMain.handle('storage:choose-data-directory', async (event) => {
    assertDataLocationIdle()
    const owner = BrowserWindow.fromWebContents(event.sender)
    const language = getSettings().language
    const result = owner
      ? await dialog.showOpenDialog(owner, {
          title: mainT('native.chooseDataDirectory', language),
          buttonLabel: mainT('native.chooseDirectory', language),
          properties: ['openDirectory', 'createDirectory']
        })
      : await dialog.showOpenDialog({
          title: mainT('native.chooseDataDirectory', language),
          buttonLabel: mainT('native.chooseDirectory', language),
          properties: ['openDirectory', 'createDirectory']
        })

    if (result.canceled || !result.filePaths[0]) return null
    assertDataLocationIdle()
    const previousRoot = getDataLocationInfo().activePath
    const changed = migrateDataRoot(result.filePaths[0])
    if (changed.changed) publishDataLocationChange(previousRoot)
    return changed
  })
  ipcMain.handle('storage:choose-existing-data-directory', async (event) => {
    assertDataLocationIdle()
    const owner = BrowserWindow.fromWebContents(event.sender)
    const language = getSettings().language
    const result = owner
      ? await dialog.showOpenDialog(owner, {
          title: mainT('native.chooseExistingDataDirectory', language),
          buttonLabel: mainT('native.useDirectory', language),
          properties: ['openDirectory']
        })
      : await dialog.showOpenDialog({
          title: mainT('native.chooseExistingDataDirectory', language),
          buttonLabel: mainT('native.useDirectory', language),
          properties: ['openDirectory']
        })

    if (result.canceled || !result.filePaths[0]) return null
    assertDataLocationIdle()
    return adoptExistingDataRoot(result.filePaths[0])
  })
  ipcMain.handle('storage:reset-data-directory', () => {
    assertDataLocationIdle()
    const previousRoot = getDataLocationInfo().activePath
    const changed = resetDataRoot()
    if (changed.changed) publishDataLocationChange(previousRoot)
    return changed
  })
  ipcMain.handle('storage:export-data-archive', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    const language = getSettings().language
    const result = owner
      ? await dialog.showSaveDialog(owner, {
          title: mainT('native.exportData', language),
          defaultPath: `G-LLM-Data-${formatBuildCode(new Date())}.zip`,
          filters: [{ name: mainT('native.zipArchive', language), extensions: ['zip'] }]
        })
      : await dialog.showSaveDialog({
          title: mainT('native.exportData', language),
          defaultPath: `G-LLM-Data-${formatBuildCode(new Date())}.zip`,
          filters: [{ name: mainT('native.zipArchive', language), extensions: ['zip'] }]
        })

    if (result.canceled || !result.filePath) return null
    return exportDataArchive(result.filePath)
  })
  ipcMain.handle('storage:import-data-archive', async (event) => {
    assertDataLocationIdle()
    const owner = BrowserWindow.fromWebContents(event.sender)
    const language = getSettings().language
    const result = owner
      ? await dialog.showOpenDialog(owner, {
          title: mainT('native.importData', language),
          buttonLabel: mainT('native.importDataButton', language),
          filters: [{ name: mainT('native.zipArchive', language), extensions: ['zip'] }],
          properties: ['openFile']
        })
      : await dialog.showOpenDialog({
          title: mainT('native.importData', language),
          buttonLabel: mainT('native.importDataButton', language),
          filters: [{ name: mainT('native.zipArchive', language), extensions: ['zip'] }],
          properties: ['openFile']
        })

    if (result.canceled || !result.filePaths[0]) return null
    assertDataLocationIdle()
    return importDataArchive(result.filePaths[0])
  })
  ipcMain.handle('app:relaunch', () => {
    app.relaunch()
    app.exit(0)
  })
  ipcMain.handle('app:quit', () => {
    quitApp()
  })
  ipcMain.handle('app:show-main-window', (_, request?: MainConversationOpenRequest, composerTarget?: ComposerSessionTarget) => {
    showMainWindowForConversation(request, composerTarget)
  })
  ipcMain.handle('app:show-quick-panel', () => {
    handleStatusIconClick(floatingLogoWindow?.getBounds())
  })
  ipcMain.handle('app:hide-quick-panel', () => {
    hideQuickWindow()
  })
  ipcMain.on('composer:main-target', (event, target: ComposerSessionTarget) => {
    if (BrowserWindow.fromWebContents(event.sender) !== mainWindow) return
    mainComposerTarget = normalizeComposerSessionTarget(target)
  })
  ipcMain.on('composer:quick-target', (event, target: ComposerSessionTarget) => {
    if (BrowserWindow.fromWebContents(event.sender) !== quickWindow) return
    quickComposerTarget = normalizeComposerSessionTarget(target)
  })
  ipcMain.handle('composer:get-main-target', () => mainComposerTarget)
  ipcMain.handle('app:show-floating-logo-menu', () => {
    showFloatingLogoContextMenu()
  })
  ipcMain.handle('app:get-floating-mascot-skin', () => resolveFloatingMascotSkin(getSettings()))
  ipcMain.handle('app:get-floating-mascot-hint', () => currentFloatingMascotHint)
  ipcMain.on('app:floating-logo-drag-start', (event) => {
    if (BrowserWindow.fromWebContents(event.sender) === floatingLogoWindow) beginFloatingLogoDrag()
  })
  ipcMain.on('app:floating-logo-drag-move', (event) => {
    if (BrowserWindow.fromWebContents(event.sender) === floatingLogoWindow) moveFloatingLogoDrag()
  })
  ipcMain.on('app:floating-logo-drag-end', (event) => {
    if (BrowserWindow.fromWebContents(event.sender) === floatingLogoWindow) endFloatingLogoDrag()
  })
  ipcMain.handle('assistant:get-active', () => activeAssistantId)
  ipcMain.handle('assistant:set-active', (_, id: string) => {
    const nextId = id.trim()
    if (!nextId || nextId === activeAssistantId) return activeAssistantId

    activeAssistantId = nextId
    broadcastActiveAssistantChange()
    return activeAssistantId
  })
  ipcMain.handle('session:set-active', (_, session: { assistantId: string; conversationId: string | null }) => {
    const saved = setActiveSession({
      assistantId: String(session?.assistantId ?? '').trim(),
      conversationId: typeof session?.conversationId === 'string' ? session.conversationId : null
    })
    if (saved.assistantId !== activeAssistantId) {
      activeAssistantId = saved.assistantId
      broadcastActiveAssistantChange()
    }
    return saved
  })

  ipcMain.handle('project:set-active', (_, id: string) => {
    setActiveProjectId(id)
    return getAppStateSnapshot()
  })
  ipcMain.handle('project:save', (_, project) => {
    const saved = saveProject(project)
    return {
      saved,
      state: getAppStateSnapshot()
    }
  })
  ipcMain.handle('project:delete', (_, id: string) => {
    deleteProject(id)
    return getAppStateSnapshot()
  })

  ipcMain.handle('settings:save', async (_, settings) => {
    const previous = getSettings()
    if (previous.telemetryEnabled && !settings.telemetryEnabled) {
      await trackTelemetryEvent('telemetry_disabled')
    }

    const saved = setSettings(settings)
    configureBrowserRuntime(saved.browserConnection)
    broadcastSettingsChange(saved)
    broadcastFloatingMascotSkin(saved)

    if (!previous.telemetryEnabled && saved.telemetryEnabled) {
      await trackTelemetryEvent('telemetry_enabled')
    }

    return saved
  })
  ipcMain.handle('provider:save', async (_, provider) => {
    const isNewProvider = !getProviders().some((item) => item.id === provider.id)
    const normalizedProvider = isOfficialGllmApiProvider(provider) && provider.modelsUpdatedAt
      ? { ...provider, defaultModel: resolveProviderModelId(provider, provider.defaultModel) }
      : provider
    const saved = saveProvider(normalizedProvider)
    broadcastProvidersChange(getProviders())
    void trackTelemetryEvent(isNewProvider ? 'provider_added' : 'provider_updated', getProviderTelemetryProperties(saved))
    return saved
  })
  ipcMain.handle('provider:delete', (_, id: string) => deleteProvider(id))
  ipcMain.handle('provider:check', (_, provider) => checkProviderConnection(provider, getSettings().language))
  ipcMain.handle('provider:check-theme-entitlement', () => getGoldThemeEntitlement())
  ipcMain.handle('provider:refresh-models', async (_, provider) => {
    try {
      const models = await fetchProviderModels(provider, getSettings().language)
      const refreshed = applyFetchedProviderModels(provider, models)
      void trackTelemetryEvent('provider_models_refreshed', getProviderTelemetryProperties(refreshed))
      return refreshed
    } catch (error) {
      void trackTelemetryEvent('provider_models_refresh_failed', {
        ...getProviderTelemetryProperties(provider),
        error_category: getErrorCategory(error)
      })
      throw error
    }
  })
  ipcMain.handle('assistant:save', (_, assistant) => saveAssistant(assistant))
  ipcMain.handle('assistant:reorder', (_, ids: string[]) => reorderAssistants(ids))
  ipcMain.handle('assistant:delete', (_, id: string) => {
    const assistant = getAssistants().find((item) => item.id === id)
    if (!assistant) return getAppStateSnapshot()
    const deletedConversationIds = getConversations()
      .filter((conversation) => conversation.assistantId === id)
      .map((conversation) => conversation.id)
    for (const conversationId of deletedConversationIds) { cancelActiveResponse(conversationId); closeAgentBrowser(conversationId) }
    deleteAssistant(id)
    forgetApprovalGrants(undefined, assistantGrantScope(id))
    for (const conversationId of deletedConversationIds) {
      removeWorkspaceCheckpoint(conversationId)
      broadcastConversationChange(conversationId, 'deleted')
    }
    return getAppStateSnapshot()
  })
  ipcMain.handle('assistant:suggest', (_, request) => generateAssistantSuggestion(request))
  ipcMain.handle('goal:assess', (_, request: import('../shared/types').GoalAssessRequest) => assessGoal(request))
  ipcMain.handle('assistant:export-template', async (event, id: string) => {
    const assistant = getAssistants().find((item) => item.id === id)
    if (!assistant) throw new Error('找不到要导出的助手')
    const bundle = createAssistantTemplateBundle(assistant, getSkills(), getTools(), app.getName())
    const safeName = assistant.name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 60) || 'assistant'
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.SaveDialogOptions = {
      title: '导出助手模板',
      defaultPath: `${safeName}.gllm-assistant.json`,
      filters: [{ name: 'G-LLM Assistant Template', extensions: ['json'] }]
    }
    const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    writeFileSync(result.filePath, `${JSON.stringify(bundle, null, 2)}\n`, 'utf8')
    return result.filePath
  })
  ipcMain.handle('assistant:import-template', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: '导入助手模板',
      properties: ['openFile'],
      filters: [{ name: 'G-LLM Assistant Template', extensions: ['json'] }]
    }
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths[0]) return null
    const payload = JSON.parse(readFileSync(result.filePaths[0], 'utf8')) as unknown
    const imported = importAssistantTemplateBundle(payload, getActiveProjectId(), (prefix) => `${prefix}_${randomUUID()}`)
    for (const tool of imported.tools) saveTool(tool)
    for (const skill of imported.skills) saveSkill(skill)
    const assistant = saveAssistant(imported.assistant)
    return { state: getAppStateSnapshot(), assistantId: assistant.id, warnings: imported.warnings }
  })
  ipcMain.handle('conversation:search', (_, request) =>
    searchConversations(request, getConversationSearchSources())
  )
  let preferenceSyncTimer: ReturnType<typeof setTimeout> | undefined
  const schedulePreferenceSync = () => {
    if (preferenceSyncTimer) clearTimeout(preferenceSyncTimer)
    preferenceSyncTimer = setTimeout(() => {
      preferenceSyncTimer = undefined
      try { syncPreferenceSignalsFromConversations() } catch { /* never block conversation save */ }
    }, 1500)
  }
  ipcMain.handle('conversation:save', (_, conversation) => {
    const saved = saveConversation(conversation)
    schedulePreferenceSync()
    // Keep the live policy map aligned when the mode is changed through the
    // workspace bar dialog instead of the composer selector.
    const savedMode = saved.workspace?.approvalMode
    if (savedMode && savedMode !== conversationPermissionModes.get(saved.id)) {
      conversationPermissionModes.set(saved.id, savedMode)
    }
    if (!saved.workspace?.browserAccess) closeAgentBrowser(saved.id)
    broadcastConversationChange(saved.id, 'saved', saved)
    void maybeUpdateProjectMemory(saved)
    return saved
  })
  ipcMain.handle('conversation:set-pinned', (_, id: string, pinned: boolean) => {
    const conversation = getConversations().find((item) => item.id === id)
    if (!conversation) throw new Error('Conversation not found')
    const saved = saveConversation({
      ...conversation,
      pinnedAt: pinned ? Date.now() : undefined
    })
    broadcastConversationChange(saved.id, 'metadata', saved)
    return saved
  })
  ipcMain.handle('conversation:delete', (_, id: string) => {
    cancelActiveResponse(id)
    closeAgentBrowser(id)
    deleteConversation(id)
    removeWorkspaceCheckpoint(id)
    broadcastConversationChange(id, 'deleted')
  })
  ipcMain.handle('note:save', (_, note) => saveNote(note))
  ipcMain.handle('note:delete', (_, id: string) => deleteNote(id))
  ipcMain.handle('memory:save', (_, memory) => saveMemory(memory))
  ipcMain.handle('memory:delete', (_, id: string) => deleteMemory(id))
  const preferencePayload = () => {
    const signals = getPreferenceSignals()
    const projectId = getActiveProjectId()
    return {
      signals,
      dismissedKeys: getDismissedPreferenceKeys(),
      profile: buildUsageHabitProfile(
        getConversations(projectId),
        getAssistants(projectId),
        getSettings().timeZone,
        Date.now(),
        signals
      )
    }
  }
  ipcMain.handle('preferences:get', () => preferencePayload())
  ipcMain.handle('preferences:refresh', () => {
    syncPreferenceSignalsFromConversations()
    return preferencePayload()
  })
  ipcMain.handle('preferences:update', (_, signal: PreferenceSignal) => {
    const current = getPreferenceSignals()
    const next = current.some((item) => item.key === signal.key)
      ? current.map((item) => item.key === signal.key ? { ...item, ...signal, id: item.key, key: item.key } : item)
      : current
    savePreferenceSignals(next)
    return preferencePayload()
  })
  ipcMain.handle('preferences:add', (_, input: { label: string; instruction: string; category?: PreferenceSignal['category'] }) => {
    const created = createManualPreferenceSignal(input)
    if (!created) throw new Error('偏好名称与指令不能为空')
    savePreferenceSignals([created, ...getPreferenceSignals()])
    return preferencePayload()
  })
  ipcMain.handle('preferences:delete', (_, key: string) => {
    dismissPreferenceSignal(key)
    return preferencePayload()
  })
  const requireLocalEngine = () => {
    const runtime = getLocalEngineRuntime()
    if (!runtime) throw new Error('本地引擎尚未初始化')
    return runtime
  }
  const refreshLocalEngineUi = () => {
    syncLocalEngineProvider()
    broadcastLocalEngineState()
  }
  const broadcastLocalEngineState = () => {
    emitLocalEngineProgress(localEngineSnapshot())
    broadcastSettingsChange(getSettings())
  }
  ipcMain.handle('local-engine:get', () => localEngineSnapshot())
  ipcMain.handle('local-engine:refresh', async () => {
    await requireLocalEngine().refresh()
    refreshLocalEngineUi()
    return localEngineSnapshot()
  })
  ipcMain.handle('local-engine:install', async () => {
    await requireLocalEngine().installEngine()
    refreshLocalEngineUi()
    return localEngineSnapshot()
  })
  ipcMain.handle('local-engine:download', async (_, id: string) => {
    await requireLocalEngine().downloadModel(id)
    refreshLocalEngineUi()
    return localEngineSnapshot()
  })
  ipcMain.handle('local-engine:cancel', (_, id: string) => {
    requireLocalEngine().cancelDownload(id)
  })
  ipcMain.handle('local-engine:delete', async (_, id: string) => {
    await requireLocalEngine().deleteModel(id)
    refreshLocalEngineUi()
    return localEngineSnapshot()
  })
  ipcMain.handle('local-engine:active', async (_, id: string | null) => {
    await requireLocalEngine().setActiveModel(id)
    refreshLocalEngineUi()
    return localEngineSnapshot()
  })
  ipcMain.handle('local-engine:resident', async (_, enabled: boolean) => {
    await requireLocalEngine().setResident(enabled)
    refreshLocalEngineUi()
    return localEngineSnapshot()
  })
  ipcMain.handle('local-engine:directory', async (_, directory?: string) => {
    if (directory !== undefined) {
      await requireLocalEngine().setModelsDirectory(directory)
      refreshLocalEngineUi()
    }
    return localEngineSnapshot()
  })
  ipcMain.handle('local-engine:open-directory', async () => {
    const directory = requireLocalEngine().getModelsDirectory()
    const failure = await shell.openPath(directory)
    return failure || null
  })
  ipcMain.handle('local-engine:pick-directory', async () => {
    const picked = await dialog.showOpenDialog({
      title: '选择本地模型下载目录',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: requireLocalEngine().getModelsDirectory()
    })
    if (picked.canceled || picked.filePaths.length === 0) return null
    return requireLocalEngine().setModelsDirectory(picked.filePaths[0])
  })
  ipcMain.handle('local-engine:add-custom-model', async (_, input: {
    url?: string
    name?: string
    description?: string
    sizeGb?: number
  }) => {
    await requireLocalEngine().addCustomModel(input)
    refreshLocalEngineUi()
    return localEngineSnapshot()
  })
  ipcMain.handle('local-engine:pick-custom-model', async () => {
    const picked = await dialog.showOpenDialog({
      title: '选择本地 GGUF 模型文件',
      properties: ['openFile'],
      filters: [{ name: 'GGUF 模型', extensions: ['gguf'] }]
    })
    if (picked.canceled || picked.filePaths.length === 0) return null
    await requireLocalEngine().addCustomModel({ filePath: picked.filePaths[0] })
    refreshLocalEngineUi()
    return localEngineSnapshot()
  })
  ipcMain.handle('tool:save', (_, tool) => {
    const saved = saveTool(tool)
    void mcpRuntimeManager.invalidate(saved.id)
    return saved
  })
  // Probing only: the renderer decides what to persist, so testing a draft does
  // not silently save it (Cancel would then have nothing to undo).
  ipcMain.handle('tool:test-mcp', (_, tool) => mcpRuntimeManager.testConnection(tool))
  ipcMain.handle('tool:delete', (_, id: string) => {
    void mcpRuntimeManager.invalidate(id)
    deleteTool(id)
  })
  ipcMain.handle('skill:save', (_, skill) => saveSkill(skill))
  ipcMain.handle('skill:install-from-conversation', async (_, conversation: Conversation) => {
    const language = getSettings().language
    let handle: ReturnType<typeof activeResponses.register> | undefined
    try {
      if (!conversation || typeof conversation.id !== 'string' || !Array.isArray(conversation.messages)
        || conversation.messages.length < 2 || typeof conversation.assistantId !== 'string') {
        throw new SkillInstallationError('invalidRequest')
      }
      const intent = getConversationSkillInstallIntent(conversation)
      const projectId = conversation.projectId ?? getActiveProjectId()
      if (!getProjects().some((project) => project.id === projectId)) throw new SkillInstallationError('targetMissing')
      const assistants = getAssistants(projectId)
      const currentAssistant = assistants.find((item) => item.id === conversation.assistantId)
      if (!currentAssistant) throw new SkillInstallationError('targetMissing')
      const targets = intent.targetAssistantName
        ? assistants.filter((item) => [intent.targetAssistantName!, `${intent.targetAssistantName}助手`, `${intent.targetAssistantName} assistant`]
          .some((name) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
        : [currentAssistant]
      if (targets.length !== 1) throw new SkillInstallationError('targetMissing')
      handle = activeResponses.register('chat', conversation.id, 'skill-install')
      const { getSelectedAttachmentPath } = await import('./attachments')
      const source = await resolveSkillInstallationSource(conversation, getSkills(projectId), {
        fetcher: (url, init) => net.fetch(url, init),
        pathForAttachment: getSelectedAttachmentPath,
        signal: handle.controller.signal
      })
      if (handle.controller.signal.aborted) throw new SkillInstallationError('cancelled')
      const result = commitConversationSkillInstallation(conversation, source, targets[0].id)
      for (const window of BrowserWindow.getAllWindows()) {
        try {
          if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
            window.webContents.send('assistant:capabilities-changed', result.capabilities)
          }
        } catch { /* The installation remains successful if an observing window closes. */ }
      }
      try { broadcastConversationChange(result.conversation.id, 'metadata', result.conversation) } catch { /* Receipt is already saved. */ }
      writeMainLog(`Skill installed and bound: skill=${result.skill.id}, assistant=${targets[0].id}, project=${projectId}.`)
      return result
    } catch (error) {
      const code = error instanceof SkillInstallationError ? error.code : 'failed'
      writeMainLog(`Conversation skill installation failed: conversation=${conversation?.id ?? 'unknown'}, reason=${code}.`, error)
      throw new Error(mainT(`skillInstall.${code}`, language))
    } finally { if (handle) activeResponses.release(handle) }
  })
  ipcMain.handle('skill:delete', (_, id: string) => deleteSkill(id))
  ipcMain.handle('attachment:pick', async (event, kind) => {
    const { pickAttachments } = await import('./attachments')
    return pickAttachments(BrowserWindow.fromWebContents(event.sender), kind, getSettings().language)
  })
  ipcMain.handle('attachment:prepare-pasted', async (_, inputs) => {
    const { preparePastedAttachments } = await import('./attachments')
    return preparePastedAttachments(inputs)
  })
  ipcMain.handle('local-task:prepare', async (_, request: string, attachmentIds: string[]) => {
    const { prepareLocalFileTask } = await import('./localFileTasks')
    return prepareLocalFileTask(request, attachmentIds, getSettings().language)
  })
  ipcMain.handle('local-task:execute', (event, planId: string) => storageTasks.run(async () => {
    const { executeLocalFileTask } = await import('./localFileTasks')
    return executeLocalFileTask(
      planId,
      (progress) => event.sender.send('local-task:progress', progress),
      getSettings().language
    )
  }))
  ipcMain.handle('local-task:cancel', async (_, planId: string) => {
    const { cancelLocalFileTask } = await import('./localFileTasks')
    return cancelLocalFileTask(planId)
  })
  ipcMain.handle('local-task:open-output', async (_, planId: string) => {
    const { getLocalTaskOutputDirectory } = await import('./localFileTasks')
    const outputPath = getLocalTaskOutputDirectory(planId)
    if (!outputPath) throw new Error(mainT('main.localTask.outputExpired', getSettings().language))
    const error = await shell.openPath(outputPath)
    if (error) throw new Error(error)
  })
  ipcMain.handle('project:choose-workspace', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: mainT('native.chooseWorkspace', getSettings().language),
      properties: ['openDirectory', 'createDirectory']
    }
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : result.filePaths[0] ?? null
  })
  ipcMain.handle('workspace:choose-import-folder', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: mainT('native.chooseImportFolder', getSettings().language),
      properties: ['openDirectory']
    }
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : result.filePaths[0] ?? null
  })
  ipcMain.handle('desktop:create-workspace', () => {
    const root = join(getDataLocationInfo().activePath, 'agent-workspaces', randomUUID())
    mkdirSync(root, { recursive: true })
    return root
  })
  ipcMain.handle('workspace:ensure-conversation', (_event, conversationId: string, projectId?: string) => ensureConversationWorkspace(conversationId, projectId))
  ipcMain.handle('workspace:describe-dropped-path', async (_event, path: string) => {
    const { describeDroppedPath } = await import('./droppedPaths')
    return describeDroppedPath(path)
  })
  ipcMain.handle('workspace:list-files', async (_event, root: string, path: string) => {
    const { listWorkspaceFiles } = await import('./workspaceFiles')
    return listWorkspaceFiles(resolveCurrentDataPath(root), path)
  })
  ipcMain.handle('workspace:import-folder', async (_event, root: string, source: string) => {
    const { importWorkspaceFolder } = await import('./workspaceFolderImport')
    return importWorkspaceFolder(resolveCurrentDataPath(root), source)
  })
  ipcMain.handle('workspace:unlink-folder', async (_event, root: string, sourcePath: string, relativePath?: string) => {
    const { unlinkLinkedFolder } = await import('./workspaceFolderUnlink')
    await unlinkLinkedFolder(resolveCurrentDataPath(root), sourcePath, relativePath)
  })
  ipcMain.handle('workspace:attach-file', async (_event, root: string, path: string) => {
    const { prepareWorkspaceFileAttachment } = await import('./attachments')
    return prepareWorkspaceFileAttachment(resolveCurrentDataPath(root), path)
  })
  ipcMain.handle('workspace:import-attachments', (_event, root: string, attachments: import('../shared/types').PreparedAttachment[]) => storageTasks.run(async () => {
    const { prepareWorkspaceAttachments } = await import('./attachments')
    const { withWorkspaceImport } = await import('./workspaceRunLock')
    return withWorkspaceImport(resolveCurrentDataPath(root), () => prepareWorkspaceAttachments(resolveCurrentDataPath(root), attachments))
  }))
  ipcMain.handle('desktop:check-accessibility', (_event, prompt: boolean) => process.platform === 'darwin' ? systemPreferences.isTrustedAccessibilityClient(prompt === true) : null)
  ipcMain.handle('desktop:close-browser', (_event, conversationId: string) => {
    closeAgentBrowser(conversationId)
  })
  ipcMain.handle('desktop:browser-status', (_event, conversationId: string) => isAgentBrowserOpen(conversationId))
  ipcMain.handle('desktop:show-browser', (_event, conversationId: string) => showAgentBrowser(conversationId))
  ipcMain.handle('approval-grants:list', () => listAllApprovalGrants())
  ipcMain.handle('approval-grants:revoke', (_event, root: string, rule: {
    action?: unknown
    resource?: unknown
    scope?: unknown
  }) => {
    if (typeof root !== 'string' || !root.trim() || !rule || typeof rule !== 'object') return false
    let scope: ApprovalGrantScope
    try {
      scope = normalizeApprovalGrantScope(rule.scope)
    } catch {
      return false
    }
    return forgetApprovalGrant(root, {
      action: String(rule.action ?? ''),
      resource: String(rule.resource ?? ''),
      effect: 'allow',
      scope
    })
  })
  ipcMain.handle('approval-grants:clear', () => {
    forgetApprovalGrants()
  })
  ipcMain.on('workspace-agent:approval-response', (event, id: string, approved: boolean, remember?: boolean, grantScope?: 'workspace' | 'assistant') => {
    const pending = pendingWorkspaceApprovals.get(id)
    if (!pending || pending.senderId !== event.sender.id) return
    // `remember` is only ever set by the dialog's "always allow" answer; a
    // renderer bug that sends it without that intent still cannot invent a
    // rule, because the agent only saves a proposal it generated itself.
    pending.resolve({
      approved: Boolean(approved),
      remember: approved === true && remember === true,
      grantScope: remember === true && grantScope === 'assistant' ? 'assistant' : 'workspace'
    })
  })
  ipcMain.on('workspace-agent:interaction-response', (event, response: WorkspaceInteractionResponse) => {
    if (!response || typeof response.id !== 'string') return
    const pending = pendingWorkspaceInteractions.get(response.id)
    if (pending) {
      if (pending.senderId !== event.sender.id) return
      pending.resolve(response)
      // Resolving the live promise is not enough: the record on disk stays
      // `pending`, so the next load offers the same question again.
      persistInteractionAnswer(workspaceInteractionStore(), response.id, response)
      return
    }
    // No live waiter: the answer was given after the run ended or the app
    // restarted. Persist it so the resumed task consumes it instead of asking again.
    const store = workspaceInteractionStore()
    const record = store.get(response.id)
    if (!record || record.status !== 'pending') return
    if (!store.resolve(response.id, response)) return
    for (const sender of interactionTargets()) sender.send('workspace-agent:interaction-resolved', { id: response.id, response })
  })
  ipcMain.on('workspace-agent:cancel-interaction', (event, id: string) => {
    if (typeof id !== 'string' || !id) return
    const response: WorkspaceInteractionResponse = { id, selectedIds: [], cancelled: true, answeredAt: Date.now() }
    const pending = pendingWorkspaceInteractions.get(id)
    if (pending) {
      if (pending.senderId !== event.sender.id) return
      pending.resolve(response)
      // Same reason as above: a dismissed question must not come back on reload.
      workspaceInteractionStore().cancel(id)
      return
    }
    workspaceInteractionStore().cancel(id)
    for (const sender of interactionTargets()) sender.send('workspace-agent:interaction-resolved', { id, response })
  })
  ipcMain.handle('workspace-agent:permission-mode:get', (_event, conversationId: string) => (
    resolveAgentPermissionMode(String(conversationId ?? ''))
  ))
  ipcMain.handle('workspace-agent:permission-mode:set', (_event, payload: { conversationId?: string; mode?: string }) => {
    const conversationId = String(payload?.conversationId ?? '')
    if (!conversationId) throw new Error('conversationId is required')
    const mode: AgentPermissionMode = payload?.mode === 'ask' || payload?.mode === 'auto' || payload?.mode === 'full' ? payload.mode : DEFAULT_APPROVAL_MODE
    // 1. Runtime first: a running task picks this up on its next tool call.
    conversationPermissionModes.set(conversationId, mode)
    // 2. Persist on the conversation so a restart or resume keeps the policy.
    const conversation = getConversationById(conversationId)
    let persisted = false
    if (conversation?.workspace) {
      const saved = saveConversation({
        ...conversation,
        workspace: { ...conversation.workspace, approvalMode: mode, lastVerifiedAt: Date.now() },
        updatedAt: Date.now()
      }, conversation.projectId)
      persisted = true
      broadcastConversationChange(saved.id, 'saved', saved)
    }
    // 3. Mirror as the default for new tasks when the user asked to remember it.
    const settings = getSettings()
    if (settings.rememberAgentPermission && settings.agentPermissionMode !== mode) {
      const next = setSettings({
        ...settings,
        agentPermissionMode: mode,
        fullAccessAcknowledged: settings.fullAccessAcknowledged || mode === 'full'
      })
      broadcastSettingsChange(next)
    }
    const change: AgentPermissionModeChange = { conversationId, mode, persisted }
    broadcastAgentPermissionMode(change)
    writeMainLog(`Agent permission mode set: conversation=${conversationId}, mode=${mode}, persisted=${persisted}.`)
    return change
  })
  ipcMain.handle('workspace-agent:permission-mode:acknowledge', () => {
    const settings = getSettings()
    if (settings.fullAccessAcknowledged) return settings
    const next = setSettings({ ...settings, fullAccessAcknowledged: true })
    broadcastSettingsChange(next)
    return next
  })
  ipcMain.handle('workspace-agent:pending-interactions', (_event, conversationId?: string) => {
    return conversationId
      ? workspaceInteractionStore().pending(conversationId)
      : workspaceInteractionStore().pending()
  })
  ipcMain.handle('workspace-agent:run', async (event, request: WorkspaceAgentRequest) => {
    if (!request.workspace?.rootPath?.trim()) throw new Error('Authorize a workspace folder before using local Agent tools')
    request = { ...request, workspace: { ...request.workspace, rootPath: resolveCurrentDataPath(request.workspace.rootPath) } }
    if (activeResponses.activeConversationIds.includes(request.conversationId)) {
      throw new Error(`${WORKSPACE_ALREADY_RUNNING}: ${mainT('main.workspace.alreadyRunning', request.settings.language)}`)
    }
    const storedWorkspace = getWorkspaceRunConversation(request)?.workspace
    if (!storedWorkspace) throw new Error(mainT('main.workspace.conversationChanged', request.settings.language))
    // The global permission mode is the authoritative entry point; the stored
    // workspace mode only seeds it for conversations that never changed it.
    request = { ...request, workspace: { ...storedWorkspace, approvalMode: resolveAgentPermissionMode(request.conversationId, storedWorkspace) } }
    const requestStartedAt = Date.now()
    const runLedger = getAgentRunLedger()
    const run = runLedger.start({
      kind: 'workspace',
      conversationId: request.conversationId,
      providerId: request.provider.id,
      modelId: request.provider.defaultModel,
      details: {
        messageCount: request.messages.length,
        webSearch: Boolean(request.webSearchEnabled),
        webSearchMode: request.webSearchMode ?? 'legacy'
      }
    })
    // Persist a credential-free resume snapshot so the task can be rebuilt after a restart.
    try {
      const origin = latestUserRequestMessage(request.messages)
      if (origin) saveResumeSnapshot(getDataLocationInfo().activePath, buildResumeSnapshot(request, workspaceTaskId(origin.id, request.goalId)))
    } catch (error) { writeMainLog('Could not save workspace resume snapshot', error) }
    const active = registerActiveResponse('workspace', request.conversationId)
    const snapshot: WorkspaceRunSnapshot = { conversationId: request.conversationId, startedAt: requestStartedAt, activities: [], changedFiles: [] }
    activeWorkspaceRuns.set(request.conversationId, snapshot)
    // Stamp every activity with wall-clock timing plus the files it touched so the
    // renderer's floating activity panel can render an attributable timeline.
    const activityStamps = new Map<string, { startedAt: number; endedAt?: number; files?: string[] }>()
    let knownChangedFiles = new Set<string>()
    const stampProgress = (progress: WorkspaceAgentProgress): WorkspaceAgentProgress => {
      const now = Date.now()
      const previous = activityStamps.get(progress.activity.id)
      const currentFiles = progress.changedFiles ?? snapshot.changedFiles
      const addedFiles = currentFiles.filter(file => !knownChangedFiles.has(file))
      if (addedFiles.length > 0) knownChangedFiles = new Set([...knownChangedFiles, ...addedFiles])
      const finished = progress.activity.status !== 'running'
      const stamp = {
        startedAt: previous?.startedAt ?? now,
        ...(finished ? { endedAt: previous?.endedAt ?? now } : {}),
        ...(addedFiles.length > 0
          ? { files: [...new Set([...(previous?.files ?? []), ...addedFiles])] }
          : previous?.files ? { files: previous.files } : {})
      }
      activityStamps.set(progress.activity.id, stamp)
      return { ...progress, activity: { ...progress.activity, ...stamp } }
    }
    const stampResultActivities = <T extends { activities: import('../shared/types').WorkspaceToolActivity[] }>(result: T): T => ({
      ...result,
      activities: result.activities.map(activity => ({ ...activity, ...(activityStamps.get(activity.id) ?? {}) }))
    })
    const endActivity = (error?: string) => {
      activeWorkspaceRuns.delete(request.conversationId)
      if (isCurrentActiveResponse(active.key, active.controller)) {
        broadcastChatActivity({ conversationId: request.conversationId, kind: 'workspace', active: false, error })
      }
    }
    let powerBlockerId: number | undefined
    writeMainLog(
      `Workspace request started: conversation=${request.conversationId}, provider=${request.provider.id}, model=${request.provider.defaultModel}, messages=${request.messages.length}, webSearchMode=${request.webSearchMode ?? 'legacy'}, webSearch=${Boolean(request.webSearchEnabled)}.`
    )
    broadcastChatActivity({ conversationId: request.conversationId, kind: 'workspace', active: true, startedAt: requestStartedAt })
    try {
      if (!request.executionLimits) powerBlockerId = powerSaveBlocker.start('prevent-app-suspension')
      let result: import('../shared/types').WorkspaceAgentResult
      if (request.workspace.harness?.enabled && request.workspace.harness?.delegateAll) {
        const { runHarnessWorkspace, toWorkspaceAgentResult } = await import('./harnessWorkspace')
        const harness = await runHarnessWorkspace({
          request,
          signal: active.controller.signal,
          onProgress: (incoming) => {
            const progress = stampProgress(incoming)
            syncBrowserAgentProgress(progress)
            const index = snapshot.activities.findIndex(activity => activity.id === progress.activity.id)
            if (index < 0) snapshot.activities = [...snapshot.activities, progress.activity].slice(-WORKSPACE_ACTIVITY_HISTORY)
            else snapshot.activities[index] = progress.activity
            for (const sender of new Set([event.sender, mainWindow?.webContents, quickWindow?.webContents])) {
              if (sender && !sender.isDestroyed() && !sender.isCrashed()) sender.send('workspace-agent:progress', progress)
            }
          },
          onApproval: async (prompt, approvalSignal = active.controller.signal) => {
            const sender = [event.sender, mainWindow?.webContents, quickWindow?.webContents].find(
              candidate => candidate && !candidate.isDestroyed() && !candidate.isCrashed() && !candidate.isLoadingMainFrame()
            )
            if (!sender) return request.workspace.approvalMode === 'full'
            const id = randomUUID()
            const approvalPrompt: import('../shared/types').WorkspaceApprovalPrompt = {
              id, conversationId: request.conversationId, purpose: prompt.purpose,
              tool: prompt.tool ?? 'action', preview: prompt.preview, workspaceName: request.workspace.displayName,
              canWrite: prompt.canWrite, isScript: false
            }
            // The Harness engine takes a boolean: a delegated task cannot carry a
            // durable grant, so "always allow" is not offered on this path.
            return await new Promise<boolean>((resolvePromise) => {
              const finish = (outcome: import('./workspaceAgent').WorkspaceToolApprovalOutcome) => {
                pendingWorkspaceApprovals.delete(id)
                if (browserApprovalIds.get(request.conversationId) === id) {
                  browserApprovalIds.delete(request.conversationId)
                  setBrowserAgentStatus(request.conversationId, 'waiting')
                }
                approvalSignal.removeEventListener('abort', handleAbort)
                resolvePromise(outcome.approved)
              }
              const handleAbort = () => finish({ approved: false })
              if (approvalSignal.aborted) { finish({ approved: false }); return }
              pendingWorkspaceApprovals.set(id, { senderId: sender.id, resolve: finish })
              browserApprovalIds.set(request.conversationId, id)
              setBrowserAgentStatus(request.conversationId, 'approval_required', {
                task: approvalPrompt.purpose ?? approvalPrompt.tool,
                detail: approvalPrompt.preview,
                approval: { id, purpose: approvalPrompt.purpose ?? approvalPrompt.tool, tool: approvalPrompt.tool ?? 'action', preview: approvalPrompt.preview }
              })
              approvalSignal.addEventListener('abort', handleAbort, { once: true })
              sender.send('workspace-agent:approval-requested', approvalPrompt)
            })
          },
          onRuntimeEvent: (runtimeEvent) => {
            const status = runtimeEvent.status === 'failed' ? 'failed'
              : runtimeEvent.status === 'completed' ? 'succeeded' : 'running_tool'
            runLedger.record(run.id, 'tool_started', status, {
              ...runtimeEvent.details,
              harnessEvent: runtimeEvent.type
            })
          },
          runId: run.id
        })
        result = toWorkspaceAgentResult(request, harness.finalResponse, requestStartedAt)
        active.controller.signal.throwIfAborted()
      } else {
      const { runWorkspaceAgent } = await import('./workspaceAgent')
      const prepared = await prepareProviderRequestModel(request)
      result = await runWorkspaceAgent(
        prepared.request,
        (incoming) => {
          const progress = stampProgress(incoming)
          syncBrowserAgentProgress(progress)
          const index = snapshot.activities.findIndex(activity => activity.id === progress.activity.id)
          const previous = snapshot.activities[index]
          if (index < 0) snapshot.activities = [...snapshot.activities, progress.activity].slice(-WORKSPACE_ACTIVITY_HISTORY)
          else snapshot.activities[index] = progress.activity
          if (progress.changedFiles) snapshot.changedFiles = progress.changedFiles
          if (progress.plan) snapshot.plan = progress.plan
          for (const sender of new Set([event.sender, mainWindow?.webContents, quickWindow?.webContents])) {
            if (sender && !sender.isDestroyed() && !sender.isCrashed()) sender.send('workspace-agent:progress', progress)
          }
          if (progress.activity.tool === 'model_request_retry') return
          if (previous?.status === progress.activity.status && previous.detail === progress.activity.detail) return
          const type = progress.activity.status === 'running'
            ? 'tool_started'
            : progress.activity.status === 'completed'
              ? 'tool_completed'
              : 'tool_failed'
          runLedger.record(run.id, type, 'running_tool', {
            tool: progress.activity.tool,
            label: progress.activity.label
          })
        },
        async (approval, approvalSignal = active.controller.signal) => {
          const sender = [event.sender, mainWindow?.webContents, quickWindow?.webContents].find(
            candidate => candidate && !candidate.isDestroyed() && !candidate.isCrashed() && !candidate.isLoadingMainFrame()
          )
          if (!sender) return { approved: false }
          const id = randomUUID()
          const prompt: WorkspaceApprovalPrompt = buildDelegationApprovalPrompt(
            { id, conversationId: request.conversationId, ...approval },
            approval
          )
          runLedger.record(run.id, 'approval_waiting', 'waiting_approval', {
            tool: approval.tool,
            canWrite: approval.canWrite,
            isScript: approval.isScript
          })
          return await new Promise<import('./workspaceAgent').WorkspaceToolApprovalOutcome>((resolvePromise) => {
            const finish = (outcome: import('./workspaceAgent').WorkspaceToolApprovalOutcome) => {
              pendingWorkspaceApprovals.delete(id)
              if (browserApprovalIds.get(request.conversationId) === id) {
                browserApprovalIds.delete(request.conversationId)
                setBrowserAgentStatus(request.conversationId, 'waiting')
              }
              approvalSignal.removeEventListener('abort', handleAbort)
              sender.removeListener('destroyed', handleAbort)
              sender.removeListener('render-process-gone', handleAbort)
              sender.removeListener('did-start-loading', handleAbort)
              runLedger.record(run.id, 'approval_resolved', 'running_tool', { approved: outcome.approved, remembered: outcome.remember === true })
              resolvePromise(outcome)
            }
            const handleAbort = () => finish({ approved: false })
            if (approvalSignal.aborted) { finish({ approved: false }); return }
            pendingWorkspaceApprovals.set(id, { senderId: sender.id, resolve: finish })
            browserApprovalIds.set(request.conversationId, id)
            setBrowserAgentStatus(request.conversationId, 'approval_required', {
              task: prompt.purpose ?? prompt.tool ?? 'action',
              detail: prompt.preview,
              approval: { id, purpose: prompt.purpose ?? prompt.tool ?? 'action', tool: prompt.tool ?? 'action', preview: prompt.preview }
            })
            approvalSignal.addEventListener('abort', handleAbort, { once: true })
            sender.once('destroyed', handleAbort)
            sender.once('render-process-gone', handleAbort)
            sender.once('did-start-loading', handleAbort)
            sender.send('workspace-agent:approval-requested', prompt)
            if (isWindowControlTool(approval.tool)) {
              const owner = BrowserWindow.fromWebContents(sender)
              if (owner?.isMinimized()) owner.restore()
              owner?.show()
              owner?.focus()
            }
          })
        },
        active.controller.signal,
        (runtimeEvent) => {
          syncBrowserAgentRuntime(runtimeEvent, request.conversationId)
          runLedger.record(run.id, runtimeEvent.type, runtimeEvent.status, runtimeEvent.details)
        },
        run.id,
        async (interaction, interactionSignal = active.controller.signal) => {
          const store = workspaceInteractionStore()
          const existing = store.get(interaction.id)
          // A restart may have happened while the question was pending: an answer
          // already stored is authoritative, so never ask the same thing twice.
          if (existing?.status === 'answered' && existing.response) return existing.response
          if (existing?.status === 'cancelled' || existing?.status === 'expired') {
            return { id: interaction.id, selectedIds: [], cancelled: true, answeredAt: Date.now() }
          }
          store.create(interaction)
          const targets = interactionTargets(event.sender)
          if (targets.length === 0) return undefined
          runLedger.record(run.id, 'approval_waiting', 'waiting_approval', {
            interactionId: interaction.id,
            kind: interaction.kind
          })
          for (const sender of targets) sender.send('workspace-agent:interaction-requested', interaction)
          const response = await new Promise<WorkspaceInteractionResponse | undefined>((resolvePromise) => {
            let timer: NodeJS.Timeout | undefined
            const finish = (response: WorkspaceInteractionResponse) => {
              if (!pendingWorkspaceInteractions.has(interaction.id)) return
              pendingWorkspaceInteractions.delete(interaction.id)
              if (timer) clearTimeout(timer)
              interactionSignal.removeEventListener('abort', handleAbort)
              resolvePromise(response)
            }
            const handleAbort = () => {
              store.cancel(interaction.id)
              finish({ id: interaction.id, selectedIds: [], cancelled: true, answeredAt: Date.now() })
            }
            const ttl = Math.max(1_000, (interaction.expiresAt ?? Date.now() + 60_000) - Date.now())
            timer = setTimeout(() => {
              store.cancel(interaction.id)
              finish({ id: interaction.id, selectedIds: [], cancelled: true, answeredAt: Date.now() })
            }, ttl)
            timer.unref?.()
            if (interactionSignal.aborted) {
              handleAbort()
              return
            }
            pendingWorkspaceInteractions.set(interaction.id, { senderId: targets[0].id, resolve: finish })
            interactionSignal.addEventListener('abort', handleAbort, { once: true })
          })
          // Write the choice into the conversation itself. The run injects
          // `[用户回答]` into the model's private message list, which never
          // reaches the transcript, so the answer used to vanish from the UI
          // the moment the card closed. The renderer writes the same message on
          // click; this covers the case where it could not (reloaded window).
          if (response && !response.cancelled) {
            const answer = interactionAnswerMessage(
              interaction,
              response,
              String(request.settings?.language ?? '').startsWith('en') ? 'en' : 'zh'
            )
            const conversation = answer ? getConversationById(interaction.conversationId) : undefined
            if (answer && conversation && !conversation.messages.some((message) => message.id === answer.id)) {
              const saved = saveConversation({
                ...conversation,
                messages: [...conversation.messages, answer],
                updatedAt: Date.now()
              }, conversation.projectId)
              broadcastConversationChange(saved.id, 'saved', saved)
            }
          }
          return response
        },
        // Read the live mode so a switch in the composer applies to the very
        // next tool call of this running task.
        () => resolveAgentPermissionMode(request.conversationId)
      )
      active.controller.signal.throwIfAborted()
      } // end harness else-branch
      result = stampResultActivities(result)
      const saved = saveWorkspaceAgentResult(request, result, requestStartedAt, run.id)
      if (!saved) {
        active.controller.abort()
        throw active.controller.signal.reason
      }
      endActivity()
      broadcastConversationChange(saved.id, 'saved', saved)
      void maybeUpdateProjectMemory(saved)
      const durationMs = Date.now() - requestStartedAt
      if (result.plan.status === 'succeeded') {
        const userMessage = latestUserRequestMessage(request.messages)
        if (userMessage) removeWorkspaceCheckpoint(saved.id, workspaceTaskId(userMessage.id, request.goalId))
        try { removeResumeSnapshot(getDataLocationInfo().activePath, saved.id) } catch (error) { writeMainLog('Could not remove workspace resume snapshot', error) }
        writeMainLog(
          `Workspace request completed: conversation=${request.conversationId}, durationMs=${durationMs}, changedFiles=${result.changedFiles.length}.`
        )
        runLedger.record(run.id, 'run_succeeded', 'succeeded', {
          durationMs,
          changedFiles: result.changedFiles.length,
          savedCharacters: result.contextSavings?.savedCharacters ?? 0
        })
        notifyRunOutcome('succeeded', request.settings.language, undefined, result.changedFiles.length)
      } else if (result.plan.status === 'waiting') {
        const reason = result.plan.verification || 'Workspace goal is waiting for your input'
        writeMainLog(
          `Workspace request paused waiting for input: conversation=${request.conversationId}, durationMs=${durationMs}, changedFiles=${result.changedFiles.length}.`
        )
        runLedger.record(run.id, 'run_waiting', 'waiting', {
          durationMs,
          changedFiles: result.changedFiles.length
        })
        notifyRunOutcome('waiting', request.settings.language, reason, result.changedFiles.length)
      } else {
        const reason = result.plan.verification || 'Workspace goal did not pass completion verification'
        writeMainLog(
          `Workspace request returned an incomplete goal: conversation=${request.conversationId}, durationMs=${durationMs}, changedFiles=${result.changedFiles.length}.`
        )
        runLedger.record(run.id, 'run_failed', 'failed', {
          durationMs,
          changedFiles: result.changedFiles.length,
          errorCategory: 'goal_incomplete',
          error: reason
        })
        notifyRunOutcome('failed', request.settings.language, reason, result.changedFiles.length)
      }
      return saved
    } catch (error) {
      if (active.controller.signal.aborted) {
        const isCurrent = isCurrentActiveResponse(active.key, active.controller)
        endActivity()
        writeMainLog(
          `Workspace request ${isCurrent ? 'cancelled' : 'replaced'}: conversation=${request.conversationId}, durationMs=${Date.now() - requestStartedAt}.`
        )
        runLedger.record(run.id, 'run_stopped', 'stopped', {
          reason: isCurrent ? 'cancelled' : 'replaced',
          durationMs: Date.now() - requestStartedAt
        })
        throw new Error('任务已停止')
      }
      const message = error instanceof Error ? error.message : String(error)
      endActivity(message)
      writeMainLog(
        `Workspace request failed: conversation=${request.conversationId}, durationMs=${Date.now() - requestStartedAt}, category=${getErrorCategory(error)}.`,
        error
      )
      runLedger.record(run.id, 'run_failed', 'failed', {
        durationMs: Date.now() - requestStartedAt,
        errorCategory: getErrorCategory(error),
        error: message
      })
      notifyRunOutcome('failed', request.settings.language, message)
      throw error
    } finally {
      activeWorkspaceRuns.delete(request.conversationId)
      if (powerBlockerId !== undefined) powerSaveBlocker.stop(powerBlockerId)
      releaseActiveResponse(active.key, active.controller)
    }
  })
  ipcMain.handle('workspace:check-execution', (_, rootPath: string, options: import('../shared/types').WorkspaceDiagnosticOptions) => storageTasks.run(async () => {
    rootPath = resolveCurrentDataPath(rootPath)
    if (!rootPath || !options || !['sandbox', 'host'].includes(options.executionMode) || typeof options.sandboxNetwork !== 'boolean') throw new Error('Invalid execution check settings')
    const { diagnoseWorkspaceExecution } = await import('./workspaceDiagnostics')
    return diagnoseWorkspaceExecution(rootPath, options)
  }))
  ipcMain.handle('workspace:agent-settings-status', async (_, rootPath: string) => {
    rootPath = resolveCurrentDataPath(rootPath)
    const { workspaceVault } = await import('./workspaceSecrets')
    const { sandboxStatus } = await import('./workspaceSandbox')
    const { loadWorkspaceEnvExampleNames } = await import('./workspaceAgentPolicy')
    const { inspectHarnessRuntime, probeNodeVersion, nodeMajorFromVersion } = await import('./workspaceHarness')
    const [vault, sandbox, suggestedNames] = await Promise.all([workspaceVault().status(rootPath), sandboxStatus(), loadWorkspaceEnvExampleNames(rootPath).catch(() => [])])
    const harnessInfo = inspectHarnessRuntime()
    const harnessNodeVersion = harnessInfo.nodePath ? probeNodeVersion(harnessInfo.nodePath) : undefined
    const harness: import('../shared/types').HarnessRuntimeStatus = {
      installed: harnessInfo.available && nodeMajorFromVersion(harnessNodeVersion || '') >= 24,
      ...(harnessNodeVersion ? { nodeVersion: harnessNodeVersion } : {}),
      ...(harnessInfo.reason ? { reason: harnessInfo.reason } : {})
    }
    return { ...vault, sandbox, suggestedNames, harness }
  })
  ipcMain.handle('workspace:save-variables', (_, rootPath: string, updates: unknown) => storageTasks.run(async () => {
    rootPath = resolveCurrentDataPath(rootPath)
    const { workspaceVault } = await import('./workspaceSecrets')
    await workspaceVault().update(rootPath, updates)
  }))
  ipcMain.handle('workspace:reveal-file', async (_, rootPath: string, relativePath: string) => {
    rootPath = resolveCurrentDataPath(rootPath)
    const { resolveWorkspaceItem } = await import('./workspaceAgent')
    const filePath = await resolveWorkspaceItem(rootPath, relativePath)
    shell.showItemInFolder(filePath)
  })
  ipcMain.handle('workspace:open-directory', async (_, rootPath: string) => {
    rootPath = resolveCurrentDataPath(rootPath)
    const { resolveWorkspaceItem } = await import('./workspaceAgent')
    const directoryPath = await resolveWorkspaceItem(rootPath, '.')
    const error = await shell.openPath(directoryPath)
    if (error) throw new Error(error)
  })
  ipcMain.handle('agent:get-runs', () => getAgentRunLedger().snapshot())
  ipcMain.handle('workspace:remove-checkpoint', (_, conversationId: string) => {
    removeWorkspaceCheckpoint(conversationId)
  })
  ipcMain.handle('attachment:screenshot', (event) => captureScreenshotForWindow(BrowserWindow.fromWebContents(event.sender)))
  ipcMain.handle('clipboard:copy-image', (_, dataUrl: string) => copyImageDataUrlToClipboard(dataUrl))
  ipcMain.handle('clipboard:copy-mermaid-png', (_, svg: unknown) => copyMermaidSvgAsPng(svg))
  ipcMain.handle('clipboard:copy-svg', (_, svg: string) => copySvgToClipboard(svg))
  ipcMain.handle('image:save-as', (event, request: ImageSaveRequest) =>
    saveImageAsForWindow(BrowserWindow.fromWebContents(event.sender), request))
  ipcMain.on('response:cancel', (_, conversationId: string) => cancelActiveResponse(conversationId))

  ipcMain.on('chat:stream', async (event, request) => {
    const requestStartedAt = Date.now()
    const requestKey = `${request.purpose ?? 'reply'}:${request.targetMessageId ?? 'main'}`
    const runLedger = getAgentRunLedger()
    const run = runLedger.start({
      kind: 'chat',
      conversationId: request.conversationId,
      requestKey,
      providerId: request.provider.id,
      modelId: request.provider.defaultModel,
      details: {
        messageCount: request.messages.length,
        purpose: request.purpose ?? 'chat',
        webSearch: Boolean(request.webSearchEnabled),
        webSearchMode: request.webSearchMode ?? 'legacy'
      }
    })
    runLedger.record(run.id, 'context_prepared', 'planning', {
      messages: request.messages.length
    })
    const active = registerActiveResponse(
      'chat',
      request.conversationId,
      requestKey
    )
    const chunkBase = {
      conversationId: request.conversationId,
      purpose: request.purpose,
      targetMessageId: request.targetMessageId
    }
    let inputTokens = 0
    let outputTokens = 0
    let totalTokens = 0
    let finishReason = ''
    let isTruncated = false
    let contextSavings: ContextSavings | undefined
    let effectiveRequest: ChatRequest = request
    let fallbackWarning = ''
    let modelAttempt = 0
    recordThemeRequestUsage(isOfficialGllmApiProvider(request.provider))
    writeMainLog(
      `Chat request started: conversation=${request.conversationId}, provider=${request.provider.id}, model=${request.provider.defaultModel}, messages=${request.messages.length}, webSearchMode=${request.webSearchMode ?? 'legacy'}, webSearch=${Boolean(request.webSearchEnabled)}, purpose=${request.purpose ?? 'chat'}.`
    )
    broadcastChatActivity({ conversationId: request.conversationId, active: true })

    try {
      const prepared = await prepareProviderRequestModel(request)
      effectiveRequest = prepared.request
      if (prepared.fallbackFrom) {
        fallbackWarning = mainT('main.provider.modelUnavailableFallback', request.settings.language, {
          model: prepared.fallbackFrom,
          fallback: effectiveRequest.provider.defaultModel
        })
      }

      void trackTelemetryEvent('chat_started', getChatTelemetryProperties(effectiveRequest))
      let modelFallbackRetried = false
      while (true) {
        try {
          modelAttempt += 1
          runLedger.record(run.id, 'model_request_started', 'running_model', {
            attempt: modelAttempt,
            model: effectiveRequest.provider.defaultModel
          })
          for await (const chunk of streamGllmChat(effectiveRequest, active.controller.signal, (diagnostic) => {
            writeMainLog(
              `Chat diagnostic: conversation=${request.conversationId}, stage=${diagnostic.stage}, outcome=${diagnostic.outcome}, details=${JSON.stringify(diagnostic.details ?? {})}.`
            )
          })) {
            if (chunk.usage) {
              inputTokens = chunk.usage.inputTokens
              outputTokens = chunk.usage.outputTokens
              totalTokens = chunk.usage.totalTokens
            }
            if (chunk.finishReason) finishReason = chunk.finishReason
            if (chunk.isTruncated) isTruncated = true
            if (chunk.contextSavings) contextSavings = chunk.contextSavings
            event.sender.send('chat:chunk', {
              ...chunkBase,
              content: chunk.content ?? '',
              reasoningContent: chunk.reasoningContent,
              usage: chunk.usage,
              webSearch: chunk.webSearch,
              finishReason: chunk.finishReason,
              isTruncated: chunk.isTruncated
            })
          }
          break
        } catch (error) {
          if (modelFallbackRetried || !isOfficialGllmApiProvider(effectiveRequest.provider) || !isModelNotFoundError(error)) {
            throw error
          }

          const failedModel = effectiveRequest.provider.defaultModel
          const refreshed = await prepareProviderRequestModel(effectiveRequest, true)
          if (refreshed.request.provider.defaultModel === failedModel) throw error

          effectiveRequest = refreshed.request
          modelFallbackRetried = true
          runLedger.record(run.id, 'model_retrying', 'retrying', {
            attempt: modelAttempt + 1,
            reason: 'model_unavailable',
            previousModel: failedModel,
            fallbackModel: effectiveRequest.provider.defaultModel
          })
          fallbackWarning = mainT('main.provider.modelUnavailableFallback', request.settings.language, {
            model: failedModel,
            fallback: effectiveRequest.provider.defaultModel
          })
        }
      }
      void trackTelemetryEvent('chat_completed', {
        ...getChatTelemetryProperties(effectiveRequest),
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        total_tokens: totalTokens,
        finish_reason: finishReason || 'unknown',
        truncated: isTruncated
      })
      runLedger.record(run.id, 'model_request_completed', 'planning', {
        attempt: modelAttempt,
        finishReason: finishReason || 'unknown'
      })
      if (!isCurrentActiveResponse(active.key, active.controller)) {
        runLedger.record(run.id, 'run_stopped', 'stopped', {
          reason: 'replaced',
          durationMs: Date.now() - requestStartedAt
        })
        return
      }
      writeMainLog(
        `Chat request completed: conversation=${request.conversationId}, durationMs=${Date.now() - requestStartedAt}, inputTokens=${inputTokens}, outputTokens=${outputTokens}, finishReason=${finishReason || 'unknown'}.`
      )
      runLedger.record(run.id, 'run_succeeded', 'succeeded', {
        durationMs: Date.now() - requestStartedAt,
        inputTokens,
        outputTokens,
        totalTokens,
        finishReason: finishReason || 'unknown',
        truncated: isTruncated,
        savedCharacters: contextSavings?.savedCharacters ?? 0
      })
      broadcastChatActivity({ conversationId: request.conversationId, active: false })
      event.sender.send('chat:chunk', {
        ...chunkBase,
        content: '',
        done: true,
        finishReason: finishReason || undefined,
        isTruncated,
        contextSavings,
        warning: [fallbackWarning, isTruncated ? buildTruncationWarning(effectiveRequest, finishReason) : '']
          .filter(Boolean)
          .join('\n') || undefined
      })
    } catch (error) {
      if (active.controller.signal.aborted) {
        const isCurrent = isCurrentActiveResponse(active.key, active.controller)
        if (isCurrent) {
          broadcastChatActivity({ conversationId: request.conversationId, active: false })
          event.sender.send('chat:chunk', {
            ...chunkBase,
            content: '',
            done: true,
            cancelled: true,
            warning: mainT('workspace.generationStopped', request.settings.language)
          })
        }
        writeMainLog(
          `Chat request ${isCurrent ? 'cancelled' : 'replaced'}: conversation=${request.conversationId}, durationMs=${Date.now() - requestStartedAt}.`
        )
        runLedger.record(run.id, 'run_stopped', 'stopped', {
          reason: isCurrent ? 'cancelled' : 'replaced',
          durationMs: Date.now() - requestStartedAt
        })
        return
      }
      const message = error instanceof Error ? error.message : String(error)
      void trackTelemetryEvent('chat_failed', {
        ...getChatTelemetryProperties(effectiveRequest),
        error_category: getErrorCategory(error)
      })
      if (isCurrentActiveResponse(active.key, active.controller)) {
        broadcastChatActivity({ conversationId: request.conversationId, active: false, error: message })
        event.sender.send('chat:chunk', { ...chunkBase, content: '', done: true, error: message })
      }
      writeMainLog(
        `Chat request failed: conversation=${request.conversationId}, durationMs=${Date.now() - requestStartedAt}, category=${getErrorCategory(error)}.`,
        error
      )
      runLedger.record(run.id, 'model_request_failed', 'planning', {
        attempt: modelAttempt,
        errorCategory: getErrorCategory(error)
      })
      runLedger.record(run.id, 'run_failed', 'failed', {
        durationMs: Date.now() - requestStartedAt,
        errorCategory: getErrorCategory(error),
        error: message
      })
    } finally {
      releaseActiveResponse(active.key, active.controller)
    }
  })

  setupTray()
  isMainProcessReady = true
  if (pendingDeepLink) {
    const link = pendingDeepLink
    pendingDeepLink = null
    showMainWindowForDeepLink(link, 'startup')
  } else {
    createWindow()
  }
  const startupBackgroundTimer = setTimeout(() => {
    void refreshStaleOfficialProviderCatalogs()
    void trackTelemetryEvent('app_started')
  }, 1_500)
  startupBackgroundTimer.unref?.()
  autoUpdateManager.scheduleAutomaticChecks()

  screen.on('display-metrics-changed', () => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized()) {
      const display = screen.getDisplayMatching(mainWindow.getBounds())
      const current: TitleBarDisplayState = { displayId: display.id, scaleFactor: display.scaleFactor }
      if (shouldRefreshTitleBarOverlay(lastTitleBarDisplay, current)) {
        applyNativeWindowColors(getSettings())
      }
      lastTitleBarDisplay = current
    }
    if (floatingLogoWindow?.isVisible()) {
      setFloatingLogoBounds(getFloatingLogoBounds())
      positionFloatingMascotHint()
    }
  })

  app.on('activate', () => {
    const window = createWindow()
    if (process.platform === 'darwin') app.focus({ steal: true })
    window.restore()
    window.show()
    window.focus()
  })
})

app.on('before-quit', event => {
  isQuitting = true
  void mcpRuntimeManager.closeAll()
  clearFloatingMascotHintSchedule()
  if (floatingMascotHintHideTimer) clearTimeout(floatingMascotHintHideTimer)
  const overlayCleanup = disposeAllBrowserCdpSessions()
  if (overlayCleanup) {
    event.preventDefault()
    void Promise.race([overlayCleanup, new Promise(resolve => setTimeout(resolve, 800))]).finally(() => app.quit())
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) app.quit()
})
