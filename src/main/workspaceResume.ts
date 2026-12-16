/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
/**
 * Durable resume snapshots for unattended workspace tasks.
 *
 * A running task holds provider credentials, assistants, settings and messages
 * in the renderer. When the client restarts, the renderer state is gone and the
 * checkpoint alone cannot rebuild a request. We persist a *credential-free*
 * snapshot at task start and rebuild the full request from storage on resume:
 * the provider is resolved again by id so its apiKey is never written to disk.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type {
  ApiProvider,
  AppSettings,
  Assistant,
  ChatMessage,
  ConversationProjectMemory,
  ConversationWorkspace,
  SkillConfig,
  ToolConfig,
  WorkspaceAgentRequest,
  WebSearchMode,
  GoalWebSearchScope,
  ReasoningEffort,
  MessageRetryAttempt
} from '../shared/types.ts'
import { withStoreWriteRetry } from './storageWriteRetry.ts'

export const RESUME_SNAPSHOT_VERSION = 1

/** Everything needed to rebuild a request, minus secrets. */
export interface WorkspaceResumeSnapshot {
  version: 1
  conversationId: string
  goalId?: string
  taskId: string
  providerId: string
  modelId?: string
  assistantId: string
  assistantSkillIds?: string[]
  assistantToolIds?: string[]
  availableAssistantIds?: string[]
  workspace: ConversationWorkspace
  messages: ChatMessage[]
  reasoningEffort?: ReasoningEffort
  webSearchMode?: WebSearchMode
  webSearchEnabled?: boolean
  webSearchScope?: GoalWebSearchScope
  webSearchDomains?: string[]
  projectMemory?: ConversationProjectMemory
  retryAttempts?: MessageRetryAttempt[]
}

export interface RebuildDependencies {
  providers: ApiProvider[]
  assistants: Assistant[]
  skills: SkillConfig[]
  tools: ToolConfig[]
  settings: AppSettings
  /** Resolve the effective provider model id, mirroring the renderer path. */
  resolveModel?: (provider: ApiProvider, modelId?: string) => string
}

function snapshotKey(conversationId: string): string {
  return createHash('sha256').update(conversationId).digest('hex')
}

export function resumeSnapshotPath(dataRoot: string, conversationId: string): string {
  return join(dataRoot, 'workspace-resume', `${snapshotKey(conversationId)}.json`)
}

/**
 * Build a credential-free snapshot. Provider/assistant objects are reduced to
 * ids; secrets (apiKey, credential values) never enter the snapshot.
 */
export function buildResumeSnapshot(request: WorkspaceAgentRequest, taskId: string): WorkspaceResumeSnapshot {
  return {
    version: RESUME_SNAPSHOT_VERSION,
    conversationId: request.conversationId,
    ...(request.goalId ? { goalId: request.goalId } : {}),
    taskId,
    providerId: request.provider.id,
    modelId: request.provider.defaultModel,
    assistantId: request.assistant.id,
    ...(request.assistantSkills?.length ? { assistantSkillIds: request.assistantSkills.map((skill) => skill.id) } : {}),
    ...(request.assistantTools?.length ? { assistantToolIds: request.assistantTools.map((tool) => tool.id) } : {}),
    ...(request.availableAssistants?.length ? { availableAssistantIds: request.availableAssistants.map((assistant) => assistant.id) } : {}),
    workspace: request.workspace,
    messages: request.messages,
    ...(request.reasoningEffort ? { reasoningEffort: request.reasoningEffort } : {}),
    ...(request.webSearchMode ? { webSearchMode: request.webSearchMode } : {}),
    ...(request.webSearchEnabled !== undefined ? { webSearchEnabled: request.webSearchEnabled } : {}),
    ...(request.webSearchScope ? { webSearchScope: request.webSearchScope } : {}),
    ...(request.webSearchDomains?.length ? { webSearchDomains: request.webSearchDomains } : {}),
    ...(request.projectMemory ? { projectMemory: request.projectMemory } : {}),
    ...(request.retryAttempts?.length ? { retryAttempts: request.retryAttempts } : {})
  }
}

export function isValidResumeSnapshot(value: unknown): value is WorkspaceResumeSnapshot {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<WorkspaceResumeSnapshot>
  return candidate.version === RESUME_SNAPSHOT_VERSION &&
    typeof candidate.conversationId === 'string' &&
    typeof candidate.goalId === 'string' && typeof candidate.providerId === 'string' &&
    typeof candidate.assistantId === 'string' &&
    Boolean(candidate.workspace) && Array.isArray(candidate.messages)
}

export function saveResumeSnapshot(dataRoot: string, snapshot: WorkspaceResumeSnapshot): void {
  const path = resumeSnapshotPath(dataRoot, snapshot.conversationId)
  mkdirSync(dirname(path), { recursive: true })
  withStoreWriteRetry(() => {
    writeFileSync(path, JSON.stringify(snapshot), { encoding: 'utf8', mode: 0o600, flush: true })
  })
}

export function loadResumeSnapshot(dataRoot: string, conversationId: string): WorkspaceResumeSnapshot | undefined {
  const path = resumeSnapshotPath(dataRoot, conversationId)
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    return isValidResumeSnapshot(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

export function removeResumeSnapshot(dataRoot: string, conversationId: string): void {
  rmSync(resumeSnapshotPath(dataRoot, conversationId), { force: true })
}

/**
 * Rebuild a full request from a credential-free snapshot. The provider is
 * resolved from storage by id so the apiKey comes back from the secure store,
 * never from the snapshot. Returns undefined when a required entity is gone.
 */
export function rebuildRequestFromSnapshot(
  snapshot: WorkspaceResumeSnapshot,
  deps: RebuildDependencies
): WorkspaceAgentRequest | undefined {
  const provider = deps.providers.find((item) => item.id === snapshot.providerId)
  const assistant = deps.assistants.find((item) => item.id === snapshot.assistantId)
  if (!provider || !assistant) return undefined

  const byIds = <T extends { id: string }>(items: T[] | undefined, ids: string[] | undefined): T[] | undefined => {
    if (!ids?.length) return undefined
    const found = ids.map((id) => items?.find((item) => item.id === id)).filter((item): item is T => Boolean(item))
    return found.length ? found : undefined
  }

  const effectiveProvider: ApiProvider = {
    ...provider,
    defaultModel: deps.resolveModel ? deps.resolveModel(provider, snapshot.modelId) : (snapshot.modelId ?? provider.defaultModel)
  }

  return {
    conversationId: snapshot.conversationId,
    ...(snapshot.goalId ? { goalId: snapshot.goalId } : {}),
    ...(snapshot.retryAttempts?.length ? { retryAttempts: snapshot.retryAttempts } : {}),
    assistant,
    ...(byIds(deps.skills, snapshot.assistantSkillIds) ? { assistantSkills: byIds(deps.skills, snapshot.assistantSkillIds) } : {}),
    ...(byIds(deps.tools, snapshot.assistantToolIds) ? { assistantTools: byIds(deps.tools, snapshot.assistantToolIds) } : {}),
    ...(byIds(deps.assistants, snapshot.availableAssistantIds) ? { availableAssistants: byIds(deps.assistants, snapshot.availableAssistantIds) } : {}),
    workspace: snapshot.workspace,
    provider: effectiveProvider,
    messages: snapshot.messages,
    settings: deps.settings,
    ...(snapshot.reasoningEffort ? { reasoningEffort: snapshot.reasoningEffort } : {}),
    ...(snapshot.webSearchMode ? { webSearchMode: snapshot.webSearchMode } : {}),
    ...(snapshot.webSearchEnabled !== undefined ? { webSearchEnabled: snapshot.webSearchEnabled } : {}),
    ...(snapshot.webSearchScope ? { webSearchScope: snapshot.webSearchScope } : {}),
    ...(snapshot.webSearchDomains?.length ? { webSearchDomains: snapshot.webSearchDomains } : {}),
    ...(snapshot.projectMemory ? { projectMemory: snapshot.projectMemory } : {})
  }
}
