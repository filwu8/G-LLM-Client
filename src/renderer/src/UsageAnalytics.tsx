/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { useState } from 'react'
import { BarChart3, Bot, Clock3, Database, ImageIcon, MessageSquareText, Wrench } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { LocalUsageStats, UsageRankingItem } from './localUsageStats'

function compactNumber(value: number): string {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1))}M`
  if (value >= 1_000) return `${Number((value / 1_000).toFixed(value >= 10_000 ? 0 : 1))}K`
  return String(value)
}

function formatDuration(value: number, language: string): string {
  const totalMinutes = Math.max(0, Math.round(value / 60_000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (language.startsWith('zh')) return hours > 0 ? `${hours} 小时 ${minutes} 分` : `${minutes} 分钟`
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
}

function heatLevel(tokens: number, maximum: number): number {
  if (tokens <= 0 || maximum <= 0) return 0
  const ratio = tokens / maximum
  if (ratio >= 0.75) return 4
  if (ratio >= 0.45) return 3
  if (ratio >= 0.2) return 2
  return 1
}

type ActivityRange = 'day' | 'month' | 'year'

interface PeriodCell {
  key: string
  label: string
  tokens: number
}

// Aggregate the daily buckets into month / year cells for the wider heatmap
// views. Using the local date key (not the timestamp) keeps bucket boundaries
// aligned with the user's time zone.
function aggregatePeriods(
  days: Array<{ key: string; tokens: number }>,
  size: 'month' | 'year',
  language: string
): PeriodCell[] {
  const width = size === 'month' ? 7 : 4
  const months = language.startsWith('zh')
    ? ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const buckets = new Map<string, number>()
  for (const day of days) {
    const key = day.key.slice(0, width)
    buckets.set(key, (buckets.get(key) ?? 0) + day.tokens)
  }
  return [...buckets.entries()].map(([key, tokens]) => {
    if (size === 'year') return { key, label: key, tokens }
    const month = months[Number(key.slice(5)) - 1] ?? key.slice(5)
    return { key, label: language.startsWith('zh') ? `${key.slice(0, 4)}年${month}` : `${month} ${key.slice(0, 4)}`, tokens }
  })
}

function RankingList({ empty, items, suffix }: { empty: string; items: UsageRankingItem[]; suffix: string }) {
  if (items.length === 0) return <p className="usage-ranking-empty">{empty}</p>
  return (
    <div className="usage-ranking-list">
      {items.slice(0, 4).map((item, index) => (
        <div key={item.id}>
          <span className="usage-ranking-index">{index + 1}</span>
          <strong title={item.label}>{item.label}</strong>
          <span>{item.count} {suffix}</span>
        </div>
      ))}
    </div>
  )
}

export function UsageAnalyticsPanel({
  stats,
  conversationCount,
  assistantCount,
  skillCount,
  toolCount
}: {
  stats: LocalUsageStats
  conversationCount: number
  assistantCount: number
  skillCount: number
  toolCount: number
}) {
  const { t, i18n } = useTranslation()
  const [activityRange, setActivityRange] = useState<ActivityRange>('day')
  const formatter = new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' })
  // Twenty-four weeks of small cells fill the drawer without oversized squares.
  const dayWindow = stats.days.slice(-168)
  const months = aggregatePeriods(stats.days, 'month', i18n.language).slice(-12)
  const years = aggregatePeriods(stats.days, 'year', i18n.language)
  const maximum = Math.max(
    0,
    ...(activityRange === 'day' ? dayWindow.map((day) => day.tokens)
      : activityRange === 'month' ? months.map((month) => month.tokens)
        : years.map((year) => year.tokens))
  )
  const weekdayLabels = i18n.language.startsWith('zh')
    ? ['一', '二', '三', '四', '五', '六', '日']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  // Align the earliest day to its real weekday (Monday-first), then pad the
  // last week. Without this the grid was just 7-day slices and the day cells
  // stretched to full column width, which read as rows in a list.
  const leadingBlanks = dayWindow.length ? (new Date(dayWindow[0].timestamp).getDay() + 6) % 7 : 0
  const cells: Array<(typeof dayWindow)[number] | null> = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...dayWindow
  ]
  while (cells.length % 7) cells.push(null)
  const weeks = Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7))
  const rangeHint = activityRange === 'day' ? 'last24Weeks' : activityRange === 'month' ? 'last12Months' : 'byYear'
  const monthCells: Array<PeriodCell | null> = [...months]
  while (monthCells.length < 12) monthCells.unshift(null)
  const yearCells: Array<PeriodCell | null> = [...years]
  while (yearCells.length < 6) yearCells.push(null)

  return (
    <div className="settings-tab-panel analytics-settings-panel">
      <section className="analytics-scope-note">
        <Database size={19} />
        <strong>{t('analytics.title')}</strong>
      </section>

      <section className="usage-metric-grid">
        <div><strong>{compactNumber(stats.totalTokens)}</strong><span>{t('analytics.totalTokens')}</span></div>
        <div><strong>{compactNumber(stats.peakDayTokens)}</strong><span>{t('analytics.peakTokens')}</span></div>
        <div><strong>{formatDuration(stats.longestConversationDurationMs, i18n.language)}</strong><span>{t('analytics.longestConversation')}</span></div>
        <div><strong>{stats.currentStreak}</strong><span>{t('analytics.currentStreakDays')}</span></div>
        <div><strong>{stats.longestStreak}</strong><span>{t('analytics.longestStreakDays')}</span></div>
        <div><strong>{stats.generatedImages}</strong><span>{t('analytics.generatedImages')}</span></div>
      </section>

      <section className="usage-activity-card">
        <div className="usage-section-head">
          <div>
            <strong>{t('analytics.tokenActivity')}</strong>
            <small>{t(`analytics.${rangeHint}`)}</small>
          </div>
          <div className="usage-range-switch" role="group" aria-label={t('analytics.tokenActivity')}>
            {(['day', 'month', 'year'] as const).map((range) => (
              <button
                aria-pressed={activityRange === range}
                className={activityRange === range ? 'active' : ''}
                key={range}
                onClick={() => setActivityRange(range)}
                type="button"
              >{t(`analytics.view${range[0].toUpperCase()}${range.slice(1)}`)}</button>
            ))}
          </div>
        </div>
        {activityRange === 'day' ? (
          <div className="usage-calendar">
            <div
              aria-label={t('analytics.tokenActivity')}
              className="usage-heatmap"
              style={{ gridTemplateColumns: `22px repeat(${weeks.length}, minmax(0, 1fr))` }}
            >
              <span className="usage-heatmap-corner" aria-hidden="true" />
              {weeks.map((week, weekIndex) => {
                const firstRealDay = week.find(Boolean)
                const showMonth = weekIndex === 0 || firstRealDay?.key?.endsWith('-01')
                return (
                  <small
                    className="usage-heatmap-month"
                    key={`month-${weekIndex}`}
                    style={{ gridColumn: weekIndex + 2, gridRow: 1 }}
                  >{showMonth ? formatter.format(firstRealDay?.timestamp ?? Date.now()) : ''}</small>
                )
              })}
              {weekdayLabels.map((label, index) => (
                <span
                  aria-hidden="true"
                  className="usage-heatmap-weekday"
                  key={label}
                  style={{ gridColumn: 1, gridRow: index + 2 }}
                >{label}</span>
              ))}
              {weeks.map((week, weekIndex) => (
                <div
                  className="usage-heatmap-week"
                  key={week.find(Boolean)?.key ?? `week-${weekIndex}`}
                  style={{ gridColumn: weekIndex + 2, gridRow: '2 / span 7' }}
                >
                  {week.map((day, dayIndex) => day ? (
                    <span
                      aria-label={t(day.generatedImages > 0 ? 'analytics.dayDetailWithImages' : 'analytics.dayDetail', { date: formatter.format(day.timestamp), tokens: day.tokens, messages: day.messages, images: day.generatedImages })}
                      className={`usage-heatmap-day level-${heatLevel(day.tokens, maximum)}`}
                      key={day.key}
                      title={t(day.generatedImages > 0 ? 'analytics.dayDetailWithImages' : 'analytics.dayDetail', { date: formatter.format(day.timestamp), tokens: compactNumber(day.tokens), messages: day.messages, images: day.generatedImages })}
                    />
                  ) : (
                    <span aria-hidden="true" className="usage-heatmap-day empty" key={`empty-${weekIndex}-${dayIndex}`} />
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className={`usage-period-grid usage-period-grid--${activityRange}`} aria-label={t('analytics.tokenActivity')}>
            {(activityRange === 'month' ? monthCells : yearCells).map((period, index) => period ? (
              <span className="usage-period" key={period.key}>
                <i
                  aria-label={t('analytics.periodDetail', { period: period.label, tokens: compactNumber(period.tokens) })}
                  className={`usage-period-cell level-${heatLevel(period.tokens, maximum)}`}
                  title={t('analytics.periodDetail', { period: period.label, tokens: compactNumber(period.tokens) })}
                />
                <small>{period.label}</small>
              </span>
            ) : <span aria-hidden="true" className="usage-period" key={`empty-${index}`}><i className="usage-period-cell empty" /><small>&nbsp;</small></span>)}
          </div>
        )}
        <div className="usage-heatmap-legend">
          <span>{t('analytics.localOnly')}</span>
          <span>{t('analytics.less')}</span>
          {[0, 1, 2, 3, 4].map((level) => <i className={`level-${level}`} key={level} />)}
          <span>{t('analytics.more')}</span>
        </div>
      </section>

      <div className="usage-detail-grid">
        <section className="usage-insights-card">
          <div className="usage-section-head"><strong>{t('analytics.insights')}</strong></div>
          <div className="usage-insight-list">
            <div><Clock3 size={17} /><span>{t('analytics.currentStreak')}</span><strong>{t('analytics.daysValue', { count: stats.currentStreak })}</strong></div>
            <div><BarChart3 size={17} /><span>{t('analytics.longestStreak')}</span><strong>{t('analytics.daysValue', { count: stats.longestStreak })}</strong></div>
            <div><ImageIcon size={17} /><span>{t('analytics.generatedImages')}</span><strong>{t('analytics.imagesUnit', { count: stats.generatedImages })}</strong></div>
            <div><Wrench size={17} /><span>{t('analytics.toolCalls')}</span><strong>{stats.toolCalls}</strong></div>
            <div><MessageSquareText size={17} /><span>{t('analytics.localObjects')}</span><strong>{conversationCount + assistantCount + skillCount + toolCount}</strong></div>
          </div>
        </section>

        <section className="usage-ranking-card">
          <div className="usage-section-head"><Bot size={17} /><strong>{t('analytics.topModels')}</strong></div>
          <RankingList empty={t('analytics.noActivity')} items={stats.topModels} suffix={t('analytics.responsesUnit')} />
        </section>

        <section className="usage-ranking-card">
          <div className="usage-section-head"><MessageSquareText size={17} /><strong>{t('analytics.topAssistants')}</strong></div>
          <RankingList empty={t('analytics.noActivity')} items={stats.topAssistants} suffix={t('analytics.requestsUnit')} />
        </section>

        <section className="usage-ranking-card">
          <div className="usage-section-head"><Wrench size={17} /><strong>{t('analytics.topTools')}</strong></div>
          <RankingList empty={t('analytics.noToolActivity')} items={stats.topTools} suffix={t('analytics.runsUnit')} />
        </section>
      </div>
    </div>
  )
}
