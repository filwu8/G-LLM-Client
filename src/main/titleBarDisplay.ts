/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */

/** The display identity/scale that determines how Windows paints the native title-bar buttons. */
export interface TitleBarDisplayState {
  displayId: number
  scaleFactor: number
}

/**
 * Windows paints the native title-bar buttons in physical pixels using the
 * display's scale factor at the time the overlay was applied. Moving a window
 * to a display with a different scale leaves the buttons at the old physical
 * height, which then covers the web-drawn separator at CSS y=44.
 *
 * Only a real display change or scale change needs the overlay re-applied;
 * ordinary moves within one display must not re-trigger it.
 */
export function shouldRefreshTitleBarOverlay(
  previous: TitleBarDisplayState | null,
  current: TitleBarDisplayState
): boolean {
  if (!previous) return false
  if (previous.displayId !== current.displayId) return true
  return Math.abs(previous.scaleFactor - current.scaleFactor) > 0.001
}
