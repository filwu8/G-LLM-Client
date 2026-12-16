/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, FileText, FolderOpen, Globe, Paperclip, RefreshCw, Settings, ShieldCheck, Unplug } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ConversationWorkspace, WorkspaceFileEntry } from '@shared/types'
import { WorkspaceAgentSettingsDialog, type WorkspaceAgentSettings } from './WorkspaceAgentSettings'

export function WorkspaceFilesPanel({ workspace, refreshKey, focusPath, busy, dragOver, conversationId, running, onPickFolder, onAttach, onManage, onOpenDirectory, onUnbind, onUnlinkFolder, onAgentSettingsChange }: {
  workspace?: ConversationWorkspace
  refreshKey: string
  focusPath?: string
  busy: boolean
  dragOver?: boolean
  conversationId?: string | null
  running?: boolean
  onPickFolder: () => void
  onAttach: (path: string) => void
  onManage: () => void
  onOpenDirectory: () => void
  onUnbind: () => void
  onUnlinkFolder?: (sourcePath: string) => void
  onAgentSettingsChange?: (settings: WorkspaceAgentSettings) => Promise<void>
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [path, setPath] = useState('.')
  const [entries, setEntries] = useState<WorkspaceFileEntry[]>([])
  const [error, setError] = useState('')
  const [truncated, setTruncated] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(false)
  const [agentSettingsOpen, setAgentSettingsOpen] = useState(false)
  const [browserConversationId, setBrowserConversationId] = useState<string | null>(null)
  const [browserError, setBrowserError] = useState(false)
  useEffect(() => { setPath('.'); setEntries([]) }, [workspace?.rootPath])
  useEffect(() => { if (focusPath) setPath(focusPath) }, [focusPath])
  useEffect(() => {
    let cancelled = false
    if (!workspace || !expanded) return
    setLoading(true)
    window.gllm.listWorkspaceFiles(workspace.rootPath, path).then(result => {
      if (cancelled) return
      setEntries(result.entries); setTruncated(result.truncated); setError('')
    }).catch(reason => { if (!cancelled) { setEntries([]); setError(String(reason.message ?? reason)) } })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [workspace?.rootPath, path, expanded, refresh, refreshKey])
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

  // Folders the user explicitly linked; fall back to the workspace root so a
  // managed/external workspace always shows its authorization target. When a
  // folder is listed individually, its revoke button removes only that one.
  const hasLinkedFolders = Boolean(workspace?.linkedFolders?.length)
  const authorizedFolders = workspace
    ? (hasLinkedFolders ? workspace.linkedFolders! : [workspace.rootPath])
    : []

  const agentBadge = !workspace ? null
    : !workspace.nativeExecution ? t('workspace.agentDisabledBadge')
      : workspace.executionMode === 'host' ? t('workspace.agentNativeBadge') : t('workspace.agentSandbox')

  return <section className={`workspace-files-panel${expanded ? ' is-expanded' : ''}${dragOver ? ' is-drag-over' : ''}`} aria-label={t('workspaceFiles.title')}>
    <div className="workspace-files-heading">
      <button className="workspace-files-title" type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} title={workspace?.rootPath}>
        {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}<FolderOpen size={14} />
        <strong>{workspace?.projectId ? workspace.displayName : t('workspace.managedDirectory')}</strong>
        <span>{workspace?.projectId ? t('workspaceFiles.projectFolder') : t('workspaceFiles.sessionFolder')}</span>
        {!expanded && running && <span className="workspace-bar-running" aria-hidden />}
      </button>
      {expanded && <>
        <button type="button" onClick={onPickFolder} disabled={busy} title={t('workspaceFiles.addFolder')}><FolderOpen size={13} /><span>{t('workspaceFiles.addFolder')}</span></button>
        <button type="button" onClick={() => setRefresh(value => value + 1)} disabled={!workspace || loading} aria-label={t('workspaceFiles.refresh')}><RefreshCw size={13} /></button>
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
        <p className="workspace-files-hint">{t('workspaceFiles.authorizationNote')}</p>
        {authorizedFolders.length > 0 ? (
          <ul className="workspace-authorized-list">
            {authorizedFolders.map((folder) => (
              <li key={folder} title={folder}>
                <FolderOpen size={13} />
                <span>{folder}</span>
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
          {onAgentSettingsChange && agentBadge && <button type="button" className="workspace-approval-trigger" disabled={busy} onClick={() => setAgentSettingsOpen(true)} title={t('workspace.agentSettings')}>{agentBadge}</button>}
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
      {!workspace ? <p className="workspace-files-empty">{t('workspaceFiles.startHint')}</p> : <>
        {path !== '.' && <button className="workspace-files-parent" type="button" onClick={() => setPath(path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.')}>
          ← {t('workspaceFiles.parent')} · {path}
        </button>}
        <div className="workspace-files-list" aria-busy={loading}>
          {entries.map(entry => <div className="workspace-files-entry" key={entry.relativePath} title={entry.relativePath}>
            <button type="button" disabled={busy && !entry.directory} onClick={() => entry.directory ? setPath(entry.relativePath) : onAttach(entry.relativePath)}>
              {entry.directory ? <FolderOpen size={13} /> : <FileText size={13} />}<span>{entry.name}</span>
              {!entry.directory && <Paperclip size={11} />}
            </button>
          </div>)}
          {!loading && !error && entries.length === 0 && <p className="workspace-files-empty">{t('workspaceFiles.empty')}</p>}
        </div>
        {truncated && <p className="workspace-files-empty">{t('workspaceFiles.truncated')}</p>}
      </>}
      {error && <p className="workspace-files-error" role="alert">{error}</p>}
      <p className="workspace-files-hint">{t('workspaceFiles.folderHint')}</p>
      <p className="workspace-files-hint">{t('workspaceFiles.dropHint')}</p>
    </>}
    {agentSettingsOpen && onAgentSettingsChange && workspace && <WorkspaceAgentSettingsDialog workspace={workspace} onSave={onAgentSettingsChange} onClose={() => setAgentSettingsOpen(false)} />}
  </section>
}
