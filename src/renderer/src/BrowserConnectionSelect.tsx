/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 */
import { Check, ChevronDown } from 'lucide-react'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import type { BrowserConnectionMode } from '@shared/browserConnection'

const MODES: Array<{ mode: BrowserConnectionMode; labelKey: string }> = [
  { mode: 'dedicated', labelKey: 'workspace.browserConnectionDedicated' },
  { mode: 'auto', labelKey: 'workspace.browserConnectionAuto' },
  { mode: 'port', labelKey: 'workspace.browserConnectionPort' }
]

/**
 * Native select popups on Windows ignore our dark theme and paint a light
 * dropdown while inheriting light foreground text, making options unreadable.
 * Render the browser source list in a themed, portalled popover instead.
 */
export function BrowserConnectionSelect({ value, onChange }: {
  value: BrowserConnectionMode
  onChange: (mode: BrowserConnectionMode) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [menuStyle, setMenuStyle] = useState<CSSProperties>()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selected = MODES.find((item) => item.mode === value) ?? MODES[0]

  useEffect(() => {
    if (!open) return

    const closeOnOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const closeOnViewportChange = () => setOpen(false)

    window.addEventListener('mousedown', closeOnOutsideClick)
    window.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', closeOnViewportChange)
    return () => {
      window.removeEventListener('mousedown', closeOnOutsideClick)
      window.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', closeOnViewportChange)
    }
  }, [open])

  function toggleMenu() {
    if (open) {
      setOpen(false)
      return
    }

    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      const padding = 12
      const estimatedHeight = MODES.length * 42 + 12
      const width = Math.min(Math.max(280, rect.width), window.innerWidth - padding * 2)
      const left = Math.max(padding, Math.min(rect.left, window.innerWidth - width - padding))
      const spaceBelow = window.innerHeight - rect.bottom - padding
      const openUp = spaceBelow < estimatedHeight && rect.top > spaceBelow
      setMenuStyle(openUp
        ? { bottom: window.innerHeight - rect.top + 8, left, width }
        : { top: rect.bottom + 8, left, width })
    }
    setOpen(true)
  }

  function choose(next: BrowserConnectionMode) {
    setOpen(false)
    triggerRef.current?.focus()
    if (next !== value) onChange(next)
  }

  return (
    <div className="browser-connection-select">
      <button
        ref={triggerRef}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={t('workspace.browserConnectionTitle')}
        className="browser-connection-select-trigger"
        type="button"
        onClick={toggleMenu}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (!open) {
              toggleMenu()
              return
            }
            const index = MODES.findIndex((item) => item.mode === value)
            const next = MODES[(index + (event.key === 'ArrowDown' ? 1 : -1) + MODES.length) % MODES.length]
            choose(next.mode)
          }
        }}
      >
        <span>{t(selected.labelKey)}</span>
        <ChevronDown size={15} />
      </button>
      {createPortal(
        open ? (
          <div className="browser-connection-select-menu" ref={menuRef} role="listbox" style={menuStyle}>
            {MODES.map((item) => (
              <button
                key={item.mode}
                aria-selected={item.mode === value}
                className={`browser-connection-select-option${item.mode === value ? ' selected' : ''}`}
                role="option"
                type="button"
                onClick={() => choose(item.mode)}
              >
                <span>{t(item.labelKey)}</span>
                {item.mode === value && <Check size={15} />}
              </button>
            ))}
          </div>
        ) : null,
        document.body
      )}
    </div>
  )
}
