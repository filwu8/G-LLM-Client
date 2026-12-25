/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { get as httpsGet, request as httpsRequest } from 'node:https'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'

import {
  LOCAL_ENGINE_BUILD,
  LOCAL_ENGINE_CUDA_LABEL,
  LOCAL_ENGINE_PORT,
  buildCustomGgufSpec,
  buildLlamaServerArgs,
  isAllowedEngineDownloadUrl,
  localEngineProvider,
  parseCustomGgufUrl,
  recommendGgufModels,
  resolveEngineAsset,
  sanitizeCustomGgufModels,
  type CustomGgufModel,
  type LocalEnginePlatform,
  type LocalEngineSnapshot,
  type LocalEngineStatus,
  type LocalModelInstallState
} from '../shared/localEngine.ts'
import type { ApiProvider } from '../shared/types.ts'

const execFileAsync = promisify(execFile)

export interface GpuInfo {
  name: string
  vendor: 'nvidia' | 'amd' | 'apple' | 'intel' | 'unknown'
  vramGb: number | null
  freeVramGb: number | null
  driverVersion: string | null
  cudaVersion: string | null
  source: string
}

export type ExecLike = (
  file: string,
  args: readonly string[],
  options?: { timeout?: number; windowsHide?: boolean }
) => Promise<{ stdout: string; stderr?: string }>

export type DownloadLike = (
  url: string,
  dest: string,
  onProgress: (percent: number, message: string) => void,
  signal?: AbortSignal,
  customModels?: readonly CustomGgufModel[]
) => Promise<number>

export interface SpawnLike {
  pid?: number
  stdout: unknown
  stderr: unknown
  on(event: 'exit', listener: (code: number | null, signal: string | null) => void): unknown
  kill(signal?: NodeJS.Signals): boolean
}

export interface LocalEngineDeps {
  dataPath: string
  platform: NodeJS.Platform
  exec: ExecLike
  download: DownloadLike
  spawn: (file: string, args: readonly string[], options: Record<string, unknown>) => SpawnLike
  probeHealth: (port: number) => Promise<boolean>
  sleep: (ms: number) => Promise<void>
}

const REDIRECT_HOST_SUFFIXES = [
  'githubusercontent.com',
  'github.com',
  'huggingface.co',
  'hf.co',
  'xethub.hf.co'
]

export function isAllowedRedirectHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return REDIRECT_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
}

/** Parse either `nvidia-smi --query-gpu=... --format=csv` or the detailed `nvidia-smi` table. */
export function parseNvidiaSmiOutput(output: string): GpuInfo | null {
  const csvLine = output.trim().split(/\r?\n/).find((line) => line.includes(',') && /\d/.test(line))
  if (csvLine) {
    const parts = csvLine.split(',').map((item) => item.trim())
    if (parts.length >= 4) {
      const totalMib = Number(parts.at(-3))
      const freeMib = Number(parts.at(-2))
      const driver = parts.at(-1) || null
      const name = parts.slice(0, -3).join(', ')
      if (name && Number.isFinite(totalMib) && totalMib > 0) {
        return {
          name,
          vendor: 'nvidia',
          vramGb: Math.round((totalMib / 1024) * 10) / 10,
          freeVramGb: Number.isFinite(freeMib) ? Math.round((freeMib / 1024) * 10) / 10 : null,
          driverVersion: driver,
          cudaVersion: null,
          source: 'nvidia-smi'
        }
      }
    }
  }
  const name = output.match(/Name:\s*([^\r\n]+)/i)?.[1]?.trim()
  if (!name) return null
  const memory = output.match(/Memory:\s*(\d+)\s*MiB\s*\/\s*(\d+)\s*MiB/i)
  const free = output.match(/Free:\s*(\d+)\s*MiB/i)
  const driver = output.match(/Driver Version:\s*([^\s]+)/i)?.[1] ?? null
  const cuda = output.match(/CUDA Version:\s*([^\s]+)/i)?.[1] ?? null
  const totalMib = memory ? Number(memory[2]) : 0
  const freeMib = free ? Number(free[1]) : null
  return {
    name,
    vendor: 'nvidia',
    vramGb: totalMib > 0 ? Math.round((totalMib / 1024) * 10) / 10 : null,
    freeVramGb: freeMib !== null ? Math.round((freeMib / 1024) * 10) / 10 : null,
    driverVersion: driver,
    cudaVersion: cuda,
    source: 'nvidia-smi'
  }
}

export async function detectEngineGpu(
  platform: NodeJS.Platform = process.platform,
  exec: ExecLike = execFileAsync
): Promise<GpuInfo | null> {
  const tryRun = async (file: string, args: string[]): Promise<string | null> => {
    try {
      const result = await exec(file, args, { timeout: 5000, windowsHide: true })
      return result.stdout
    } catch {
      return null
    }
  }

  if (platform === 'win32' || platform === 'linux') {
    const smi = await tryRun('nvidia-smi', ['--query-gpu=name,memory.total,memory.free,driver_version', '--format=csv,noheader,nounits'])
    if (smi) {
      const parsed = parseNvidiaSmiOutput(smi)
      if (parsed) return parsed
    }
    const detailed = await tryRun('nvidia-smi', [])
    if (detailed) {
      const parsed = parseNvidiaSmiOutput(detailed)
      if (parsed) return parsed
    }
  }

  if (platform === 'win32') {
    const output = await tryRun('powershell.exe', [
      '-NoProfile', '-Command',
      "Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM,DriverVersion | ConvertTo-Json -Compress"
    ])
    if (output) {
      try {
        const parsed = JSON.parse(output) as Array<{ Name?: string; AdapterRAM?: number; DriverVersion?: string }> | { Name?: string; AdapterRAM?: number; DriverVersion?: string }
        const items = Array.isArray(parsed) ? parsed : [parsed]
        const gpu = items.find((item) => /(nvidia|rtx|gtx|radeon|arc)/i.test(item.Name ?? '')) ?? items[0]
        if (gpu?.Name) {
          const bytes = Number(gpu.AdapterRAM ?? 0)
          // WMI AdapterRAM saturates at 4GiB on modern drivers; never report a fake 4GB VRAM.
          const vramGb = bytes >= 4 * 1024 ** 3 && bytes <= 4 * 1024 ** 3 + 1024 ** 2 ? null
            : bytes > 0 ? Math.round((bytes / 1024 ** 3) * 10) / 10 : null
          return {
            name: gpu.Name,
            vendor: /nvidia/i.test(gpu.Name) ? 'nvidia' : /radeon/i.test(gpu.Name) ? 'amd' : /arc/i.test(gpu.Name) ? 'intel' : 'unknown',
            vramGb,
            freeVramGb: null,
            driverVersion: gpu.DriverVersion ?? null,
            cudaVersion: null,
            source: 'powershell'
          }
        }
      } catch { /* ignore malformed WMI output */ }
    }
  }

  if (platform === 'darwin') {
    const output = await tryRun('system_profiler', ['SPDisplaysDataType', '-json'])
    if (output) {
      try {
        const parsed = JSON.parse(output) as { SPDisplaysDataType?: Array<{ _name?: string; sppci_model?: string; spdisplays_vram?: string }> }
        const item = parsed.SPDisplaysDataType?.[0]
        const name = item?.sppci_model ?? item?._name
        if (name) {
          const vram = item?.spdisplays_vram?.match(/(\d+(?:\.\d+)?)\s*GB/i)
          return {
            name,
            vendor: /apple/i.test(name) ? 'apple' : 'unknown',
            vramGb: vram ? Number(vram[1]) : null,
            freeVramGb: null,
            driverVersion: null,
            cudaVersion: null,
            source: 'system_profiler'
          }
        }
      } catch { /* ignore malformed system_profiler output */ }
    }
  }

  return null
}

/** Follow up to 5 redirects, enforcing the download allowlist and official CDN hosts. */
export function defaultDownloadFile(
  platform: NodeJS.Platform,
  onProgress: (percent: number, message: string) => void,
  initialUrl: string,
  dest: string,
  signal?: AbortSignal,
  customModels: readonly CustomGgufModel[] = []
): Promise<number> {
  const platformKey = (platform === 'darwin' || platform === 'linux' ? platform : 'win32') as LocalEnginePlatform
  if (!isAllowedEngineDownloadUrl(initialUrl, platformKey, customModels)) {
    return Promise.reject(new Error('Download URL is not in the local engine allowlist'))
  }

  return new Promise<number>((resolvePromise, rejectPromise) => {
    let settled = false
    let bytes = 0
    let total = 0
    let redirects = 0
    let request: ReturnType<typeof httpsGet> | null = null
    const part = `${dest}.part`

    const fail = (error: Error) => {
      if (settled) return
      settled = true
      request?.destroy()
      try { rmSync(part, { force: true }) } catch { /* ignore */ }
      rejectPromise(error)
    }
    const succeed = (size: number) => {
      if (settled) return
      settled = true
      try { renameSync(part, dest) } catch (error) { rejectPromise(error as Error); return }
      resolvePromise(size)
    }
    const onAbort = () => fail(new Error('下载已取消'))
    signal?.addEventListener('abort', onAbort, { once: true })
    if (signal?.aborted) { onAbort(); return }

    const start = (url: string) => {
      try {
        request = httpsGet(url, (response: IncomingMessage) => {
          const status = response.statusCode ?? 0
          if (status >= 300 && status < 400 && response.headers.location) {
            response.resume()
            redirects += 1
            if (redirects > 5) { fail(new Error('Too many redirects')); return }
            const next = new URL(response.headers.location, url)
            if (next.protocol !== 'https:' || !isAllowedRedirectHost(next.hostname)) {
              fail(new Error('Redirect target is not an allowed CDN'))
              return
            }
            start(next.toString())
            return
          }
          if (status !== 200) {
            response.resume()
            fail(new Error(`下载失败：HTTP ${status}`))
            return
          }
          total = Number(response.headers['content-length'] ?? 0)
          mkdirSync(resolve(dest, '..'), { recursive: true })
          const writer = createWriteStream(part)
          response.on('data', (chunk: Buffer) => {
            bytes += chunk.length
            const percent = total > 0 ? Math.min(99, Math.round((bytes / total) * 99)) : 0
            onProgress(percent, `${(bytes / 1024 / 1024).toFixed(1)} MB`)
          })
          response.on('error', (error) => { writer.destroy(); fail(error) })
          writer.on('error', (error) => fail(error))
          void pipeline(response, writer).then(() => succeed(bytes)).catch((error) => fail(error as Error))
        })
        request.on('error', (error) => fail(error))
      } catch (error) { fail(error as Error) }
    }
    start(initialUrl)
  })
}

/** Reject zip-slip / absolute archive entries before handing the archive to the extractor. */
export function assertSafeArchiveEntries(entries: readonly string[]): void {
  for (const raw of entries) {
    const entry = raw.replace(/\\/g, '/')
    if (entry.startsWith('/') || /^[A-Za-z]:/.test(entry) || entry.split('/').includes('..')) {
      throw new Error(`Unsafe archive entry: ${raw}`)
    }
  }
}

export interface ManagedEngineOptions {
  dataPath: string
  platform?: NodeJS.Platform
  exec?: ExecLike
  download?: DownloadLike
  spawn?: LocalEngineDeps['spawn']
  probeHealth?: (port: number) => Promise<boolean>
  sleep?: (ms: number) => Promise<void>
  onProgress?: (snapshot: LocalEngineSnapshot) => void
  onStateChange?: () => void
  initialState?: {
    resident?: boolean
    activeModelId?: string | null
    modelsDirectory?: string
    customModels?: CustomGgufModel[]
  }
}

export class LocalEngineManager {
  private readonly deps: LocalEngineDeps
  private readonly onProgress?: (snapshot: LocalEngineSnapshot) => void
  private readonly onStateChange?: () => void
  private readonly engineDir: string
  private modelsDir: string
  private readonly activeDownloads = new Map<string, AbortController>()
  private child: SpawnLike | null = null
  private engineStatus: LocalEngineStatus = 'missing'
  private resident = false
  private activeModelId: string | null = null
  private installedModels: LocalModelInstallState[] = []
  private customModels: CustomGgufModel[] = []
  private downloading: LocalEngineSnapshot['downloading'] = null
  private error: string | null = null
  private gpu: GpuInfo | null = null

  constructor(options: ManagedEngineOptions) {
    const platform = options.platform ?? process.platform
    this.deps = {
      dataPath: options.dataPath,
      platform,
      exec: options.exec ?? execFileAsync,
      download: options.download ?? ((url, dest, onProgress, signal, customs) =>
        defaultDownloadFile(platform, onProgress, url, dest, signal, customs)),
      spawn: options.spawn ?? ((file, args, spawnOptions) => spawn(file, args, spawnOptions as Parameters<typeof spawn>[2]) as ChildProcess as unknown as SpawnLike),
      probeHealth: options.probeHealth ?? (async (port) => {
        try {
          const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1200) })
          return response.ok
        } catch { return false }
      }),
      sleep: options.sleep ?? ((ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms)))
    }
    this.onProgress = options.onProgress
    this.onStateChange = options.onStateChange
    this.engineDir = join(options.dataPath, 'local-engine')
    this.modelsDir = options.initialState?.modelsDirectory
      ? resolve(options.initialState.modelsDirectory)
      : join(options.dataPath, 'local-models')
    this.customModels = sanitizeCustomGgufModels(options.initialState?.customModels ?? [])
    this.installedModels = this.scanInstalledModels()
    this.engineStatus = existsSync(this.engineBinary()) ? 'ready' : 'missing'
    this.resident = options.initialState?.resident === true
    this.activeModelId = options.initialState?.activeModelId ?? null
  }

  engineBinary(): string {
    const name = this.deps.platform === 'win32' ? 'llama-server.exe' : 'llama-server'
    return join(this.engineDir, name)
  }

  private allSpecs() {
    return recommendGgufModels(null, Number.POSITIVE_INFINITY, this.customModels)
  }

  modelPath(id: string): string {
    const spec = this.allSpecs().find((item) => item.id === id)
    if (!spec) throw new Error('Unknown local model')
    return join(this.modelsDir, spec.file)
  }

  getModelsDirectory(): string {
    return this.modelsDir
  }

  /** Switch the GGUF download directory; existing files in the old directory are never deleted. */
  async setModelsDirectory(directory: string): Promise<string> {
    const trimmed = directory.trim()
    if (!isAbsolute(trimmed)) throw new Error('模型目录必须是绝对路径')
    const next = resolve(trimmed)
    if (existsSync(next) && !statSync(next).isDirectory()) throw new Error('模型目录不能指向文件')
    mkdirSync(next, { recursive: true })
    const probe = join(next, `.gllm-write-${process.pid}`)
    try {
      writeFileSync(probe, '')
      rmSync(probe, { force: true })
    } catch {
      throw new Error('模型目录不可写')
    }
    if (next !== this.modelsDir) {
      this.modelsDir = next
      this.installedModels = this.scanInstalledModels()
      if (this.activeModelId && !this.installedModels.some((item) => item.id === this.activeModelId && item.installed)) {
        this.activeModelId = null
        await this.stopEngine()
      } else if (this.child) {
        await this.restartEngine()
      }
      this.persistState()
    }
    return this.modelsDir
  }

  async setActiveModel(id: string | null): Promise<void> {
    this.activeModelId = id && this.installedModels.some((item) => item.id === id && item.installed) ? id : null
    if (this.child) await this.restartEngine()
    this.persistState()
  }

  async setResident(enabled: boolean): Promise<void> {
    this.resident = enabled
    if (enabled) {
      await this.startEngine()
    } else {
      await this.stopEngine()
    }
    this.persistState()
  }

  snapshot(): LocalEngineSnapshot {
    const asset = resolveEngineAsset(this.deps.platform as LocalEnginePlatform)
    return {
      engineStatus: this.engineStatus,
      engineVersion: LOCAL_ENGINE_BUILD,
      engineLabel: asset.label,
      cudaVersion: this.gpu?.cudaVersion ?? LOCAL_ENGINE_CUDA_LABEL,
      resident: this.resident,
      running: this.child !== null,
      port: LOCAL_ENGINE_PORT,
      activeModelId: this.activeModelId,
      modelsDirectory: this.modelsDir,
      gpuName: this.gpu?.name ?? null,
      vramGb: this.gpu?.vramGb ?? null,
      installedModels: [...this.installedModels],
      customModels: this.customModels.map((item) => ({ ...item })),
      downloading: this.downloading,
      error: this.error
    }
  }

  async refresh(): Promise<LocalEngineSnapshot> {
    this.gpu = await detectEngineGpu(this.deps.platform, this.deps.exec)
    this.installedModels = this.scanInstalledModels()
    this.engineStatus = existsSync(this.engineBinary()) ? 'ready' : 'missing'
    if (this.activeModelId && !this.installedModels.some((item) => item.id === this.activeModelId && item.installed)) {
      this.activeModelId = null
      if (this.child) await this.stopEngine()
    }
    this.persistState()
    return this.snapshot()
  }

  provider(): ApiProvider | null {
    const installed = this.installedModels.filter((item) => item.installed).map((item) => item.id)
    if (installed.length === 0) return null
    return localEngineProvider(LOCAL_ENGINE_PORT, installed)
  }

  async installEngine(): Promise<void> {
    if (existsSync(this.engineBinary())) {
      this.engineStatus = 'ready'
      this.persistState()
      return
    }
    const asset = resolveEngineAsset(this.deps.platform as LocalEnginePlatform)
    const controller = new AbortController()
    this.activeDownloads.set('engine', controller)
    this.engineStatus = 'installing'
    this.error = null
    try {
      mkdirSync(this.engineDir, { recursive: true })
      const archive = join(this.engineDir, basename(asset.url))
      await this.fetchAsset(asset.url, archive, 'engine', controller.signal)
      await this.extractArchive(archive, this.engineDir)
      if (asset.runtimeAsset && !this.hasCudaRuntime()) {
        const runtimeArchive = join(this.engineDir, basename(asset.runtimeAsset.url))
        await this.fetchAsset(asset.runtimeAsset.url, runtimeArchive, 'engine', controller.signal)
        await this.extractArchive(runtimeArchive, this.engineDir)
      }
      if (!existsSync(this.engineBinary())) {
        throw new Error('引擎解压后未找到 llama-server 可执行文件')
      }
      this.engineStatus = 'ready'
      this.persistState()
    } catch (error) {
      this.engineStatus = 'missing'
      this.error = error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      this.activeDownloads.delete('engine')
      this.downloading = null
      this.persistState()
    }
  }

  async addCustomModel(input: {
    url?: string
    filePath?: string
    name?: string
    description?: string
    sizeGb?: number
  }): Promise<LocalEngineSnapshot> {
    let spec: CustomGgufModel
    if (input.filePath?.trim()) {
      const source = resolve(input.filePath.trim())
      if (!existsSync(source) || !statSync(source).isFile()) throw new Error('找不到所选 GGUF 文件')
      if (!/\.gguf$/i.test(basename(source))) throw new Error('仅支持 .gguf 模型文件')
      spec = buildCustomGgufSpec({
        filePath: source,
        name: input.name,
        description: input.description,
        sizeGb: statSync(source).size / 1024 ** 3
      })
      mkdirSync(this.modelsDir, { recursive: true })
      const destination = join(this.modelsDir, spec.file)
      if (resolve(destination) !== source && !existsSync(destination)) {
        copyFileSync(source, destination)
      }
    } else {
      const parsed = parseCustomGgufUrl(input.url ?? '')
      if (!parsed) throw new Error('仅支持 Hugging Face 的 .gguf 模型下载链接')
      const sizeGb = Number.isFinite(input.sizeGb) && Number(input.sizeGb) >= 0
        ? Number(input.sizeGb)
        : await this.probeCustomUrlSize(parsed.url)
      spec = buildCustomGgufSpec({ url: parsed.url, name: input.name, description: input.description, sizeGb })
    }
    if (this.customModels.some((item) => item.id === spec.id)) {
      throw new Error('该自定义模型已添加')
    }
    this.customModels = [...this.customModels, spec]
    this.installedModels = this.scanInstalledModels()
    this.error = null
    this.persistState()
    return this.snapshot()
  }

  private probeCustomUrlSize(url: string): Promise<number> {
    return new Promise((resolveSize) => {
      let redirects = 0
      const requestUrl = (target: string) => {
        try {
          const req = httpsRequest(target, { method: 'HEAD', timeout: 4000 }, (response) => {
            const status = response.statusCode ?? 0
            if (status >= 300 && status < 400 && response.headers.location) {
              response.resume()
              redirects += 1
              if (redirects <= 5) {
                const next = new URL(response.headers.location, target)
                if (next.protocol === 'https:' && isAllowedRedirectHost(next.hostname)) {
                  requestUrl(next.toString())
                  return
                }
              }
              resolveSize(0)
              return
            }
            response.resume()
            const length = Number(response.headers['content-length'] ?? 0)
            resolveSize(status === 200 && Number.isFinite(length) && length > 0 ? length / 1024 ** 3 : 0)
          })
          req.on('timeout', () => { req.destroy(); resolveSize(0) })
          req.on('error', () => resolveSize(0))
          req.end()
        } catch {
          resolveSize(0)
        }
      }
      requestUrl(url)
    })
  }

  async downloadModel(id: string): Promise<void> {
    const spec = this.allSpecs().find((item) => item.id === id)
    if (!spec) throw new Error('模型不在本地目录中')
    if (!existsSync(this.engineBinary())) {
      throw new Error('请先安装本地推理引擎')
    }
    if (existsSync(this.modelPath(id))) {
      await this.setActiveModel(id)
      return
    }
    if (spec.custom && spec.source === 'file') {
      throw new Error('本地导入的模型文件不在当前目录中，请重新导入')
    }
    const controller = new AbortController()
    this.activeDownloads.set(id, controller)
    this.downloading = { id, phase: 'model', percent: 0, message: '准备下载' }
    this.publish()
    try {
      mkdirSync(this.modelsDir, { recursive: true })
      await this.fetchAsset(spec.url, this.modelPath(id), id, controller.signal)
      this.installedModels = this.scanInstalledModels()
      await this.setActiveModel(id)
      if (this.resident) await this.startEngine()
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      this.activeDownloads.delete(id)
      this.downloading = null
      this.persistState()
    }
  }

  cancelDownload(id: string): void {
    this.activeDownloads.get(id)?.abort()
  }

  async deleteModel(id: string): Promise<void> {
    const path = this.modelPath(id)
    if (!existsSync(path)) return
    if (this.activeModelId === id) {
      this.activeModelId = null
      await this.stopEngine()
    }
    rmSync(path, { force: true })
    this.customModels = this.customModels.filter((item) => item.id !== id)
    this.installedModels = this.scanInstalledModels()
    this.persistState()
  }

  async ensureRunning(): Promise<boolean> {
    if (this.child) return true
    if (!this.activeModelId || !existsSync(this.engineBinary())) return false
    await this.startEngine()
    return this.child !== null
  }

  async shutdown(): Promise<void> {
    await this.stopEngine()
    for (const controller of this.activeDownloads.values()) controller.abort()
    this.activeDownloads.clear()
  }

  private scanInstalledModels(): LocalModelInstallState[] {
    if (!existsSync(this.modelsDir)) return []
    const files = new Set(readdirSync(this.modelsDir))
    return this.allSpecs().filter((spec) => files.has(spec.file)).map((spec) => ({
      id: spec.id,
      installed: true,
      sizeBytes: statSync(join(this.modelsDir, spec.file)).size
    }))
  }

  private hasCudaRuntime(): boolean {
    if (this.deps.platform !== 'win32') return false
    return ['cudart64_13.dll', 'cublas64_13.dll'].some((dll) => existsSync(join(this.engineDir, dll)))
  }

  private async fetchAsset(url: string, dest: string, key: string, signal: AbortSignal): Promise<void> {
    await this.deps.download(url, dest, (percent, message) => {
      this.downloading = { id: key, phase: key === 'engine' ? 'engine' : 'model', percent, message }
      this.publish()
    }, signal, this.customModels)
  }

  private async extractArchive(archive: string, target: string): Promise<void> {
    const listFile = this.deps.platform === 'win32' ? 'tar.exe' : 'tar'
    const list = await this.deps.exec(listFile, ['-tf', archive], { timeout: 120_000, windowsHide: true })
    assertSafeArchiveEntries(list.stdout.split(/\r?\n/).filter(Boolean))
    const extractArgs = this.deps.platform === 'win32'
      ? ['-xf', archive, '-C', target]
      : archive.endsWith('.zip') ? ['-xf', archive, '-C', target] : ['-xzf', archive, '-C', target]
    await this.deps.exec(listFile, extractArgs, { timeout: 600_000, windowsHide: true })
  }

  private async startEngine(): Promise<void> {
    if (this.child) return
    const modelId = this.activeModelId ?? this.installedModels.find((item) => item.installed)?.id
    if (!modelId || !existsSync(this.engineBinary())) return
    const args = buildLlamaServerArgs({
      modelPath: this.modelPath(modelId),
      port: LOCAL_ENGINE_PORT,
      gpuLayers: 99,
      modelsDir: this.modelsDir
    })
    this.activeModelId = modelId
    this.error = null
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? '',
      SYSTEMROOT: process.env.SYSTEMROOT ?? '',
      HOME: process.env.HOME ?? ''
    }
    const child = this.deps.spawn(this.engineBinary(), args, {
      cwd: this.engineDir,
      env,
      stdio: 'ignore',
      windowsHide: true
    })
    child.on('exit', () => {
      if (this.child === child) {
        this.child = null
        this.publish()
      }
    })
    this.child = child
    this.publish()
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (this.child !== child) break
      if (await this.deps.probeHealth(LOCAL_ENGINE_PORT)) break
      await this.deps.sleep(250)
    }
  }

  private async restartEngine(): Promise<void> {
    await this.stopEngine()
    if (this.resident) await this.startEngine()
  }

  private async stopEngine(): Promise<void> {
    const child = this.child
    this.child = null
    if (child) {
      try { child.kill('SIGTERM') } catch { /* ignore */ }
    }
    this.publish()
  }

  private publish(): void {
    this.onProgress?.(this.snapshot())
  }

  private persistState(): void {
    this.onStateChange?.()
  }
}

export function publicLocalEngineSnapshot(manager: LocalEngineManager): LocalEngineSnapshot {
  return manager.snapshot()
}
