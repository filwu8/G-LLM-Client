/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, FolderOpen, Globe, Settings, ShieldCheck, Unplug } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ConversationWorkspace } from '@shared/types'
import { WorkspaceAgentSettingsDialog, type WorkspaceAgentSettings } from './WorkspaceAgentSettings'

export function WorkspaceFilesPanel({ workspace, assistantName, busy, dragOver, conversationId, running, onPickFolder, onManage, onOpenDirectory, onOpenFolder, onUnbind, onUnlinkFolder, onAgentSettingsChange }: {
  workspace?: ConversationWorkspace
  assistantName?: string
  busy: boolean
  dragOver?: boolean
  conversationId?: string | null
  running?: boolean
  onPickFolder: () => void
  onManage: () => void
  onOpenDirectory: () => void
  onOpenFolder?: (folderPath: string) => void
  onUnbind: () => void
  onUnlinkFolder?: (sourcePath: string) => void
  onAgentSettingsChange?: (settings: WorkspaceAgentSettings) => Promise<void>
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [agentSettingsOpen, setAgentSettingsOpen] = useState(false)
  const [browserConversationId, setBrowserConversationId] = useState<string | null>(null)
  const [browserError, setBrowserError] = useState(false)
  useEffect(() => {
    let active = true
    let receivedChange = false
    setBrowserConversationId(null)
    setBrowserError(false)
    if (!conversationId || !workspace?.browserAccess) return
    const unsubscribe = window.gllm.onAgentBrowserChanged((id, open) => {
      if (id !== conversationId) return
      receivedChange = true
      setBrowserConversationId(open ? id : null)
    })
    void window.gllm.isAgentBrowserOpen(conversationId).then(open => {
      if (active && !receivedChange) setBrowserConversationId(open ? conversationId : null)
    }).catch(() => { /* Browser control is optional until a window is available. */ })
    return () => { active = false; unsubscribe() }
  }, [conversationId, workspace?.browserAccess])

  // Only user-authorized folders belong in this list. A managed workspace is
  // the app's private scratch directory, not something the user granted; an
  // external workspace root was chosen by the user and does count.
  const hasLinkedFolders = Boolean(workspace?.linkedFolders?.length)
  const authorizedFolders = workspace
    ? (hasLinkedFolders ? workspace.linkedFolders! : workspace.kind === 'external' ? [workspace.rootPath] : [])
    : []

  const agentBadge = !workspace ? null
    : !workspace.nativeExecution ? t('workspace.agentDisabledBadge')
      : workspace.executionMode === 'host' ? t('workspace.agentNativeBadge') : t('workspace.agentSandbox')

  return <section className={`workspace-files-panel${expanded ? ' is-expanded' : ''}${dragOver ? ' is-drag-over' : ''}`} aria-label={t('workspaceFiles.title')}>
    <div className="workspace-files-heading">
      <button className="workspace-files-title" type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} title={workspace?.rootPath}>
        {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}<FolderOpen size={14} />
        <strong>{workspace?.projectId ? workspace.displayName : t('workspace.managedDirectory')}</strong>
        {!expanded && running && <span className="workspace-bar-running" aria-hidden />}
      </button>
      {expanded && <>
        <button type="button" onClick={onPickFolder} disabled={busy} title={t('workspaceFiles.addFolder')}><FolderOpen size={13} /><span>{t('workspaceFiles.addFolder')}</span></button>
        <button type="button" onClick={onManage} title={t('workspaceFiles.manage')} aria-label={t('workspaceFiles.manage')}><Settings size={13} /></button>
      </>}
    </div>
    {dragOver && <p className="workspace-files-drop-active">{t('workspaceFiles.dropToImport')}</p>}
    {expanded && <>
      <div className="workspace-authorized">
        <div className="workspace-authorized-heading">
          <ShieldCheck size={14} />
          <strong>{t('workspaceFiles.authorizedFolders')}</strong>
          {authorizedFolders.length > 0 && <small>{t('workspaceFiles.authorizedCount', { count: authorizedFolders.length })}</small>}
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
                  disabled={busy}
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
      {workspace && (agentBadge || workspace.computerAccess || workspace.browserAccess || workspace.computerWindowAccess || workspace.browserWindowAccess || !workspace.projectId) && (
        <div className="workspace-files-controls">
          {workspace.browserAccess && browserConversationId === conversationId && conversationId && <button className="workspace-approval-trigger" title={t('workspace.showBrowserDescription')} type="button" onClick={() => {
            setBrowserError(false)
            void window.gllm.showAgentBrowser(conversationId).then(open => {
              if (!open) setBrowserConversationId(null)
            }).catch(() => setBrowserError(true))
          }}><Globe size={13} />{t('workspace.showBrowser')}</button>}
          {onAgentSettingsChange && agentBadge && <button type="button" className="workspace-approval-trigger workspace-agent-badge" disabled={busy} onClick={() => setAgentSettingsOpen(true)} title={t('workspace.agentSettings')}>{agentBadge}</button>}
          {(workspace.computerAccess || workspace.browserAccess || workspace.computerWindowAccess || workspace.browserWindowAccess) && <div className="workspace-capabilities">
            {workspace.computerAccess && <small>{t('workspace.computerAccess')}</small>}
            {workspace.browserAccess && <small>{t('workspace.browserAccess')}</small>}
            {workspace.computerWindowAccess && <small>{t('workspace.computerWindowAccess')}</small>}
            {workspace.browserWindowAccess && <small>{t('workspace.browserWindowAccess')}</small>}
          </div>}
          <button className="workspace-open-button" type="button" onClick={onOpenDirectory} title={t('workspace.openDirectory')}><FolderOpen size={13} /><span>{t('workspace.openDirectory')}</span></button>
        </div>
      )}
      {browserError && <small role="alert">{t('workspace.showBrowserFailed')}</small>}
      {!workspace && <p className="workspace-files-empty">{t('workspaceFiles.startHint')}</p>}
    </>}
    {agentSettingsOpen && onAgentSettingsChange && workspace && <WorkspaceAgentSettingsDialog workspace={workspace} assistantName={assistantName} onSave={onAgentSettingsChange} onClose={() => setAgentSettingsOpen(false)} />}
  </section>
}
