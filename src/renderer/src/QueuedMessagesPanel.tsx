/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, X } from 'lucide-react'
import type { QueuedMessage } from '../../shared/messageQueue.ts'

export interface QueuedMessagesPanelProps<T> {
  items: QueuedMessage<T>[]
  title: string
  editLabel: string
  removeLabel: string
  moveUpLabel: string
  moveDownLabel: string
  saveLabel: string
  cancelLabel: string
  emptyLabel: string
  onEdit: (id: string, text: string) => void
  onRemove: (id: string) => void
  onMove: (id: string, delta: -1 | 1) => void
}

/** Compact, editable view of messages waiting for the current reply to finish. */
export function QueuedMessagesPanel<T>({
  items,
  title,
  editLabel,
  removeLabel,
  moveUpLabel,
  moveDownLabel,
  saveLabel,
  cancelLabel,
  emptyLabel,
  onEdit,
  onRemove,
  onMove
}: QueuedMessagesPanelProps<T>) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')

  if (items.length === 0) return null

  const startEdit = (item: QueuedMessage<T>) => {
    setEditingId(item.id)
    setEditText(item.text)
  }
  const commitEdit = () => {
    if (!editingId) return
    onEdit(editingId, editText.trim())
    setEditingId(null)
    setEditText('')
  }
  const cancelEdit = () => {
    setEditingId(null)
    setEditText('')
  }

  return (
    <div className="queued-messages-panel" role="region" aria-label={title}>
      <div className="queued-messages-header">
        <span>{title}</span>
        <span className="queued-messages-count">{items.length}</span>
      </div>
      <ul className="queued-messages-list">
        {items.map((item, index) => (
          <li className="queued-message-item" key={item.id}>
            {editingId === item.id ? (
              <div className="queued-message-edit">
                <input
                  autoFocus
                  aria-label={editLabel}
                  value={editText}
                  onChange={(event) => setEditText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      commitEdit()
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      cancelEdit()
                    }
                  }}
                />
                <button className="primary" title={saveLabel} type="button" onClick={commitEdit}>{saveLabel}</button>
                <button title={cancelLabel} type="button" onClick={cancelEdit}>{cancelLabel}</button>
              </div>
            ) : (
              <>
                <span className="queued-message-index">{index + 1}</span>
                <span className="queued-message-text" title={item.text}>{item.text || emptyLabel}</span>
                <span className="queued-message-actions">
                  <button title={editLabel} type="button" onClick={() => startEdit(item)}><Pencil size={13} /></button>
                  <button disabled={index === 0} title={moveUpLabel} type="button" onClick={() => onMove(item.id, -1)}><ArrowUp size={13} /></button>
                  <button disabled={index === items.length - 1} title={moveDownLabel} type="button" onClick={() => onMove(item.id, 1)}><ArrowDown size={13} /></button>
                  <button title={removeLabel} type="button" onClick={() => onRemove(item.id)}><X size={13} /></button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
