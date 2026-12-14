/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import { isQuietFullApproval } from './approvalQuiet.ts'
import { workspaceApprovalInstructions } from '../main/workspaceAgentPolicy.ts'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

test('quiet full access is on for full mode unless explicitly disabled', () => {
  assert.equal(isQuietFullApproval('full', true), true)
  assert.equal(isQuietFullApproval('full', undefined), true)
  assert.equal(isQuietFullApproval('full', false), false)
  for (const mode of ['auto', 'ask', undefined, 'unexpected']) {
    assert.equal(isQuietFullApproval(mode, true), false, `${String(mode)} must never be quiet`)
  }
})

test('the option defaults to on and survives a false value', async () => {
  const storage = await readFile(join(repoRoot, 'src/main/storage.ts'), 'utf8')
  assert.match(storage, /quietFullAccess:\s*true/, 'default settings must keep full access quiet')
  assert.match(storage, /saved\.quietFullAccess === undefined/, 'loading must preserve false')
  assert.match(storage, /settings\.quietFullAccess === undefined/, 'saving must preserve false')
})

test('the dispatcher applies quiet full access without weakening the rejection ledger', async () => {
  const source = await readFile(join(repoRoot, 'src/main/workspaceAgent.ts'), 'utf8')
  assert.match(source, /quietApprovalFor\(approvalMode\)/, 'the tool dispatch must consult the quiet rule')
  assert.match(source, /ruleVerdict !== 'ask'/, 'a configured ask rule must still ask')
  assert.match(source, /isRejectedOperation\(deniedApprovals/, 'the rejection ledger must still apply')
  assert.match(source, /ruleDecision\.blocked/, 'a configured deny must still block')
})

test('the runtime instructions tell the model which prompts to expect', () => {
  assert.match(workspaceApprovalInstructions('full'), /quiet mode/)
  assert.match(workspaceApprovalInstructions('full'), /without per-operation approval/)
  assert.match(workspaceApprovalInstructions('full', false), /require per-call approval/)
  assert.match(workspaceApprovalInstructions('auto'), /Approve for me/)
})

test('both locales explain the quiet full-access option', async () => {
  for (const locale of ['zh-CN', 'en-US']) {
    const raw = await readFile(join(repoRoot, 'src/shared/locales', `${locale}.json`), 'utf8')
    const parsed = JSON.parse(raw) as { agentPermission: Record<string, string> }
    assert.ok(parsed.agentPermission.quietFullAccessTitle, `${locale} needs a title`)
    assert.ok(parsed.agentPermission.quietFullAccessDescription, `${locale} needs a description`)
    assert.doesNotMatch(parsed.agentPermission.fullConfirmBoundary, /仍需你逐次确认/, `${locale} still describes the old prompts`)
  }
})
