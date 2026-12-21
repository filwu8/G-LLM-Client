/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

// One place decides whether a label carries the shared shimmer class. Keeping
// this in a pure function lets the React component and its tests agree on the
// exact class string without rendering a DOM tree in the test suite.
export function shimmeringTextClass(active: boolean, className?: string): string | undefined {
  const classes = [active ? 'text-shimmer' : undefined, className || undefined].filter(Boolean)
  return classes.length > 0 ? classes.join(' ') : undefined
}
