/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 */
// Run with node --experimental-strip-types. This measures tool payloads, not bills.
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { readRepositoryFiles, searchRepository } from '../src/main/workspaceRepository.ts'
import { WorkspaceOutputStore } from '../src/main/workspaceOutputStore.ts'
import { buildToolCatalog } from '../src/main/workspaceToolCatalog.ts'
const root = resolve(import.meta.dirname, '..')
const targets = [
  { path: 'src/main/workspaceNative.ts', query: 'const selected = selectWorkspaceEnvironment', before: 1, count: 20 },
  { path: 'src/main/workspaceProcess.ts', query: 'const stop = (error: Error)', before: 3, count: 17 }
]
const baseline = [], optimized = [], ranges = []
for (const target of targets) {
  const text = await readFile(resolve(root, target.path), 'utf8')
  const line = text.split('\n').findIndex(value => value.includes(target.query)) + 1
  if (!line) throw new Error('Benchmark target no longer exists')
  baseline.push({ tool: 'read_file', arguments: { path: target.path }, output: text.slice(0, 36000) })
  const args = { path: target.path, query: target.query, mode: 'content', contextLines: 0 }
  optimized.push({ tool: 'search_text', arguments: args, output: await searchRepository(root, args) })
  ranges.push({ path: target.path, startLine: Math.max(1, line - target.before), lineCount: target.count })
}
const batch = await readRepositoryFiles(root, { files: ranges })
for (const target of targets) if (!batch.includes(target.query)) throw new Error('Required fact was lost')
optimized.push({ tool: 'read_files', arguments: { files: ranges }, output: batch })
const store = new WorkspaceOutputStore()
const directTranscript = []
const scriptFacts = []
const scriptInputs = []
for (const target of targets) {
  const text = await readFile(resolve(root, target.path), 'utf8')
  const line = text.split('\n').findIndex(value => value.includes(target.query)) + 1
  const range = { path: target.path, startLine: Math.max(1, line - target.before), lineCount: target.count }
  const searchArgs = { path: target.path, query: target.query, mode: 'content', contextLines: 0 }
  const readArgs = { files: [range] }
  const [searchOutput, readOutput] = await Promise.all([searchRepository(root, searchArgs), readRepositoryFiles(root, readArgs)])
  directTranscript.push(
    { tool: 'search_text', arguments: searchArgs, output: searchOutput },
    { tool: 'read_files', arguments: readArgs, output: readOutput }
  )
  const matches = String(searchOutput).split('\n').filter((item) => item.includes(target.query)).slice(0, 5)
  if (!String(readOutput).includes(target.query)) throw new Error('Scripted read lost the required fact')
  scriptFacts.push({ path: target.path, matches })
  scriptInputs.push({ path: target.path, query: target.query, files: [range] })
}
const scriptSource = `const targets = ${JSON.stringify(scriptInputs)};
const results = await Promise.all(targets.map(async (target) => {
  const [hits, source] = await Promise.all([
    tools.call('search_text', { path: target.path, query: target.query, mode: 'content', contextLines: 0 }),
    tools.call('read_files', { files: target.files })
  ]);
  const matches = String(hits).split('\\n').filter((line) => line.includes(target.query)).slice(0, 5);
  return String(source).includes(target.query) ? { path: target.path, matches } : { path: target.path, matches: [] };
}));
return { files: results };`
const scriptedPayload = { tool: 'run_javascript', arguments: { code: scriptSource, purpose: 'Batch search and summarize two source targets' }, output: JSON.stringify({ files: scriptFacts }) }
const log = Array.from({ length: 600 }, (_, i) => `[test ${i + 1}] project=workspace duration=${(i * 17) % 101}ms status=passed\n`).join('') + 'SUMMARY: 600 passed; exit=0'
// Representative deferred tools (same names as the real catalog) to measure the
// one-line catalog presentation against sending every full schema inline.
const deferredTools = [
  ['create_docx', '在工作区生成真正的 Microsoft Word .docx 文档并验证表格结构。', '文档与媒体'],
  ['create_pdf', '生成并验证真正的 PDF；已有 Word 转 PDF 时提供 source。', '文档与媒体'],
  ['set_docx_header_image', '把工作区图片作为右对齐页眉 Logo 插入已有 Word 文档。', '文档与媒体'],
  ['compress_image', '把工作区内图片压缩到指定字节数，输出为 JPEG。', '文档与媒体'],
  ['compress_pdf', '在目标大小内搜索分辨率和质量，选择画质最高的 PDF。', '文档与媒体'],
  ['generate_image', '调用图片模型生成图片并保存到工作区。', '文档与媒体'],
  ['run_computer_command', 'Run an explicitly approved HOST command to inspect or automate the computer.', '桌面与浏览器'],
  ['browser_action', 'Operate one visible dedicated single-page browser window for this conversation.', '桌面与浏览器'],
  ['computer_window', 'Inspect and control a visible Windows application window by screenshot and clicks.', '桌面与浏览器'],
  ['browser_window', 'Inspect and control a user browser window through the CDP bridge.', '桌面与浏览器'],
  ['update_application_settings', 'Read or change supported application settings through the app with approval.', '应用设置'],
  ['configure_assistant_skill', 'Create or update an instruction skill and bind it to this assistant.', '应用设置'],
  ...Array.from({ length: 10 }, (_, index) => [`mcp_docs_tool_${index}`, `[MCP: docs] Search documentation corpus ${index} and return matching entries.`, 'MCP · docs'])
].map(([name, description, namespace]) => ({
  type: 'function',
  catalog: { exposure: 'deferred', namespace },
  function: {
    name,
    description,
    parameters: { type: 'object', required: ['input'], properties: { input: { type: 'string', description: 'Input text or query' }, output: { type: 'string', description: 'Relative output path in the workspace' }, options: { type: 'object', additionalProperties: true } } }
  }
}))
const fullSchemas = JSON.stringify(deferredTools.map(({ type, function: fn }) => ({ type, function: fn })))
const catalog = buildToolCatalog(deferredTools)
const report = {
  methodology: 'Serialized tool-call arguments and results, plus deferred tool schema vs catalog presentation. Excludes model reasoning, system prompts and provider billing. Known task: inspect credential selection and timeout/output limits. Initial selective context is not equivalent to reading every source byte.',
  cases: [
    { name: 'targeted-source-inspection', baseline: JSON.stringify(baseline), optimized: JSON.stringify(optimized), requiredFactsPreserved: true, baselineCalls: baseline.length, optimizedCalls: optimized.length },
    { name: 'long-command-output-first-page', baseline: log.slice(0, 24000), optimized: store.capture('log', log).output.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '00000000-0000-4000-8000-000000000000'), note: 'Initial response only. The new output retains the final summary and supports exact retrieval of the omitted middle. Reading all pages costs additional tokens.' },
    { name: 'deferred-tool-schemas-vs-catalog', baseline: fullSchemas, optimized: catalog, note: 'All 22 representative deferred tool schemas inline vs one-line grouped catalog (search_tools/load_tools activate full schemas only when needed).' },
    { name: 'script-tool-calls-vs-direct-results', baseline: JSON.stringify(directTranscript), optimized: JSON.stringify(scriptedPayload), requiredFactsPreserved: true, baselineCalls: directTranscript.length, optimizedCalls: 1, note: 'Direct transcript includes arguments and raw search_text/read_files results for two targets (4 tool results). Script payload includes the run_javascript source argument and its single filtered summary result. Model reasoning and system prompts excluded.' }
  ]
}
const path = process.argv[2] || '/tmp/gllm-context-benchmark.json'
await writeFile(path, JSON.stringify(report, null, 2))
console.log(JSON.stringify({ payload: path, cases: report.cases.map(c => ({ name: c.name, baselineCharacters: c.baseline.length, optimizedCharacters: c.optimized.length, reductionPercent: Math.round(100*(1-c.optimized.length/c.baseline.length)) })) }, null, 2))

if (process.argv[3]) {
  const require = createRequire(resolve(process.argv[3], 'package.json'))
  const { getEncoding } = require('js-tiktoken')
  const tokenizers = ['o200k_base', 'cl100k_base'].map(name => [name, getEncoding(name)])
  const measured = { referenceTokenizer: 'js-tiktoken 1.0.21 (offline rank tables; not provider billing)', methodology: report.methodology, cases: report.cases.map(({ baseline, optimized, ...rest }) => ({ ...rest, characters: { baseline: baseline.length, optimized: optimized.length }, tokenizers: Object.fromEntries(tokenizers.map(([name, encoder]) => {
    const old = encoder.encode(baseline, [], []).length, next = encoder.encode(optimized, [], []).length
    return [name, { baseline: old, optimized: next, reductionPercent: Math.round(1000 * (1 - next / old)) / 10 }]
  })) })) }
  await writeFile(resolve(root, 'docs/benchmarks/workspace-context.json'), JSON.stringify(measured, null, 2) + '\n')
  console.log(JSON.stringify(measured, null, 2))
}
