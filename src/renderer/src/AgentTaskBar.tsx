/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { useTranslation } from 'react-i18next'
import { ArrowLeft, Layers } from 'lucide-react'

import type { AgentTask } from '@shared/types'

interface AgentTaskBarProps {
  tasks: AgentTask[]
  activeTaskId?: string
  disabled?: boolean
  onActivate: (taskId: string) => void
  onBackToChat: () => void
}

/**
 * Shows the tasks spawned in this conversation and lets the user switch back
 * to plain chat without deleting any task or its files. Internal runtime modes
 * are never exposed: only concrete tasks the user actually asked for.
 */
export function AgentTaskBar({ tasks, activeTaskId, disabled = false, onActivate, onBackToChat }: AgentTaskBarProps) {
  const { t } = useTranslation()
  if (tasks.length === 0) return null

  return (
    <div className="agent-task-bar" role="group" aria-label={t('taskEscalation.tasks')}>
      <span className="agent-task-bar-label"><Layers size={13} />{t('taskEscalation.tasks')}</span>
      <div className="agent-task-bar-list">
        {tasks.map((task) => (
          <button
            key={task.id}
            type="button"
            className={`agent-task-chip status-${task.status}${task.id === activeTaskId ? ' is-active' : ''}`}
            title={`${task.title} · ${t(`taskEscalation.${task.workspace ? 'workspaceBound' : 'chatOnly'}`)}`}
            disabled={disabled}
            onClick={() => onActivate(task.id)}
          >
            <span className="agent-task-dot" aria-hidden="true" />
            <span className="agent-task-title">{task.title}</span>
          </button>
        ))}
      </div>
      {activeTaskId && (
        <button
          type="button"
          className="agent-task-back"
          title={t('taskEscalation.backToChat')}
          disabled={disabled}
          onClick={onBackToChat}
        >
          <ArrowLeft size={13} />
          <span>{t('taskEscalation.backToChat')}</span>
        </button>
      )}
    </div>
  )
}
