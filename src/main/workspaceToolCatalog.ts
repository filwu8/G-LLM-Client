/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

/**
 * On-demand tool presentation without a script sandbox.
 *
 * Most tools are small and always worth exposing. Specialized document/image
 * tools, desktop capabilities, application settings and every external
 * (MCP/HTTP extension) tool are not: their schemas and descriptions add noise to
 * every request even in tasks that never touch them. Those tools carry
 * `catalog.exposure = 'deferred'`, are listed in a compact catalog and only
 * become callable after `load_tools` activates them. The catalog gives the model
 * names and one-line summaries; full declarations arrive as normal wire tools
 * once loaded, so no JavaScript layer is needed.
 */

export type ToolExposure = 'direct' | 'deferred'

export interface ToolCatalogMetadata {
  exposure?: ToolExposure
  /** Group header shown in the catalog. */
  namespace?: string
  /** Optional override for the one-line catalog summary. */
  summary?: string
}

export interface CatalogToolDefinition {
  type: string
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
  catalog?: ToolCatalogMetadata
}

export const LOAD_TOOLS_NAME = 'load_tools'
export const SEARCH_TOOLS_NAME = 'search_tools'

/** Approximate character budget for the catalog (~1500 tokens for mixed text). */
export const CATALOG_CHAR_BUDGET = 4000
export const MAX_CATALOG_QUERY_RESULTS = 25

export function isOnDemandTool(tool: CatalogToolDefinition): boolean {
  return tool.catalog?.exposure === 'deferred'
}

/** Wire tools for this turn: direct tools plus the ones the model activated. */
export function visibleToolDefinitions<T extends CatalogToolDefinition>(
  definitions: readonly T[],
  loaded: ReadonlySet<string>
): T[] {
  return definitions.filter((tool) => {
    const name = tool.function.name
    if (name === LOAD_TOOLS_NAME || name === SEARCH_TOOLS_NAME) return true
    return !isOnDemandTool(tool) || loaded.has(name)
  })
}

/** Strip catalog metadata before a tool definition is sent to the provider. */
export function toWireToolDefinition<T extends CatalogToolDefinition>(tool: T): Omit<T, 'catalog'> {
  const { catalog: _catalog, ...wire } = tool
  return wire
}

function summary(description: string, limit = 110): string {
  const firstSentence = description.split(/\n|[.!?。！？]\s/)[0] ?? description
  const compact = firstSentence.replace(/\s+/g, ' ').trim()
  return compact.length > limit ? `${compact.slice(0, limit - 1)}…` : compact
}

function catalogSummary(tool: CatalogToolDefinition): string {
  return tool.catalog?.summary?.trim() || summary(tool.function.description ?? '')
}

/**
 * System prompt catalog for deferred tools, grouped by namespace and capped by
 * a character budget. When tools are omitted, the footer points at search_tools
 * so large MCP servers do not flood every request.
 */
export function buildToolCatalog(
  definitions: readonly CatalogToolDefinition[],
  budgetChars = CATALOG_CHAR_BUDGET
): string {
  const deferred = definitions.filter(isOnDemandTool)
  if (deferred.length === 0) return ''
  const lines = [
    '[按需工具目录]',
    `以下工具未直接展开 schema。需要时先调用 ${LOAD_TOOLS_NAME}（例如 ${LOAD_TOOLS_NAME}({"tools":["<name>"]})）激活；目录里找不到时用 ${SEARCH_TOOLS_NAME}({"query":"关键词"}) 搜索。激活后同一任务内保持可用，只加载确实需要的工具。`
  ]
  let output = lines.join('\n')
  let listed = 0
  let omitted = 0
  let group: string | undefined
  for (let index = 0; index < deferred.length; index += 1) {
    const tool = deferred[index]
    const namespace = tool.catalog?.namespace?.trim() || '内置可选'
    const block = [
      namespace !== group ? `[${namespace}]` : '',
      `- ${tool.function.name}: ${catalogSummary(tool)}`
    ].filter(Boolean).join('\n')
    if (listed > 0 && output.length + 1 + block.length > budgetChars) {
      omitted = deferred.length - index
      break
    }
    output += `\n${block}`
    group = namespace
    listed += 1
  }
  if (omitted > 0) {
    output += `\n…还有 ${omitted} 个工具未列出，请用 ${SEARCH_TOOLS_NAME} 搜索名称或关键词。`
  }
  return output
}

/** Search deferred tools by name, namespace or description. */
export function searchOnDemandTools(
  definitions: readonly CatalogToolDefinition[],
  query: string,
  limit = MAX_CATALOG_QUERY_RESULTS
): string {
  const needle = query.trim().toLowerCase()
  const deferred = definitions.filter(isOnDemandTool)
  if (!needle) return `请提供搜索关键词（名称、用途或 namespace）。可按需工具共 ${deferred.length} 个。`
  const matches = deferred.filter((tool) => {
    const haystack = `${tool.function.name} ${tool.catalog?.namespace ?? ''} ${tool.function.description ?? ''}`.toLowerCase()
    return haystack.includes(needle)
  })
  if (matches.length === 0) {
    return `没有找到匹配“${query.trim()}”的按需工具。可以换一个关键词，或先调用 ${LOAD_TOOLS_NAME} 加载目录里已有的工具。`
  }
  const shown = matches.slice(0, Math.max(1, limit))
  return [
    `匹配到的按需工具（${shown.length}/${matches.length}，用 ${LOAD_TOOLS_NAME} 激活后才能调用）：`,
    ...shown.map((tool) => `- ${tool.function.name}${tool.catalog?.namespace ? ` [${tool.catalog.namespace}]` : ''}: ${catalogSummary(tool)}`)
  ].join('\n')
}
