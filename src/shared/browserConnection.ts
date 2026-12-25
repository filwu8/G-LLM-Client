/**
 * How the assistant attaches to a Chromium browser for `browser_window`.
 * - dedicated: isolated persistent profile managed by the app (default)
 * - auto: Chrome 144+ autoConnect to the user's running Chrome after explicit
 *   consent in chrome://inspect/#remote-debugging
 * - port: attach to an already-running browser exposing a localhost CDP port
 */
export type BrowserConnectionMode = 'dedicated' | 'auto' | 'port'

export interface BrowserConnectionSettings {
  mode: BrowserConnectionMode
  /** Localhost CDP port used by `port` mode; remembered across mode switches. */
  port?: number
}

export const DEFAULT_BROWSER_CONNECTION: BrowserConnectionSettings = { mode: 'dedicated', port: 9222 }
export const BROWSER_AUTH_TOKEN_HEADER = 'x-devtools-auth-token'

export interface DevToolsActivePort {
  port: number
  path: string
}

export function sanitizeBrowserConnection(input: unknown): BrowserConnectionSettings {
  const value = input && typeof input === 'object' ? input as Record<string, unknown> : {}
  const mode: BrowserConnectionMode = value.mode === 'auto' || value.mode === 'port' || value.mode === 'dedicated'
    ? value.mode
    : DEFAULT_BROWSER_CONNECTION.mode
  const port = Number(value.port)
  return {
    mode,
    port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : DEFAULT_BROWSER_CONNECTION.port
  }
}

/** Parse Chrome's DevToolsActivePort file (two lines: port and browser WS path). */
export function parseDevToolsActivePort(content: string): DevToolsActivePort | undefined {
  const lines = content.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const port = Number(lines[0])
  const path = lines[1]
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined
  if (!path || !/^\/devtools\/browser\/[A-Za-z0-9_-]+$/.test(path)) return undefined
  return { port, path }
}
