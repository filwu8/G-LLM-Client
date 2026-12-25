/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { ApiProvider } from './types'

export const LOCAL_ENGINE_BUILD = 'b13638'
export const LOCAL_ENGINE_CUDA_LABEL = 'CUDA-13'
export const LOCAL_ENGINE_RELEASE_BASE = `https://github.com/ggml-org/llama.cpp/releases/download/${LOCAL_ENGINE_BUILD}`
export const LOCAL_ENGINE_PORT = 18434
export const LOCAL_ENGINE_PROVIDER_ID = 'local-engine'

export type LocalEnginePlatform = 'win32' | 'darwin' | 'linux'
export type LocalEngineStatus = 'missing' | 'installing' | 'ready' | 'error'
export type LocalModelFit = 'comfortable' | 'tight' | 'insufficient'

export interface LocalEngineAsset {
  platform: LocalEnginePlatform
  label: string
  fileName: string
  url: string
  sizeMb: number
  /** Additional CUDA runtime DLL bundle required when the machine has no CUDA runtime installed. */
  runtimeAsset?: { fileName: string; url: string; sizeMb: number }
}

export interface LocalGgufSpec {
  id: string
  name: string
  description: string
  repo: string
  file: string
  sizeGb: number
  vramGb: number
  paramsB: number
  contextK: number
  tier: 'light' | 'balanced' | 'flagship'
  capabilities: readonly ('chat' | 'code' | 'reasoning' | 'multimodal')[]
}

export interface CustomGgufModel extends Omit<LocalGgufSpec, 'vramGb'> {
  vramGb: number | null
  url?: string
  source: 'url' | 'file'
  createdAt: number
}

export interface LocalModelCatalogEntry extends Omit<LocalGgufSpec, 'vramGb'> {
  vramGb: number | null
  url: string
  fit: LocalModelFit
  custom: boolean
  source?: 'url' | 'file'
}

export interface LocalModelInstallState {
  id: string
  installed: boolean
  sizeBytes?: number
}

export interface LocalEngineSnapshot {
  engineStatus: LocalEngineStatus
  engineVersion: string
  engineLabel: string
  cudaVersion: string
  resident: boolean
  running: boolean
  port: number
  activeModelId: string | null
  modelsDirectory: string
  gpuName: string | null
  vramGb: number | null
  installedModels: LocalModelInstallState[]
  customModels: CustomGgufModel[]
  downloading: { id: string; phase: 'engine' | 'model'; percent: number; message: string } | null
  error: string | null
}

export const LOCAL_ENGINE_ASSETS: Record<LocalEnginePlatform, LocalEngineAsset> = {
  win32: {
    platform: 'win32',
    label: 'CUDA-13',
    fileName: `llama-${LOCAL_ENGINE_BUILD}-bin-win-cuda-13.5-x64.zip`,
    url: `${LOCAL_ENGINE_RELEASE_BASE}/llama-${LOCAL_ENGINE_BUILD}-bin-win-cuda-13.5-x64.zip`,
    sizeMb: 230,
    runtimeAsset: {
      fileName: 'cudart-llama-bin-win-cuda-13.5-x64.zip',
      url: `${LOCAL_ENGINE_RELEASE_BASE}/cudart-llama-bin-win-cuda-13.5-x64.zip`,
      sizeMb: 407
    }
  },
  darwin: {
    platform: 'darwin',
    label: 'Metal',
    fileName: `llama-${LOCAL_ENGINE_BUILD}-bin-macos-arm64.zip`,
    url: `${LOCAL_ENGINE_RELEASE_BASE}/llama-${LOCAL_ENGINE_BUILD}-bin-macos-arm64.zip`,
    sizeMb: 64
  },
  linux: {
    platform: 'linux',
    label: 'CUDA-13',
    fileName: `llama-${LOCAL_ENGINE_BUILD}-bin-ubuntu-cuda-13.5-x64.tar.gz`,
    url: `${LOCAL_ENGINE_RELEASE_BASE}/llama-${LOCAL_ENGINE_BUILD}-bin-ubuntu-cuda-13.5-x64.tar.gz`,
    sizeMb: 220,
    runtimeAsset: {
      fileName: `cudart-llama-${LOCAL_ENGINE_BUILD}-bin-ubuntu-cuda-13.5-x64.tar.gz`,
      url: `${LOCAL_ENGINE_RELEASE_BASE}/cudart-llama-${LOCAL_ENGINE_BUILD}-bin-ubuntu-cuda-13.5-x64.tar.gz`,
      sizeMb: 400
    }
  }
}

export const LOCAL_GGUF_CATALOG: readonly LocalGgufSpec[] = [
  {
    id: 'qwen3-8b-q4',
    name: 'Qwen3 8B · Q4_K_M',
    description: '高性价比本地推理，8GB 显存首选',
    repo: 'Qwen/Qwen3-8B-GGUF',
    file: 'Qwen3-8B-Q4_K_M.gguf',
    sizeGb: 5.2,
    vramGb: 6.5,
    paramsB: 8,
    contextK: 32,
    tier: 'balanced',
    capabilities: ['chat', 'code', 'reasoning']
  },
  {
    id: 'qwen3-4b-q4',
    name: 'Qwen3 4B · Q4_K_M',
    description: '轻快省显存，4GB 显卡也能跑',
    repo: 'Qwen/Qwen3-4B-GGUF',
    file: 'Qwen3-4B-Q4_K_M.gguf',
    sizeGb: 2.6,
    vramGb: 3.5,
    paramsB: 4,
    contextK: 32,
    tier: 'light',
    capabilities: ['chat', 'code']
  },
  {
    id: 'gemma3-4b-q4',
    name: 'Gemma 3 4B · Q4_K_M',
    description: '轻量多模态对话，响应迅速',
    repo: 'ggml-org/gemma-3-4b-it-GGUF',
    file: 'gemma-3-4b-it-Q4_K_M.gguf',
    sizeGb: 3.3,
    vramGb: 4.5,
    paramsB: 4,
    contextK: 32,
    tier: 'light',
    capabilities: ['chat', 'multimodal']
  },
  {
    id: 'qwen3-14b-q4',
    name: 'Qwen3 14B · Q4_K_M',
    description: '更强推理与代码能力，12GB 以上推荐',
    repo: 'Qwen/Qwen3-14B-GGUF',
    file: 'Qwen3-14B-Q4_K_M.gguf',
    sizeGb: 9.0,
    vramGb: 11.5,
    paramsB: 14,
    contextK: 32,
    tier: 'balanced',
    capabilities: ['chat', 'code', 'reasoning']
  },
  {
    id: 'qwen3-30b-a3b-q4',
    name: 'Qwen3 30B-A3B · Q4_K_M',
    description: 'MoE 稀疏激活，速度接近小模型',
    repo: 'Qwen/Qwen3-30B-A3B-GGUF',
    file: 'Qwen3-30B-A3B-Q4_K_M.gguf',
    sizeGb: 18.6,
    vramGb: 21,
    paramsB: 30,
    contextK: 32,
    tier: 'flagship',
    capabilities: ['chat', 'code', 'reasoning']
  },
  {
    id: 'qwen3-coder-30b-a3b-q4',
    name: 'Qwen3-Coder 30B-A3B · Q4_K_M',
    description: '本地代码与 Agent 任务旗舰',
    repo: 'unsloth/Qwen3-Coder-30B-A3B-Instruct-GGUF',
    file: 'Qwen3-Coder-30B-A3B-Instruct-Q4_K_M.gguf',
    sizeGb: 18.6,
    vramGb: 21,
    paramsB: 30,
    contextK: 64,
    tier: 'flagship',
    capabilities: ['chat', 'code']
  },
  {
    id: 'qwen3-32b-q4',
    name: 'Qwen3 32B · Q4_K_M',
    description: '旗舰级通用本地推理',
    repo: 'Qwen/Qwen3-32B-GGUF',
    file: 'Qwen3-32B-Q4_K_M.gguf',
    sizeGb: 19.9,
    vramGb: 23,
    paramsB: 32,
    contextK: 32,
    tier: 'flagship',
    capabilities: ['chat', 'code', 'reasoning']
  },
  {
    id: 'qwen3-4b-q8',
    name: 'Qwen3 4B · Q8_0',
    description: '高精度小模型，质量优先',
    repo: 'Qwen/Qwen3-4B-GGUF',
    file: 'Qwen3-4B-Q8_0.gguf',
    sizeGb: 4.5,
    vramGb: 5.5,
    paramsB: 4,
    contextK: 32,
    tier: 'light',
    capabilities: ['chat', 'code']
  }
]

const FIT_RANK: Record<LocalModelFit, number> = { comfortable: 0, tight: 1, insufficient: 2 }
const TIER_RANK = { balanced: 0, light: 1, flagship: 2 } as const

export function ggufDownloadUrl(spec: Pick<LocalGgufSpec, 'repo' | 'file'>): string {
  return `https://huggingface.co/${spec.repo}/resolve/main/${spec.file}`
}

/** Only Hugging Face GGUF resolve URLs are accepted for custom models. */
export function parseCustomGgufUrl(value: string): { repo: string; file: string; url: string } | null {
  let parsed: URL
  try { parsed = new URL(value.trim()) } catch { return null }
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'huggingface.co') return null
  if (parsed.search || parsed.hash) return null
  const match = parsed.pathname.match(
    /^\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)\/resolve\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+\.gguf)$/i
  )
  if (!match) return null
  const file = match[4]
  if (file.startsWith('.') || file.includes('..')) return null
  return { repo: `${match[1]}/${match[2]}`, file, url: parsed.toString() }
}

function shortHash(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36).slice(0, 6)
}

function safeGgufFileName(value: string): string | null {
  const file = value.trim().split(/[\\/]/).pop() ?? ''
  if (!/\.gguf$/i.test(file) || file.startsWith('.') || file.includes('..')) return null
  return file
}

export function buildCustomGgufSpec(input: {
  url?: string
  filePath?: string
  name?: string
  description?: string
  sizeGb?: number
}): CustomGgufModel {
  const parsedUrl = input.url?.trim() ? parseCustomGgufUrl(input.url) : null
  const localFile = input.filePath?.trim() ? safeGgufFileName(input.filePath) : null
  if (parsedUrl) {
    const fileStem = parsedUrl.file.replace(/\.gguf$/i, '')
    const key = `${parsedUrl.repo}/${parsedUrl.file}`
    const file = `${fileStem.slice(0, 60)}-${shortHash(key)}.gguf`
    const sizeGb = Math.max(0, Math.min(2000, Number(input.sizeGb) || 0))
    const name = input.name?.trim().slice(0, 100) || parsedUrl.file.replace(/\.gguf$/i, '')
    return {
      id: `custom-${shortHash(key)}`,
      name,
      description: input.description?.trim().slice(0, 160) || '自定义 GGUF 模型',
      repo: parsedUrl.repo,
      file,
      sizeGb,
      vramGb: sizeGb > 0 ? Math.round(sizeGb * 1.25 * 10) / 10 : null,
      paramsB: 0,
      contextK: 32,
      tier: 'light',
      capabilities: ['chat', 'code'],
      url: parsedUrl.url,
      source: 'url',
      createdAt: Date.now()
    }
  }
  if (localFile) {
    const key = `file/${localFile}`
    const fileStem = localFile.replace(/\.gguf$/i, '')
    const file = `${fileStem.slice(0, 60)}-${shortHash(key)}.gguf`
    const sizeGb = Math.max(0, Math.min(2000, Number(input.sizeGb) || 0))
    return {
      id: `custom-${shortHash(key)}`,
      name: input.name?.trim().slice(0, 100) || fileStem,
      description: input.description?.trim().slice(0, 160) || '本地导入的 GGUF 模型',
      repo: 'local',
      file,
      sizeGb,
      vramGb: sizeGb > 0 ? Math.round(sizeGb * 1.25 * 10) / 10 : null,
      paramsB: 0,
      contextK: 32,
      tier: 'light',
      capabilities: ['chat', 'code'],
      source: 'file',
      createdAt: Date.now()
    }
  }
  throw new Error('请提供有效的 Hugging Face GGUF 链接或 .gguf 文件路径')
}

export function sanitizeCustomGgufModels(value: unknown): CustomGgufModel[] {
  const raw = Array.isArray(value) ? value : []
  const byId = new Map<string, CustomGgufModel>()
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue
    const candidate = item as Partial<CustomGgufModel>
    if (typeof candidate.id !== 'string' || !/^custom-[a-z0-9]+$/.test(candidate.id)) continue
    const file = safeGgufFileName(candidate.file ?? '')
    if (!file) continue
    const source = candidate.source === 'file' ? 'file' : 'url'
    let url: string | undefined
    if (source === 'url') {
      const parsed = typeof candidate.url === 'string' ? parseCustomGgufUrl(candidate.url) : null
      if (!parsed) continue
      url = parsed.url
    }
    const sizeGb = Number.isFinite(candidate.sizeGb) ? Math.max(0, Math.min(2000, Number(candidate.sizeGb))) : 0
    byId.set(candidate.id, {
      id: candidate.id,
      name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim().slice(0, 100) : file.replace(/\.gguf$/i, ''),
      description: typeof candidate.description === 'string' ? candidate.description.trim().slice(0, 160) : '',
      repo: typeof candidate.repo === 'string' && /^[A-Za-z0-9._/-]+$/.test(candidate.repo) ? candidate.repo.slice(0, 200) : 'local',
      file,
      sizeGb,
      vramGb: sizeGb > 0 ? Math.round(sizeGb * 1.25 * 10) / 10 : null,
      paramsB: 0,
      contextK: 32,
      tier: 'light',
      capabilities: ['chat', 'code'],
      ...(url ? { url } : {}),
      source,
      createdAt: Number.isFinite(candidate.createdAt) ? Number(candidate.createdAt) : 0
    })
  }
  return [...byId.values()]
}

export function modelFit(spec: { vramGb: number | null }, vramGb: number | null): LocalModelFit {
  if (vramGb === null || spec.vramGb === null) return 'comfortable'
  if (vramGb >= spec.vramGb * 1.2) return 'comfortable'
  if (vramGb >= spec.vramGb) return 'tight'
  return 'insufficient'
}

/** Catalog ordered by suitability for the detected GPU; unknown VRAM defaults to light models first. */
export function recommendGgufModels(
  vramGb: number | null,
  limit = Number.POSITIVE_INFINITY,
  customModels: readonly CustomGgufModel[] = []
): LocalModelCatalogEntry[] {
  const customs = sanitizeCustomGgufModels(customModels)
  const entries: LocalModelCatalogEntry[] = [
    ...LOCAL_GGUF_CATALOG.map((spec) => ({ ...spec, url: ggufDownloadUrl(spec), fit: modelFit(spec, vramGb), custom: false })),
    ...customs.map((spec) => ({
      ...spec,
      url: spec.url ?? ggufDownloadUrl(spec),
      fit: modelFit(spec, vramGb),
      custom: true,
      source: spec.source
    }))
  ]
  return entries.sort((left, right) =>
    (Number(left.custom) - Number(right.custom)) ||
    (vramGb === null
      ? left.sizeGb - right.sizeGb || left.id.localeCompare(right.id)
      : FIT_RANK[left.fit] - FIT_RANK[right.fit] ||
        TIER_RANK[left.tier] - TIER_RANK[right.tier] ||
        right.paramsB - left.paramsB ||
        left.sizeGb - right.sizeGb ||
        left.id.localeCompare(right.id)) ||
    left.id.localeCompare(right.id)
  ).slice(0, Math.max(0, limit))
}

/** Only allowlisted release assets, catalog GGUF URLs and registered custom models can be downloaded. */
export function isAllowedEngineDownloadUrl(
  url: string,
  platform: LocalEnginePlatform,
  customModels: readonly CustomGgufModel[] = []
): boolean {
  const asset = LOCAL_ENGINE_ASSETS[platform]
  const allowed = new Set([
    asset.url,
    ...(asset.runtimeAsset ? [asset.runtimeAsset.url] : []),
    ...LOCAL_GGUF_CATALOG.map(ggufDownloadUrl),
    ...sanitizeCustomGgufModels(customModels).map((item) => item.url).filter((item): item is string => Boolean(item))
  ])
  return allowed.has(url)
}

export function resolveEngineAsset(platform: LocalEnginePlatform = process.platform as LocalEnginePlatform): LocalEngineAsset {
  return LOCAL_ENGINE_ASSETS[platform] ?? LOCAL_ENGINE_ASSETS.win32
}

function normalizeDirectoryPath(value: string): string {
  const stack: string[] = []
  for (const segment of value.replace(/\\/g, '/').split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') stack.pop()
    else stack.push(segment)
  }
  return stack.join('/').toLowerCase()
}

/** Build deterministic llama-server CLI arguments; paths and port are validated by the caller. */
export function buildLlamaServerArgs(options: {
  modelPath: string
  port: number
  contextSize?: number
  gpuLayers?: number
  modelsDir?: string
}): string[] {
  const insideManagedDir = options.modelsDir
    ? normalizeDirectoryPath(options.modelPath).startsWith(`${normalizeDirectoryPath(options.modelsDir)}/`)
    : options.modelPath.includes('local-models')
  if (!insideManagedDir) {
    throw new Error('Model path must stay inside the configured models directory')
  }
  const port = Math.trunc(options.port)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid local engine port')
  const contextSize = Math.max(1024, Math.min(131072, Math.trunc(options.contextSize ?? 8192)))
  const args = [
    '-m', options.modelPath,
    '--host', '127.0.0.1',
    '--port', String(port),
    '-c', String(contextSize),
    '--no-webui'
  ]
  if (options.gpuLayers !== undefined) {
    const layers = Math.max(0, Math.min(999, Math.trunc(options.gpuLayers)))
    args.push('-ngl', String(layers))
  }
  return args
}

export function localEngineProvider(
  port = LOCAL_ENGINE_PORT,
  modelIds: readonly string[] = []
): ApiProvider {
  return {
    id: LOCAL_ENGINE_PROVIDER_ID,
    name: '本地模型',
    templateId: 'local-engine',
    apiBaseUrl: `http://127.0.0.1:${port}/v1`,
    apiKey: '',
    requiresApiKey: false,
    defaultModel: modelIds[0] ?? 'local-model',
    models: modelIds.map((id) => ({ id, name: id })),
    chatCompletionsPath: '/chat/completions',
    modelsPath: '/models'
  }
}
