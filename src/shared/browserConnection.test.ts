import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_BROWSER_CONNECTION, parseDevToolsActivePort, sanitizeBrowserConnection } from './browserConnection.ts'

test('browser connection defaults to the isolated dedicated profile', () => {
  assert.deepEqual(sanitizeBrowserConnection(undefined), { mode: 'dedicated', port: 9222 })
  assert.deepEqual(sanitizeBrowserConnection({}), DEFAULT_BROWSER_CONNECTION)
  assert.deepEqual(sanitizeBrowserConnection({ mode: 'unknown', port: -1 }), DEFAULT_BROWSER_CONNECTION)
})

test('all three sources survive sanitization and invalid ports fall back', () => {
  assert.deepEqual(sanitizeBrowserConnection({ mode: 'auto', port: 9222 }), { mode: 'auto', port: 9222 })
  assert.deepEqual(sanitizeBrowserConnection({ mode: 'port', port: 9333 }), { mode: 'port', port: 9333 })
  assert.deepEqual(sanitizeBrowserConnection({ mode: 'dedicated', port: 65536 }), { mode: 'dedicated', port: 9222 })
  assert.deepEqual(sanitizeBrowserConnection({ mode: 'port', port: 0 }), { mode: 'port', port: 9222 })
  assert.deepEqual(sanitizeBrowserConnection({ mode: 'port', port: '9333' }), { mode: 'port', port: 9333 })
})

test('DevToolsActivePort parsing rejects malformed or unsafe endpoints', () => {
  assert.deepEqual(parseDevToolsActivePort('53111\r\n/devtools/browser/abc-123\r\n'), { port: 53111, path: '/devtools/browser/abc-123' })
  assert.equal(parseDevToolsActivePort('0\n/devtools/browser/abc'), undefined)
  assert.equal(parseDevToolsActivePort('65536\n/devtools/browser/abc'), undefined)
  assert.equal(parseDevToolsActivePort('9222\n'), undefined)
  assert.equal(parseDevToolsActivePort('9222\n/../../etc/passwd'), undefined)
  assert.equal(parseDevToolsActivePort('9222\n/devtools/page/abc'), undefined)
})
