/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { diagnoseWorkspaceExecution } from './workspaceDiagnostics.ts'
import { probeNativePython, probeNativeShell } from './workspaceNative.ts'
test('execution checks distinguish Python availability from Shell and do not change business files', async (t) => {
  if (!await probeNativeShell({ sandboxNetwork: false })) { t.skip('the sandbox backend cannot start a child process on this host'); return }
  const root = await mkdtemp(join(tmpdir(), 'gllm-doctor-test-'))
  try {
    await writeFile(join(root, 'business.txt'), 'leave untouched')
    await writeFile(join(root, '.env'), 'TOKEN=diagnostic-must-not-use-this')
    const report = await diagnoseWorkspaceExecution(root, { executionMode: 'sandbox', sandboxNetwork: false })
    const pythonAvailable = await probeNativePython({ executionMode: 'sandbox', sandboxNetwork: false })
    assert.equal(report.checks.find(check => check.id === 'folder')?.status, 'passed', JSON.stringify(report))
    assert.equal(report.checks.find(check => check.id === 'python')?.status, pythonAvailable ? 'passed' : 'failed', JSON.stringify(report))
    assert.equal(report.checks.find(check => check.id === 'shell')?.status, 'passed', JSON.stringify(report))
    assert.equal(report.checks.find(check => check.id === 'writeback')?.status, pythonAvailable ? 'passed' : 'skipped', JSON.stringify(report))
    const isolation = report.checks.find(check => check.id === 'isolation')
    assert.equal(isolation?.status, pythonAvailable ? 'passed' : 'skipped', JSON.stringify(report))
    if (process.platform === 'win32') assert.match(isolation?.detail ?? '', /confines writes/, JSON.stringify(report))
    for (const id of ['dns', 'network']) assert.equal(report.checks.find(check => check.id === id)?.status, 'skipped')
    assert.deepEqual((await readdir(root)).sort(), ['.env', 'business.txt'])
    assert.equal(await readFile(join(root, 'business.txt'), 'utf8'), 'leave untouched')
    assert.doesNotMatch(JSON.stringify(report), /diagnostic-must-not-use-this/)
  } finally { await rm(root, { recursive: true, force: true }) }
})
test('missing folders fail before running probes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gllm-doctor-missing-'))
  await rm(root, { recursive: true, force: true })
  const report = await diagnoseWorkspaceExecution(root, { executionMode: 'sandbox', sandboxNetwork: false })
  assert.equal(report.checks.length, 1)
  assert.equal(report.checks[0].id, 'folder'); assert.equal(report.checks[0].status, 'failed')
})
