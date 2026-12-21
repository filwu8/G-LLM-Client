/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * Renders a page in a hidden, sandboxed BrowserWindow so JavaScript-built
 * content (product pages, SPAs) can be read as text. Kept in its own module so
 * the extraction logic and its tests stay Electron-free.
 */
import { BrowserWindow, session } from 'electron'
import { createHash } from 'node:crypto'
import type { PageTextRenderer } from './webPageReader.ts'

const RENDER_TIMEOUT_MS = 9_000
const SETTLE_MS = 600
const MAX_TEXT_CHARACTERS = 20_000

function safeRendererSession() {
  const partition = `gllm-web-reader-${createHash('sha256').update('web-page-reader').digest('hex').slice(0, 12)}`
  const rendererSession = session.fromPartition(partition)
  rendererSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  rendererSession.setPermissionCheckHandler(() => false)
  rendererSession.on('will-download', (event) => event.preventDefault())
  return rendererSession
}

/**
 * Create the renderer injected into webPageReader. One hidden window is reused
 * and always destroyed on timeout, abort, or load failure. It never navigates
 * to a non-http(s) URL and never exposes Node to the loaded page.
 */
export function createWebPageTextRenderer(): PageTextRenderer {
  return async (url, signal) => {
    signal?.throwIfAborted()
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new Error('Invalid page URL')
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported page URL')

    const window = new BrowserWindow({
      width: 1024,
      height: 768,
      show: false,
      webPreferences: {
        session: safeRendererSession(),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        safeDialogs: true,
        navigateOnDragDrop: false,
        images: false,
        offscreen: true
      }
    })
    window.setMenu(null)
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    const guardNavigation = (event: Electron.Event, target: string) => {
      try {
        if (!['http:', 'https:'].includes(new URL(target).protocol)) event.preventDefault()
      } catch {
        event.preventDefault()
      }
    }
    window.webContents.on('will-navigate', guardNavigation)
    window.webContents.on('will-redirect', guardNavigation)

    const cleanup = () => {
      if (!window.isDestroyed()) window.destroy()
    }
    const onAbort = () => {
      signal?.removeEventListener('abort', onAbort)
      cleanup()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    if (signal?.aborted) {
      onAbort()
      signal.throwIfAborted()
    }

    try {
      await Promise.race([
        window.webContents.loadURL(parsed.toString(), { userAgent: 'Mozilla/5.0 G-LLM Desktop Client' }),
        new Promise<never>((_resolve, reject) => {
          setTimeout(() => reject(new Error('Page render timed out')), RENDER_TIMEOUT_MS)
        })
      ])
      signal?.throwIfAborted()
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
      const text = await window.webContents.executeJavaScript(
        `document.body ? document.body.innerText.slice(0, ${MAX_TEXT_CHARACTERS}) : ''`
      )
      signal?.throwIfAborted()
      return typeof text === 'string' ? text : ''
    } finally {
      signal?.removeEventListener('abort', onAbort)
      cleanup()
    }
  }
}
