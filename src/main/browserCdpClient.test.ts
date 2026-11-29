/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { CdpClient, type CdpSocket } from './browserCdpClient.ts'

function harness() {
  const sent: string[] = []
  const socket: CdpSocket = { send: data => sent.push(data), close: () => {} }
  return { client: new CdpClient(socket), sent }
}

test('requests carry increasing ids and resolve by matching response id, not order', async () => {
  const { client, sent } = harness()
  const first = client.send<{ frameId: string }>('Page.navigate', { url: 'https://example.com' })
  const second = client.send<{ value: number }>('Runtime.evaluate', { expression: '1+1' })
  assert.equal(sent.length, 2)
  const idA = (JSON.parse(sent[0]) as { id: number }).id
  const idB = (JSON.parse(sent[1]) as { id: number }).id
  assert.equal(idA + 1, idB)
  assert.equal((JSON.parse(sent[0]) as { method: string }).method, 'Page.navigate')
  // Deliberately answer the second request first.
  client.handleMessage(JSON.stringify({ id: idB, result: { value: 2 } }))
  client.handleMessage(JSON.stringify({ id: idA, result: { frameId: 'f1' } }))
  assert.deepEqual(await first, { frameId: 'f1' })
  assert.deepEqual(await second, { value: 2 })
})

test('CDP errors reject the matching request with the server message', async () => {
  const { client, sent } = harness()
  const request = client.send('Runtime.evaluate', {})
  const id = (JSON.parse(sent[0]) as { id: number }).id
  client.handleMessage(JSON.stringify({ id, error: { code: -32000, message: 'boom' } }))
  await assert.rejects(request, /boom/)
})

test('events route to registered handlers and garbage is ignored', () => {
  const { client } = harness()
  const seen: unknown[] = []
  client.on('Page.loadEventFired', params => seen.push(params))
  client.handleMessage(JSON.stringify({ method: 'Page.loadEventFired', params: { timestamp: 1 } }))
  assert.deepEqual(seen, [{ timestamp: 1 }])
  client.handleMessage('not json')
  client.handleMessage(JSON.stringify({ id: 999, result: {} }))
  assert.equal(seen.length, 1)
})

test('rejectAll fails every outstanding request when the transport drops', async () => {
  const { client } = harness()
  const first = client.send('Page.navigate', {})
  const second = client.send('Page.navigate', {})
  client.rejectAll(new Error('connection closed'))
  await assert.rejects(first, /connection closed/)
  await assert.rejects(second, /connection closed/)
})
