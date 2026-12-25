/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export interface WindowRect {
  x: number
  y: number
  width: number
  height: number
}

export interface DisplayLike {
  id: number
  workArea: WindowRect
  scaleFactor: number
}

export interface SavedWindowBounds extends WindowRect {
  displayId: number
  maximized: boolean
  scaleFactor: number
  savedAt: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function sanitizeSavedBounds(value: unknown): SavedWindowBounds | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<SavedWindowBounds>
  if (typeof raw.displayId !== 'number' || !Number.isFinite(raw.displayId)) return null
  const width = finiteOr(raw.width, 0)
  const height = finiteOr(raw.height, 0)
  if (width <= 0 || height <= 0) return null
  return {
    x: finiteOr(raw.x, 0),
    y: finiteOr(raw.y, 0),
    width: Math.round(width),
    height: Math.round(height),
    displayId: raw.displayId,
    maximized: raw.maximized === true,
    scaleFactor: finiteOr(raw.scaleFactor, 1),
    savedAt: finiteOr(raw.savedAt, 0)
  }
}

/**
 * Restore the window onto the same display it last occupied (including a secondary
 * monitor with negative or offset coordinates). If that display was disconnected,
 * fall back to the primary display's visible work area instead of going off-screen.
 */
export function resolveWindowBounds(
  saved: SavedWindowBounds | null,
  displays: readonly DisplayLike[],
  primaryDisplayId: number,
  constraints: { minWidth: number; minHeight: number; defaultWidth: number; defaultHeight: number }
): WindowRect & { displayId: number } {
  const target = displays.find((display) => display.id === saved?.displayId)
    ?? displays.find((display) => display.id === primaryDisplayId)
    ?? displays[0]
  if (!target) {
    return { x: 0, y: 0, width: constraints.defaultWidth, height: constraints.defaultHeight, displayId: primaryDisplayId }
  }
  const workArea = target.workArea
  const width = clamp(
    saved ? saved.width : constraints.defaultWidth,
    Math.min(constraints.minWidth, workArea.width),
    workArea.width
  )
  const height = clamp(
    saved ? saved.height : constraints.defaultHeight,
    Math.min(constraints.minHeight, workArea.height),
    workArea.height
  )
  const x = saved
    ? clamp(saved.x, workArea.x, workArea.x + workArea.width - width)
    : workArea.x + Math.round((workArea.width - width) / 2)
  const y = saved
    ? clamp(saved.y, workArea.y, workArea.y + workArea.height - height)
    : workArea.y + Math.round((workArea.height - height) / 2)
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), displayId: target.id }
}

export class WindowBoundsStore {
  private readonly filePath: string

  constructor(filePath: string) {
    this.filePath = filePath
  }

  load(): SavedWindowBounds | null {
    try {
      if (!existsSync(this.filePath)) return null
      return sanitizeSavedBounds(JSON.parse(readFileSync(this.filePath, 'utf8')))
    } catch {
      return null
    }
  }

  save(bounds: WindowRect, display: DisplayLike, maximized: boolean, now = Date.now()): void {
    const payload: SavedWindowBounds = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
      displayId: display.id,
      maximized,
      scaleFactor: display.scaleFactor,
      savedAt: now
    }
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      const temp = `${this.filePath}.${process.pid}.tmp`
      writeFileSync(temp, JSON.stringify(payload, null, 2), 'utf8')
      renameSync(temp, this.filePath)
    } catch {
      // Persisting window geometry is best-effort; never break startup or shutdown.
    }
  }
}
