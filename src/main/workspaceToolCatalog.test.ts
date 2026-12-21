/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  LOAD_TOOLS_NAME,
  SEARCH_TOOLS_NAME,
  buildToolCatalog,
  isOnDemandTool,
  searchOnDemandTools,
  toWireToolDefinition,
  visibleToolDefinitions
} from './workspaceToolCatalog.ts'

const tool = (
  name: string,
  description = `${name} description.`,
  metadata?: { exposure?: 'direct' | 'deferred'; namespace?: string; summary?: string }
) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties: {} } },
  ...(metadata ? { catalog: metadata } : {})
})

test('on-demand classification comes from tool metadata, not names', () => {
  assert.equal(isOnDemandTool(tool('create_docx', 'doc', { exposure: 'deferred' })), true)
  assert.equal(isOnDemandTool(tool('mcp_1234_search', 'search', { exposure: 'deferred', namespace: 'MCP · search' })), true)
  assert.equal(isOnDemandTool(tool('read_files')), false)
  assert.equal(isOnDemandTool(tool('arbitrary_new_tool', 'x')), false)
})

test('visible tools hide deferred tools until load_tools activates them', () => {
  const definitions = [
    tool('read_files'),
    tool('create_docx', 'doc', { exposure: 'deferred' }),
    tool('mcp_1234_search', 'search', { exposure: 'deferred', namespace: 'MCP · searchcode' }),
    tool(LOAD_TOOLS_NAME),
    tool(SEARCH_TOOLS_NAME)
  ]
  assert.deepEqual(
    visibleToolDefinitions(definitions, new Set()).map((entry) => entry.function.name),
    ['read_files', LOAD_TOOLS_NAME, SEARCH_TOOLS_NAME]
  )
  assert.deepEqual(
    visibleToolDefinitions(definitions, new Set(['create_docx'])).map((entry) => entry.function.name),
    ['read_files', 'create_docx', LOAD_TOOLS_NAME, SEARCH_TOOLS_NAME]
  )
})

test('wire conversion strips catalog metadata before the provider sees it', () => {
  const wire = toWireToolDefinition(tool('create_docx', 'doc', { exposure: 'deferred', namespace: '文档与媒体' }))
  assert.equal('catalog' in wire, false)
  assert.equal(wire.function.name, 'create_docx')
})

test('catalog groups deferred tools and points to search_tools', () => {
  assert.equal(buildToolCatalog([tool('read_files')]), '')

  const catalog = buildToolCatalog([
    tool('read_files'),
    tool('create_docx', '在工作区生成真正的 Microsoft Word .docx 文档。\n第二行不应出现在目录里。', { exposure: 'deferred', namespace: '文档与媒体' }),
    tool('mcp_1234_search', '[MCP: searchcode] Search code across public Git repositories.', { exposure: 'deferred', namespace: 'MCP · searchcode' }),
    tool('mcp_1234_other', 'Another MCP tool.', { exposure: 'deferred', namespace: 'MCP · searchcode' })
  ])
  assert.match(catalog, /^\[按需工具目录\]/)
  assert.match(catalog, /load_tools/)
  assert.match(catalog, /search_tools/)
  assert.match(catalog, /\[文档与媒体\]/)
  assert.match(catalog, /\[MCP · searchcode\]\n- mcp_1234_search: .*\n- mcp_1234_other:/)
  assert.match(catalog, /- create_docx: 在工作区生成真正的 Microsoft Word \.docx 文档/)
  assert.doesNotMatch(catalog, /第二行/)
  assert.doesNotMatch(catalog, /- read_files:/)
})

test('catalog budget omits overflow and points at search_tools', () => {
  const definitions = Array.from({ length: 30 }, (_, index) =>
    tool(`mcp_x_tool_${index}`, `Long description for tool ${index} with enough words to consume budget.`, {
      exposure: 'deferred',
      namespace: 'MCP · bigserver'
    })
  )
  const full = buildToolCatalog(definitions, 1_000_000)
  const capped = buildToolCatalog(definitions, 900)
  assert.ok(full.length > capped.length)
  assert.ok(capped.length < 1_300, 'budget plus footer stays bounded')
  assert.match(capped, /还有 \d+ 个工具未列出，请用 search_tools 搜索/)
  assert.match(capped, /mcp_x_tool_0/)
  assert.doesNotMatch(capped, /mcp_x_tool_29/)
})

test('search only looks at deferred tools and reports misses clearly', () => {
  const definitions = [
    tool('read_files', 'Read workspace files'),
    tool('create_docx', 'Create a Word document', { exposure: 'deferred', namespace: '文档与媒体' }),
    tool('mcp_1_doc_search', 'Search public docs', { exposure: 'deferred', namespace: 'MCP · docs' })
  ]
  const found = searchOnDemandTools(definitions, 'DOC')
  assert.match(found, /匹配到的按需工具（2\/2/)
  assert.match(found, /create_docx/)
  assert.match(found, /mcp_1_doc_search/)
  assert.doesNotMatch(found, /read_files/)
  assert.match(searchOnDemandTools(definitions, 'nothing-matches'), /没有找到匹配/)
  assert.match(searchOnDemandTools(definitions, '   '), /请提供搜索关键词/)
  assert.match(searchOnDemandTools(definitions, 'doc', 1), /（1\/2/)
})

test('the workspace integration fixture activates deferred document tools before calling them', async () => {
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
  const source = await readFile(join(repoRoot, 'src', 'main', 'workspaceExperience.integration.ts'), 'utf8')
  const start = source.indexOf("if (scenario === 'document')")
  const end = source.indexOf("} else if (scenario === 'long')", start)
  assert.ok(start >= 0 && end > start, 'the document scenario must exist')
  const scenario = source.slice(start, end)

  const loadIndex = scenario.indexOf("call('load_tools', { tools: ['create_docx'] })")
  const firstDocxIndex = scenario.indexOf("call('create_docx'")
  assert.ok(loadIndex >= 0, 'create_docx is deferred and needs load_tools first')
  assert.ok(firstDocxIndex > loadIndex, 'the fixture must load the schema before calling it')
  assert.match(source, /step === 1 \? call\('load_tools', \{ tools: \['update_application_settings'\] \}\)/, 'settings are deferred too and need load_tools')
  assert.match(source, /step === 0 \? call\('load_tools', \{ tools: \['update_application_settings'\] \}\)/, 'the denied-settings scenario needs load_tools as well')
  assert.match(source, /const expectedStallSteps = \(AUTO_RECOVERY_PER_BLOCKER \+ 1\) \* MAX_STALLED_WORKSPACE_TURNS \+ 1/, 'the stall scenario must derive its bound from the fuses')
  assert.match(source, /assert\.equal\(step, expectedStallSteps,/, 'the stall scenario must assert the exact fused bound')
})

test('the dev-check fixture keeps host checks in the ask-the-model path', async () => {
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
  const source = await readFile(join(repoRoot, 'src', 'main', 'workspaceExperience.integration.ts'), 'utf8')
  assert.match(source, /executionMode: 'host', approvalMode: 'full'/, 'the scenario must use the unconfined host path')
  assert.match(source, /storage\.setSettings\(\{ \.\.\.previousSettings, quietFullAccess: false \}\)/, 'quiet full access would let the client run the check silently')
  assert.match(source, /quietFullAccess: previousSettings\.quietFullAccess/, 'the scenario must restore the user setting')
  assert.match(source, /const expectedDevCheckRounds = MAX_DEV_CHECK_ROUNDS/, 'the round count must come from the product fuse')
  assert.match(source, /assert\.equal\(step, expectedDevCheckRounds \+ 2,/, 'every check round must be exercised before the pause')
})

test('the retry fixture survives automatic recovery before the user retry', async () => {
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
  const source = await readFile(join(repoRoot, 'src', 'main', 'workspaceExperience.integration.ts'), 'utf8')
  assert.match(source, /const retryWriteStep = MAX_REPEATED_OPERATION_FAILURES \+ AUTO_RECOVERY_PER_BLOCKER/, 'the retry must wait for the breaker and its auto-recovery budget')
  assert.match(source, /assert\.match\(JSON\.stringify\(request\.messages\), \/客户端自动续跑\//, 'the fixture must accept auto-recovery prompts')
  assert.match(source, /const expectedRetrySteps = MAX_REPEATED_OPERATION_FAILURES \+ AUTO_RECOVERY_PER_BLOCKER \+ 2/, 'the step count must include the write and final verdict')
})

test('the settings approval fixtures disable quiet full access', async () => {
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
  const source = await readFile(join(repoRoot, 'src', 'main', 'workspaceExperience.integration.ts'), 'utf8')
  assert.match(source, /storage\.setSettings\(\{ \.\.\.storage\.getSettings\(\), quietFullAccess: false \}\)/, 'quiet full access would skip the approval callback')
  assert.match(source, /quietFullAccess: settingsQuietFullAccess/, 'the setting must be restored after the approval scenarios')
})
