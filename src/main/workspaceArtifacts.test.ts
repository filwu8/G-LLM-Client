/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  applyWorkspaceFileMutation,
  explicitlyRequestsMultipleOutputs,
  mutationAdvancesCodeVersion,
  resolveDocumentEnrichmentOutput
} from './workspaceArtifacts.ts'
import type { WorkspaceFileMutation } from './workspaceArtifacts.ts'

test('requires an explicit request before retaining multiple output variants', () => {
  assert.equal(explicitlyRequestsMultipleOutputs('帮我生成一个带 Logo 的 Word 文档'), false)
  assert.equal(explicitlyRequestsMultipleOutputs('原版和带 Logo 版各一份'), true)
  assert.equal(explicitlyRequestsMultipleOutputs('Keep the original and save a copy with the logo'), true)
})

test('tracks final artifacts while removing superseded intermediate files', () => {
  const artifacts = new Set<string>()
  applyWorkspaceFileMutation(artifacts, { changedFile: 'draft.docx' })
  applyWorkspaceFileMutation(artifacts, {
    changedFile: 'final.docx',
    supersededFiles: ['draft.docx']
  })

  assert.deepEqual([...artifacts], ['final.docx'])
})

test('codeVersion advances for a single changedFile, not only the array fields', () => {
  // 旧实现只查 changedFiles/supersededFiles 数组，漏掉单数 changedFile，
  // 使 write_file/replace_text 这两个核心编辑工具永不推进 codeVersion。
  const legacyOnlyArrays = (mutation: WorkspaceFileMutation) =>
    Boolean(mutation.changedFiles?.length || mutation.supersededFiles?.length)
  assert.equal(legacyOnlyArrays({ changedFile: 'src/a.ts' }), false, '旧逻辑漏掉单数 changedFile')

  assert.equal(mutationAdvancesCodeVersion({ changedFile: 'src/a.ts' }), true)
  assert.equal(mutationAdvancesCodeVersion({ changedFiles: ['src/a.ts'] }), true)
  assert.equal(mutationAdvancesCodeVersion({ supersededFiles: ['src/a.ts'] }), true)
  assert.equal(mutationAdvancesCodeVersion({}), false)
})

test('forces document enrichment to update one file unless the user requests variants', () => {
  assert.deepEqual(
    resolveDocumentEnrichmentOutput('通知.docx', '通知_含Logo.docx', true, '生成一个带 Logo 的 Word'),
    { output: '通知.docx', keepOriginal: false }
  )
  assert.deepEqual(
    resolveDocumentEnrichmentOutput('通知.docx', '通知_含Logo.docx', true, '原版和带 Logo 版各一份'),
    { output: '通知_含Logo.docx', keepOriginal: true }
  )
})
