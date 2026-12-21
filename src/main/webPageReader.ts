/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * Text extraction and dynamic-page fallback shared by the web-research fetchers.
 * This module is deliberately Electron-free so it can be unit tested with an
 * injected renderer. The real browser renderer is wired in by the main process.
 */

export type PageTextRenderer = (url: string, signal?: AbortSignal) => Promise<string>

const THIN_EXCERPT_CHARACTERS = 80

let pageTextRenderer: PageTextRenderer | undefined

export function setPageTextRenderer(renderer: PageTextRenderer | undefined): void {
  pageTextRenderer = renderer
}

export function getPageTextRenderer(): PageTextRenderer | undefined {
  return pageTextRenderer
}

function decodeHtmlEntities(value: string): string {
  const entities: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' '
  }

  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    const normalized = String(entity).toLowerCase()
    if (normalized.startsWith('#x')) return String.fromCharCode(Number.parseInt(normalized.slice(2), 16))
    if (normalized.startsWith('#')) return String.fromCharCode(Number.parseInt(normalized.slice(1), 10))
    return entities[normalized] ?? match
  })
}

export function extractReadableText(value: string): string {
  return decodeHtmlEntities(
    value
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

export function isThinPageExcerpt(excerpt: string): boolean {
  return excerpt.replace(/\s+/g, '').length < THIN_EXCERPT_CHARACTERS
}

export interface ResolvedPageExcerpt {
  text: string
  rendered: boolean
}

/**
 * Prefer the text already fetched. Only when it looks like a JavaScript shell
 * (short body) and a renderer is available do we render the page and re-extract
 * its text. Renderer failures degrade to the original text, never to an error.
 */
export async function resolvePageExcerpt(
  html: string,
  url: string,
  maxCharacters: number,
  signal?: AbortSignal
): Promise<ResolvedPageExcerpt> {
  const fetched = extractReadableText(html)
  if (!isThinPageExcerpt(fetched) || !pageTextRenderer) {
    return { text: fetched.slice(0, maxCharacters), rendered: false }
  }

  signal?.throwIfAborted()
  try {
    const rendered = extractReadableText(await pageTextRenderer(url, signal))
    if (rendered.length > fetched.length) {
      return { text: rendered.slice(0, maxCharacters), rendered: true }
    }
  } catch {
    signal?.throwIfAborted()
  }
  return { text: fetched.slice(0, maxCharacters), rendered: false }
}
