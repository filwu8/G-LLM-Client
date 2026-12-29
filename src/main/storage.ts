/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { normalizeEnvNames } from './workspaceAgentPolicy'
import { withStoreWriteRetry } from './storageWriteRetry'
import { app } from 'electron'
import { isSealedProviderKey, openProviderKey, sealProviderKey } from './providerCredentials'
import { isLocalSecretKeyArchiveEntry } from './localSecretCrypto.ts'
import Store from 'electron-store'
import type { TOptions } from 'i18next'
import type JSZip from 'jszip'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { copyPersistentData, isTransientDataEntry } from './dataDirectoryCopy'
import { relocateConversation, relocateDataPath, relocateMarkdownLinks, relocateStoredData } from './dataRelocation'
import { createManagedWorkspace, createProjectWorkspace } from './managedWorkspace'
import { systemSecretCrypto, workspaceVault } from './workspaceSecrets'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

import { DEFAULT_ASSISTANTS } from '../shared/assistants'
import { resolveActiveSession, type ActiveSessionState } from '../shared/activeSession.ts'
import { DEFAULT_BROWSER_CONNECTION, sanitizeBrowserConnection } from '../shared/browserConnection'
import { AUTONOMY_VERSION, DEFAULT_APPROVAL_MODE, migrateAutonomySettings, migrateLegacyWorkspaceApprovalMode } from '../shared/autonomyPolicy.ts'
import { inferModelType, normalizeModelCapabilities } from '../shared/modelCapabilities'
import { DEFAULT_PROVIDER, DEFAULT_PROVIDER_ID, isOfficialGllmApiProvider } from '../shared/providers'
import { sanitizeAssistantSystemPrompt, universalFallbackPrompt } from '../shared/assistantPromptPolicy'
import { filterAvailableAssistantDelegations, normalizeDelegationCallBudget, normalizeDelegationDepth, normalizeParallelDelegationLimit, removeAssistantDelegationReferences } from '../shared/assistantDelegation'
import { normalizeGoalWebSearchDomains } from '../shared/goalWebSearch'
import { isLatestUserTurn, latestUserRequestMessage } from '../shared/interactionTranscript'
import { estimateTokenCount } from '../shared/tokenEstimate'
import { resolveRunTokenUsage } from './workspaceModelStream'
import { extractPreferenceSignals, type PreferenceSignal, type PreferenceSignalCategory, type PreferenceSignalEvidence, type PreferenceSignalSource } from '../shared/preferenceSignals'
import { sanitizeCustomGgufModels, type CustomGgufModel } from '../shared/localEngine'
import { sanitizeWorkspaceActivity } from '../shared/workspaceActivity'
import { withoutProjectKeys, withoutProjectRecords } from '../shared/projectScope'
import type {
  AgentExecutionPlan,
  AgentPermissionMode,
  AgentTask,
  ConversationWorkspace,
  ApiProvider,
  AppSettings,
  AppTheme,
  Assistant,
  AssistantColor,
  AssistantIcon,
  AssistantMemory,
  ChatMessage,
  Conversation,
  ConversationSearchSource,
  DataArchiveResult,
  DataLocationChangeResult,
  DataLocationInfo,
  KnowledgeReference,
  MessageSendShortcut,
  KnowledgeNote,
  PreparedAttachment,
  Project,
  ProviderModel,
  ReasoningEffort,
  SkillConfig,
  SkillSourceType,
  SkillStatus,
  ToolConfig,
  ToolConfigType,
  ThemeEntitlementResult,
  ThemeRequestUsage,
  WebResearchAudit,
  WebSearchActivity,
  WebSearchResult,
  WorkspaceAgentRequest,
  WorkspaceAgentResult,
  WorkspaceCapabilityDefaults
} from '../shared/types'
import { mergeLinkedFolders, resolveWorkspaceFolder, sanitizeWorkspaceAgentSettings, withAssistantWorkspaceDefaults, withNewWorkspaceCapabilities } from '../shared/workspaceDefaults.ts'
import {
  GOLD_THEME_REVIEW_REQUEST_COUNT,
  evaluateGoldThemeEligibility
} from '../shared/themeEntitlement'
import { sanitizeAppLanguage } from '../shared/i18n'
import { mainT } from './i18n'
import { SkillInstallationError, type SkillInstallationSource } from './skillInstallation'

type LegacySettings = Partial<AppSettings> & {
  apiBaseUrl?: string
  apiKey?: string
  defaultModel?: string
}

interface StoreSchema {
  settings: LegacySettings
  activeProjectId: string
  activeSession: ActiveSessionState | null
  projects: Project[]
  providers: ApiProvider[]
  assistants: Assistant[]
  assistantOrders: Record<string, string[]>
  deletedBuiltInAssistants: string[]
  conversations: Conversation[]
  notes: KnowledgeNote[]
  memories: AssistantMemory[]
  preferenceSignals: PreferenceSignal[]
  dismissedPreferenceKeys: string[]
  localEngineActiveModelId: string | null
  localEngineModelsDirectory: string | null
  localEngineCustomModels: CustomGgufModel[]
  tools: ToolConfig[]
  skills: SkillConfig[]
  installationId: string
  themeRequestUsage: ThemeRequestUsage
  dataRootAliases: string[]
}

interface DataLocationConfig {
  customDataRoot?: string
  updatedAt?: number
}

const dataLocationFileName = 'data-location.json'
const installerDataLocationFileName = 'data-location.txt'
const storeFileName = 'g-llm-client.json'
const archiveManifestFileName = 'g-llm-data-archive.json'
const dataResourceProtocol = 'gllm-data'
const generatedImagesDirectoryName = 'generated-images'
const importBackupPrefix = 'backup-before-gllm-import-'
const migrationBackupPrefix = 'backup-before-gllm-migration-'
const defaultProjectId = 'project_default'
const assistantColors: AssistantColor[] = ['ink', 'green', 'amber', 'blue', 'rose', 'teal', 'violet', 'slate']
const assistantIcons: AssistantIcon[] = [
  'sparkles',
  'file',
  'scale',
  'code',
  'chart',
  'graduation',
  'brain',
  'briefcase',
  'pen'
]
const reasoningEfforts: ReasoningEffort[] = ['default', 'low', 'medium', 'high']

function sanitizeReasoningEffort(value: unknown): ReasoningEffort {
  return reasoningEfforts.includes(value as ReasoningEffort) ? value as ReasoningEffort : 'default'
}

function getPortableDataRoot(): string | null {
  if (process.platform !== 'win32' || !app.isPackaged) return null

  const installRoot = dirname(process.execPath)
  const portableMarker = join(installRoot, 'portable.flag')
  if (!existsSync(portableMarker)) return null

  return join(installRoot, 'UserData')
}

function getDefaultDataRoot(): string {
  return getPortableDataRoot() ?? (process.platform === 'win32' ? join(app.getPath('appData'), 'G-LLM') : app.getPath('userData'))
}

function getDataLocationConfigPath(defaultRoot = getDefaultDataRoot()): string {
  return join(defaultRoot, dataLocationFileName)
}

function getInstallerDataLocationConfigPath(defaultRoot = getDefaultDataRoot()): string {
  return join(defaultRoot, installerDataLocationFileName)
}

function normalizePathForCompare(path: string): string {
  // Resolve the nearest existing parent as well as existing files. On macOS,
  // /var aliases /private/var; a new output must compare in the same namespace.
  // This also prevents a missing file below a directory link escaping the root.
  let parent = resolve(path)
  const pending: string[] = []
  while (!existsSync(parent)) {
    const next = dirname(parent)
    if (next === parent) break
    pending.unshift(basename(parent))
    parent = next
  }
  const normalized = resolve(realpathSync(parent), ...pending).replace(/[\\/]+$/, '')
  return process.platform === 'win32' ? normalized.toLocaleLowerCase() : normalized
}

function isSamePath(left: string, right: string): boolean {
  return normalizePathForCompare(left) === normalizePathForCompare(right)
}

function isPathInside(child: string, parent: string): boolean {
  const childPath = normalizePathForCompare(child)
  const parentPath = normalizePathForCompare(parent)
  const diff = relative(parentPath, childPath)
  return Boolean(diff) && !diff.startsWith('..') && !isAbsolute(diff)
}

function readDataLocationConfig(defaultRoot = getDefaultDataRoot()): DataLocationConfig {
  const configPath = getDataLocationConfigPath(defaultRoot)
  if (!existsSync(configPath)) {
    const installerConfigPath = getInstallerDataLocationConfigPath(defaultRoot)
    if (!existsSync(installerConfigPath)) return {}

    try {
      const customDataRoot = readFileSync(installerConfigPath, 'utf8').trim()
      return customDataRoot ? { customDataRoot } : {}
    } catch {
      return {}
    }
  }

  try {
    return JSON.parse(readFileSync(configPath, 'utf8')) as DataLocationConfig
  } catch {
    return {}
  }
}

function getConfiguredDataRoot(defaultRoot = getDefaultDataRoot()): string | undefined {
  const config = readDataLocationConfig(defaultRoot)
  const customDataRoot = config.customDataRoot?.trim()
  return customDataRoot ? resolve(customDataRoot) : undefined
}

function resolveDataRoot(): string {
  const defaultRoot = getDefaultDataRoot()
  mkdirSync(defaultRoot, { recursive: true })

  const customDataRoot = getConfiguredDataRoot(defaultRoot)
  if (!customDataRoot) return defaultRoot

  try {
    mkdirSync(customDataRoot, { recursive: true })
    return customDataRoot
  } catch {
    return defaultRoot
  }
}

function getDataMode(): DataLocationInfo['mode'] {
  return getPortableDataRoot() ? 'portable' : 'normal'
}

function createDataLocationInfo(activePath: string): DataLocationInfo {
  const defaultPath = getDefaultDataRoot()
  const customPath = getConfiguredDataRoot(defaultPath)
  const effectivePath = customPath ?? defaultPath

  return {
    mode: getDataMode(),
    activePath,
    defaultPath,
    effectivePath,
    customPath,
    locatorPath: getDataLocationConfigPath(defaultPath),
    isCustom: Boolean(customPath),
    pendingRestart: !isSamePath(activePath, effectivePath)
  }
}

function assertWritableDirectory(path: string): void {
  mkdirSync(path, { recursive: true })
  const probe = join(path, `.gllm-write-test-${process.pid}-${Date.now()}`)
  writeFileSync(probe, 'ok')
  rmSync(probe, { force: true })
}

function isInWindowsProgramFiles(path: string): boolean {
  if (process.platform !== 'win32') return false

  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432]
    .filter((item): item is string => Boolean(item?.trim()))
    .map((item) => resolve(item))

  return roots.some((root) => isSamePath(path, root) || isPathInside(path, root))
}

function assertSafeCustomDataRoot(targetRoot: string, activeRoot: string, defaultRoot: string): void {
  if (isSamePath(targetRoot, activeRoot) || isSamePath(targetRoot, defaultRoot)) return

  if (isPathInside(targetRoot, activeRoot) || isPathInside(activeRoot, targetRoot)) {
    throw new Error(storageT('main.storage.pathOverlap'))
  }

  const appRoot = app.isPackaged ? dirname(process.execPath) : process.cwd()
  if (isSamePath(targetRoot, appRoot) || isPathInside(targetRoot, appRoot)) {
    throw new Error(storageT('main.storage.insideApp'))
  }

  if (isInWindowsProgramFiles(targetRoot)) {
    throw new Error(storageT('main.storage.programFiles'))
  }
}

function copyDataDirectory(sourceRoot: string, targetRoot: string): void {
  if (isSamePath(sourceRoot, targetRoot)) return

  mkdirSync(targetRoot, { recursive: true })
  const entries = existsSync(sourceRoot) ? readdirSync(sourceRoot) : []
  const backupRoot = join(targetRoot, `backup-before-gllm-migration-${Date.now()}-${randomUUID()}`)
  let backupCreated = false

  for (const entry of entries) {
    // The OS credential vault and Chromium profile stay at Electron's profile
    // location. Copying them back later could overwrite live logins/credentials.
    if (entry === 'agent-credentials' || /^(?:Cache|Code Cache|GPUCache|DawnGraphiteCache|DawnWebGPUCache|blob_storage|Local Storage|Session Storage|Network|Preferences|Secure Preferences|Local State|SharedStorage)$/i.test(entry)) continue
    if (shouldSkipArchiveEntry(entry) || lstatSync(join(sourceRoot, entry)).isSymbolicLink()) continue

    const sourcePath = join(sourceRoot, entry)
    const targetPath = join(targetRoot, entry)
    if (lstatSync(targetPath, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`Data destination is a symbolic link: ${targetPath}`)
    if (isSamePath(sourcePath, targetPath)) continue

    if (existsSync(targetPath)) {
      if (!backupCreated) {
        mkdirSync(backupRoot, { recursive: true })
        backupCreated = true
      }
      copyPersistentData(targetPath, join(backupRoot, entry), true)
      if (!isPathInside(targetPath, targetRoot)) throw new Error('Data destination is outside the selected directory')
      // The verified backup preserves the previous destination. Replace each
      // entry so switching back cannot resurrect files deleted in the new root.
      rmSync(targetPath, { recursive: true, force: true })
    }

    copyPersistentData(sourcePath, targetPath, true)
  }
}

function writeDataLocationConfig(customDataRoot?: string): void {
  const defaultRoot = getDefaultDataRoot()
  mkdirSync(defaultRoot, { recursive: true })
  const configPath = getDataLocationConfigPath(defaultRoot)
  const installerConfigPath = getInstallerDataLocationConfigPath(defaultRoot)

  const config: DataLocationConfig = {
    customDataRoot: customDataRoot ? resolve(customDataRoot) : undefined,
    updatedAt: Date.now()
  }
  const temporary = `${configPath}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' })
    renameSync(temporary, configPath)
  } finally { rmSync(temporary, { force: true }) }
  // The JSON locator is authoritative; a legacy installer marker cannot undo it.
  try { rmSync(installerConfigPath, { force: true }) } catch { /* Retain harmless legacy marker if it is locked. */ }
}

let activeDataRoot = resolveDataRoot()

/*
 * `conf` re-reads and re-parses the whole store file on every `get()`, and this
 * accessor runs once per conversation (and per note) during sanitisation. With a
 * few hundred conversations that is hundreds of full parses of a multi-megabyte
 * file, which blocks the main process for seconds while the window is coming up.
 *
 * `dataRootAliases` only grows during a data-location migration, and migration
 * swaps `store` for a brand-new instance, so keying the cache on the instance
 * keeps it fresh without any manual invalidation.
 */
const dataRootAliasCache = new WeakMap<Store<StoreSchema>, string[]>()

function getDataRootAliases(): string[] {
  const cached = dataRootAliasCache.get(store)
  if (cached) return cached
  const aliases = store.get('dataRootAliases', [])
  dataRootAliasCache.set(store, aliases)
  return aliases
}

export function resolveCurrentDataPath(path: string): string {
  return getDataRootAliases().reduce((current, root) => relocateDataPath(current, root, activeDataRoot), path)
}

function resolveCurrentConversation(conversation: Conversation): Conversation {
  return getDataRootAliases().reduce((current, root) => relocateConversation(current, root, activeDataRoot), conversation)
}

export function ensureConversationWorkspace(conversationId: string, projectId = getActiveProjectId()) {
  const conversation = getAllConversations().find(item => item.id === conversationId)
  if (conversation?.workspace) return conversation.workspace
  return createDefaultConversationWorkspace(conversationId, conversation?.projectId ?? projectId)
}

function createDefaultConversationWorkspace(conversationId: string, projectId = getActiveProjectId()) {
  // New tasks start from the user's configured default mode. When the user
  // disabled cross-session memory the default is still the autonomous mode
  // (the user can narrow it per task at any time).
  const settings = getSettings()
  const approvalMode: AgentPermissionMode = settings.rememberAgentPermission ? settings.agentPermissionMode : DEFAULT_APPROVAL_MODE
  const project = getProjects().find(item => item.id === projectId)
  const conversation = getAllConversations().find(item => item.id === conversationId)
  const assistant = getAssistants(conversation?.projectId ?? projectId).find(item => item.id === conversation?.assistantId)
  const resolved = resolveWorkspaceFolder(conversation?.workspace, assistant, project, approvalMode)
  if (resolved) {
    return withAssistantWorkspaceDefaults(withNewWorkspaceCapabilities({
      ...resolved,
      kind: isPathInside(resolved.rootPath, join(activeDataRoot, 'agent-workspaces')) ? 'managed' as const : 'external' as const,
      nativeExecution: resolved.nativeExecution ?? false
    }, settings), assistant)
  }
  return withAssistantWorkspaceDefaults(withNewWorkspaceCapabilities({ ...createManagedWorkspace(activeDataRoot, conversationId, storageT('workspace.managedDirectory')), approvalMode }, settings), assistant)
}

function switchDataRoot(targetPath: string, customRoot?: string): void {
  const previousRoot = activeDataRoot
  const snapshot = store.store
  copyDataDirectory(previousRoot, targetPath)
  const relocated = relocateStoredData(snapshot, previousRoot, targetPath)
  const roots = [...new Set(snapshot.conversations.flatMap(conversation => [
    ...(conversation.workspace ? [conversation.workspace.rootPath] : []),
    ...(conversation.tasks ?? []).flatMap(task => task.workspace ? [task.workspace.rootPath] : [])
  ]))]
    .map(previous => ({ previous, next: relocateDataPath(previous, previousRoot, targetPath) }))
    .filter(root => root.previous !== root.next)
  workspaceVault().relocateBindings(roots)
  const nextStore = createDataStore(targetPath)
  withStoreWriteRetry(() => { nextStore.store = relocated })
  writeDataLocationConfig(customRoot)
  activeDataRoot = targetPath
  store = nextStore
}

export function getDataLocationInfo(): DataLocationInfo {
  return createDataLocationInfo(activeDataRoot)
}

export interface StoredDataResource {
  absolutePath: string
  relativePath: string
  url: string
}

export function getDataResourceProtocol(): string {
  return dataResourceProtocol
}

function getSafeDataResourcePath(relativePath: string): { absolutePath: string; relativePath: string } | null {
  const normalized = normalizeArchivePath(relativePath)
  if (!normalized) return null

  const segments = normalized.split('/')
  if (segments.some((segment) => segment === '..' || segment.includes(':') || segment.includes('\0'))) {
    return null
  }

  const absolutePath = resolve(activeDataRoot, ...segments)
  if (!isSamePath(absolutePath, activeDataRoot) && !isPathInside(absolutePath, activeDataRoot)) {
    return null
  }

  return { absolutePath, relativePath: normalized }
}

export function getDataResourceFilePathFromUrl(resourceUrl: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(resourceUrl)
  } catch {
    return null
  }

  if (parsed.protocol !== `${dataResourceProtocol}:`) return null

  const rawPath = `${parsed.hostname}${decodeURIComponent(parsed.pathname)}`
  return getSafeDataResourcePath(rawPath)?.absolutePath ?? null
}

function getCurrentYearMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function normalizeImageExtension(extension: string): string {
  const normalized = extension.toLowerCase().replace(/^\./, '')
  if (normalized === 'jpeg') return 'jpg'
  if (['png', 'jpg', 'webp', 'gif'].includes(normalized)) return normalized
  return 'png'
}

export function saveGeneratedImageResource(buffer: Buffer, extension = 'png'): StoredDataResource {
  const safeExtension = normalizeImageExtension(extension)
  const relativePath = normalizeArchivePath(
    join(generatedImagesDirectoryName, getCurrentYearMonth(), `${randomUUID()}.${safeExtension}`)
  )
  const target = getSafeDataResourcePath(relativePath)
  if (!target) throw new Error(storageT('main.storage.generatedImagePathInvalid'))

  mkdirSync(dirname(target.absolutePath), { recursive: true })
  writeFileSync(target.absolutePath, buffer)

  return {
    absolutePath: target.absolutePath,
    relativePath: target.relativePath,
    url: `${dataResourceProtocol}://${target.relativePath}`
  }
}

export function migrateDataRoot(targetRoot: string): DataLocationChangeResult {
  const targetPath = resolve(targetRoot)
  const defaultRoot = getDefaultDataRoot()

  assertSafeCustomDataRoot(targetPath, activeDataRoot, defaultRoot)
  assertWritableDirectory(targetPath)

  if (isSamePath(targetPath, defaultRoot)) {
    return resetDataRoot()
  }

  if (isSamePath(targetPath, activeDataRoot)) {
    return {
      info: getDataLocationInfo(),
      changed: false,
      restartRequired: false,
      message: storageT('main.storage.alreadyUsingDirectory')
    }
  }

  switchDataRoot(targetPath, targetPath)

  return {
    info: getDataLocationInfo(),
    changed: true,
    restartRequired: false,
    message: storageT('main.storage.directoryChanged')
  }
}

export function adoptExistingDataRoot(targetRoot: string): DataLocationChangeResult {
  const targetPath = resolve(targetRoot)
  const defaultRoot = getDefaultDataRoot()

  assertSafeCustomDataRoot(targetPath, activeDataRoot, defaultRoot)
  assertWritableDirectory(targetPath)

  if (!existsSync(join(targetPath, storeFileName))) {
    throw new Error(storageT('main.storage.noExistingData'))
  }

  if (isSamePath(targetPath, activeDataRoot)) {
    return {
      info: getDataLocationInfo(),
      changed: false,
      restartRequired: false,
      message: storageT('main.storage.alreadyUsingDirectory')
    }
  }

  if (isSamePath(targetPath, defaultRoot)) {
    writeDataLocationConfig(undefined)
  } else {
    writeDataLocationConfig(targetPath)
  }

  return {
    info: getDataLocationInfo(),
    changed: true,
    restartRequired: true,
    message: storageT('main.storage.existingDirectoryAdopted')
  }
}

export function resetDataRoot(): DataLocationChangeResult {
  const defaultRoot = getDefaultDataRoot()
  const changed = !isSamePath(activeDataRoot, defaultRoot)

  assertWritableDirectory(defaultRoot)
  if (changed) switchDataRoot(defaultRoot)
  else writeDataLocationConfig(undefined)

  return {
    info: getDataLocationInfo(),
    changed,
    restartRequired: false,
    message: !changed
      ? storageT('main.storage.alreadyUsingDefault')
      : storageT('main.storage.defaultRestored')
  }
}

function normalizeArchivePath(path: string): string {
  return path.replace(/\\/g, '/').split('/').filter(Boolean).join('/')
}

function shouldSkipArchiveEntry(relativePath: string): boolean {
  const normalized = normalizeArchivePath(relativePath)
  const [topLevel] = normalized.split('/')

  return (
    !normalized ||
    normalized.split('/').some(isTransientDataEntry) ||
    normalized === archiveManifestFileName ||
    topLevel === dataLocationFileName ||
    topLevel === installerDataLocationFileName ||
    topLevel.startsWith(importBackupPrefix) ||
    topLevel.startsWith(migrationBackupPrefix)
  )
}

function getSafeArchiveTargetPath(entryName: string): string | null {
  const normalized = normalizeArchivePath(entryName)
  if (shouldSkipArchiveEntry(normalized)) return null

  const segments = normalized.split('/')
  if (segments.some((segment) => segment === '..' || segment.includes(':') || segment.includes('\0'))) {
    throw new Error(storageT('main.storage.unsafeArchivePath', { path: entryName }))
  }

  const targetPath = resolve(activeDataRoot, ...segments)
  if (!isSamePath(targetPath, activeDataRoot) && !isPathInside(targetPath, activeDataRoot)) {
    throw new Error(storageT('main.storage.archivePathOutside', { path: entryName }))
  }

  return targetPath
}

function addDirectoryToZip(zip: JSZip, rootPath: string, currentPath = rootPath): number {
  let fileCount = 0
  const entries = existsSync(currentPath) ? readdirSync(currentPath) : []

  for (const entry of entries) {
    const sourcePath = join(currentPath, entry)
    const relativePath = normalizeArchivePath(relative(rootPath, sourcePath))
    if (shouldSkipArchiveEntry(relativePath)) continue
    // The macOS local secret key is tied to this machine/user directory. An
    // exported archive must never carry both ciphertext and its key; those
    // credentials are re-entered after import instead.
    if (isLocalSecretKeyArchiveEntry(relativePath)) continue

    const stat = lstatSync(sourcePath)
    if (stat.isSymbolicLink()) continue
    if (stat.isDirectory()) {
      fileCount += addDirectoryToZip(zip, rootPath, sourcePath)
      continue
    }

    if (!stat.isFile()) continue
    zip.file(relativePath, readFileSync(sourcePath), { date: stat.mtime })
    fileCount += 1
  }

  return fileCount
}

function backupAndClearActiveDataRoot(): string | undefined {
  const entries = existsSync(activeDataRoot) ? readdirSync(activeDataRoot) : []
  const backupRoot = join(activeDataRoot, `${importBackupPrefix}${Date.now()}`)
  let hasBackup = false

  for (const entry of entries) {
    if (shouldSkipArchiveEntry(entry)) continue

    const sourcePath = join(activeDataRoot, entry)
    if (lstatSync(sourcePath).isSymbolicLink()) continue
    if (!hasBackup) {
      mkdirSync(backupRoot, { recursive: true })
      hasBackup = true
    }

    copyPersistentData(sourcePath, join(backupRoot, entry))
    rmSync(sourcePath, { recursive: true, force: true })
  }

  return hasBackup ? backupRoot : undefined
}

export async function exportDataArchive(outputPath: string): Promise<DataArchiveResult> {
  const targetPath = resolve(outputPath)
  mkdirSync(dirname(targetPath), { recursive: true })

  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file(
    archiveManifestFileName,
    JSON.stringify(
      {
        app: 'G-LLM',
        format: 'g-llm-data-archive',
        version: 1,
        exportedAt: new Date().toISOString()
      },
      null,
      2
    )
  )

  const fileCount = addDirectoryToZip(zip, activeDataRoot)
  const content = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  })

  writeFileSync(targetPath, content)

  return {
    path: targetPath,
    fileCount,
    byteSize: content.byteLength,
    message: storageT('main.storage.exported', { count: fileCount })
  }
}

export async function importDataArchive(archivePath: string): Promise<DataArchiveResult> {
  const sourcePath = resolve(archivePath)
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(readFileSync(sourcePath))
  const entries = Object.values(zip.files).filter((entry) => !entry.dir)
  const filesToExtract = entries
    .map((entry) => ({ entry, targetPath: getSafeArchiveTargetPath(entry.name) }))
    .filter((item): item is { entry: JSZip.JSZipObject; targetPath: string } => Boolean(item.targetPath))

  if (filesToExtract.length === 0) {
    throw new Error(storageT('main.storage.emptyArchive'))
  }

  assertWritableDirectory(activeDataRoot)
  const backupPath = backupAndClearActiveDataRoot()

  for (const { entry, targetPath } of filesToExtract) {
    mkdirSync(dirname(targetPath), { recursive: true })
    writeFileSync(targetPath, await entry.async('nodebuffer'))
  }

  return {
    path: sourcePath,
    backupPath,
    fileCount: filesToExtract.length,
    restartRequired: true,
    message: storageT('main.storage.imported', { count: filesToExtract.length })
  }
}

export const defaultSettings: AppSettings = {
  activeProviderId: DEFAULT_PROVIDER_ID,
  language: 'system',
  timeZone: 'system',
  theme: 'auto',
  webSearchMode: 'off',
  browserConnection: DEFAULT_BROWSER_CONNECTION,
  agentPermissionMode: DEFAULT_APPROVAL_MODE,
  rememberAgentPermission: true,
  rememberWorkspaceCapabilities: false,
  fullAccessAcknowledged: true,
  quietFullAccess: true,
  autonomyVersion: AUTONOMY_VERSION,
  temperature: 1,
  enableTemperature: false,
  maxTokens: 4096,
  enableMaxTokens: false,
  knowledgeAutoRetrieval: true,
  maxDelegationCallsPerRun: 4,
  maxParallelDelegations: 4,
  maxDelegationDepth: 2,
  preferenceLearningEnabled: true,
  localEngineResident: false,
  messageSendShortcut: 'enter',
  floatingMascotSkin: 'auto',
  floatingMascotHints: true,
  floatingMascotVisible: true,
  telemetryEnabled: true,
  setupCompleted: false,
  loginPromptDismissed: false,
  goldThemeOfferDismissed: false
}

function createDataStore(root: string) {
  const dataStore = new Store<StoreSchema>({
    name: 'g-llm-client',
    cwd: root,
    defaults: {
      settings: defaultSettings,
      activeProjectId: defaultProjectId,
      activeSession: null,
      projects: [],
      providers: [],
      assistants: [],
      assistantOrders: {},
      deletedBuiltInAssistants: [],
      conversations: [],
      notes: [],
      memories: [],
      preferenceSignals: [],
      dismissedPreferenceKeys: [],
      localEngineActiveModelId: null,
      localEngineModelsDirectory: null,
      localEngineCustomModels: [],
      tools: [],
      skills: [],
      installationId: '',
      dataRootAliases: [],
      themeRequestUsage: {
        totalRequests: 0,
        officialRequests: 0
      }
    }
  })
  return dataStore
}
let store = createDataStore(activeDataRoot)

function storageT(key: string, options?: TOptions): string {
  const settings = store.get('settings', defaultSettings)
  return mainT(key, sanitizeAppLanguage(settings.language), options)
}

const defaultProjectName = 'G-LLM'
const defaultProjectDescription = '默认空间，用于保存你的通用助手、历史会话和全局资料'

function getDefaultProject(): Project {
  const now = Date.now()
  return {
    id: defaultProjectId,
    name: defaultProjectName,
    description: defaultProjectDescription,
    createdAt: now,
    updatedAt: now
  }
}

function sanitizeProject(project: Project): Project {
  const now = Date.now()
  const id = String(project.id ?? '').trim() || `project_${now}_${Math.random().toString(16).slice(2)}`
  const rawName = String(project.name ?? '').trim().slice(0, 40)
  const rawDescription = String(project.description ?? '').trim().slice(0, 300)
  const isDefaultProject = id === defaultProjectId

  return {
    id,
    name: isDefaultProject ? defaultProjectName : rawName || '未命名空间',
    description:
      isDefaultProject && (!rawDescription || rawDescription === '迁移后的历史数据与全局资料')
        ? defaultProjectDescription
        : rawDescription || undefined,
    logoDataUrl: isDefaultProject ? undefined : sanitizeProjectLogo(project.logoDataUrl),
    modelProviderId: project.modelProviderId?.trim() || undefined,
    modelId: project.modelId?.trim() || undefined,
    workspacePath: project.workspacePath?.trim() ? resolveCurrentDataPath(project.workspacePath.trim()) : undefined,
    workspacePermission: project.workspacePath ? 'read-write' : undefined,
    createdAt: Number.isFinite(project.createdAt) ? Number(project.createdAt) : now,
    updatedAt: now
  }
}

function sanitizeProjectId(value: unknown, fallback = defaultProjectId): string {
  const projectId = String(value ?? '').trim()
  return projectId || fallback
}

function sanitizeProjectLogo(value: unknown): string | undefined {
  const logoDataUrl = String(value ?? '').trim()
  if (!logoDataUrl || !logoDataUrl.startsWith('data:image/')) return undefined

  return logoDataUrl.length <= 2_000_000 ? logoDataUrl : undefined
}

export function getProjects(): Project[] {
  const projects = store.get('projects', []).map(sanitizeProject)
  const hasDefaultProject = projects.some((project) => project.id === defaultProjectId)
  const next = hasDefaultProject ? projects : [getDefaultProject(), ...projects]

  return next
}

export function getActiveProjectId(): string {
  const activeProjectId = sanitizeProjectId(store.get('activeProjectId', defaultProjectId))
  return getProjects().some((project) => project.id === activeProjectId) ? activeProjectId : defaultProjectId
}

export function setActiveProjectId(projectId: string): string {
  const nextProjectId = sanitizeProjectId(projectId)
  const activeProjectId = getProjects().some((project) => project.id === nextProjectId) ? nextProjectId : defaultProjectId
  withStoreWriteRetry(() => store.set('activeProjectId', activeProjectId))
  return activeProjectId
}

export function getActiveSession(): ActiveSessionState {
  const activeProjectId = getActiveProjectId()
  return resolveActiveSession(
    store.get('activeSession', null) as ActiveSessionState | null,
    getAssistants(activeProjectId),
    getConversations(activeProjectId),
    activeProjectId
  )
}

export function setActiveSession(session: ActiveSessionState): ActiveSessionState {
  const activeProjectId = getActiveProjectId()
  const next = resolveActiveSession(
    session,
    getAssistants(activeProjectId),
    getConversations(activeProjectId),
    activeProjectId
  )
  withStoreWriteRetry(() => store.set('activeSession', next))
  return next
}

export function saveProject(project: Project): Project {
  const normalized = sanitizeProject(project)
  const projects = getProjects()
  if (!normalized.workspacePath && normalized.id !== defaultProjectId) {
    normalized.workspacePath = createProjectWorkspace(activeDataRoot, normalized.id, normalized.name).rootPath
    normalized.workspacePermission = 'read-write'
  }
  if (normalized.workspacePath && !statSync(normalized.workspacePath).isDirectory()) throw new Error('Workspace folder is unavailable')
  const next = [normalized, ...projects.filter((item) => item.id !== normalized.id)]
  withStoreWriteRetry(() => store.set('projects', next.slice(0, 50)))
  return normalized
}

export function deleteProject(projectId: string): void {
  const normalizedProjectId = sanitizeProjectId(projectId)
  if (normalizedProjectId === defaultProjectId) return

  withStoreWriteRetry(() => store.set(
    'projects',
    getProjects().filter((project) => project.id !== normalizedProjectId)
  ))

  // Everything scoped to the project goes with it. Leaving these behind kept the
  // conversations on disk (a few megabytes in practice) while the UI had no
  // project left to open them from. Each key is written through the retrying
  // writer; a multi-key set() is rejected by the store's deep-partial typing for
  // the tool schema, where `Record<string, unknown>` cannot be made partial.
  withStoreWriteRetry(() => store.set('conversations', withoutProjectRecords(getAllConversations(), normalizedProjectId)))
  withStoreWriteRetry(() => store.set('notes', withoutProjectRecords(getAllNotes(), normalizedProjectId)))
  withStoreWriteRetry(() => store.set('memories', withoutProjectRecords(getAllMemories(), normalizedProjectId)))
  withStoreWriteRetry(() => store.set('tools', withoutProjectRecords(getAllTools(), normalizedProjectId)))
  withStoreWriteRetry(() => store.set('skills', withoutProjectRecords(getAllSkills(), normalizedProjectId)))
  withStoreWriteRetry(() => store.set('assistants', withoutProjectRecords(getAllCustomAssistants(), normalizedProjectId)))
  withStoreWriteRetry(() => store.set('deletedBuiltInAssistants', withoutProjectKeys(getDeletedBuiltInAssistantKeys(), normalizedProjectId)))
  withStoreWriteRetry(() => {
    const orders = { ...store.get('assistantOrders', {}) }
    delete orders[normalizedProjectId]
    store.set('assistantOrders', orders)
  })

  if (getActiveProjectId() === normalizedProjectId) {
    setActiveProjectId(defaultProjectId)
  }
}

function sanitizeProvider(provider: ApiProvider): ApiProvider {
  const now = Date.now()
  const fallbackModel = provider.defaultModel?.trim() || DEFAULT_PROVIDER.defaultModel
  const models = sanitizeModels(provider.models?.length ? provider.models : [{ id: fallbackModel }])
  const chatCompletionsPath = sanitizeEndpointPath(provider.chatCompletionsPath)
  const imageGenerationsPath = sanitizeEndpointPath(provider.imageGenerationsPath)
  const modelsPath = sanitizeEndpointPath(provider.modelsPath)

  return {
    ...DEFAULT_PROVIDER,
    ...provider,
    id: provider.id || DEFAULT_PROVIDER_ID,
    name: provider.name.trim() || '自定义供应商',
    apiBaseUrl: provider.apiBaseUrl.trim().replace(/\/$/, '') || DEFAULT_PROVIDER.apiBaseUrl,
    chatCompletionsPath,
    imageGenerationsPath,
    modelsPath,
    apiKey: provider.apiKey.trim(),
    defaultModel: provider.defaultModel.trim() || models[0]?.id || DEFAULT_PROVIDER.defaultModel,
    models,
    modelsUpdatedAt: provider.modelsUpdatedAt,
    requiresApiKey: provider.requiresApiKey,
    createdAt: provider.createdAt ?? now,
    updatedAt: now
  }
}

function sanitizeEndpointPath(value?: string): string | undefined {
  const path = value?.trim()
  if (!path) return undefined
  return path.startsWith('/') ? path : `/${path}`
}

function sanitizeModels(models: ProviderModel[] = []): ProviderModel[] {
  const seen = new Set<string>()
  const normalized: ProviderModel[] = []

  for (const model of models) {
    const id = model.id?.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    normalized.push({
      id,
      name: model.name?.trim() || id,
      ownedBy: model.ownedBy?.trim(),
      capabilities: normalizeModelCapabilities({
        ...model,
        id
      }),
      type: model.type ?? inferModelType(id)
    })
  }

  return normalized.slice(0, 300)
}

function sanitizeTokenCount(value: unknown): number | undefined {
  const tokenCount = Number(value)
  return Number.isFinite(tokenCount) && tokenCount >= 0 ? Math.round(tokenCount) : undefined
}

function sanitizeContextSavings(value: ChatMessage['contextSavings']): ChatMessage['contextSavings'] {
  if (!value) return undefined
  const originalCharacters = sanitizeTokenCount(value.originalCharacters)
  const sentCharacters = sanitizeTokenCount(value.sentCharacters)
  const savedCharacters = sanitizeTokenCount(value.savedCharacters)
  const compactedItems = sanitizeTokenCount(value.compactedItems)
  if (
    originalCharacters === undefined ||
    sentCharacters === undefined ||
    savedCharacters === undefined ||
    compactedItems === undefined ||
    originalCharacters === 0 ||
    savedCharacters === 0
  ) return undefined
  return {
    originalCharacters,
    sentCharacters,
    savedCharacters,
    savedPercent: Math.max(0, Math.min(100, Math.round(Number(value.savedPercent) || 0))),
    compactedItems
  }
}

function sanitizeAssistantAvatar(value: unknown): string | undefined {
  const avatarDataUrl = String(value ?? '').trim()
  if (!avatarDataUrl || !avatarDataUrl.startsWith('data:image/')) return undefined

  return avatarDataUrl.length <= 1_000_000 ? avatarDataUrl : undefined
}

function sanitizeAttachment(attachment: PreparedAttachment): PreparedAttachment | null {
  const name = String(attachment.name ?? '').trim()
  if (!name) return null

  const kind = attachment.kind === 'image' ? 'image' : 'file'
  const text = attachment.text ? String(attachment.text).slice(0, 40_000) : undefined
  const dataUrl = attachment.dataUrl && attachment.dataUrl.startsWith('data:image/') ? attachment.dataUrl : undefined

  return {
    id: attachment.id?.trim() || `att_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    name,
    mimeType: String(attachment.mimeType ?? '').trim() || (kind === 'image' ? 'image/*' : 'application/octet-stream'),
    size: Number.isFinite(attachment.size) ? Math.max(0, Number(attachment.size)) : 0,
    kind,
    text,
    dataUrl,
    localExecutable: attachment.localExecutable === true,
    workspaceRelativePath: attachment.workspaceRelativePath?.trim(),
    workspaceRootPath: attachment.workspaceRootPath ? resolveCurrentDataPath(attachment.workspaceRootPath) : undefined
  }
}

function sanitizeKnowledgeReference(reference: KnowledgeReference): KnowledgeReference | null {
  const title = String(reference.title ?? '').trim()
  const content = String(reference.content ?? '').trim()
  if (!title || !content) return null

  return {
    id: reference.id?.trim() || `know_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    title: title.slice(0, 80),
    content: content.slice(0, 20_000)
  }
}

function sanitizeWebSearchResult(result: WebSearchResult): WebSearchResult | null {
  const title = String(result.title ?? '').trim()
  const url = String(result.url ?? '').trim()
  if (!title || !/^https?:\/\//i.test(url)) return null

  const source = result.source ? String(result.source).trim() : undefined
  const sourceDomain = result.sourceDomain
    ? String(result.sourceDomain)
      .trim()
      .toLocaleLowerCase()
      .replace(/^www\./, '')
    : undefined
  const normalizedSourceDomain = sourceDomain || (() => {
    try {
      return new URL(url).hostname.toLocaleLowerCase().replace(/^www\./, '')
    } catch {
      return undefined
    }
  })()
  const sourceRoleOptions: Array<NonNullable<WebSearchResult['sourceRole']>> = [
    'specified', 'primary', 'independent', 'community', 'aggregator', 'unknown'
  ]
  const sourceRole = sourceRoleOptions.includes(result.sourceRole ?? 'unknown') ? result.sourceRole : undefined
  const sourceTrustOptions: Array<NonNullable<WebSearchResult['sourceTrust']>> = [
    'user-specified', 'likely-official', 'third-party', 'unverified'
  ]
  const sourceTrust = sourceTrustOptions.includes(result.sourceTrust ?? 'unverified') ? result.sourceTrust : undefined

  return {
    title: title.slice(0, 160),
    url: url.slice(0, 1000),
    source: source ? source.slice(0, 120) : undefined,
    sourceDomain: normalizedSourceDomain ? normalizedSourceDomain.slice(0, 120) : undefined,
    snippet: result.snippet ? String(result.snippet).trim().slice(0, 500) : undefined,
    excerpt: result.excerpt ? String(result.excerpt).trim().slice(0, 1000) : undefined,
    publishedAt: Number.isFinite(result.publishedAt) ? Number(result.publishedAt) : undefined,
    sourceRole,
    sourceTrust,
    relevanceScore: Number.isFinite(result.relevanceScore) ? Number(result.relevanceScore) : undefined,
    clusterId: result.clusterId ? String(result.clusterId).trim().slice(0, 80) : undefined
  }
}

function sanitizeWebResearchAudit(audit?: WebResearchAudit): WebResearchAudit | undefined {
  if (!audit) return undefined
  const taskTypeOptions: WebResearchAudit['taskType'][] = ['lookup', 'current', 'compare', 'evaluate', 'verify', 'explore']
  const depthOptions: WebResearchAudit['depth'][] = ['quick', 'balanced', 'deep']
  const count = (value: unknown): number => Number.isFinite(value) ? Math.max(0, Math.round(Number(value))) : 0
  const conflicts = Array.isArray(audit.conflicts)
    ? audit.conflicts.map((conflict) => ({
      topic: String(conflict.topic ?? '').trim().slice(0, 160),
      summary: String(conflict.summary ?? '').trim().slice(0, 500),
      sourceUrls: Array.isArray(conflict.sourceUrls)
        ? conflict.sourceUrls.map(String).filter((url) => /^https?:\/\//i.test(url)).slice(0, 4)
        : []
    })).filter((conflict) => conflict.topic && conflict.summary).slice(0, 5)
    : undefined

  return {
    taskType: taskTypeOptions.includes(audit.taskType) ? audit.taskType : 'lookup',
    depth: depthOptions.includes(audit.depth) ? audit.depth : 'quick',
    plannerMode: audit.plannerMode === 'model' ? 'model' : 'fallback',
    plannerError: audit.plannerError ? String(audit.plannerError).trim().slice(0, 240) : undefined,
    questions: Array.isArray(audit.questions)
      ? audit.questions.map(String).map((question) => question.trim().slice(0, 240)).filter(Boolean).slice(0, 8)
      : undefined,
    candidateCount: count(audit.candidateCount),
    acceptedCount: count(audit.acceptedCount),
    duplicateCount: count(audit.duplicateCount),
    outdatedCount: count(audit.outdatedCount),
    notApplicableCount: count(audit.notApplicableCount),
    lowRelevanceCount: count(audit.lowRelevanceCount),
    conflictCount: count(audit.conflictCount),
    coveredQuestionCount: count(audit.coveredQuestionCount),
    totalQuestionCount: count(audit.totalQuestionCount),
    searchRounds: count(audit.searchRounds),
    contextCharacterBudget: audit.contextCharacterBudget === undefined ? undefined : count(audit.contextCharacterBudget),
    searchEngines: Array.isArray(audit.searchEngines)
      ? audit.searchEngines.map(String).map((engine) => engine.trim().slice(0, 40)).filter(Boolean).slice(0, 6)
      : undefined,
    unavailableSearchEngines: Array.isArray(audit.unavailableSearchEngines)
      ? audit.unavailableSearchEngines.map(String).map((engine) => engine.trim().slice(0, 40)).filter(Boolean).slice(0, 6)
      : undefined,
    conflicts
  }
}

function sanitizeWebSearchActivity(activity?: WebSearchActivity): WebSearchActivity | undefined {
  if (!activity) return undefined

  const query = String(activity.query ?? '').trim()
  if (!query) return undefined

  const statusOptions: WebSearchActivity['status'][] = ['planning', 'searching', 'completed', 'failed']
  const status = statusOptions.includes(activity.status) ? activity.status : 'completed'
  const results = (activity.results ?? [])
    .map(sanitizeWebSearchResult)
    .filter((result): result is WebSearchResult => Boolean(result))
    .slice(0, 10)
  const queries = Array.isArray(activity.queries)
    ? activity.queries.map((query) => String(query).trim().slice(0, 120)).filter(Boolean).slice(0, 8)
    : undefined
  const sanitizeQueries = (value: unknown): string[] | undefined => Array.isArray(value)
    ? value.map(String).map((query) => query.trim().slice(0, 120)).filter(Boolean).slice(0, 8)
    : undefined

  return {
    status,
    query: query.slice(0, 300),
    intent: activity.intent ? String(activity.intent).trim().slice(0, 180) : undefined,
    queries,
    activeQueries: sanitizeQueries(activity.activeQueries),
    completedQueries: sanitizeQueries(activity.completedQueries),
    results,
    audit: sanitizeWebResearchAudit(activity.audit),
    error: activity.error ? String(activity.error).trim().slice(0, 300) : undefined,
    searchedAt: Number.isFinite(activity.searchedAt) ? Number(activity.searchedAt) : undefined
  }
}

function sanitizeMessageSendShortcut(value: unknown): MessageSendShortcut {
  return value === 'ctrl-enter' ? 'ctrl-enter' : 'enter'
}

export function sanitizeAgentPermissionMode(value: unknown): AgentPermissionMode {
  return value === 'auto' || value === 'full' ? value : 'ask'
}

function sanitizeWorkspaceCapabilities(value: unknown): WorkspaceCapabilityDefaults | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const result: WorkspaceCapabilityDefaults = {}
  for (const key of ['computerAccess', 'browserAccess', 'computerWindowAccess', 'browserWindowAccess'] as const) {
    if (typeof record[key] === 'boolean') result[key] = record[key] as boolean
  }
  return Object.keys(result).length > 0 ? result : undefined
}

function sanitizeAppTheme(value: unknown): AppTheme {
  return value === 'auto' || value === 'dark' || value === 'gold' ? value : 'light'
}

function sanitizeTimeZone(value: unknown): string {
  if (value === 'system') return 'system'
  if (typeof value !== 'string' || !value.trim()) return 'system'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(0)
    return value
  } catch {
    return 'system'
  }
}

function sanitizeAgentPlan(value: AgentExecutionPlan | undefined): AgentExecutionPlan | undefined {
  if (!value || typeof value !== 'object' || !Array.isArray(value.steps)) return undefined
  const statuses = ['pending', 'running', 'completed', 'failed', 'skipped'] as const
  const planStatuses = ['planning', 'executing', 'verifying', 'waiting', 'succeeded', 'failed'] as const
  return {
    goal: String(value.goal ?? '').trim().slice(0, 500),
    status: planStatuses.includes(value.status) ? value.status : 'planning',
    steps: value.steps.slice(0, 30).map((step, index) => ({
      id: String(step.id ?? '').trim().slice(0, 80) || `step_${index + 1}`,
      title: String(step.title ?? '').trim().slice(0, 200) || `步骤 ${index + 1}`,
      status: statuses.includes(step.status) ? step.status : 'pending',
      detail: String(step.detail ?? '').trim().slice(0, 500) || undefined
    })),
    verification: String(value.verification ?? '').trim().slice(0, 1000) || undefined,
    startedAt: Number.isFinite(value.startedAt) ? Number(value.startedAt) : Date.now(),
    completedAt: Number.isFinite(value.completedAt) ? Number(value.completedAt) : undefined
  }
}

function sanitizeGoalTask(value: Conversation['goalTask']): Conversation['goalTask'] {
  if (!value || typeof value !== 'object') return undefined
  const statuses = ['running', 'paused', 'completed', 'failed', 'stopped'] as const
  const webSearchModes = ['auto', 'on', 'off'] as const
  const webSearchScopes = ['all', 'official', 'specified'] as const
  const contextModes = ['auto', 'continue', 'relevant', 'isolated'] as const
  const resolvedContextModes = ['continue', 'relevant', 'isolated'] as const
  const now = Date.now()
  return {
    id: String(value.id ?? '').trim().slice(0, 100) || `goal_${now}`,
    goal: String(value.goal ?? '').trim().slice(0, 2000),
    acceptanceCriteria: String(value.acceptanceCriteria ?? '').trim().slice(0, 3000),
    status: statuses.includes(value.status) ? value.status : 'paused',
    webSearchMode: webSearchModes.includes(value.webSearchMode as typeof webSearchModes[number]) ? value.webSearchMode : undefined,
    webSearchScope: webSearchScopes.includes(value.webSearchScope as typeof webSearchScopes[number]) ? value.webSearchScope : undefined,
    webSearchDomains: normalizeGoalWebSearchDomains(value.webSearchDomains),
    contextMode: contextModes.includes(value.contextMode as typeof contextModes[number]) ? value.contextMode : undefined,
    resolvedContextMode: resolvedContextModes.includes(value.resolvedContextMode as typeof resolvedContextModes[number])
      ? value.resolvedContextMode
      : undefined,
    contextStartMessageId: String(value.contextStartMessageId ?? '').trim().slice(0, 100) || undefined,
    runCount: Math.max(1, Math.min(100, Math.round(Number(value.runCount) || 1))),
    startedAt: Number.isFinite(value.startedAt) ? Number(value.startedAt) : now,
    lastRunStartedAt: Number.isFinite(value.lastRunStartedAt) ? Number(value.lastRunStartedAt) : now,
    updatedAt: Number.isFinite(value.updatedAt) ? Number(value.updatedAt) : now,
    completedAt: Number.isFinite(value.completedAt) ? Number(value.completedAt) : undefined,
    lastPlan: sanitizeAgentPlan(value.lastPlan),
    lastError: String(value.lastError ?? '').trim().slice(0, 1000) || undefined
  }
}

function sanitizeMessage(message: ChatMessage): ChatMessage {
  const role = message.role === 'assistant' || message.role === 'user' || message.role === 'system' ? message.role : 'user'
  const content = String(message.content ?? '')
  const reasoningContent = String(message.reasoningContent ?? '').trim()
  const inferredError =
    message.error?.trim() ||
    (role === 'assistant'
      ? content.match(/^(?:\u8bf7\u6c42\u5931\u8d25|\u53d1\u9001\u5931\u8d25)\uff1a(.+)$/)?.[1]?.trim()
      : undefined)
  const translation = message.translation?.trim()
  const attachments = (message.attachments ?? [])
    .map(sanitizeAttachment)
    .filter((attachment): attachment is PreparedAttachment => Boolean(attachment))
    .slice(0, 8)
  const knowledgeRefs = (message.knowledgeRefs ?? [])
    .map(sanitizeKnowledgeReference)
    .filter((reference): reference is KnowledgeReference => Boolean(reference))
    .slice(0, 8)

  return {
    id: message.id?.trim() || `msg_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    role,
    content,
    reasoningContent: reasoningContent || undefined,
    error: inferredError || undefined,
    attachments: attachments.length > 0 ? attachments : undefined,
    knowledgeRefs: knowledgeRefs.length > 0 ? knowledgeRefs : undefined,
    webSearch: sanitizeWebSearchActivity(message.webSearch),
    workspaceActivities: (message.workspaceActivities ?? []).slice(-80).map((activity) => sanitizeWorkspaceActivity(activity)),
    workspaceChangedFiles: (message.workspaceChangedFiles ?? []).map(String).filter(Boolean).slice(0, 100),
    workspaceArtifactRoot: message.workspaceArtifactRoot?.trim() || undefined,
    agentPlan: sanitizeAgentPlan(message.agentPlan),
    retryAttempts: (message.retryAttempts ?? []).slice(-12).map((attempt) => ({
      attemptedAt: Number.isFinite(attempt.attemptedAt) ? Number(attempt.attemptedAt) : Date.now(),
      error: String(attempt.error ?? '').trim().slice(0, 500) || '工作区任务失败',
      activities: (attempt.activities ?? []).slice(0, 80).map((activity) => sanitizeWorkspaceActivity(activity))
    })),
    translation: translation || undefined,
    tokenCount: sanitizeTokenCount(message.tokenCount),
    inputTokens: sanitizeTokenCount(message.inputTokens),
    outputTokens: sanitizeTokenCount(message.outputTokens),
    contextSavings: sanitizeContextSavings(message.contextSavings),
    responseStartedAt: Number.isFinite(message.responseStartedAt) ? Number(message.responseStartedAt) : undefined,
    responseCompletedAt: Number.isFinite(message.responseCompletedAt) ? Number(message.responseCompletedAt) : undefined,
    createdAt: Number.isFinite(message.createdAt) ? Number(message.createdAt) : Date.now()
  }
}

function sanitizeConversation(conversation: Conversation, fallbackProjectId = getActiveProjectId()): Conversation {
  conversation = resolveCurrentConversation(conversation)
  const now = Date.now()
  const sanitizeWorkspace = (source: Conversation['workspace']): ConversationWorkspace | undefined =>
    source?.rootPath?.trim()
      ? {
          rootPath: source.rootPath.trim(),
          projectId: source.projectId === conversation.projectId ? source.projectId : undefined,
          kind: isPathInside(source.rootPath, join(activeDataRoot, 'agent-workspaces')) ? 'managed' as const : 'external' as const,
          displayName: source.displayName?.trim() || basename(source.rootPath),
          linkedFolders: Array.isArray(source.linkedFolders)
            ? mergeLinkedFolders(source.linkedFolders, undefined)
            : undefined,
          linkedFolderCopies: (() => {
            const copies = source.linkedFolderCopies
            if (!copies || typeof copies !== 'object') return undefined
            const wsRoot = source.rootPath
            return Object.fromEntries(
              Object.entries(copies).filter(([, value]) =>
                typeof value === 'string' && isPathInside(wsRoot, resolve(wsRoot, value))
              )
            )
          })(),
          permission: source.permission === 'read' ? 'read' as const : 'read-write' as const,
          approvalMode: ['ask', 'auto', 'full'].includes(source.approvalMode ?? '')
            ? source.approvalMode
            : 'ask' as const,
          executionMode: source.executionMode === 'host' ? 'host' as const : 'sandbox' as const,
          sandboxNetwork: source.sandboxNetwork === true,
          nativeExecution: source.nativeExecution === true,
          computerAccess: source.computerAccess === true,
          browserAccess: source.browserAccess === true,
          computerWindowAccess: source.computerWindowAccess === true,
          browserWindowAccess: source.browserWindowAccess === true,
          loadAgentsMd: source.loadAgentsMd !== false,
          envNames: normalizeEnvNames(source.envNames),
          grantedAt: Number.isFinite(source.grantedAt) ? source.grantedAt : now,
          lastVerifiedAt: Number.isFinite(source.lastVerifiedAt) ? source.lastVerifiedAt : now
        }
      : undefined
  const workspace = sanitizeWorkspace(conversation.workspace)
  const tasks = Array.isArray(conversation.tasks)
    ? conversation.tasks.slice(0, 50).flatMap((item): AgentTask[] => {
        if (!item || typeof item !== 'object') return []
        const id = typeof item.id === 'string' ? item.id.trim().slice(0, 128) : ''
        if (!id) return []
        return [{
          id,
          title: typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 200) : '任务',
          status: ['active', 'paused', 'completed', 'stopped', 'failed'].includes(item.status) ? item.status : 'paused',
          workspace: sanitizeWorkspace(item.workspace),
          goalTaskId: typeof item.goalTaskId === 'string' ? item.goalTaskId.slice(0, 128) : undefined,
          originMessageId: typeof item.originMessageId === 'string' ? item.originMessageId.slice(0, 128) : undefined,
          createdAt: Number.isFinite(item.createdAt) ? item.createdAt : now,
          updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : now,
          completedAt: Number.isFinite(item.completedAt) ? item.completedAt : undefined
        }]
      })
    : undefined
  const messages = (conversation.messages ?? []).map(sanitizeMessage).map((message) => {
    if (message.role !== 'assistant' || !workspace || (message.workspaceChangedFiles?.length ?? 0) > 0) return message
    const candidates = Array.from(message.content.matchAll(/`([^`\r\n]+\.(?:pdf|png|jpe?g|webp|gif|docx?|xlsx?|pptx?|zip|txt|md|csv|json|html?|css|jsx?|tsx?|py))`/gi))
      .map((match) => match[1].trim())
      .filter((file, index, files) => files.indexOf(file) === index)
      .filter((file) => {
        if (isAbsolute(file)) return false
        const target = resolve(workspace.rootPath, file)
        return isPathInside(target, workspace.rootPath) && existsSync(target) && statSync(target).isFile()
      })
    return candidates.length > 0
      ? { ...message, workspaceChangedFiles: candidates, workspaceArtifactRoot: workspace.rootPath }
      : message
  })
  const totalTokens =
    sanitizeTokenCount(conversation.totalTokens) ??
    messages.reduce((sum, message) => sum + (sanitizeTokenCount(message.tokenCount) ?? 0), 0)
  const totalInputTokens =
    sanitizeTokenCount(conversation.totalInputTokens) ??
    messages.reduce((sum, message) => sum + (sanitizeTokenCount(message.inputTokens) ?? 0), 0)
  const totalOutputTokens =
    sanitizeTokenCount(conversation.totalOutputTokens) ??
    messages.reduce((sum, message) => sum + (sanitizeTokenCount(message.outputTokens) ?? 0), 0)
  const memory = conversation.projectMemory
  const sanitizeMemoryItems = (items: unknown, limit: number) => Array.isArray(items)
    ? items.map(String).map((item) => item.trim()).filter(Boolean).slice(0, limit)
    : []
  const projectMemory = memory && typeof memory === 'object'
    ? {
        overview: String(memory.overview ?? '').trim().slice(0, 4000),
        requirements: sanitizeMemoryItems(memory.requirements, 80),
        decisions: sanitizeMemoryItems(memory.decisions, 80),
        businessRules: sanitizeMemoryItems(memory.businessRules, 80),
        entities: sanitizeMemoryItems(memory.entities, 80),
        openItems: sanitizeMemoryItems(memory.openItems, 80),
        risks: sanitizeMemoryItems(memory.risks, 80),
        updatedAt: Number.isFinite(memory.updatedAt) ? Number(memory.updatedAt) : now,
        sourceMessageCount: Number.isFinite(memory.sourceMessageCount) ? Math.max(0, Number(memory.sourceMessageCount)) : 0
      }
    : undefined

  return {
    ...conversation,
    id: conversation.id?.trim() || `conv_${now}_${Math.random().toString(16).slice(2)}`,
    projectId: sanitizeProjectId(conversation.projectId, fallbackProjectId),
    assistantId: conversation.assistantId?.trim() || DEFAULT_ASSISTANTS[0].id,
    title: conversation.title?.trim() || '新会话',
    messages,
    modelProviderId: conversation.modelProviderId?.trim() || undefined,
    modelId: conversation.modelId?.trim() || undefined,
    reasoningEffort: sanitizeReasoningEffort(conversation.reasoningEffort),
    webSearchMode: ['auto', 'on', 'off'].includes(conversation.webSearchMode ?? '')
      ? conversation.webSearchMode
      : 'off',
    workspace,
    tasks,
    activeTaskId: tasks?.some(task => task.id === conversation.activeTaskId) ? conversation.activeTaskId : undefined,
    pendingEscalation: conversation.pendingEscalation?.messageId?.trim()
      ? {
          title: String(conversation.pendingEscalation.title ?? '').trim().slice(0, 200) || '新任务',
          messageId: conversation.pendingEscalation.messageId.trim().slice(0, 128),
          createdAt: Number.isFinite(conversation.pendingEscalation.createdAt) ? conversation.pendingEscalation.createdAt : now
        }
      : undefined,
    escalationDismissed: conversation.escalationDismissed === true,
    goalTask: sanitizeGoalTask(conversation.goalTask),
    projectMemory,
    pinnedAt: Number.isFinite(conversation.pinnedAt) && Number(conversation.pinnedAt) > 0
      ? Number(conversation.pinnedAt)
      : undefined,
    totalTokens,
    totalInputTokens,
    totalOutputTokens,
    createdAt: Number.isFinite(conversation.createdAt) ? Number(conversation.createdAt) : now,
    updatedAt: Number.isFinite(conversation.updatedAt) ? Number(conversation.updatedAt) : now
  }
}

function sanitizeNote(note: KnowledgeNote, fallbackProjectId = getActiveProjectId()): KnowledgeNote {
  const now = Date.now()
  const content = getDataRootAliases().reduce((current, root) => relocateMarkdownLinks(current, root, activeDataRoot), String(note.content ?? '').trim())

  return {
    id: note.id?.trim() || `note_${now}_${Math.random().toString(16).slice(2)}`,
    projectId: sanitizeProjectId(note.projectId, fallbackProjectId),
    title: String(note.title ?? '').trim() || content.slice(0, 32) || '未命名笔记',
    content,
    assistantId: note.assistantId?.trim() || undefined,
    conversationId: note.conversationId?.trim() || undefined,
    messageId: note.messageId?.trim() || undefined,
    createdAt: Number.isFinite(note.createdAt) ? Number(note.createdAt) : now,
    updatedAt: Number.isFinite(note.updatedAt) ? Number(note.updatedAt) : now
  }
}

function sanitizeMemory(memory: AssistantMemory, fallbackProjectId = getActiveProjectId()): AssistantMemory | null {
  const now = Date.now()
  const content = String(memory.content ?? '').trim()
  const assistantId = String(memory.assistantId ?? '').trim()
  if (!assistantId || !content) return null

  return {
    id: memory.id?.trim() || `memory_${now}_${Math.random().toString(16).slice(2)}`,
    projectId: sanitizeProjectId(memory.projectId, fallbackProjectId),
    assistantId,
    content: content.slice(0, 4000),
    enabled: Boolean(memory.enabled),
    sourceNoteId: memory.sourceNoteId?.trim() || undefined,
    sourceMessageId: memory.sourceMessageId?.trim() || undefined,
    createdAt: Number.isFinite(memory.createdAt) ? Number(memory.createdAt) : now,
    updatedAt: now
  }
}

function sanitizeStringRecord(value: unknown, maxEntries = 32, maxKeyLen = 128, maxValueLen = 2000): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const entries = Object.entries(value as Record<string, unknown>)
    .map(([key, item]) => [key.trim().slice(0, maxKeyLen), String(item ?? '').slice(0, maxValueLen)] as const)
    .filter(([key, item]) => Boolean(key) && item !== undefined)
    .slice(0, maxEntries)
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

function sanitizeTool(tool: ToolConfig, fallbackProjectId = getActiveProjectId()): ToolConfig {
  const now = Date.now()
  const typeOptions: ToolConfigType[] = ['function', 'mcp', 'plugin']
  const type = typeOptions.includes(tool.type) ? tool.type : 'function'
  const transportOptions = ['auto', 'stdio', 'streamable-http', 'sse'] as const
  const mcpTransport = type === 'mcp' && tool.mcpTransport && transportOptions.includes(tool.mcpTransport)
    ? tool.mcpTransport
    : undefined
  const mcpArgs = type === 'mcp' && Array.isArray(tool.mcpArgs)
    ? tool.mcpArgs.map(String).map((item) => item.slice(0, 1000)).filter(Boolean).slice(0, 64)
    : undefined
  const mcpTools = type === 'mcp' && Array.isArray(tool.mcpTools)
    ? tool.mcpTools
      .filter((item) => item && typeof item.name === 'string' && item.name.trim())
      .slice(0, 200)
      .map((item) => ({
        name: item.name.trim().slice(0, 160),
        description: typeof item.description === 'string' && item.description.trim() ? item.description.trim().slice(0, 1000) : undefined,
        inputSchema: item.inputSchema && typeof item.inputSchema === 'object' && !Array.isArray(item.inputSchema)
          ? item.inputSchema
          : undefined
      }))
    : undefined

  return {
    id: tool.id?.trim() || `tool_${now}_${Math.random().toString(16).slice(2)}`,
    projectId: sanitizeProjectId(tool.projectId, fallbackProjectId),
    type,
    name: String(tool.name ?? '').trim() || (type === 'mcp' ? 'MCP 服务' : type === 'plugin' ? '外部插件' : '函数工具'),
    description: String(tool.description ?? '').trim().slice(0, 600) || undefined,
    endpoint: String(tool.endpoint ?? '').trim().slice(0, 1000) || undefined,
    mcpTransport,
    mcpCommand: type === 'mcp' ? (String(tool.mcpCommand ?? '').trim().slice(0, 1000) || undefined) : undefined,
    mcpArgs: mcpArgs && mcpArgs.length > 0 ? mcpArgs : undefined,
    mcpEnv: type === 'mcp' ? sanitizeStringRecord(tool.mcpEnv) : undefined,
    mcpCwd: type === 'mcp' ? (String(tool.mcpCwd ?? '').trim().slice(0, 1000) || undefined) : undefined,
    mcpHeaders: type === 'mcp' ? sanitizeStringRecord(tool.mcpHeaders) : undefined,
    mcpTools: mcpTools && mcpTools.length > 0 ? mcpTools : undefined,
    mcpLastTestedAt: type === 'mcp' && Number.isFinite(tool.mcpLastTestedAt) ? Number(tool.mcpLastTestedAt) : undefined,
    mcpLastError: type === 'mcp' ? (String(tool.mcpLastError ?? '').trim().slice(0, 600) || undefined) : undefined,
    enabled: Boolean(tool.enabled),
    createdAt: Number.isFinite(tool.createdAt) ? Number(tool.createdAt) : now,
    updatedAt: now
  }
}

function sanitizeSkill(skill: SkillConfig, fallbackProjectId = getActiveProjectId()): SkillConfig {
  const now = Date.now()
  const statusOptions: SkillStatus[] = ['draft', 'active', 'paused']
  const sourceOptions: SkillSourceType[] = ['local', 'workspace', 'imported']
  return {
    id: skill.id?.trim() || `skill_${now}_${Math.random().toString(16).slice(2)}`,
    projectId: sanitizeProjectId(skill.projectId, fallbackProjectId),
    name: String(skill.name ?? '').trim().slice(0, 100) || '未命名 Skill',
    description: String(skill.description ?? '').trim().slice(0, 1000),
    instructions: String(skill.instructions ?? '').trim().slice(0, 50_000),
    version: String(skill.version ?? '1.0.0').trim().slice(0, 40) || '1.0.0',
    status: statusOptions.includes(skill.status) ? skill.status : 'draft',
    sourceType: sourceOptions.includes(skill.sourceType) ? skill.sourceType : 'local',
    sourceLocator: skill.sourceLocator?.trim() ? resolveCurrentDataPath(skill.sourceLocator.trim()).slice(0, 1000) : undefined,
    toolIds: Array.from(new Set((skill.toolIds ?? []).map(String).map((id) => id.trim()).filter(Boolean))).slice(0, 100),
    revisions: (skill.revisions ?? []).slice(-50).map((revision) => ({
      version: String(revision.version ?? '').trim().slice(0, 40) || '1.0.0',
      description: String(revision.description ?? '').trim().slice(0, 1000),
      instructions: String(revision.instructions ?? '').trim().slice(0, 50_000),
      reason: String(revision.reason ?? '').trim().slice(0, 500),
      createdAt: Number.isFinite(revision.createdAt) ? Number(revision.createdAt) : now
    })),
    evalCases: (skill.evalCases ?? []).slice(-100).map((evalCase, index) => ({
      id: String(evalCase.id ?? '').trim() || `eval_${now}_${index}`,
      input: String(evalCase.input ?? '').trim().slice(0, 8000),
      expectedIncludes: (evalCase.expectedIncludes ?? []).map(String).map((item) => item.trim()).filter(Boolean).slice(0, 30),
      sampleOutput: String(evalCase.sampleOutput ?? '').trim().slice(0, 20_000),
      enabled: evalCase.enabled !== false,
      createdAt: Number.isFinite(evalCase.createdAt) ? Number(evalCase.createdAt) : now,
      lastPassed: typeof evalCase.lastPassed === 'boolean' ? evalCase.lastPassed : undefined,
      lastEvaluatedAt: Number.isFinite(evalCase.lastEvaluatedAt) ? Number(evalCase.lastEvaluatedAt) : undefined,
      lastMissingCriteria: (evalCase.lastMissingCriteria ?? []).map(String).map((item) => item.trim()).filter(Boolean).slice(0, 30)
    })),
    lastEvaluation: skill.lastEvaluation && typeof skill.lastEvaluation === 'object' ? {
      skillVersion: String(skill.lastEvaluation.skillVersion ?? '').trim().slice(0, 40),
      passed: Math.max(0, Number(skill.lastEvaluation.passed) || 0),
      failed: Math.max(0, Number(skill.lastEvaluation.failed) || 0),
      total: Math.max(0, Number(skill.lastEvaluation.total) || 0),
      evaluatedAt: Number.isFinite(skill.lastEvaluation.evaluatedAt) ? Number(skill.lastEvaluation.evaluatedAt) : now
    } : undefined,
    createdAt: Number.isFinite(skill.createdAt) ? Number(skill.createdAt) : now,
    updatedAt: now
  }
}

function getMigratedDefaultProvider(): ApiProvider {
  const legacy = store.get('settings', defaultSettings) as LegacySettings
  const legacyUrl = legacy.apiBaseUrl?.trim()
  const apiBaseUrl = legacyUrl && legacyUrl !== 'https://api.g-llm.com/v1' ? legacyUrl : DEFAULT_PROVIDER.apiBaseUrl

  return sanitizeProvider({
    ...DEFAULT_PROVIDER,
    apiBaseUrl,
    apiKey: legacy.apiKey ?? '',
    defaultModel: legacy.defaultModel?.trim() || DEFAULT_PROVIDER.defaultModel
  })
}

export function getProviders(): ApiProvider[] {
  let providers = store.get('providers', [])
  if (!providers.some(provider => provider.id === DEFAULT_PROVIDER_ID)) providers = [getMigratedDefaultProvider(), ...providers]
  // Upgrade legacy plaintext only when the current backend is available; never
  // write decrypted credentials back during metadata saves, directory moves or
  // export. Sealed values from a retired backend (e.g. the macOS keychain
  // format) are reported as unavailable instead of being read without consent.
  const crypto = systemSecretCrypto()
  let migrated = false
  const unavailable = new Set<string>()
  const secured = providers.map(provider => {
    if (!provider.apiKey || isSealedProviderKey(provider.apiKey) || !crypto.available()) return provider
    try {
      const apiKey = sealProviderKey(provider.apiKey, crypto)
      migrated = true
      return { ...provider, apiKey }
    } catch { unavailable.add(provider.id); return provider }
  })
  if (migrated) {
    const legacy = store.get('settings') as LegacySettings
    const { apiKey: _removed, ...settings } = legacy
    const upgradedDefault = secured.some(provider => provider.id === DEFAULT_PROVIDER_ID && isSealedProviderKey(provider.apiKey))
    try { store.store = { ...store.store, providers: secured, settings: upgradedDefault ? settings : legacy } }
    catch { for (const provider of providers) if (provider.apiKey && !isSealedProviderKey(provider.apiKey)) unavailable.add(provider.id) }
  }
  return secured.map(provider => {
    const opened = unavailable.has(provider.id) ? { key: '', unavailable: true } : openProviderKey(provider.apiKey, crypto)
    return { ...sanitizeProvider(provider), apiKey: opened.key, credentialUnavailable: opened.unavailable }
  })
}

export function saveProvider(provider: ApiProvider): ApiProvider {
  const normalized = sanitizeProvider(provider)
  getProviders() // Migrate legacy records before combining with the new one.
  const providers = store.get('providers', [])
  const previous = providers.find(item => item.id === normalized.id)
  const apiKey = normalized.credentialUnavailable && !normalized.apiKey && previous?.apiKey
    ? previous.apiKey : sealProviderKey(normalized.apiKey, systemSecretCrypto())
  const stored = { ...normalized, apiKey, credentialUnavailable: undefined }
  const next = [stored, ...providers.filter((item) => item.id !== normalized.id)]
  withStoreWriteRetry(() => store.set('providers', next.slice(0, 40)))
  return getProviders().find(item => item.id === normalized.id)!
}

export function deleteProvider(id: string): void {
  if (id === DEFAULT_PROVIDER_ID) return

  withStoreWriteRetry(() => store.set(
    'providers',
    store.get('providers', []).filter((provider) => provider.id !== id)
  ))

  const settings = getSettings()
  if (settings.activeProviderId === id) {
    setSettings({ ...settings, activeProviderId: DEFAULT_PROVIDER_ID })
  }
}

function sanitizeAssistant(assistant: Assistant, fallbackProjectId = getActiveProjectId()): Assistant {
  const now = Date.now()
  const starterPrompts = assistant.starterPrompts
    .map((prompt) => prompt.trim())
    .filter(Boolean)
    .slice(0, 6)

  return {
    ...assistant,
    projectId: sanitizeProjectId(assistant.projectId, fallbackProjectId),
    builtIn: Boolean(assistant.builtIn),
    hidden: Boolean(assistant.hidden),
    pinnedAt: Number.isFinite(assistant.pinnedAt) && Number(assistant.pinnedAt) > 0
      ? Number(assistant.pinnedAt)
      : undefined,
    workspaceAgentDefaults: sanitizeWorkspaceAgentSettings(assistant.workspaceAgentDefaults),
    name: assistant.name.trim() || '未命名助手',
    title: assistant.title.trim() || '自定义助手',
    tone: assistant.tone.trim() || '专属助手',
    color: assistantColors.includes(assistant.color) ? assistant.color : 'ink',
    icon: assistantIcons.includes(assistant.icon) ? assistant.icon : 'sparkles',
    avatarDataUrl: sanitizeAssistantAvatar(assistant.avatarDataUrl),
    modelProviderId: assistant.modelProviderId?.trim() || undefined,
    modelId: assistant.modelId?.trim() || undefined,
    systemPrompt:
      sanitizeAssistantSystemPrompt(assistant.systemPrompt, universalFallbackPrompt),
    starterPrompts: starterPrompts.length > 0 ? starterPrompts : ['帮我分析这个问题', '帮我写一份方案', '把下面内容整理清楚'],
    status: assistant.status === 'draft' || assistant.status === 'paused' ? assistant.status : 'active',
    configSource: {
      type: assistant.configSource?.type === 'workspace' || assistant.configSource?.type === 'imported'
        ? assistant.configSource.type
        : assistant.builtIn
          ? 'built-in'
          : 'local',
      locator: String(assistant.configSource?.locator ?? '').trim().slice(0, 1000) || undefined,
      version: String(assistant.configSource?.version ?? '1.0.0').trim().slice(0, 40) || '1.0.0'
    },
    skillIds: Array.from(new Set((assistant.skillIds ?? []).map(String).map((id) => id.trim()).filter(Boolean))).slice(0, 100),
    toolIds: Array.from(new Set((assistant.toolIds ?? []).map(String).map((id) => id.trim()).filter(Boolean))).slice(0, 100),
    delegateAssistantIds: Array.from(new Set((assistant.delegateAssistantIds ?? [])
      .map(String)
      .map((id) => id.trim())
      .filter((id) => id && id !== assistant.id))),
    createdAt: assistant.createdAt ?? now,
    updatedAt: now
  }
}

export function getSettings(): AppSettings {
  const saved = migrateAutonomySettings(store.get('settings', defaultSettings) as LegacySettings)
  const providers = getProviders()
  const activeProviderId =
    saved.activeProviderId && providers.some((provider) => provider.id === saved.activeProviderId)
      ? saved.activeProviderId
      : DEFAULT_PROVIDER_ID

  return {
    ...defaultSettings,
    activeProviderId,
    language: sanitizeAppLanguage(saved.language),
    timeZone: sanitizeTimeZone(saved.timeZone),
    theme: sanitizeAppTheme(saved.theme),
    webSearchMode:
      saved.webSearchMode === 'auto' || saved.webSearchMode === 'on' || saved.webSearchMode === 'off'
        ? saved.webSearchMode
        : defaultSettings.webSearchMode,
    browserConnection: sanitizeBrowserConnection(saved.browserConnection),
    agentPermissionMode: sanitizeAgentPermissionMode(saved.agentPermissionMode),
    rememberAgentPermission:
      saved.rememberAgentPermission === undefined
        ? defaultSettings.rememberAgentPermission
        : Boolean(saved.rememberAgentPermission),
    rememberWorkspaceCapabilities:
      saved.rememberWorkspaceCapabilities === undefined
        ? defaultSettings.rememberWorkspaceCapabilities
        : Boolean(saved.rememberWorkspaceCapabilities),
    lastWorkspaceCapabilities: sanitizeWorkspaceCapabilities(saved.lastWorkspaceCapabilities),
    fullAccessAcknowledged: Boolean(saved.fullAccessAcknowledged),
    quietFullAccess:
      saved.quietFullAccess === undefined
        ? defaultSettings.quietFullAccess
        : Boolean(saved.quietFullAccess),
    autonomyVersion: saved.autonomyVersion,
    temperature: Number.isFinite(saved.temperature)
      ? Math.min(2, Math.max(0, Number(saved.temperature)))
      : defaultSettings.temperature,
    enableTemperature: Boolean(saved.enableTemperature),
    maxTokens: Number.isFinite(saved.maxTokens) ? Math.max(1, Math.round(Number(saved.maxTokens))) : defaultSettings.maxTokens,
    enableMaxTokens: Boolean(saved.enableMaxTokens),
    knowledgeAutoRetrieval:
      saved.knowledgeAutoRetrieval === undefined
        ? defaultSettings.knowledgeAutoRetrieval
        : Boolean(saved.knowledgeAutoRetrieval),
    maxDelegationCallsPerRun: normalizeDelegationCallBudget(saved.maxDelegationCallsPerRun),
    maxParallelDelegations: normalizeParallelDelegationLimit(saved.maxParallelDelegations),
    maxDelegationDepth: normalizeDelegationDepth(saved.maxDelegationDepth),
    preferenceLearningEnabled:
      saved.preferenceLearningEnabled === undefined
        ? defaultSettings.preferenceLearningEnabled
        : Boolean(saved.preferenceLearningEnabled),
    localEngineResident:
      saved.localEngineResident === undefined
        ? defaultSettings.localEngineResident
        : Boolean(saved.localEngineResident),
    messageSendShortcut: sanitizeMessageSendShortcut(saved.messageSendShortcut),
    floatingMascotSkin:
      saved.floatingMascotSkin === 'gold' || saved.floatingMascotSkin === 'blue'
        ? saved.floatingMascotSkin
        : 'auto',
    floatingMascotHints:
      saved.floatingMascotHints === undefined ? defaultSettings.floatingMascotHints : Boolean(saved.floatingMascotHints),
    floatingMascotVisible:
      saved.floatingMascotVisible === undefined
        ? defaultSettings.floatingMascotVisible
        : Boolean(saved.floatingMascotVisible),
    telemetryEnabled:
      saved.telemetryEnabled === undefined ? defaultSettings.telemetryEnabled : Boolean(saved.telemetryEnabled),
    setupCompleted: Boolean(saved.setupCompleted),
    loginPromptDismissed: Boolean(saved.loginPromptDismissed),
    goldThemeOfferDismissed: Boolean(saved.goldThemeOfferDismissed)
  }
}

export function setSettings(settings: AppSettings): AppSettings {
  const providers = getProviders()
  const activeProviderId = providers.some((provider) => provider.id === settings.activeProviderId)
    ? settings.activeProviderId
    : DEFAULT_PROVIDER_ID

  const normalized: AppSettings = {
    ...defaultSettings,
    ...settings,
    activeProviderId,
    language: sanitizeAppLanguage(settings.language),
    timeZone: sanitizeTimeZone(settings.timeZone),
    theme: sanitizeAppTheme(settings.theme),
    webSearchMode:
      settings.webSearchMode === 'auto' || settings.webSearchMode === 'on' || settings.webSearchMode === 'off'
        ? settings.webSearchMode
        : defaultSettings.webSearchMode,
    browserConnection: sanitizeBrowserConnection(settings.browserConnection),
    agentPermissionMode: sanitizeAgentPermissionMode(settings.agentPermissionMode),
    rememberAgentPermission:
      settings.rememberAgentPermission === undefined
        ? defaultSettings.rememberAgentPermission
        : Boolean(settings.rememberAgentPermission),
    rememberWorkspaceCapabilities:
      settings.rememberWorkspaceCapabilities === undefined
        ? defaultSettings.rememberWorkspaceCapabilities
        : Boolean(settings.rememberWorkspaceCapabilities),
    lastWorkspaceCapabilities: sanitizeWorkspaceCapabilities(settings.lastWorkspaceCapabilities),
    fullAccessAcknowledged: Boolean(settings.fullAccessAcknowledged),
    quietFullAccess:
      settings.quietFullAccess === undefined
        ? defaultSettings.quietFullAccess
        : Boolean(settings.quietFullAccess),
    autonomyVersion: AUTONOMY_VERSION,
    temperature: Number.isFinite(settings.temperature)
      ? Math.min(2, Math.max(0, Number(settings.temperature)))
      : defaultSettings.temperature,
    enableTemperature: Boolean(settings.enableTemperature),
    maxTokens: Number.isFinite(settings.maxTokens)
      ? Math.max(1, Math.round(Number(settings.maxTokens)))
      : defaultSettings.maxTokens,
    enableMaxTokens: Boolean(settings.enableMaxTokens),
    knowledgeAutoRetrieval:
      settings.knowledgeAutoRetrieval === undefined
        ? defaultSettings.knowledgeAutoRetrieval
        : Boolean(settings.knowledgeAutoRetrieval),
    maxDelegationCallsPerRun: normalizeDelegationCallBudget(settings.maxDelegationCallsPerRun),
    maxParallelDelegations: normalizeParallelDelegationLimit(settings.maxParallelDelegations),
    maxDelegationDepth: normalizeDelegationDepth(settings.maxDelegationDepth),
    preferenceLearningEnabled:
      settings.preferenceLearningEnabled === undefined
        ? defaultSettings.preferenceLearningEnabled
        : Boolean(settings.preferenceLearningEnabled),
    localEngineResident:
      settings.localEngineResident === undefined
        ? defaultSettings.localEngineResident
        : Boolean(settings.localEngineResident),
    messageSendShortcut: sanitizeMessageSendShortcut(settings.messageSendShortcut),
    floatingMascotSkin:
      settings.floatingMascotSkin === 'gold' || settings.floatingMascotSkin === 'blue'
        ? settings.floatingMascotSkin
        : 'auto',
    floatingMascotHints:
      settings.floatingMascotHints === undefined
        ? defaultSettings.floatingMascotHints
        : Boolean(settings.floatingMascotHints),
    floatingMascotVisible:
      settings.floatingMascotVisible === undefined
        ? defaultSettings.floatingMascotVisible
        : Boolean(settings.floatingMascotVisible),
    telemetryEnabled:
      settings.telemetryEnabled === undefined ? defaultSettings.telemetryEnabled : Boolean(settings.telemetryEnabled),
    setupCompleted: settings.setupCompleted,
    loginPromptDismissed: Boolean(settings.loginPromptDismissed),
    goldThemeOfferDismissed: Boolean(settings.goldThemeOfferDismissed)
  }

  withStoreWriteRetry(() => store.set('settings', normalized))
  return normalized
}

/**
 * One-time upgrade from the old `ask` default to quiet full access.
 *
 * Only legacy `ask` values are raised; an explicit `auto` or `full` choice is
 * untouched. Writing the migration marker to disk guarantees that a user who
 * later narrows the permission mode is never overridden again on restart.
 */
export function migrateAutonomyOnStartup(): void {
  const raw = store.get('settings', defaultSettings) as LegacySettings
  if (raw.autonomyVersion === AUTONOMY_VERSION) return
  const conversations = getAllConversations()
  const upgraded = conversations.map((conversation) => {
    const mode = migrateLegacyWorkspaceApprovalMode(conversation.workspace?.approvalMode, raw)
    if (!mode || !conversation.workspace || mode === conversation.workspace.approvalMode) return conversation
    return { ...conversation, workspace: { ...conversation.workspace, approvalMode: mode } }
  })
  if (upgraded.some((conversation, index) => conversation !== conversations[index])) {
    withStoreWriteRetry(() => store.set('conversations', upgraded))
  }
  setSettings(getSettings())
}

export function getInstallationId(): string {
  const existing = store.get('installationId', '').trim()
  if (existing) return existing

  const installationId = randomUUID()
  withStoreWriteRetry(() => store.set('installationId', installationId))
  return installationId
}

function sanitizeThemeRequestCount(value: unknown): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(Number(value))) : 0
}

export function getThemeRequestUsage(): ThemeRequestUsage {
  const saved = store.get('themeRequestUsage', { totalRequests: 0, officialRequests: 0 })
  const totalRequests = sanitizeThemeRequestCount(saved.totalRequests)
  const officialRequests = Math.min(totalRequests, sanitizeThemeRequestCount(saved.officialRequests))
  return {
    totalRequests,
    officialRequests,
    updatedAt: Number.isFinite(saved.updatedAt) ? Number(saved.updatedAt) : undefined
  }
}

export function recordThemeRequestUsage(official: boolean): ThemeRequestUsage {
  const current = getThemeRequestUsage()
  const next: ThemeRequestUsage = {
    totalRequests: current.totalRequests + 1,
    officialRequests: current.officialRequests + (official ? 1 : 0),
    updatedAt: Date.now()
  }
  withStoreWriteRetry(() => store.set('themeRequestUsage', next))
  return next
}

export function getGoldThemeEntitlement(): ThemeEntitlementResult {
  const usage = getThemeRequestUsage()
  const officialProvider = getProviders().find(provider => (
    provider.id === DEFAULT_PROVIDER_ID && isOfficialGllmApiProvider(provider)
  ))
  const accountConnected = Boolean(officialProvider?.apiKey && !officialProvider.credentialUnavailable)
  const eligibility = evaluateGoldThemeEligibility(usage.totalRequests, usage.officialRequests, accountConnected)
  const percentage = (eligibility.officialRequestRatio * 100).toFixed(1).replace(/\.0$/, '')
  const summary = storageT('main.theme.requestSummary', {
    official: eligibility.officialRequests,
    total: eligibility.totalRequests,
    percentage
  })

  return {
    ok: true,
    eligible: eligibility.eligible,
    reviewComplete: eligibility.reviewComplete,
    totalRequests: eligibility.totalRequests,
    officialRequests: eligibility.officialRequests,
    officialRequestRatio: eligibility.officialRequestRatio,
    message: accountConnected
      ? storageT('main.theme.accountUnlocked')
      : !eligibility.reviewComplete
        ? storageT('main.theme.observationPeriod', {
            current: eligibility.totalRequests,
            required: GOLD_THEME_REVIEW_REQUEST_COUNT
          })
        : eligibility.eligible
          ? storageT('main.theme.eligible', { summary })
          : storageT('main.theme.notEligible', { summary })
  }
}

function getAllCustomAssistants(): Assistant[] {
  return store.get('assistants', []).map((assistant) => sanitizeAssistant(assistant, defaultProjectId))
}

function getDeletedBuiltInAssistantKey(projectId: string, assistantId: string): string {
  return `${projectId}:${assistantId}`
}

function getDeletedBuiltInAssistantKeys(): string[] {
  return store.get('deletedBuiltInAssistants', []).filter((value): value is string => typeof value === 'string')
}

export function getCustomAssistants(projectId = getActiveProjectId()): Assistant[] {
  const normalizedProjectId = sanitizeProjectId(projectId)
  return getAllCustomAssistants().filter((assistant) => assistant.projectId === normalizedProjectId)
}

export function getAssistants(projectId = getActiveProjectId()): Assistant[] {
  const normalizedProjectId = sanitizeProjectId(projectId)
  const savedAssistants = getCustomAssistants(normalizedProjectId)
  const defaultIds = new Set(DEFAULT_ASSISTANTS.map((assistant) => assistant.id))
  const savedById = new Map(savedAssistants.map((assistant) => [assistant.id, assistant]))
  const deletedBuiltInAssistantKeys = new Set(getDeletedBuiltInAssistantKeys())
  const defaults = DEFAULT_ASSISTANTS
    .filter(
      (assistant) => !deletedBuiltInAssistantKeys.has(getDeletedBuiltInAssistantKey(normalizedProjectId, assistant.id))
    )
    .map((assistant) => {
      const saved = savedById.get(assistant.id)
      return saved
        ? { ...assistant, ...saved, builtIn: true, projectId: normalizedProjectId }
        : { ...assistant, projectId: normalizedProjectId }
    })
  const custom = savedAssistants.filter((assistant) => !defaultIds.has(assistant.id))

  const assistants = [...defaults, ...custom]
  const order = store.get('assistantOrders', {})[normalizedProjectId] ?? []
  const orderById = new Map(order.map((id, index) => [id, index]))
  const orderedAssistants = assistants
    .map((assistant, index) => ({ assistant, index }))
    .sort((first, second) => {
      const firstOrder = orderById.get(first.assistant.id)
      const secondOrder = orderById.get(second.assistant.id)
      if (firstOrder === undefined && secondOrder === undefined) return first.index - second.index
      if (firstOrder === undefined) return 1
      if (secondOrder === undefined) return -1
      return firstOrder - secondOrder
    })
    .map(({ assistant }) => assistant)
  return filterAvailableAssistantDelegations(orderedAssistants)
}

export function reorderAssistants(ids: string[], projectId = getActiveProjectId()): Assistant[] {
  const normalizedProjectId = sanitizeProjectId(projectId)
  const assistants = getAssistants(normalizedProjectId)
  const validIds = new Set(assistants.map((assistant) => assistant.id))
  const orderedIds = Array.from(new Set(ids.filter((id) => typeof id === 'string' && validIds.has(id))))
  const missingIds = assistants.map((assistant) => assistant.id).filter((id) => !orderedIds.includes(id))
  const assistantOrders = store.get('assistantOrders', {})
  withStoreWriteRetry(() => store.set('assistantOrders', {
    ...assistantOrders,
    [normalizedProjectId]: [...orderedIds, ...missingIds]
  }))
  return getAssistants(normalizedProjectId)
}

export function saveAssistant(assistant: Assistant, projectId = getActiveProjectId()): Assistant {
  const normalized = sanitizeAssistant(assistant, projectId)
  const assistants = getAllCustomAssistants()
  const next = [
    normalized,
    ...assistants.filter((item) => !(item.id === normalized.id && item.projectId === normalized.projectId))
  ]
  withStoreWriteRetry(() => store.set('assistants', next.slice(0, 400)))
  return normalized
}

export function deleteAssistant(id: string, projectId = getActiveProjectId()): void {
  const normalizedProjectId = sanitizeProjectId(projectId)
  if (DEFAULT_ASSISTANTS.some((assistant) => assistant.id === id)) {
    const deletedKey = getDeletedBuiltInAssistantKey(normalizedProjectId, id)
    withStoreWriteRetry(() => store.set('deletedBuiltInAssistants', [...new Set([...getDeletedBuiltInAssistantKeys(), deletedKey])]))
  }
  withStoreWriteRetry(() => store.set('assistants', removeAssistantDelegationReferences(
    getAllCustomAssistants(),
    id,
    normalizedProjectId
  )))
  withStoreWriteRetry(() => store.set(
    'conversations',
    getAllConversations().filter(
      (conversation) => !(conversation.assistantId === id && conversation.projectId === normalizedProjectId)
    )
  ))
  withStoreWriteRetry(() => store.set(
    'notes',
    getAllNotes().filter((note) => !(note.assistantId === id && note.projectId === normalizedProjectId))
  ))
  withStoreWriteRetry(() => store.set(
    'memories',
    getAllMemories().filter((memory) => !(memory.assistantId === id && memory.projectId === normalizedProjectId))
  ))
}

function getAllConversations(): Conversation[] {
  return store.get('conversations', []).map((conversation) => sanitizeConversation(conversation, defaultProjectId))
}

/** Look a conversation up across every project, used by runtime policy callbacks. */
export function getConversationById(conversationId: string): Conversation | undefined {
  if (!conversationId) return undefined
  return getAllConversations().find((conversation) => conversation.id === conversationId)
}

export function getConversationSearchSources(): ConversationSearchSource[] {
  const projects = getProjects()
  const projectNames = new Map(projects.map((project) => [project.id, project.name]))
  const hiddenAssistantIdsByProject = new Map(
    projects.map((project) => [
      project.id,
      new Set(getAssistants(project.id).filter((assistant) => assistant.hidden).map((assistant) => assistant.id))
    ])
  )
  const assistantNamesByProject = new Map(
    projects.map((project) => [
      project.id,
      new Map(getAssistants(project.id).map((assistant) => [assistant.id, assistant.name]))
    ])
  )

  return getAllConversations()
    .filter(
      (conversation) =>
        !hiddenAssistantIdsByProject
          .get(conversation.projectId ?? defaultProjectId)
          ?.has(conversation.assistantId)
    )
    .map((conversation) => ({
    conversationId: conversation.id,
    projectId: conversation.projectId ?? defaultProjectId,
    projectName: projectNames.get(conversation.projectId ?? defaultProjectId) ?? '未命名空间',
    assistantId: conversation.assistantId,
    assistantName:
      assistantNamesByProject.get(conversation.projectId ?? defaultProjectId)?.get(conversation.assistantId) ?? '未知助手',
    title: conversation.title,
    messages: conversation.messages.map((message) => ({ role: message.role, content: message.content })),
    createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt
    }))
}

export function getConversations(projectId = getActiveProjectId()): Conversation[] {
  const normalizedProjectId = sanitizeProjectId(projectId)
  return getAllConversations().filter((conversation) => conversation.projectId === normalizedProjectId)
}

export function saveConversation(conversation: Conversation, projectId = getActiveProjectId()): Conversation {
  const normalized = sanitizeConversation(conversation, projectId)
  // Progressively escalated: a plain chat conversation must NOT get an
  // on-disk workspace just because it has messages. The renderer allocates one
  // explicitly through the workspace IPC when a task needs it.
  const conversations = getAllConversations()
  const next = [normalized, ...conversations.filter((item) => item.id !== normalized.id)]
  withStoreWriteRetry(() => store.set('conversations', next.slice(0, 1000)))
  return normalized
}

export function getWorkspaceRunConversation(request: WorkspaceAgentRequest): Conversation | undefined {
  const conversation = getAllConversations().find(item => item.id === request.conversationId)
  const userMessage = latestUserRequestMessage(request.messages)
  // The request must still be the newest user turn. Answer transcripts are
  // written while the run is alive, so they are the one thing allowed after it;
  // without that exemption a run that asked a question could never save its
  // result and died with 任务已停止 right after the user replied.
  if (!conversation?.workspace || !userMessage || !isLatestUserTurn(conversation.messages, userMessage.id) ||
    !isSamePath(conversation.workspace.rootPath, request.workspace.rootPath)) return undefined

  if (request.goalId && (conversation.goalTask?.id !== request.goalId || conversation.goalTask.status !== 'running')) return undefined
  return conversation
}

export function saveWorkspaceAgentResult(request: WorkspaceAgentRequest, result: WorkspaceAgentResult, startedAt: number, runId: string): Conversation | undefined {
  const conversation = getWorkspaceRunConversation(request)
  if (!conversation?.workspace) return undefined
  const goal = conversation.goalTask
  const succeeded = result.plan.status === 'succeeded'
  const now = Date.now()
  // Provider-reported usage covers every model request in the run. Fall back to
  // a content estimate only when the provider did not report any usage.
  const usage = resolveRunTokenUsage(result.tokenUsage, estimateTokenCount(result.content))
  const inputTokens = usage.inputTokens
  const outputTokens = usage.outputTokens
  const tokenCount = usage.totalTokens
  const message: ChatMessage = {
    id: `workspace_${runId}`, role: 'assistant', content: result.content, createdAt: now,
    inputTokens, outputTokens, tokenCount,
    responseStartedAt: startedAt, responseCompletedAt: now,
    workspaceActivities: result.activities, workspaceChangedFiles: result.changedFiles,
    workspaceArtifactRoot: conversation.workspace.rootPath, agentPlan: result.plan,
    contextSavings: result.contextSavings, retryAttempts: request.retryAttempts
  }
  return saveConversation({
    ...conversation,
    messages: [...conversation.messages, message],
    goalTask: request.goalId && goal ? {
      ...goal,
      status: succeeded ? 'completed' : 'paused',
      lastPlan: result.plan,
      // A paused plan is not an error: it is waiting for the user, so nothing
      // should be reported as a failure.
      lastError: result.plan.status === 'failed' ? result.plan.verification : undefined,
      updatedAt: now,
      completedAt: succeeded ? now : undefined
    } : goal,
    totalTokens: (conversation.totalTokens ?? 0) + tokenCount,
    totalInputTokens: (conversation.totalInputTokens ?? 0) + inputTokens,
    totalOutputTokens: (conversation.totalOutputTokens ?? 0) + outputTokens,
    updatedAt: now
  }, conversation.projectId)
}

export function deleteConversation(id: string): void {
  withStoreWriteRetry(() => store.set(
    'conversations',
    getAllConversations().filter((conversation) => conversation.id !== id)
  ))
}

function getAllNotes(): KnowledgeNote[] {
  return store
    .get('notes', [])
    .map((note) => sanitizeNote(note, defaultProjectId))
    .filter((note) => note.content)
}

export function getNotes(projectId = getActiveProjectId()): KnowledgeNote[] {
  const normalizedProjectId = sanitizeProjectId(projectId)
  return getAllNotes().filter((note) => note.projectId === normalizedProjectId)
}

export function saveNote(note: KnowledgeNote, projectId = getActiveProjectId()): KnowledgeNote {
  const normalized = sanitizeNote(note, projectId)
  const notes = getAllNotes()
  const next = [normalized, ...notes.filter((item) => item.id !== normalized.id)]
  withStoreWriteRetry(() => store.set('notes', next.slice(0, 2000)))
  return normalized
}

export function deleteNote(id: string): void {
  withStoreWriteRetry(() => store.set(
    'notes',
    getAllNotes().filter((note) => note.id !== id)
  ))
}

function getAllMemories(): AssistantMemory[] {
  return store
    .get('memories', [])
    .map((memory) => sanitizeMemory(memory, defaultProjectId))
    .filter((memory): memory is AssistantMemory => Boolean(memory))
}

export function getMemories(projectId = getActiveProjectId()): AssistantMemory[] {
  const normalizedProjectId = sanitizeProjectId(projectId)
  return getAllMemories().filter((memory) => memory.projectId === normalizedProjectId)
}

export function saveMemory(memory: AssistantMemory, projectId = getActiveProjectId()): AssistantMemory {
  const normalized = sanitizeMemory(memory, projectId)
  if (!normalized) throw new Error('记忆内容不能为空')

  const memories = getAllMemories()
  const next = [normalized, ...memories.filter((item) => item.id !== normalized.id)]
  withStoreWriteRetry(() => store.set('memories', next.slice(0, 1000)))
  return normalized
}

export function deleteMemory(id: string): void {
  withStoreWriteRetry(() => store.set(
    'memories',
    getAllMemories().filter((memory) => memory.id !== id)
  ))
}

const preferenceCategories: PreferenceSignalCategory[] = ['communication', 'format', 'language', 'domain', 'tool']
const preferenceSources: PreferenceSignalSource[] = ['explicit', 'implicit', 'feedback']

function sanitizePreferenceEvidence(value: unknown): PreferenceSignalEvidence | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  const conversationId = typeof item.conversationId === 'string' ? item.conversationId.trim() : ''
  if (!conversationId) return null
  return {
    conversationId,
    ...(typeof item.messageId === 'string' && item.messageId ? { messageId: item.messageId } : {}),
    excerpt: typeof item.excerpt === 'string' ? item.excerpt.slice(0, 140) : '',
    at: Number.isFinite(item.at) ? Number(item.at) : 0
  }
}

function sanitizePreferenceSignal(value: unknown, now = Date.now()): PreferenceSignal | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  const key = typeof item.key === 'string' ? item.key.trim() : ''
  const label = typeof item.label === 'string' ? item.label.trim() : ''
  const instruction = typeof item.instruction === 'string' ? item.instruction.trim().slice(0, 300) : ''
  if (!key || !label) return null

  const category = preferenceCategories.includes(item.category as PreferenceSignalCategory)
    ? item.category as PreferenceSignalCategory
    : 'communication'
  const source = preferenceSources.includes(item.source as PreferenceSignalSource)
    ? item.source as PreferenceSignalSource
    : 'explicit'
  const confidence = Number.isFinite(item.confidence)
    ? Math.min(1, Math.max(0, Number(item.confidence)))
    : 0.5
  const occurrences = Number.isFinite(item.occurrences) ? Math.max(1, Math.round(Number(item.occurrences))) : 1
  const evidence = Array.isArray(item.evidence)
    ? item.evidence.map(sanitizePreferenceEvidence).filter((entry): entry is PreferenceSignalEvidence => Boolean(entry)).slice(0, 6)
    : []

  return {
    id: key,
    key,
    category,
    source,
    label: label.slice(0, 60),
    instruction,
    confidence: Math.round(confidence * 100) / 100,
    occurrences,
    evidence,
    enabled: item.enabled === undefined ? true : Boolean(item.enabled),
    createdAt: Number.isFinite(item.createdAt) ? Number(item.createdAt) : now,
    updatedAt: Number.isFinite(item.updatedAt) ? Number(item.updatedAt) : now
  }
}

export function getPreferenceSignals(): PreferenceSignal[] {
  return store.get('preferenceSignals', [])
    .map((signal) => sanitizePreferenceSignal(signal))
    .filter((signal): signal is PreferenceSignal => Boolean(signal))
}

export function getDismissedPreferenceKeys(): string[] {
  const raw = store.get('dismissedPreferenceKeys', [])
  return Array.isArray(raw) ? raw.filter((key): key is string => typeof key === 'string' && Boolean(key)).slice(0, 200) : []
}

export function savePreferenceSignals(signals: PreferenceSignal[]): PreferenceSignal[] {
  const now = Date.now()
  const next = signals
    .map((signal) => sanitizePreferenceSignal(signal, now))
    .filter((signal): signal is PreferenceSignal => Boolean(signal))
    .slice(0, 200)
  withStoreWriteRetry(() => store.set('preferenceSignals', next))
  return next
}

export function dismissPreferenceSignal(key: string): PreferenceSignal[] {
  const trimmed = key.trim()
  if (!trimmed) return getPreferenceSignals()
  const dismissed = [...new Set([...getDismissedPreferenceKeys(), trimmed])].slice(-200)
  withStoreWriteRetry(() => store.set('dismissedPreferenceKeys', dismissed))
  const next = getPreferenceSignals().filter((signal) => signal.key !== trimmed)
  withStoreWriteRetry(() => store.set('preferenceSignals', next))
  return next
}

export function syncPreferenceSignalsFromConversations(conversations = getAllConversations()): PreferenceSignal[] {
  if (!getSettings().preferenceLearningEnabled) return getPreferenceSignals()
  const next = extractPreferenceSignals(
    conversations,
    getPreferenceSignals(),
    Date.now(),
    getDismissedPreferenceKeys()
  ).slice(0, 200)
  withStoreWriteRetry(() => store.set('preferenceSignals', next))
  return next
}

export function getLocalEnginePreferences(): {
  resident: boolean
  activeModelId: string | null
  modelsDirectory: string | null
  customModels: CustomGgufModel[]
} {
  const raw = store.get('localEngineActiveModelId', null)
  const directory = store.get('localEngineModelsDirectory', null)
  return {
    resident: getSettings().localEngineResident,
    activeModelId: typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 120) : null,
    modelsDirectory: typeof directory === 'string' && directory.trim() ? directory.trim().slice(0, 500) : null,
    customModels: sanitizeCustomGgufModels(store.get('localEngineCustomModels', []))
  }
}

export function saveLocalEnginePreferences(preferences: {
  resident?: boolean
  activeModelId?: string | null
  modelsDirectory?: string | null
  customModels?: CustomGgufModel[]
}): void {
  const settings = getSettings()
  if (preferences.resident !== undefined) {
    setSettings({
      ...settings,
      localEngineResident: preferences.resident
    })
  }
  if (preferences.activeModelId !== undefined) {
    const activeModelId = preferences.activeModelId?.trim().slice(0, 120) || null
    withStoreWriteRetry(() => store.set('localEngineActiveModelId', activeModelId))
  }
  if (preferences.modelsDirectory !== undefined) {
    const modelsDirectory = preferences.modelsDirectory?.trim().slice(0, 500) || null
    withStoreWriteRetry(() => store.set('localEngineModelsDirectory', modelsDirectory))
  }
  if (preferences.customModels !== undefined) {
    withStoreWriteRetry(() => store.set('localEngineCustomModels', sanitizeCustomGgufModels(preferences.customModels)))
  }
}

function getAllTools(): ToolConfig[] {
  return store.get('tools', []).map((tool) => sanitizeTool(tool, defaultProjectId))
}

export function getTools(projectId = getActiveProjectId()): ToolConfig[] {
  const normalizedProjectId = sanitizeProjectId(projectId)
  return getAllTools().filter((tool) => tool.projectId === normalizedProjectId)
}

export function saveTool(tool: ToolConfig, projectId = getActiveProjectId()): ToolConfig {
  const normalized = sanitizeTool(tool, projectId)
  const tools = getAllTools()
  const next = [normalized, ...tools.filter((item) => item.id !== normalized.id)]
  withStoreWriteRetry(() => store.set('tools', next.slice(0, 300)))
  return normalized
}

export function deleteTool(id: string): void {
  withStoreWriteRetry(() => store.set(
    'tools',
    getAllTools().filter((tool) => tool.id !== id)
  ))
  withStoreWriteRetry(() => store.set('assistants', getAllCustomAssistants().map((assistant) => ({
    ...assistant,
    toolIds: assistant.toolIds?.filter((toolId) => toolId !== id)
  }))))
  withStoreWriteRetry(() => store.set('skills', getAllSkills().map((skill) => ({
    ...skill,
    toolIds: skill.toolIds.filter((toolId) => toolId !== id)
  }))))
}

function getAllSkills(): SkillConfig[] {
  return store.get('skills', []).map((skill) => sanitizeSkill(skill, defaultProjectId))
}

export function getSkills(projectId = getActiveProjectId()): SkillConfig[] {
  const normalizedProjectId = sanitizeProjectId(projectId)
  return getAllSkills().filter((skill) => skill.projectId === normalizedProjectId)
}

export function saveSkill(skill: SkillConfig, projectId = getActiveProjectId()): SkillConfig {
  const normalized = sanitizeSkill(skill, projectId)
  const skills = getAllSkills()
  withStoreWriteRetry(() => store.set('skills', [normalized, ...skills.filter((item) => item.id !== normalized.id)].slice(0, 500)))
  return normalized
}

/** Persist the installed skill, assistant binding and successful chat receipt together. */
export function commitConversationSkillInstallation(conversation: Conversation, source: SkillInstallationSource, targetAssistantId: string) {
  const projectId = conversation.projectId ?? getActiveProjectId()
  if (!getProjects().some((project) => project.id === projectId)) throw new SkillInstallationError('targetMissing')
  const assistant = getAssistants(projectId).find((item) => item.id === targetAssistantId)
  if (!assistant || (assistant.status ?? 'active') !== 'active') throw new SkillInstallationError('targetMissing')
  const allSkills = getAllSkills()
  const existing = allSkills.find((skill) => skill.projectId === projectId && (source.existingSkillId
    ? skill.id === source.existingSkillId
    : skill.name === source.name && skill.instructions === source.instructions))
  if (source.existingSkillId && !existing) throw new SkillInstallationError('needSource')
  if (!existing && allSkills.length >= 500) throw new SkillInstallationError('capacity')
  if ((assistant.skillIds ?? []).filter((id) => allSkills.some((skill) => skill.id === id && skill.status === 'active')).length >= 20
    && (!existing || !assistant.skillIds?.includes(existing.id) || existing.status !== 'active')) {
    throw new SkillInstallationError('bindingLimit')
  }
  if ((assistant.skillIds?.length ?? 0) >= 100 && (!existing || !assistant.skillIds?.includes(existing.id))) {
    throw new SkillInstallationError('bindingLimit')
  }
  const now = Date.now()
  const skill = sanitizeSkill({
    ...(existing ?? {
      id: `skill_${randomUUID()}`, name: source.name, description: source.description,
      instructions: source.instructions, version: '1.0.0', sourceType: 'imported',
      sourceLocator: source.sourceLocator, toolIds: [], createdAt: now
    }),
    projectId, status: 'active', updatedAt: now
  }, projectId)
  const boundAssistant = sanitizeAssistant({
    ...assistant, projectId, skillIds: [...new Set([...(assistant.skillIds ?? []), skill.id])], updatedAt: now
  }, projectId)
  const allAssistants = getAllCustomAssistants()
  if (allAssistants.length >= 400 && !allAssistants.some((item) => item.id === boundAssistant.id && item.projectId === projectId)) {
    throw new SkillInstallationError('capacity')
  }
  const language = getSettings().language
  const content = mainT('skillInstall.installed', language, { skill: skill.name, assistant: assistant.name })
    + (source.hasUnbundledResources ? `\n\n${mainT('skillInstall.unbundledResources', language)}` : '')
  const messages = conversation.messages.map((message, index) => index === conversation.messages.length - 1
    ? { ...message, content, error: undefined, tokenCount: 0, inputTokens: 0, outputTokens: 0, responseCompletedAt: now }
    : message)
  const savedConversation = sanitizeConversation({ ...conversation, projectId, messages, updatedAt: now }, projectId)
  const conversations = getAllConversations()
  const previous = conversations.find((item) => item.id === conversation.id)
  if (previous && (previous.projectId !== projectId || previous.assistantId !== conversation.assistantId)) {
    throw new SkillInstallationError('invalidRequest')
  }
  if (savedConversation.workspace && conversations.some((item) => item.id !== savedConversation.id && item.workspace
    && normalizePathForCompare(item.workspace.rootPath) === normalizePathForCompare(savedConversation.workspace!.rootPath))) {
    throw new SkillInstallationError('workspaceConflict')
  }
  withStoreWriteRetry(() => store.set({
    skills: [skill, ...allSkills.filter((item) => item.id !== skill.id)],
    assistants: [boundAssistant, ...allAssistants.filter((item) => !(item.id === boundAssistant.id && item.projectId === projectId))],
    conversations: [savedConversation, ...conversations.filter((item) => item.id !== conversation.id)].slice(0, 1000)
  }))
  return { conversation: savedConversation, skill, capabilities: { projectId, assistants: getAssistants(projectId), skills: getSkills(projectId) } }
}

export function deleteSkill(id: string): void {
  withStoreWriteRetry(() => store.set('skills', getAllSkills().filter((skill) => skill.id !== id)))
  withStoreWriteRetry(() => store.set('assistants', getAllCustomAssistants().map((assistant) => ({
    ...assistant,
    skillIds: assistant.skillIds?.filter((skillId) => skillId !== id)
  }))))
}
