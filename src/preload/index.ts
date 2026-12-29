/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { contextBridge, ipcRenderer, webUtils } from 'electron'

import type {
  ActiveSessionState,
  ApiProvider,
  AppUpdateInfo,
  AppSettings,
  AppStateSnapshot,
  AttachmentKind,
  Assistant,
  AssistantMemory,
  AssistantSuggestion,
  AssistantSuggestionRequest,
  ChatChunk,
  ChatActivityEvent,
  ChatRequest,
  ClipboardAttachmentInput,
  ComposerSessionTarget,
  Conversation,
  ConversationWorkspace,
  ConversationChangeEvent,
  ConversationSearchRequest,
  ConversationSearchResponse,
  DataArchiveResult,
  DataLocationChangeResult,
  DataLocationInfo,
  DeepLinkHandoffStatusEvent,
  FloatingMascotHintEvent,
  FloatingMascotSkin,
  KnowledgeNote,
  LegalDocument,
  LocalTaskPlan,
  LocalTaskProgress,
  LocalTaskResult,
  MainConversationOpenRequest,
  ImageSaveRequest,
  McpTestResult,
  PreparedAttachment,
  Project,
  ProviderCheckResult,
  SkillConfig,
  AssistantCapabilitiesChange,
  ConversationSkillInstallationResult,
  ThemeEntitlementResult,
  ToolConfig,
  WorkspaceAgentProgress,
  WorkspaceAgentRequest,
  WorkspaceApprovalPrompt
} from '../shared/types'

let pendingDeepLinkHandoffStatus: DeepLinkHandoffStatusEvent | null = null
const deepLinkHandoffStatusListeners = new Set<(status: DeepLinkHandoffStatusEvent) => void>()
let pendingMainConversationOpenRequest: MainConversationOpenRequest | null = null
const mainConversationOpenListeners = new Set<(request: MainConversationOpenRequest) => void>()
let pendingAutoResumeIds: string[] | null = null
const autoResumeListeners = new Set<(conversationIds: string[]) => void>()
let pendingQuickComposerTarget: ComposerSessionTarget | null = null
let pendingMainComposerTarget: ComposerSessionTarget | null = null
const quickComposerTargetListeners = new Set<(target: ComposerSessionTarget) => void>()
const mainComposerTargetListeners = new Set<(target: ComposerSessionTarget) => void>()

ipcRenderer.on('deep-link:handoff-status', (_event, status: DeepLinkHandoffStatusEvent) => {
  if (deepLinkHandoffStatusListeners.size === 0) {
    pendingDeepLinkHandoffStatus = status
    return
  }
  for (const listener of deepLinkHandoffStatusListeners) listener(status)
})

ipcRenderer.on('conversation:open-in-main', (_event, request: MainConversationOpenRequest) => {
  if (mainConversationOpenListeners.size === 0) {
    pendingMainConversationOpenRequest = request
    return
  }
  for (const listener of mainConversationOpenListeners) listener(request)
})

ipcRenderer.on('workspace-agent:auto-resume', (_event, conversationIds: string[]) => {
  if (autoResumeListeners.size === 0) {
    pendingAutoResumeIds = conversationIds
    return
  }
  for (const listener of autoResumeListeners) listener(conversationIds)
})

ipcRenderer.on('composer:open-in-quick', (_event, target: ComposerSessionTarget) => {
  if (quickComposerTargetListeners.size === 0) {
    pendingQuickComposerTarget = target
    return
  }
  for (const listener of quickComposerTargetListeners) listener(target)
})

ipcRenderer.on('composer:open-in-main', (_event, target: ComposerSessionTarget) => {
  if (mainComposerTargetListeners.size === 0) {
    pendingMainComposerTarget = target
    return
  }
  for (const listener of mainComposerTargetListeners) listener(target)
})

const api = {
  platform: process.platform,
  getState: (): Promise<AppStateSnapshot> => ipcRenderer.invoke('app:get-state'),
  getGllmConnectionState: (): Promise<DeepLinkHandoffStatusEvent> => ipcRenderer.invoke('gllm:connection-state'),
  connectGllm: (): Promise<DeepLinkHandoffStatusEvent> => ipcRenderer.invoke('gllm:connect'),
  retryGllmConnection: (): Promise<DeepLinkHandoffStatusEvent> => ipcRenderer.invoke('gllm:connect-retry'),
  cancelGllmConnection: (): Promise<DeepLinkHandoffStatusEvent> => ipcRenderer.invoke('gllm:connect-cancel'),
  getGllmAccount: (): Promise<import('../shared/types').GllmAccountState> => ipcRenderer.invoke('gllm:account'),
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  getAppUpdateState: (): Promise<AppUpdateInfo> => ipcRenderer.invoke('app:get-update-state'),
  checkForUpdates: (): Promise<AppUpdateInfo> => ipcRenderer.invoke('app:check-for-updates'),
  downloadAppUpdate: (): Promise<AppUpdateInfo> => ipcRenderer.invoke('app:download-update'),
  installAppUpdate: (): Promise<boolean> => ipcRenderer.invoke('app:install-update'),
  openDownloadPage: (): Promise<void> => ipcRenderer.invoke('app:open-download-page'),
  openLegalDocument: (document: LegalDocument): Promise<void> =>
    ipcRenderer.invoke('app:open-legal-document', document),
  saveSettings: (settings: AppSettings): Promise<AppSettings> => ipcRenderer.invoke('settings:save', settings),
  saveProvider: (provider: ApiProvider): Promise<ApiProvider> => ipcRenderer.invoke('provider:save', provider),
  deleteProvider: (id: string): Promise<void> => ipcRenderer.invoke('provider:delete', id),
  checkProvider: (provider: ApiProvider): Promise<ProviderCheckResult> => ipcRenderer.invoke('provider:check', provider),
  checkThemeEntitlement: (): Promise<ThemeEntitlementResult> =>
    ipcRenderer.invoke('provider:check-theme-entitlement'),
  refreshProviderModels: (provider: ApiProvider): Promise<ApiProvider> =>
    ipcRenderer.invoke('provider:refresh-models', provider),
  setActiveProjectId: (id: string): Promise<AppStateSnapshot> => ipcRenderer.invoke('project:set-active', id),
  saveProject: (project: Project): Promise<{ saved: Project; state: AppStateSnapshot }> =>
    ipcRenderer.invoke('project:save', project),
  chooseWorkspaceDirectory: (): Promise<string | null> => ipcRenderer.invoke('project:choose-workspace'),
  chooseImportFolder: (): Promise<string | null> => ipcRenderer.invoke('workspace:choose-import-folder'),
  createAgentWorkspace: (): Promise<string> => ipcRenderer.invoke('desktop:create-workspace'),
  ensureConversationWorkspace: (conversationId: string, projectId?: string): Promise<ConversationWorkspace> => ipcRenderer.invoke('workspace:ensure-conversation', conversationId, projectId),
  pathForFile: (file: File): string => webUtils.getPathForFile(file),
  describeDroppedPath: (path: string): Promise<import('../shared/types').DroppedPathInfo> => ipcRenderer.invoke('workspace:describe-dropped-path', path),
  listWorkspaceFiles: (root: string, path = '.'): Promise<{ entries: import('../shared/types').WorkspaceFileEntry[]; truncated: boolean }> => ipcRenderer.invoke('workspace:list-files', root, path),
  attachWorkspaceFile: (root: string, path: string): Promise<PreparedAttachment> => ipcRenderer.invoke('workspace:attach-file', root, path),
  importWorkspaceAttachments: (root: string, attachments: PreparedAttachment[]): Promise<PreparedAttachment[]> => ipcRenderer.invoke('workspace:import-attachments', root, attachments),
  importWorkspaceFolder: (root: string, source: string): Promise<import('../shared/types').WorkspaceFolderImportResult> => ipcRenderer.invoke('workspace:import-folder', root, source),
  unlinkWorkspaceFolder: (root: string, sourcePath: string, relativePath?: string): Promise<void> => ipcRenderer.invoke('workspace:unlink-folder', root, sourcePath, relativePath),
  onStorageLocationChanged: (listener: (state: AppStateSnapshot, previousRoot: string) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: AppStateSnapshot, previousRoot: string) => listener(state, previousRoot)
    ipcRenderer.on('storage:location-changed', handler)
    return () => ipcRenderer.removeListener('storage:location-changed', handler)
  },
  checkComputerAccessibility: (prompt = false): Promise<boolean | null> => ipcRenderer.invoke('desktop:check-accessibility', prompt),
  closeAgentBrowser: (conversationId: string): Promise<void> => ipcRenderer.invoke('desktop:close-browser', conversationId),
  isAgentBrowserOpen: (conversationId: string): Promise<boolean> => ipcRenderer.invoke('desktop:browser-status', conversationId),
  showAgentBrowser: (conversationId: string): Promise<boolean> => ipcRenderer.invoke('desktop:show-browser', conversationId),
  onAgentBrowserChanged: (listener: (conversationId: string, open: boolean) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, conversationId: string, open: boolean) => listener(conversationId, open)
    ipcRenderer.on('desktop:browser-changed', handler)
    return () => ipcRenderer.removeListener('desktop:browser-changed', handler)
  },
  getBrowserAgentControl: (conversationId?: string): Promise<import('../shared/browserAgentEvents').BrowserAgentControlState | null> =>
    ipcRenderer.invoke('browser-agent:control-state', conversationId),
  commandBrowserAgent: (conversationId: string, command: import('../shared/browserAgentEvents').BrowserAgentCommand): Promise<import('../shared/browserAgentEvents').BrowserAgentControlState> =>
    ipcRenderer.invoke('browser-agent:control', { conversationId, command }),
  onBrowserAgentControlChanged: (listener: (state: import('../shared/browserAgentEvents').BrowserAgentControlState) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: import('../shared/browserAgentEvents').BrowserAgentControlState) => listener(state)
    ipcRenderer.on('browser-agent:control-changed', handler)
    return () => ipcRenderer.removeListener('browser-agent:control-changed', handler)
  },
  getBrowserConnectionStatus: (): Promise<import('../shared/browserConnection').BrowserConnectionSettings & { connected: boolean; detail: string; endpoint?: string; profileDir?: string }> =>
    ipcRenderer.invoke('browser-connection:status'),
  openChromeRemoteDebugging: (): Promise<boolean> => ipcRenderer.invoke('browser-connection:open-chrome-debugging'),
  launchUserBrowser: (port?: number): Promise<{ executable: string; profileDir: string; port: number }> =>
    ipcRenderer.invoke('browser-connection:launch-user-browser', port),
  runWorkspaceAgent: (request: WorkspaceAgentRequest): Promise<Conversation> =>
    ipcRenderer.invoke('workspace-agent:run', request),
  revealWorkspaceFile: (rootPath: string, relativePath: string): Promise<void> =>
    ipcRenderer.invoke('workspace:reveal-file', rootPath, relativePath),
  checkWorkspaceExecution: (rootPath: string, options: import('../shared/types').WorkspaceDiagnosticOptions): Promise<import('../shared/types').WorkspaceDiagnosticResult> => ipcRenderer.invoke('workspace:check-execution', rootPath, options),
  getWorkspaceAgentSettings: (rootPath: string): Promise<{ encryptionAvailable: boolean; variables: Array<{ name: string; description: string; configured: boolean }>; suggestedNames: string[]; sandbox: { backend: string; available: boolean; detail: string; reason?: 'missing' | 'unverified' | 'timeout' }; harness: import('../shared/types').HarnessRuntimeStatus }> => ipcRenderer.invoke('workspace:agent-settings-status', rootPath),
  saveWorkspaceVariables: (rootPath: string, updates: Array<{ name: string; description: string; value?: string; remove?: boolean }>): Promise<void> => ipcRenderer.invoke('workspace:save-variables', rootPath, updates),
  openWorkspaceDirectory: (rootPath: string): Promise<void> =>
    ipcRenderer.invoke('workspace:open-directory', rootPath),
  getAgentRuns: (): Promise<import('../shared/types').AgentRunSnapshot> => ipcRenderer.invoke('agent:get-runs'),
  removeWorkspaceCheckpoint: (conversationId: string): Promise<void> =>
    ipcRenderer.invoke('workspace:remove-checkpoint', conversationId),
  respondWorkspaceApproval: (id: string, approved: boolean, remember?: boolean, grantScope?: 'workspace' | 'assistant'): void =>
    ipcRenderer.send('workspace-agent:approval-response', id, approved, remember, grantScope),
  listApprovalGrants: (): Promise<Array<{ root: string; rules: import('../main/approvalGrantStore').GrantedPermissionRule[] }>> =>
    ipcRenderer.invoke('approval-grants:list'),
  revokeApprovalGrant: (root: string, rule: {
    action: string
    resource: string
    scope?: string
  }): Promise<boolean> => ipcRenderer.invoke('approval-grants:revoke', root, rule),
  clearApprovalGrants: (): Promise<void> => ipcRenderer.invoke('approval-grants:clear'),
  respondWorkspaceInteraction: (response: import('../shared/types').WorkspaceInteractionResponse): void =>
    ipcRenderer.send('workspace-agent:interaction-response', response),
  cancelWorkspaceInteraction: (id: string): void =>
    ipcRenderer.send('workspace-agent:cancel-interaction', id),
  listPendingWorkspaceInteractions: (conversationId?: string): Promise<import('../shared/types').WorkspaceInteractionRequest[]> =>
    ipcRenderer.invoke('workspace-agent:pending-interactions', conversationId),
  getAgentPermissionMode: (conversationId: string): Promise<import('../shared/types').AgentPermissionMode> =>
    ipcRenderer.invoke('workspace-agent:permission-mode:get', conversationId),
  setAgentPermissionMode: (conversationId: string, mode: import('../shared/types').AgentPermissionMode): Promise<import('../shared/types').AgentPermissionModeChange> =>
    ipcRenderer.invoke('workspace-agent:permission-mode:set', { conversationId, mode }),
  acknowledgeFullAccess: (): Promise<AppSettings> =>
    ipcRenderer.invoke('workspace-agent:permission-mode:acknowledge'),
  deleteProject: (id: string): Promise<AppStateSnapshot> => ipcRenderer.invoke('project:delete', id),
  saveAssistant: (assistant: Assistant): Promise<Assistant> => ipcRenderer.invoke('assistant:save', assistant),
  exportAssistantTemplate: (id: string): Promise<string | null> => ipcRenderer.invoke('assistant:export-template', id),
  importAssistantTemplate: (): Promise<{ state: AppStateSnapshot; assistantId: string; warnings: string[] } | null> =>
    ipcRenderer.invoke('assistant:import-template'),
  reorderAssistants: (ids: string[]): Promise<Assistant[]> => ipcRenderer.invoke('assistant:reorder', ids),
  deleteAssistant: (id: string): Promise<AppStateSnapshot> => ipcRenderer.invoke('assistant:delete', id),
  suggestAssistant: (request: AssistantSuggestionRequest): Promise<AssistantSuggestion> =>
    ipcRenderer.invoke('assistant:suggest', request),
  assessGoal: (request: import('../shared/types').GoalAssessRequest): Promise<import('../shared/types').GoalAssessResult> =>
    ipcRenderer.invoke('goal:assess', request),
  saveConversation: (conversation: Conversation): Promise<Conversation> =>
    ipcRenderer.invoke('conversation:save', conversation),
  setConversationPinned: (id: string, pinned: boolean): Promise<Conversation> =>
    ipcRenderer.invoke('conversation:set-pinned', id, pinned),
  searchConversations: (request: ConversationSearchRequest): Promise<ConversationSearchResponse> =>
    ipcRenderer.invoke('conversation:search', request),
  deleteConversation: (id: string): Promise<void> => ipcRenderer.invoke('conversation:delete', id),
  saveNote: (note: KnowledgeNote): Promise<KnowledgeNote> => ipcRenderer.invoke('note:save', note),
  deleteNote: (id: string): Promise<void> => ipcRenderer.invoke('note:delete', id),
  saveMemory: (memory: AssistantMemory): Promise<AssistantMemory> => ipcRenderer.invoke('memory:save', memory),
  deleteMemory: (id: string): Promise<void> => ipcRenderer.invoke('memory:delete', id),
  getPreferences: (): Promise<import('../shared/types').PreferencePayload> => ipcRenderer.invoke('preferences:get'),
  refreshPreferences: (): Promise<import('../shared/types').PreferencePayload> => ipcRenderer.invoke('preferences:refresh'),
  updatePreference: (signal: import('../shared/preferenceSignals').PreferenceSignal): Promise<import('../shared/types').PreferencePayload> =>
    ipcRenderer.invoke('preferences:update', signal),
  addPreference: (input: { label: string; instruction: string; category?: import('../shared/preferenceSignals').PreferenceSignalCategory }): Promise<import('../shared/types').PreferencePayload> =>
    ipcRenderer.invoke('preferences:add', input),
  deletePreference: (key: string): Promise<import('../shared/types').PreferencePayload> => ipcRenderer.invoke('preferences:delete', key),
  getLocalEngine: (): Promise<import('../shared/localEngine').LocalEngineSnapshot> => ipcRenderer.invoke('local-engine:get'),
  refreshLocalEngine: (): Promise<import('../shared/localEngine').LocalEngineSnapshot> => ipcRenderer.invoke('local-engine:refresh'),
  installLocalEngine: (): Promise<import('../shared/localEngine').LocalEngineSnapshot> => ipcRenderer.invoke('local-engine:install'),
  downloadLocalModel: (id: string): Promise<import('../shared/localEngine').LocalEngineSnapshot> => ipcRenderer.invoke('local-engine:download', id),
  cancelLocalDownload: (id: string): Promise<void> => ipcRenderer.invoke('local-engine:cancel', id),
  deleteLocalModel: (id: string): Promise<import('../shared/localEngine').LocalEngineSnapshot> => ipcRenderer.invoke('local-engine:delete', id),
  setLocalEngineActiveModel: (id: string | null): Promise<import('../shared/localEngine').LocalEngineSnapshot> => ipcRenderer.invoke('local-engine:active', id),
  setLocalEngineResident: (enabled: boolean): Promise<import('../shared/localEngine').LocalEngineSnapshot> => ipcRenderer.invoke('local-engine:resident', enabled),
  setLocalModelsDirectory: (directory?: string): Promise<import('../shared/localEngine').LocalEngineSnapshot> =>
    ipcRenderer.invoke('local-engine:directory', directory),
  openLocalModelsDirectory: (): Promise<string | null> => ipcRenderer.invoke('local-engine:open-directory'),
  pickLocalModelsDirectory: (): Promise<import('../shared/localEngine').LocalEngineSnapshot | null> =>
    ipcRenderer.invoke('local-engine:pick-directory'),
  addCustomLocalModel: (input: { url?: string; name?: string; description?: string }): Promise<import('../shared/localEngine').LocalEngineSnapshot> =>
    ipcRenderer.invoke('local-engine:add-custom-model', input),
  pickCustomLocalModel: (): Promise<import('../shared/localEngine').LocalEngineSnapshot | null> =>
    ipcRenderer.invoke('local-engine:pick-custom-model'),
  onLocalEngineProgress: (listener: (event: import('../shared/localEngine').LocalEngineSnapshot) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: import('../shared/localEngine').LocalEngineSnapshot) => listener(progress)
    ipcRenderer.on('local-engine:progress', handler)
    return () => ipcRenderer.removeListener('local-engine:progress', handler)
  },
  saveTool: (tool: ToolConfig): Promise<ToolConfig> => ipcRenderer.invoke('tool:save', tool),
  testMcpTool: (tool: ToolConfig): Promise<McpTestResult> => ipcRenderer.invoke('tool:test-mcp', tool),
  deleteTool: (id: string): Promise<void> => ipcRenderer.invoke('tool:delete', id),
  saveSkill: (skill: SkillConfig): Promise<SkillConfig> => ipcRenderer.invoke('skill:save', skill),
  installSkillFromConversation: (conversation: Conversation): Promise<ConversationSkillInstallationResult> =>
    ipcRenderer.invoke('skill:install-from-conversation', conversation),
  onAssistantCapabilitiesChanged: (listener: (change: AssistantCapabilitiesChange) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, change: AssistantCapabilitiesChange) => listener(change)
    ipcRenderer.on('assistant:capabilities-changed', handler)
    return () => ipcRenderer.removeListener('assistant:capabilities-changed', handler)
  },
  deleteSkill: (id: string): Promise<void> => ipcRenderer.invoke('skill:delete', id),
  pickAttachments: (kind: AttachmentKind): Promise<PreparedAttachment[]> => ipcRenderer.invoke('attachment:pick', kind),
  preparePastedAttachments: (inputs: ClipboardAttachmentInput[]): Promise<PreparedAttachment[]> =>
    ipcRenderer.invoke('attachment:prepare-pasted', inputs),
  prepareLocalFileTask: (request: string, attachmentIds: string[]): Promise<LocalTaskPlan> =>
    ipcRenderer.invoke('local-task:prepare', request, attachmentIds),
  executeLocalFileTask: (planId: string): Promise<LocalTaskResult> => ipcRenderer.invoke('local-task:execute', planId),
  cancelLocalFileTask: (planId: string): Promise<void> => ipcRenderer.invoke('local-task:cancel', planId),
  openLocalTaskOutput: (planId: string): Promise<void> => ipcRenderer.invoke('local-task:open-output', planId),
  captureScreenshot: (): Promise<PreparedAttachment | null> => ipcRenderer.invoke('attachment:screenshot'),
  copyImageToClipboard: (dataUrl: string): Promise<void> => ipcRenderer.invoke('clipboard:copy-image', dataUrl),
  copyMermaidSvgToPng: (svg: string): Promise<void> => ipcRenderer.invoke('clipboard:copy-mermaid-png', svg),
  copySvgToClipboard: (svg: string): Promise<void> => ipcRenderer.invoke('clipboard:copy-svg', svg),
  saveImageAs: (request: ImageSaveRequest): Promise<string | null> => ipcRenderer.invoke('image:save-as', request),
  getDataLocation: (): Promise<DataLocationInfo> => ipcRenderer.invoke('storage:get-data-location'),
  assertDataDirectoryIdle: (): Promise<void> => ipcRenderer.invoke('storage:assert-idle'),
  openDataDirectory: (): Promise<void> => ipcRenderer.invoke('storage:open-data-directory'),
  openLogDirectory: (): Promise<void> => ipcRenderer.invoke('app:open-log-directory'),
  exportDiagnostics: (): Promise<string | null> => ipcRenderer.invoke('app:export-diagnostics'),
  chooseDataDirectory: (): Promise<DataLocationChangeResult | null> => ipcRenderer.invoke('storage:choose-data-directory'),
  chooseExistingDataDirectory: (): Promise<DataLocationChangeResult | null> =>
    ipcRenderer.invoke('storage:choose-existing-data-directory'),
  resetDataDirectory: (): Promise<DataLocationChangeResult> => ipcRenderer.invoke('storage:reset-data-directory'),
  exportDataArchive: (): Promise<DataArchiveResult | null> => ipcRenderer.invoke('storage:export-data-archive'),
  importDataArchive: (): Promise<DataArchiveResult | null> => ipcRenderer.invoke('storage:import-data-archive'),
  relaunchApp: (): Promise<void> => ipcRenderer.invoke('app:relaunch'),
  quitApp: (): Promise<void> => ipcRenderer.invoke('app:quit'),
  showMainWindow: (request?: MainConversationOpenRequest, composerTarget?: ComposerSessionTarget): Promise<void> =>
    ipcRenderer.invoke('app:show-main-window', request, composerTarget),
  showQuickPanel: (): Promise<void> => ipcRenderer.invoke('app:show-quick-panel'),
  hideQuickPanel: (): Promise<void> => ipcRenderer.invoke('app:hide-quick-panel'),
  getMainComposerTarget: (): Promise<ComposerSessionTarget | null> => ipcRenderer.invoke('composer:get-main-target'),
  setMainComposerTarget: (target: ComposerSessionTarget): void => ipcRenderer.send('composer:main-target', target),
  setQuickComposerTarget: (target: ComposerSessionTarget): void => ipcRenderer.send('composer:quick-target', target),
  showFloatingLogoMenu: (): Promise<void> => ipcRenderer.invoke('app:show-floating-logo-menu'),
  getFloatingMascotSkin: (): Promise<FloatingMascotSkin> => ipcRenderer.invoke('app:get-floating-mascot-skin'),
  getFloatingMascotHint: (): Promise<FloatingMascotHintEvent | null> => ipcRenderer.invoke('app:get-floating-mascot-hint'),
  beginFloatingLogoDrag: (): void => ipcRenderer.send('app:floating-logo-drag-start'),
  moveFloatingLogoDrag: (): void => ipcRenderer.send('app:floating-logo-drag-move'),
  endFloatingLogoDrag: (): void => ipcRenderer.send('app:floating-logo-drag-end'),
  getActiveAssistantId: (): Promise<string> => ipcRenderer.invoke('assistant:get-active'),
  setActiveAssistantId: (id: string): Promise<string> => ipcRenderer.invoke('assistant:set-active', id),
  setActiveSession: (session: ActiveSessionState): Promise<ActiveSessionState> => ipcRenderer.invoke('session:set-active', session),
  streamChat: (request: ChatRequest): void => ipcRenderer.send('chat:stream', request),
  cancelResponse: (conversationId: string): void => ipcRenderer.send('response:cancel', conversationId),
  onSettingsChanged: (listener: (settings: AppSettings) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, settings: AppSettings) => listener(settings)
    ipcRenderer.on('settings:changed', handler)
    return () => ipcRenderer.removeListener('settings:changed', handler)
  },
  onAppUpdateStatus: (listener: (status: AppUpdateInfo) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, status: AppUpdateInfo) => listener(status)
    ipcRenderer.on('app:update-status', handler)
    return () => ipcRenderer.removeListener('app:update-status', handler)
  },
  onProvidersChanged: (listener: (providers: ApiProvider[]) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, providers: ApiProvider[]) => listener(providers)
    ipcRenderer.on('providers:changed', handler)
    return () => ipcRenderer.removeListener('providers:changed', handler)
  },
  onDeepLinkHandoffStatus: (listener: (status: DeepLinkHandoffStatusEvent) => void): (() => void) => {
    deepLinkHandoffStatusListeners.add(listener)
    if (pendingDeepLinkHandoffStatus) {
      const pending = pendingDeepLinkHandoffStatus
      pendingDeepLinkHandoffStatus = null
      queueMicrotask(() => {
        if (deepLinkHandoffStatusListeners.has(listener)) listener(pending)
      })
    }
    return () => deepLinkHandoffStatusListeners.delete(listener)
  },
  onMainConversationOpenRequested: (listener: (request: MainConversationOpenRequest) => void): (() => void) => {
    mainConversationOpenListeners.add(listener)
    if (pendingMainConversationOpenRequest) {
      const pending = pendingMainConversationOpenRequest
      pendingMainConversationOpenRequest = null
      queueMicrotask(() => {
        if (mainConversationOpenListeners.has(listener)) listener(pending)
      })
    }
    return () => mainConversationOpenListeners.delete(listener)
  },
  onQuickComposerTargetRequested: (listener: (target: ComposerSessionTarget) => void): (() => void) => {
    quickComposerTargetListeners.add(listener)
    if (pendingQuickComposerTarget) {
      const pending = pendingQuickComposerTarget
      pendingQuickComposerTarget = null
      queueMicrotask(() => {
        if (quickComposerTargetListeners.has(listener)) listener(pending)
      })
    }
    return () => quickComposerTargetListeners.delete(listener)
  },
  onMainComposerTargetRequested: (listener: (target: ComposerSessionTarget) => void): (() => void) => {
    mainComposerTargetListeners.add(listener)
    if (pendingMainComposerTarget) {
      const pending = pendingMainComposerTarget
      pendingMainComposerTarget = null
      queueMicrotask(() => {
        if (mainComposerTargetListeners.has(listener)) listener(pending)
      })
    }
    return () => mainComposerTargetListeners.delete(listener)
  },
  onActiveAssistantChanged: (listener: (id: string) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, id: string) => listener(id)
    ipcRenderer.on('assistant:active-changed', handler)
    return () => ipcRenderer.removeListener('assistant:active-changed', handler)
  },
  onChatChunk: (listener: (chunk: ChatChunk) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, chunk: ChatChunk) => listener(chunk)
    ipcRenderer.on('chat:chunk', handler)
    return () => ipcRenderer.removeListener('chat:chunk', handler)
  },
  onChatActivity: (listener: (activity: ChatActivityEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, activity: ChatActivityEvent) => listener(activity)
    ipcRenderer.on('chat:activity', handler)
    return () => ipcRenderer.removeListener('chat:activity', handler)
  },
  onFloatingMascotSkinChanged: (listener: (skin: FloatingMascotSkin) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, skin: FloatingMascotSkin) => listener(skin)
    ipcRenderer.on('floating-mascot:skin-changed', handler)
    return () => ipcRenderer.removeListener('floating-mascot:skin-changed', handler)
  },
  onFloatingMascotHint: (listener: (hint: FloatingMascotHintEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, hint: FloatingMascotHintEvent) => listener(hint)
    ipcRenderer.on('floating-mascot:hint', handler)
    return () => ipcRenderer.removeListener('floating-mascot:hint', handler)
  },
  onLocalTaskProgress: (listener: (progress: LocalTaskProgress) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: LocalTaskProgress) => listener(progress)
    ipcRenderer.on('local-task:progress', handler)
    return () => ipcRenderer.removeListener('local-task:progress', handler)
  },
  onWorkspaceAgentProgress: (listener: (progress: WorkspaceAgentProgress) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: WorkspaceAgentProgress) => listener(progress)
    ipcRenderer.on('workspace-agent:progress', handler)
    return () => ipcRenderer.removeListener('workspace-agent:progress', handler)
  },
  onWorkspaceApprovalRequested: (listener: (prompt: WorkspaceApprovalPrompt) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, prompt: WorkspaceApprovalPrompt) => listener(prompt)
    ipcRenderer.on('workspace-agent:approval-requested', handler)
    return () => ipcRenderer.removeListener('workspace-agent:approval-requested', handler)
  },
  onWorkspaceInteractionRequested: (listener: (request: import('../shared/types').WorkspaceInteractionRequest) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, request: import('../shared/types').WorkspaceInteractionRequest) => listener(request)
    ipcRenderer.on('workspace-agent:interaction-requested', handler)
    return () => ipcRenderer.removeListener('workspace-agent:interaction-requested', handler)
  },
  onWorkspaceInteractionResolved: (listener: (payload: { id: string; response: import('../shared/types').WorkspaceInteractionResponse }) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: { id: string; response: import('../shared/types').WorkspaceInteractionResponse }) => listener(payload)
    ipcRenderer.on('workspace-agent:interaction-resolved', handler)
    return () => ipcRenderer.removeListener('workspace-agent:interaction-resolved', handler)
  },
  onAgentPermissionModeChanged: (listener: (change: import('../shared/types').AgentPermissionModeChange) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, change: import('../shared/types').AgentPermissionModeChange) => listener(change)
    ipcRenderer.on('workspace-agent:permission-mode', handler)
    return () => ipcRenderer.removeListener('workspace-agent:permission-mode', handler)
  },
  onAutoResume: (listener: (conversationIds: string[]) => void): (() => void) => {
    autoResumeListeners.add(listener)
    if (pendingAutoResumeIds) {
      const pending = pendingAutoResumeIds
      pendingAutoResumeIds = null
      for (const item of autoResumeListeners) item(pending)
    }
    return () => autoResumeListeners.delete(listener)
  },
  onConversationChanged: (listener: (event: ConversationChangeEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, change: ConversationChangeEvent) => listener(change)
    ipcRenderer.on('conversation:changed', handler)
    return () => ipcRenderer.removeListener('conversation:changed', handler)
  }
}

contextBridge.exposeInMainWorld('gllm', api)

export type GllmApi = typeof api
