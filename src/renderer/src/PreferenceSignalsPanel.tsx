/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { Download, RefreshCw, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { buildUsageHabitProfile, type PreferenceSignal, type PreferenceSignalCategory } from '@shared/preferenceSignals'
import type { AppSettings, Assistant, Conversation, PreferencePayload } from '@shared/types'
import { resolveTimeZone } from './timeZone'

const categories: PreferenceSignalCategory[] = ['communication', 'format', 'language', 'domain', 'tool']

function rankingText(items: Array<{ id: string; label: string; count: number }>, limit = 4): string {
  if (items.length === 0) return ''
  return items.slice(0, limit).map((item) => `${item.label} (${item.count})`).join(' · ')
}

export function PreferenceSignalsPanel({
  settings,
  preferenceSignals = [],
  conversations,
  assistants,
  onSaveSettings
}: {
  settings: AppSettings
  preferenceSignals?: PreferenceSignal[]
  conversations: Conversation[]
  assistants: Assistant[]
  onSaveSettings: (settings: AppSettings) => Promise<AppSettings>
}) {
  const { t } = useTranslation()
  const [signals, setSignals] = useState<PreferenceSignal[]>(preferenceSignals)
  const [category, setCategory] = useState<PreferenceSignalCategory | 'all'>('all')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [addLabel, setAddLabel] = useState('')
  const [addInstruction, setAddInstruction] = useState('')
  const [addCategory, setAddCategory] = useState<PreferenceSignalCategory>('communication')

  useEffect(() => {
    setSignals(preferenceSignals)
  }, [preferenceSignals])

  useEffect(() => {
    let alive = true
    void window.gllm.getPreferences()
      .then((payload) => { if (alive) setSignals(payload.signals) })
      .catch(() => undefined)
    return () => { alive = false }
  }, [])

  const profile = useMemo(
    () => buildUsageHabitProfile(
      conversations,
      assistants,
      resolveTimeZone(settings.timeZone),
      Date.now(),
      signals
    ),
    [assistants, conversations, settings.timeZone, signals]
  )

  const filteredSignals = useMemo(
    () => category === 'all' ? signals : signals.filter((signal) => signal.category === category),
    [category, signals]
  )
  const maxHour = Math.max(1, ...profile.activeHours)

  async function applyPayload(action: () => Promise<PreferencePayload>, success?: (payload: PreferencePayload) => string) {
    setBusy(true)
    try {
      const payload = await action()
      setSignals(payload.signals)
      if (success) setStatus(success(payload))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  async function toggleLearning(enabled: boolean) {
    setBusy(true)
    try {
      await onSaveSettings({ ...settings, preferenceLearningEnabled: enabled })
      setStatus(enabled ? t('preferences.learnToggle') : t('preferences.disabledTag'))
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  function exportProfile() {
    const data = {
      exportedAt: new Date().toISOString(),
      learningEnabled: settings.preferenceLearningEnabled,
      profile,
      signals
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `gllm-preference-profile-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setStatus(t('preferences.profileExported'))
  }

  return (
    <section className="settings-tab-panel preferences-panel">
      <div className="preferences-intro">
        <div>
          <h3>{t('preferences.title')}</h3>
          <p>{t('preferences.subtitle')}</p>
        </div>
        <span className="preferences-local-badge">
          <ShieldCheck size={14} />
          {t('preferences.localOnly')}
        </span>
      </div>

      <div className="preferences-toolbar">
        <label className="switch-row preferences-learn-toggle">
          <span>
            <strong>{t('preferences.learnToggle')}</strong>
            <small>{t('preferences.learnDescription')}</small>
          </span>
          <input
            checked={settings.preferenceLearningEnabled}
            disabled={busy}
            type="checkbox"
            onChange={(event) => void toggleLearning(event.target.checked)}
          />
        </label>
        <div className="preferences-actions">
          <button
            className="secondary-action"
            disabled={busy}
            type="button"
            onClick={() => void applyPayload(
              () => window.gllm.refreshPreferences(),
              (payload) => t('preferences.refreshed', { count: payload.signals.length })
            )}
          >
            <RefreshCw size={15} className={busy ? 'spin' : ''} />
            {busy ? t('preferences.analyzing') : t('preferences.refresh')}
          </button>
          <button className="secondary-action" type="button" onClick={exportProfile}>
            <Download size={15} />
            {t('preferences.exportProfile')}
          </button>
        </div>
      </div>

      <div className="preferences-section">
        <div className="preferences-section-head">
          <h4>{t('preferences.profileTitle')}</h4>
          <small>{t('preferences.profileSubtitle', { conversations: profile.totalConversations, messages: profile.totalMessages })}</small>
        </div>
        <div className="preferences-metrics">
          <div className="preferences-metric">
            <strong>{profile.totalConversations}</strong>
            <span>{t('preferences.conversations')}</span>
          </div>
          <div className="preferences-metric">
            <strong>{profile.totalUserMessages}</strong>
            <span>{t('preferences.userMessages')}</span>
          </div>
          <div className="preferences-metric">
            <strong>{profile.peakHour === null ? '—' : `${String(profile.peakHour).padStart(2, '0')}:00`}</strong>
            <span>{t('preferences.peakHour')}</span>
          </div>
          <div className="preferences-metric">
            <strong>{profile.avgUserMessageChars}</strong>
            <span>{t('preferences.avgLength')}</span>
          </div>
          <div className="preferences-metric">
            <strong>{profile.languageMix.zh} / {profile.languageMix.en}</strong>
            <span>{t('preferences.languageMix')}</span>
          </div>
          <div className="preferences-metric">
            <strong>{profile.dominantStyle ?? '—'}</strong>
            <span>{t('preferences.dominantStyle')}</span>
          </div>
        </div>
        <div className="preferences-hours" aria-label={t('preferences.activeHours')}>
          {profile.activeHours.map((count, hour) => (
            <span
              className="preferences-hour-bar"
              key={hour}
              style={{ height: `${Math.max(4, Math.round(count / maxHour * 100))}%` }}
              title={`${String(hour).padStart(2, '0')}:00 · ${count}`}
            />
          ))}
        </div>
        <div className="preferences-rankings">
          <div><strong>{t('preferences.preferredModels')}</strong><span>{rankingText(profile.preferredModels) || t('preferences.none')}</span></div>
          <div><strong>{t('preferences.preferredAssistants')}</strong><span>{rankingText(profile.preferredAssistants) || t('preferences.none')}</span></div>
          <div><strong>{t('preferences.topics')}</strong><span>{rankingText(profile.topicKeywords) || t('preferences.none')}</span></div>
          <div><strong>{t('preferences.tools')}</strong><span>{rankingText(profile.toolUsage) || t('preferences.none')}</span></div>
        </div>
      </div>

      <div className="preferences-section">
        <div className="preferences-section-head">
          <h4>{t('preferences.signalsTitle')}</h4>
          <small>{t('preferences.signalsSubtitle')}</small>
        </div>
        <div className="preferences-filters" role="tablist" aria-label={t('preferences.signalsTitle')}>
          <button
            aria-selected={category === 'all'}
            className={category === 'all' ? 'active' : ''}
            key="all"
            type="button"
            onClick={() => setCategory('all')}
          >
            {t('preferences.categoryAll')} ({signals.length})
          </button>
          {categories.map((item) => {
            const count = signals.filter((signal) => signal.category === item).length
            return (
              <button
                aria-selected={category === item}
                className={category === item ? 'active' : ''}
                key={item}
                type="button"
                onClick={() => setCategory(item)}
              >
                {t(`preferences.categories.${item}`)} ({count})
              </button>
            )
          })}
        </div>

        <div className="preference-signal-list">
          {filteredSignals.map((signal) => (
            <div className={`preference-signal-card${signal.enabled ? '' : ' disabled'}`} key={signal.key}>
              <div className="preference-signal-head">
                <div className="preference-signal-title">
                  <Sparkles size={14} />
                  <strong>{signal.label}</strong>
                  <span className="preference-signal-category">{t(`preferences.categories.${signal.category}`)}</span>
                  <span className="preference-signal-source">{t(`preferences.sources.${signal.source}`)}</span>
                  {!signal.enabled && <span className="preference-signal-off">{t('preferences.disabledTag')}</span>}
                </div>
                <div className="preference-signal-actions">
                  <button
                    type="button"
                    onClick={() => void applyPayload(() => window.gllm.updatePreference({ ...signal, enabled: !signal.enabled }))}
                  >
                    {signal.enabled ? t('preferences.disable') : t('preferences.enable')}
                  </button>
                  <button
                    aria-label={t('common.delete')}
                    disabled={busy}
                    type="button"
                    onClick={() => {
                      if (!window.confirm(t('preferences.deleteConfirm', { label: signal.label }))) return
                      void applyPayload(() => window.gllm.deletePreference(signal.key))
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="preference-signal-meta">
                <span>{t('preferences.confidence')} {Math.round(signal.confidence * 100)}%</span>
                <span className="preference-confidence-track">
                  <span style={{ width: `${Math.round(signal.confidence * 100)}%` }} />
                </span>
                <span>{t('preferences.occurrences', { count: signal.occurrences })}</span>
                {!signal.instruction && <span>{t('preferences.profileOnly')}</span>}
              </div>
              {signal.evidence.length > 0 ? (
                <div className="preference-signal-evidence">
                  <small>{t('preferences.evidence')}：</small>
                  <span>“{signal.evidence[0].excerpt}”</span>
                  {signal.evidence.length > 1 && <small>+{signal.evidence.length - 1}</small>}
                </div>
              ) : (
                <div className="preference-signal-evidence"><small>{t('preferences.noEvidence')}</small></div>
              )}
            </div>
          ))}
          {filteredSignals.length === 0 && <div className="preference-signal-empty">{t('preferences.none')}</div>}
        </div>
      </div>

      <div className="preferences-section">
        <div className="preferences-section-head"><h4>{t('preferences.addTitle')}</h4></div>
        <div className="preferences-add-form">
          <label>
            <span>{t('preferences.addLabel')}</span>
            <input
              placeholder={t('preferences.addLabelPlaceholder')}
              value={addLabel}
              onChange={(event) => setAddLabel(event.target.value)}
            />
          </label>
          <label>
            <span>{t('preferences.addInstruction')}</span>
            <input
              placeholder={t('preferences.addInstructionPlaceholder')}
              value={addInstruction}
              onChange={(event) => setAddInstruction(event.target.value)}
            />
          </label>
          <label>
            <span>{t('preferences.addCategory')}</span>
            <select value={addCategory} onChange={(event) => setAddCategory(event.target.value as PreferenceSignalCategory)}>
              {categories.map((item) => <option key={item} value={item}>{t(`preferences.categories.${item}`)}</option>)}
            </select>
          </label>
          <button
            className="primary-action"
            disabled={busy || !addLabel.trim() || !addInstruction.trim()}
            type="button"
            onClick={() => void applyPayload(
              () => window.gllm.addPreference({ label: addLabel, instruction: addInstruction, category: addCategory }),
              () => {
                const label = addLabel.trim()
                setAddLabel('')
                setAddInstruction('')
                return t('preferences.addSuccess', { label })
              }
            )}
          >
            {t('preferences.addButton')}
          </button>
        </div>
      </div>

      {status && <div className="provider-status">{status}</div>}
    </section>
  )
}
