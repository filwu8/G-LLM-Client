/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { useEffect, useState } from 'react'
import { Download, FileUp, FolderOpen, Info, LoaderCircle, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { recommendGgufModels, type LocalEngineSnapshot, type LocalModelFit } from '@shared/localEngine'

interface LocalEnginePanelProps {
  snapshot: LocalEngineSnapshot
  onInstallEngine: () => Promise<LocalEngineSnapshot>
  onRefresh: () => Promise<LocalEngineSnapshot>
  onDownload: (id: string) => Promise<LocalEngineSnapshot>
  onCancel: (id: string) => Promise<void>
  onDelete: (id: string) => Promise<LocalEngineSnapshot>
  onActive: (id: string | null) => Promise<LocalEngineSnapshot>
  onResident: (enabled: boolean) => Promise<LocalEngineSnapshot>
  onPickDirectory: () => Promise<LocalEngineSnapshot | null>
  onOpenDirectory: () => Promise<string | null>
  onAddCustom: (input: { url?: string; name?: string; description?: string }) => Promise<LocalEngineSnapshot>
  onPickCustom: () => Promise<LocalEngineSnapshot | null>
}

function fitLabel(fit: LocalModelFit, t: (key: string) => string): string {
  return t(`localEngine.fit${fit.charAt(0).toUpperCase()}${fit.slice(1)}`)
}

function formatSizeGb(bytes: number): string {
  return (bytes / 1024 ** 3).toFixed(2)
}

export function LocalEnginePanel({
  snapshot,
  onInstallEngine,
  onRefresh,
  onDownload,
  onCancel,
  onDelete,
  onActive,
  onResident,
  onPickDirectory,
  onOpenDirectory,
  onAddCustom,
  onPickCustom
}: LocalEnginePanelProps) {
  const { t } = useTranslation()
  const [state, setState] = useState(snapshot)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [customOpen, setCustomOpen] = useState(false)
  const [customUrl, setCustomUrl] = useState('')
  const [customName, setCustomName] = useState('')

  useEffect(() => setState(snapshot), [snapshot])

  const run = async (action: () => Promise<LocalEngineSnapshot | null>) => {
    setBusy(true)
    setMessage('')
    try {
      const next = await action()
      if (next) setState(next)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const catalog = recommendGgufModels(state.vramGb, Number.POSITIVE_INFINITY, state.customModels)
  const installed = new Map(state.installedModels.map((item) => [item.id, item]))
  const engineReady = state.engineStatus === 'ready'
  const engineBusy = state.engineStatus === 'installing' || state.downloading?.phase === 'engine'

  return (
    <section className="model-card" aria-label={t('localEngine.title')}>
      <div className="model-card-head">
        <div className="model-card-title-row">
          <h3>{t('localEngine.title')}</h3>
          <span className="model-card-beta">{t('localEngine.beta')}</span>
        </div>
        <p>{t('localEngine.subtitle')}</p>
      </div>

      <div className="model-card-meta">
        <span className="model-card-engine">
          {t('localEngine.engineLabel')}: <strong>{state.engineLabel}</strong>
          <small className="model-card-gpu">
            {state.gpuName ? `${state.gpuName} · ${state.vramGb ?? t('localEngine.unknownVram')} GB · ${state.cudaVersion}` : state.cudaVersion}
          </small>
        </span>
        <label className="model-resident-toggle">
          <span>{t('localEngine.resident')}</span>
          <input
            checked={state.resident}
            disabled={busy || !engineReady || !state.activeModelId}
            onChange={(event) => void run(() => onResident(event.target.checked))}
            type="checkbox"
          />
        </label>
      </div>

      <div className="model-card-directory">
        <span className="model-card-directory-label">{t('localEngine.modelsDirectory')}:</span>
        <code title={state.modelsDirectory}>{state.modelsDirectory}</code>
        <button
          className="text-action"
          disabled={busy}
          onClick={() => void run(onPickDirectory)}
          type="button"
        >
          {t('localEngine.changeDirectory')}
        </button>
        <button
          className="text-action"
          disabled={busy}
          onClick={() => void run(async () => { await onOpenDirectory(); return null })}
          title={t('localEngine.openDirectory')}
          type="button"
        >
          <FolderOpen size={13} />
          {t('localEngine.openDirectory')}
        </button>
      </div>

      {!engineReady && (
        <div className="model-card-engine-install">
          <button
            className="primary-action compact-action"
            disabled={busy || engineBusy}
            onClick={() => void run(onInstallEngine)}
            type="button"
          >
            {engineBusy ? <LoaderCircle className="spin" size={15} /> : null}
            {engineBusy ? t('localEngine.engineInstalling') : t('localEngine.installEngine')}
          </button>
          <span>{t('localEngine.engineHint')}</span>
        </div>
      )}

      {state.downloading && (
        <div className="model-card-progress">
          <div className="model-card-progress-bar">
            <i style={{ width: `${Math.max(4, state.downloading.percent)}%` }} />
          </div>
          <span>
            {state.downloading.phase === 'engine' ? t('localEngine.engineInstalling') : state.downloading.id}
            {` ${state.downloading.percent}% · ${state.downloading.message}`}
          </span>
          <button
            className="text-action"
            disabled={busy}
            onClick={() => onCancel(state.downloading?.id ?? '')}
            type="button"
          >
            {t('localEngine.cancel')}
          </button>
        </div>
      )}

      <div className="model-card-table">
        <div className="model-card-table-head">
          <span>{t('localEngine.modelName')}</span>
          <span>{t('localEngine.description')}</span>
          <span>{t('localEngine.size')}</span>
          <span>{t('localEngine.status')}</span>
        </div>
        {catalog.map((spec) => {
          const record = installed.get(spec.id)
          const isInstalled = Boolean(record)
          const isActive = state.activeModelId === spec.id
          const isDownloading = state.downloading?.id === spec.id
          const fit = fitLabel(spec.fit, t)
          const sizeText = record?.sizeBytes
            ? t('localEngine.sizeDownloaded', { size: formatSizeGb(record.sizeBytes) })
            : t('localEngine.sizeEstimated', { size: spec.sizeGb.toFixed(1) })
          return (
            <div className="model-card-table-row" key={spec.id}>
              <span className="model-card-name" title={t('localEngine.modelDetails', {
                vram: spec.vramGb ?? t('localEngine.unknownVram'),
                size: spec.sizeGb,
                contextK: spec.contextK
              })}>
                <Info size={13} />
                <strong>{spec.name}</strong>
                {spec.custom && <small className="model-card-custom-badge">{t('localEngine.customBadge')}</small>}
              </span>
              <span className="model-card-desc">
                {spec.description}
                <small className={`model-fit model-fit-${spec.fit}`}>{fit}</small>
              </span>
              <span className="model-card-size">{sizeText}</span>
              <span className="model-card-status">
                {isInstalled ? (
                  <>
                    <label className="model-switch" title={t('localEngine.active')}>
                      <input
                        checked={isActive}
                        disabled={busy}
                        onChange={() => void run(() => onActive(isActive ? null : spec.id))}
                        type="checkbox"
                      />
                    </label>
                    <button
                      aria-label={t('localEngine.delete')}
                      className="icon-button subtle-icon"
                      disabled={busy}
                      onClick={() => void run(() => onDelete(spec.id))}
                      title={t('localEngine.delete')}
                      type="button"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                ) : (
                  <button
                    aria-label={t('localEngine.download')}
                    className="icon-button subtle-icon model-download-icon"
                    disabled={busy || !engineReady || isDownloading || spec.fit === 'insufficient'}
                    onClick={() => void run(() => onDownload(spec.id))}
                    title={spec.fit === 'insufficient' ? t('localEngine.fitInsufficient') : isDownloading ? t('localEngine.downloading') : t('localEngine.download')}
                    type="button"
                  >
                    {isDownloading ? <LoaderCircle className="spin" size={15} /> : <Download size={15} />}
                  </button>
                )}
              </span>
            </div>
          )
        })}
      </div>

      <div className="model-card-custom">
        {!customOpen ? (
          <button
            className="text-action"
            onClick={() => setCustomOpen(true)}
            type="button"
          >
            <Plus size={13} />
            {t('localEngine.addCustomModel')}
          </button>
        ) : (
          <div className="model-card-custom-form">
            <input
              aria-label={t('localEngine.customUrlPlaceholder')}
              placeholder={t('localEngine.customUrlPlaceholder')}
              value={customUrl}
              onChange={(event) => setCustomUrl(event.target.value)}
              type="url"
            />
            <input
              aria-label={t('localEngine.customNamePlaceholder')}
              placeholder={t('localEngine.customNamePlaceholder')}
              value={customName}
              onChange={(event) => setCustomName(event.target.value)}
            />
            <button
              aria-label={t('localEngine.addCustomModel')}
              className="icon-button subtle-icon"
              disabled={busy || !customUrl.trim()}
              onClick={() => void run(async () => {
                const next = await onAddCustom({ url: customUrl.trim(), name: customName.trim() || undefined })
                setCustomUrl('')
                setCustomName('')
                setCustomOpen(false)
                return next
              })}
              title={t('localEngine.addCustomModel')}
              type="button"
            >
              <Plus size={16} />
            </button>
            <button
              aria-label={t('localEngine.pickCustomModel')}
              className="icon-button subtle-icon"
              disabled={busy}
              onClick={() => void run(async () => {
                const next = await onPickCustom()
                if (next) setCustomOpen(false)
                return next
              })}
              title={t('localEngine.pickCustomModel')}
              type="button"
            >
              <FileUp size={15} />
            </button>
            <button
              className="text-action"
              onClick={() => setCustomOpen(false)}
              type="button"
            >
              {t('common.cancel')}
            </button>
          </div>
        )}
      </div>

      <div className="model-card-footer">
        <span>{t('localEngine.ramHint')}</span>
        <button
          className="text-action"
          disabled={busy}
          onClick={() => void run(onRefresh)}
          type="button"
        >
          <RefreshCw size={13} />
          {t('localEngine.refresh')}
        </button>
      </div>

      {(message || state.error) && <div className="model-card-error">{message || state.error}</div>}
    </section>
  )
}
