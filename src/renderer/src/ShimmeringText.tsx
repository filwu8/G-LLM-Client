/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { ReactNode } from 'react'

import { shimmeringTextClass } from './shimmerTextClass.ts'

interface ShimmeringTextProps {
  children: ReactNode
  /** Element to render so headings stay semantic (e.g. "strong" for a card title). */
  as?: 'span' | 'strong'
  /** Layout-only classes from the caller; the shimmer class is added by the component. */
  className?: string
  /** When false the label renders as plain text with no moving highlight. */
  active?: boolean
  title?: string
}

/**
 * The single "still working" treatment for every label in the app. A soft light
 * band slides inside the glyphs (see .text-shimmer in styles.css) so the text
 * itself reads as active instead of a spinner beside dead text. Every working
 * state shares this component — one edit here updates them all.
 */
export function ShimmeringText({
  children,
  as: Tag = 'span',
  className,
  active = true,
  title
}: ShimmeringTextProps) {
  return (
    <Tag className={shimmeringTextClass(active, className)} title={title}>
      {children}
    </Tag>
  )
}
