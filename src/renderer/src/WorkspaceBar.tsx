/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { Check, ChevronDown, CircleCheck, FileText, FolderOpen, Globe, ShieldCheck, Unplug, X, XCircle } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { ModelRetryNotice } from './ModelRetryNotice'
import { ShimmeringText } from './ShimmeringText'
import { WorkspaceAgentSettingsDialog, type WorkspaceAgentSettings } from './WorkspaceAgentSettings'
import { isModelRetryActivity, summarizeModelRetries } from '@shared/workspaceActivity'

import type { AgentExecutionPlan, ConversationWorkspace, WorkspaceApprovalPrompt, WorkspaceToolActivity } from '@shared/types'

type WorkspaceApprovalMode = NonNullable<ConversationWorkspace['approvalMode']>

const approvalModes: WorkspaceApprovalMode[] = ['ask', 'auto', 'full']

function approvalText(mode: WorkspaceApprovalMode, t: ReturnType<typeof useTranslation>['t']) {
  if (mode === 'full') return { label: t('workspace.approvalFull'), description: t('workspace.approvalFullDescription') }
  if (mode === 'auto') return { label: t('workspace.approvalAuto'), description: t('workspace.approvalAutoDescription') }
  return { label: t('workspace.approvalAsk'), description: t('workspace.approvalAskDescription') }
}

function useElapsedSeconds(running: boolean, startedAt?: number): number {
  const fallbackStartedAt = useRef(Date.now())
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    if (!running) return
    const update = () => setNow(Date.now())
    update()
    const timer = window.setInterval(update, 1_000)
    return () => window.clearInterval(timer)
  }, [running, startedAt])

  return Math.max(0, Math.floor((now - (startedAt ?? fallbackStartedAt.current)) / 1_000))
}

function formatElapsedDuration(seconds: number, language: string): string {
  if (seconds < 60) return language.startsWith('zh') ? `${seconds} 秒` : `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return language.startsWith('zh') ? `${minutes} 分 ${remainder} 秒` : `${minutes}m ${remainder}s`
}

export function ModelResponseWait({ model, startedAt }: { model: string; startedAt?: number }) {
  const { t, i18n } = useTranslation()
  const elapsedSeconds = useElapsedSeconds(true, startedAt)
  const duration = formatElapsedDuration(elapsedSeconds, i18n.resolvedLanguage ?? i18n.language)
  return (
    <div className="pending-response-content">
      <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
      <span className="pending-response-copy">
        <ShimmeringText>{t('app.waitingForModel', { model })}</ShimmeringText>
        <small>{t('workspace.waitingElapsed', { duration })}</small>
      </span>
    </div>
  )
}

export function WorkspaceApprovalDialog({ rootPath, currentMode, onSelect, onCancel }: {
  rootPath: string
  currentMode?: WorkspaceApprovalMode
  onSelect: (mode: WorkspaceApprovalMode) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="assistant-modal-backdrop workspace-approval-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel()
    }}>
      <section aria-modal="true" className="workspace-approval-dialog" role="dialog">
        <header>
          <div>
            <span><ShieldCheck size={17} />{t('workspace.approvalTitle')}</span>
            <small title={rootPath}>{rootPath}</small>
          </div>
          <button aria-label={t('common.close')} className="icon-button" onClick={onCancel} type="button"><X size={18} /></button>
        </header>
        <p>{t('workspace.approvalDescription')}</p>
        <div className="workspace-approval-options">
          {approvalModes.map((mode) => {
            const text = approvalText(mode, t)
            return (
              <button className={`mode-${mode} ${mode === 'auto' ? 'recommended ' : ''}${currentMode === mode ? 'selected' : ''}`} key={mode} onClick={() => onSelect(mode)} type="button">
                <span>
                  {text.label}
                  <span className="workspace-approval-option-meta">
                    {mode === 'auto' && <small>{t('workspace.recommended')}</small>}
                    {currentMode === mode && <Check size={15} />}
                  </span>
                </span>
                <p>{text.description}</p>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}

export function WorkspaceOperationApprovalDialog({ prompt, onRespond }: {
  prompt: WorkspaceApprovalPrompt
  onRespond: (approved: boolean, remember?: boolean, grantScope?: 'workspace' | 'assistant') => void
}) {
  const { t } = useTranslation()
  const [acknowledged, setAcknowledged] = useState(false)
  const [rememberScope, setRememberScope] = useState<'workspace' | 'assistant'>(
    prompt.allowAlwaysScope === 'assistant' ? 'assistant' : 'workspace'
  )
  const risk = prompt.risk
  const riskLabel = risk ? t(`workspace.risk${risk.level === 'high' ? 'High' : risk.level === 'medium' ? 'Medium' : 'Low'}`) : ''
  const blockedByRisk = Boolean(risk?.requiresAcknowledgement) && !acknowledged
  const configuration = prompt.tool === 'update_application_settings' || prompt.tool === 'configure_assistant_skill' || prompt.tool === 'create_assistant'
  const windowControl = prompt.tool === 'computer_window' || prompt.tool === 'browser_window'
  const desktopDescription = prompt.tool === 'computer_window' ? 'workspace.computerWindowAccessDescription'
    : prompt.tool === 'browser_window' ? 'workspace.browserWindowAccessDescription'
    : prompt.capability === 'computer' ? 'workspace.computerAccessDescription' : 'workspace.browserAccessDescription'
  return (
    <div className="assistant-modal-backdrop workspace-approval-backdrop">
      <section aria-modal="true" className="workspace-approval-dialog workspace-operation-approval" role="alertdialog">
        <header>
          <div>
            <span><ShieldCheck size={17} />{configuration ? t('workspace.configurationApprovalTitle') : prompt.capability ? t(prompt.capability === 'computer' ? 'workspace.computerApprovalTitle' : 'workspace.browserApprovalTitle') : prompt.isScript ? t('workspace.operationScriptTitle') : t('workspace.operationFileTitle')}</span>
            <small>{prompt.workspaceName}</small>
          </div>
        </header>
        {prompt.delegatedAssistantName && (
          <p className="workspace-delegated-approval">
            {t('workspace.delegatedApprovalSource', {
              name: prompt.delegatedAssistantName,
              conversationId: prompt.delegatedConversationId ?? ''
            })}
          </p>
        )}
        <div className="workspace-operation-purpose">
          <small>{t('workspace.operationPurpose')}</small>
          <strong>{prompt.purpose}</strong>
        </div>
        {!prompt.capability && !configuration && <p>{prompt.canWrite ? t('workspace.operationWriteAccess') : t('workspace.operationReadAccess')}</p>}
        <p className={prompt.nativeExecution || prompt.capability ? 'workspace-native-warning' : ''}>{t(configuration ? 'workspace.configurationApprovalDescription' : prompt.capability ? desktopDescription : prompt.nativeExecution ? (prompt.executionMode === 'host' ? 'workspace.agentNativeBoundary' : 'workspace.agentSandboxBoundary') : 'workspace.operationBoundary')}</p>
        {windowControl && <p>{t('workspace.windowDataNotice')}</p>}
        {prompt.nativeExecution && prompt.executionMode !== 'host' && <p>{t(prompt.sandboxNetwork ? 'workspace.agentNetworkOn' : 'workspace.agentNetworkOff')}</p>}
        {prompt.cwd && <p><strong>{t('workspace.agentWorkingDirectory')}</strong> {prompt.cwd}</p>}
        {(prompt.nativeExecution || prompt.tool === 'run_computer_command') && <p>{t('workspace.agentInjectedNames')}: {prompt.envNames?.join(', ') || t('workspace.agentNoEnv')}</p>}
        {prompt.backgroundTimeoutMs && <p>{t('workspace.agentBackgroundLimit', { seconds: prompt.backgroundTimeoutMs / 1000 })}</p>}
        {prompt.preview && <pre className="workspace-code-preview"><code>{prompt.preview}</code></pre>}
        {prompt.code && <pre className="workspace-code-preview"><code>{prompt.code}</code></pre>}
        {risk && (
          <div className={`workspace-risk risk-${risk.level}`}>
            <span>{t('workspace.riskLevel')}<strong>{riskLabel}</strong></span>
            {risk.impact && <p>{risk.impact}</p>}
            {risk.reversible === false && <small>{t('workspace.riskIrreversible')}</small>}
          </div>
        )}
        {blockedByRisk && (
          <label className="workspace-risk-ack">
            <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
            <span>{t('workspace.riskAcknowledge')}</span>
          </label>
        )}
        {prompt.allowAlways && (
          <div className="workspace-always-scope">
            <p className="workspace-always-note">{t('workspace.operationAllowAlwaysHint', { rule: prompt.allowAlways })}</p>
            {prompt.allowAlwaysAssistantName ? (
              <div className="workspace-always-scope-options">
                <label>
                  <input
                    checked={rememberScope === 'assistant'}
                    name="allow-always-scope"
                    type="radio"
                    value="assistant"
                    onChange={() => setRememberScope('assistant')}
                  />
                  <span>{t('workspace.allowAlwaysScopeAssistant', { name: prompt.allowAlwaysAssistantName })}</span>
                </label>
                <label>
                  <input
                    checked={rememberScope === 'workspace'}
                    name="allow-always-scope"
                    type="radio"
                    value="workspace"
                    onChange={() => setRememberScope('workspace')}
                  />
                  <span>{t('workspace.allowAlwaysScopeWorkspace')}</span>
                </label>
              </div>
            ) : (
              <small className="workspace-always-scope-hint">{t('workspace.allowAlwaysScopeWorkspace')}</small>
            )}
          </div>
        )}
        <footer>
          <button className="secondary-action" onClick={() => onRespond(false)} type="button">{t('workspace.operationDeny')}</button>
          {prompt.allowAlways && (
            <button className="secondary-action" disabled={blockedByRisk} onClick={() => onRespond(true, true, rememberScope)} type="button">{t('workspace.operationAllowAlways')}</button>
          )}
          <button className="primary-action" disabled={blockedByRisk} onClick={() => onRespond(true)} type="button">{t('workspace.operationAllow')}</button>
        </footer>
      </section>
    </div>
  )
}

export function WorkspaceBar({ workspace, conversationId, onOpen, onOpenFolder, onUnbind, onUnlinkFolder, onAgentSettingsChange, running = false }: {
  workspace: ConversationWorkspace
  conversationId?: string | null
  running?: boolean
  onAgentSettingsChange?: (settings: WorkspaceAgentSettings) => Promise<void>
  onOpen?: () => void
  onOpenFolder?: (folderPath: string) => void
  onUnbind: () => void
  onUnlinkFolder?: (sourcePath: string) => void
}) {
  const { t } = useTranslation()
  // Collapsed by default: the bar is only a quiet reminder of the bound folder.
  // The approval mode lives in the composer permission picker, not here.
  const [collapsed, setCollapsed] = useState(true)
  const [agentSettingsOpen, setAgentSettingsOpen] = useState(false)
  const [browserConversationId, setBrowserConversationId] = useState<string | null>(null)
  const [browserError, setBrowserError] = useState(false)
  useEffect(() => {
    let active = true
    let receivedChange = false
    setBrowserConversationId(null)
    setBrowserError(false)
    if (!conversationId || !workspace.browserAccess) return
    const unsubscribe = window.gllm.onAgentBrowserChanged((id, open) => {
      if (id !== conversationId) return
      receivedChange = true
      setBrowserConversationId(open ? id : null)
    })
    void window.gllm.isAgentBrowserOpen(conversationId).then(open => {
      if (active && !receivedChange) setBrowserConversationId(open ? conversationId : null)
    }).catch(() => { /* The browser control is optional until a window is available. */ })
    return () => { active = false; unsubscribe() }
  }, [conversationId, workspace.browserAccess])
  // A managed workspace root is the app's private scratch directory, not a
  // folder the user authorized. External roots were chosen by the user.
  const hasLinkedFolders = Boolean(workspace.linkedFolders?.length)
  const authorizedFolders = hasLinkedFolders ? workspace.linkedFolders! : workspace.kind === 'external' ? [workspace.rootPath] : []
  return (
    <>
      <section className={`workspace-bar${collapsed ? ' is-collapsed' : ''}`}>
        <div className="workspace-bar-head">
          <div className="workspace-bar-location">
            <FolderOpen size={14} />
            <button
              className="workspace-path-button"
              onClick={collapsed ? () => setCollapsed(false) : onOpen}
              title={collapsed ? `${t('workspace.barExpand')}\n${workspace.rootPath}` : `${t('workspace.openDirectory')}\n${workspace.rootPath}`}
              type="button"
            >
              <small>{workspace.projectId ? workspace.displayName : workspace.kind === 'managed' ? t('workspace.managedDirectory') : workspace.displayName}</small>
            </button>
            {collapsed && running && <span className="workspace-bar-running" aria-hidden />}
          </div>
          {!collapsed && (
            <div className="workspace-bar-controls">
              {workspace.browserAccess && browserConversationId === conversationId && conversationId && <button className="workspace-approval-trigger" title={t('workspace.showBrowserDescription')} type="button" onClick={() => {
                setBrowserError(false)
                void window.gllm.showAgentBrowser(conversationId).then(open => {
                  if (!open) setBrowserConversationId(null)
                }).catch(() => setBrowserError(true))
              }}><Globe size={13} />{t('workspace.showBrowser')}</button>}
              {onAgentSettingsChange && <button type="button" className="workspace-approval-trigger workspace-agent-badge" disabled={running} onClick={() => setAgentSettingsOpen(true)} title={t('workspace.agentSettings')}>{workspace.nativeExecution ? t(workspace.executionMode === 'host' ? 'workspace.agentNativeBadge' : 'workspace.agentSandbox') : t('workspace.agentDisabledBadge')}</button>}
              {(workspace.computerAccess || workspace.browserAccess || workspace.computerWindowAccess || workspace.browserWindowAccess) && <div className="workspace-capabilities">
                {workspace.computerAccess && <small>{t('workspace.computerAccess')}</small>}
                {workspace.browserAccess && <small>{t('workspace.browserAccess')}</small>}
                {workspace.computerWindowAccess && <small>{t('workspace.computerWindowAccess')}</small>}
                {workspace.browserWindowAccess && <small>{t('workspace.browserWindowAccess')}</small>}
              </div>}
            </div>
          )}
          <button
            aria-expanded={!collapsed}
            className="workspace-bar-toggle"
            title={t(collapsed ? 'workspace.barExpand' : 'workspace.barCollapse')}
            type="button"
            onClick={() => setCollapsed(value => !value)}
          >
            <ChevronDown size={13} className={collapsed ? '' : 'is-open'} />
          </button>
        </div>
        {!collapsed && (
          <div className="workspace-authorized">
            <div className="workspace-authorized-heading">
              <ShieldCheck size={14} />
              <strong>{t('workspaceFiles.authorizedFolders')}</strong>
              <small>{t('workspaceFiles.authorizedCount', { count: authorizedFolders.length })}</small>
            </div>
            {authorizedFolders.length > 0 ? (
              <ul className="workspace-authorized-list">
                {authorizedFolders.map((folder) => (
                  <li key={folder}>
                    <FolderOpen size={13} />
                    <button
                      className="workspace-authorized-path"
                      type="button"
                      title={`${folder}\n${t('workspaceFiles.openFolderHint')}`}
                      onClick={() => onOpenFolder?.(folder)}
                    >{folder}</button>
                    <button
                      className="workspace-authorized-remove"
                      type="button"
                      disabled={running}
                      aria-label={hasLinkedFolders ? t('workspaceFiles.unlinkFolder') : t('workspace.unbind')}
                      title={hasLinkedFolders ? t('workspaceFiles.unlinkFolder') : t('workspace.unbind')}
                      onClick={() => hasLinkedFolders ? onUnlinkFolder?.(folder) : onUnbind()}
                    ><Unplug size={12} /></button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="workspace-files-empty">{t('workspaceFiles.noLinkedFolders')}</p>
            )}
          </div>
        )}
        {browserError && <small role="alert">{t('workspace.showBrowserFailed')}</small>}
      </section>
      {agentSettingsOpen && onAgentSettingsChange && <WorkspaceAgentSettingsDialog workspace={workspace} onSave={onAgentSettingsChange} onClose={() => setAgentSettingsOpen(false)} />}
    </>
  )
}

export function WorkspaceActivityLog({ activities, changedFiles, running = false, model, startedAt, artifactRoot, plan, onArtifactOpen, onArtifactContextMenu }: {
  activities: WorkspaceToolActivity[]
  changedFiles?: string[]
  running?: boolean
  model?: string
  startedAt?: number
  artifactRoot?: string
  plan?: AgentExecutionPlan
  onArtifactOpen?: (rootPath: string, relativePath: string) => void
  onArtifactContextMenu?: (event: ReactMouseEvent, rootPath: string, relativePath: string) => void
}) {
  const { t, i18n } = useTranslation()
  const [logExpanded, setLogExpanded] = useState(false)
  const elapsedSeconds = useElapsedSeconds(running, startedAt)
  const duration = formatElapsedDuration(elapsedSeconds, i18n.resolvedLanguage ?? i18n.language)
  // Retries are one condition, not N operations: collapse them into a single
  // notice so a dead upstream cannot bury the rest of the run log.
  const retrySummary = summarizeModelRetries(activities)
  const operations = activities.filter((activity) => !isModelRetryActivity(activity))
  // Collapsed by default: a long autonomous run can log dozens of tool calls.
  // Keep the latest operation visible as a live summary; clicking the header
  // opens the full timeline with per-operation details.
  const visibleOperations = logExpanded ? operations : operations.slice(-1)
  const title = running
    ? t(activities.length > 0 ? 'workspace.operating' : 'workspace.understanding')
    : t(activities.length > 0 ? 'workspace.activityLog' : 'workspace.generatedFiles')
  return (
    <div className="workspace-message-activities">
      {plan && (
        <div className={`agent-plan agent-plan-${plan.status}`}>
          <div className="agent-plan-goal"><strong>{t('workspace.goal')}</strong><span>{plan.goal}</span></div>
          <div className="agent-plan-steps">
            {plan.steps.map((step) => (
              <div className={`agent-plan-step ${step.status}`} key={step.id} title={step.detail}>
                {step.status === 'running'
                  ? <ShimmeringText>{step.title}</ShimmeringText>
                  : step.status === 'completed' ? <CircleCheck size={13} /> : step.status === 'failed' ? <XCircle size={13} /> : <span className="agent-plan-step-dot" />}
                {step.status !== 'running' && <span>{step.title}</span>}
              </div>
            ))}
          </div>
          {plan.verification && <small className="agent-plan-verification">{t('workspace.verification')}: {plan.verification}</small>}
        </div>
      )}
      <div className="workspace-message-activities-title">
        <button
          type="button"
          className="workspace-message-activities-toggle"
          aria-expanded={logExpanded}
          onClick={() => setLogExpanded(value => !value)}
          title={t(logExpanded ? 'workspace.activityCollapse' : 'workspace.activityExpand', { count: operations.length })}
        >
          {running
            ? <ShimmeringText as="strong" active={running}>{title}</ShimmeringText>
            : <strong>{title}</strong>}
          {running && <small>{t('workspace.elapsed', { duration })}</small>}
          <ChevronDown size={13} className={logExpanded ? 'is-open' : ''} />
        </button>
        {!logExpanded && operations.length > 1 && (
          <small className="workspace-message-activities-count">{t('workspace.activityHidden', { count: operations.length - 1 })}</small>
        )}
      </div>
      {activities.length === 0 && running && (
        <small>{model ? t('app.waitingForModel', { model }) : t('workspace.readingContext')}</small>
      )}
      {retrySummary && <ModelRetryNotice summary={retrySummary} />}
      {visibleOperations.map((activity) => (
        <div className={`workspace-message-activity ${activity.status}`} key={activity.id} title={activity.detail}>
          {activity.status === 'running'
            ? <ShimmeringText>{activity.label}</ShimmeringText>
            : activity.status === 'completed' ? <CircleCheck size={14} /> : <XCircle size={14} />}
          {activity.status !== 'running' && <span>{activity.label}</span>}
          {logExpanded && activity.detail && <small>{activity.detail}</small>}
        </div>
      ))}
      {changedFiles && changedFiles.length > 0 && (
        <div className="workspace-changed-files">
          <span>{t('workspace.changedFiles')}</span>
          <div>
            {changedFiles.map((file) => {
              const separator = artifactRoot?.includes('\\') ? '\\' : '/'
              const fullPath = artifactRoot ? `${artifactRoot.replace(/[\\/]+$/, '')}${separator}${file}` : file
              return (
              <button
                key={file}
                title={`${fullPath}\n${t('workspace.revealHint')}`}
                type="button"
                onClick={() => {
                  if (artifactRoot && onArtifactOpen) onArtifactOpen(artifactRoot, file)
                }}
                onContextMenu={(event) => {
                  if (!artifactRoot || !onArtifactContextMenu) return
                  event.preventDefault()
                  onArtifactContextMenu(event, artifactRoot, file)
                }}
              >
                <FileText size={13} />
                <span>{file}</span>
              </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export function WorkspaceResumeNotice({ onResume, onCancel }: { onResume: () => void; onCancel: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="composer-notice" role="status">
      <span>{t('workspace.resumeAvailable')}</span>
      <div className="composer-notice-actions">
        <button type="button" onClick={onResume}>{t('workspace.resumeTask')}</button>
        <button type="button" className="danger" onClick={onCancel}>{t('workspace.cancelTask')}</button>
      </div>
    </div>
  )
}
