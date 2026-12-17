/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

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
