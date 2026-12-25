/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { LOCAL_ENGINE_ASSETS, LOCAL_GGUF_CATALOG, ggufDownloadUrl, isAllowedEngineDownloadUrl } from '../shared/localEngine.ts'
import {
  LocalEngineManager,
  assertSafeArchiveEntries,
  detectEngineGpu,
  isAllowedRedirectHost,
  parseNvidiaSmiOutput,
  type DownloadLike,
  type ExecLike,
  type SpawnLike
} from './localEngine.ts'

const tempRoot = mkdtempSync(join(tmpdir(), 'gllm-local-engine-test-'))
test.after(() => rmSync(tempRoot, { recursive: true, force: true }))

const fakeExec = (handler: (file: string, args: readonly string[]) => { stdout: string; stderr?: string }): ExecLike =>
  (async (file, args) => handler(file, args)) as ExecLike

function fakeSpawn(record: { args: string[]; killed: boolean; file: string }): SpawnLike {
  const listeners: Array<(code: number | null, signal: string | null) => void> = []
  return {
    pid: 4242,
    stdout: null,
    stderr: null,
    on(event, listener) {
      if (event === 'exit') listeners.push(listener as (code: number | null, signal: string | null) => void)
      return this
    },
    kill() {
      record.killed = true
      for (const listener of listeners) listener(null, 'SIGTERM')
      return true
    }
  }
}

test('parseNvidiaSmiOutput reads VRAM, driver and CUDA version without inventing values', () => {
  const info = parseNvidiaSmiOutput([
    'Name: NVIDIA GeForce RTX 3070 Laptop GPU',
    'Memory: 2000 MiB / 8192 MiB',
    'Free: 6900 MiB',
    'Driver Version: 610.91   CUDA Version: 13.1'
  ].join('\n'))
  assert.ok(info)
  assert.equal(info.name, 'NVIDIA GeForce RTX 3070 Laptop GPU')
  assert.equal(info.vramGb, 8)
  assert.equal(info.freeVramGb, 6.7)
  assert.equal(info.driverVersion, '610.91')
  assert.equal(info.cudaVersion, '13.1')
  assert.equal(parseNvidiaSmiOutput(''), null)
})

test('parseNvidiaSmiOutput also reads --query-gpu CSV output used by the fast probe', () => {
  const info = parseNvidiaSmiOutput('NVIDIA GeForce RTX 3070 Laptop GPU, 8192, 6900, 610.91')
  assert.ok(info)
  assert.equal(info.name, 'NVIDIA GeForce RTX 3070 Laptop GPU')
  assert.equal(info.vramGb, 8)
  assert.equal(info.freeVramGb, 6.7)
  assert.equal(info.driverVersion, '610.91')
})

test('detectEngineGpu falls back to PowerShell and saturates unknown WMI AdapterRAM', async () => {
  const calls: string[] = []
  const exec = fakeExec((file) => {
    calls.push(file)
    if (file === 'nvidia-smi') throw new Error('not found')
    assert.equal(file, 'powershell.exe')
    return {
      stdout: JSON.stringify([{ Name: 'NVIDIA GeForce RTX 4080 SUPER', AdapterRAM: 4294967296, DriverVersion: '560.94' }])
    }
  })
  const gpu = await detectEngineGpu('win32', exec)
  assert.equal(calls.length, 3, 'two nvidia-smi probes plus PowerShell fallback')
  assert.equal(gpu?.name, 'NVIDIA GeForce RTX 4080 SUPER')
  assert.equal(gpu?.vramGb, null, 'saturated WMI AdapterRAM must not be reported as 4GB')
  assert.equal(gpu?.source, 'powershell')
})

test('archive entry validator blocks zip-slip and absolute paths', () => {
  assertSafeArchiveEntries(['llama-server.exe', 'bin/ggml-cuda.dll'])
  assert.throws(() => assertSafeArchiveEntries(['../evil.exe']))
  assert.throws(() => assertSafeArchiveEntries(['C:/Windows/evil.exe']))
  assert.throws(() => assertSafeArchiveEntries(['/etc/passwd']))
})

test('redirect host check only accepts official release and model CDNs', () => {
  assert.equal(isAllowedRedirectHost('objects.githubusercontent.com'), true)
  assert.equal(isAllowedRedirectHost('cdn-lfs.hf.co'), true)
  assert.equal(isAllowedRedirectHost('evil.githubusercontent.com.attacker.test'), false)
  assert.equal(isAllowedRedirectHost('attacker.test'), false)
})

test('LocalEngineManager installs engine, downloads catalog model, runs resident server and deletes cleanly', async () => {
  const root = join(tempRoot, 'case-1')
  const dataPath = join(root, 'data')
  mkdirSync(dataPath, { recursive: true })
  const engineBinary = join(dataPath, 'local-engine', 'llama-server.exe')
  const modelFile = join(dataPath, 'local-models', LOCAL_GGUF_CATALOG[0].file)
  const downloads: string[] = []
  const spawned: Array<{ args: string[]; killed: boolean; file: string }> = []
  const progress: number[] = []
  const exec = fakeExec((_file, args) => {
    if (args[0] === '-tf') return { stdout: 'llama-server.exe\n' }
    return { stdout: '' }
  })
  const download = (async (url, _dest, onProgress) => {
    downloads.push(url)
    if (url.startsWith('https://github.com/')) {
      mkdirSync(join(dataPath, 'local-engine'), { recursive: true })
      writeFileSync(engineBinary, 'binary')
    } else {
      mkdirSync(join(dataPath, 'local-models'), { recursive: true })
      writeFileSync(modelFile, 'gguf')
    }
    onProgress(50, 'half')
    progress.push(100)
    return 100
  }) as DownloadLike

  const manager = new LocalEngineManager({
    dataPath,
    platform: 'win32',
    exec,
    download,
    spawn: (file, args) => {
      const record = { args: [...args], killed: false, file }
      spawned.push(record)
      return fakeSpawn(record)
    },
    probeHealth: async () => true,
    sleep: async () => {}
  })
  await manager.refresh()
  assert.equal(manager.snapshot().engineStatus, 'missing')

  await manager.installEngine()
  assert.ok(downloads.includes(LOCAL_ENGINE_ASSETS.win32.url))
  assert.ok(downloads.includes(LOCAL_ENGINE_ASSETS.win32.runtimeAsset?.url ?? ''), 'CUDA runtime bundle must be installed')
  assert.equal(manager.snapshot().engineStatus, 'ready')

  await manager.setResident(true)
  assert.equal(spawned.length, 0, 'resident mode without a model must not spawn a process')

  await manager.downloadModel(LOCAL_GGUF_CATALOG[0].id)
  assert.ok(downloads.includes(ggufDownloadUrl(LOCAL_GGUF_CATALOG[0])))
  assert.equal(manager.snapshot().activeModelId, LOCAL_GGUF_CATALOG[0].id)
  assert.equal(spawned.length, 1)
  assert.equal(spawned[0].file, engineBinary)
  assert.ok(spawned[0].args.includes(modelFile))
  assert.ok(spawned[0].args.includes('--host'))
  assert.equal(manager.provider()?.defaultModel, LOCAL_GGUF_CATALOG[0].id)

  await manager.deleteModel(LOCAL_GGUF_CATALOG[0].id)
  assert.equal(spawned[0].killed, true, 'deleting the active model stops the resident engine')
  assert.equal(manager.provider(), null)
  assert.equal(manager.snapshot().activeModelId, null)
  await manager.shutdown()
})

test('LocalEngineManager rejects unknown engine download URLs and cancels in-flight model downloads', async () => {
  const root = join(tempRoot, 'case-2')
  const dataPath = join(root, 'data')
  mkdirSync(join(dataPath, 'local-engine'), { recursive: true })
  writeFileSync(join(dataPath, 'local-engine', 'llama-server.exe'), 'binary')

  const manager = new LocalEngineManager({
    dataPath,
    platform: 'win32',
    exec: fakeExec(() => ({ stdout: '' })),
    download: (async (_url, _dest, onProgress, signal) => {
      onProgress(10, 'starting')
      await new Promise<void>((resolveWait, rejectWait) => {
        signal?.addEventListener('abort', () => rejectWait(new Error('下载已取消')), { once: true })
        setTimeout(resolveWait, 500)
      })
      return 0
    }) as DownloadLike,
    probeHealth: async () => false,
    sleep: async () => {}
  })
  assert.equal(isAllowedRedirectHost('evil.test'), false)
  await assert.rejects(() => manager.downloadModel('not-in-catalog'), /不在本地目录中/)
  const pending = manager.downloadModel(LOCAL_GGUF_CATALOG[0].id)
  await Promise.resolve()
  manager.cancelDownload(LOCAL_GGUF_CATALOG[0].id)
  await assert.rejects(() => pending, /下载已取消/)
  await manager.shutdown()
})

test('models directory can be switched safely and preserves files already downloaded elsewhere', async () => {
  const root = join(tempRoot, 'case-3')
  const dataPath = join(root, 'data')
  const customDir = join(root, 'custom-models')
  mkdirSync(join(dataPath, 'local-models'), { recursive: true })
  writeFileSync(join(dataPath, 'local-models', LOCAL_GGUF_CATALOG[0].file), 'original-gguf')

  const manager = new LocalEngineManager({
    dataPath,
    platform: 'win32',
    exec: fakeExec(() => ({ stdout: '' })),
    download: (async () => 0) as DownloadLike,
    probeHealth: async () => false,
    sleep: async () => {}
  })
  assert.equal(manager.snapshot().modelsDirectory, join(dataPath, 'local-models'))
  assert.equal(manager.snapshot().installedModels.length, 1)
  assert.equal(manager.snapshot().installedModels[0].sizeBytes, 'original-gguf'.length)

  await assert.rejects(() => manager.setModelsDirectory('relative/path'), /绝对路径/)
  await assert.rejects(() => manager.setModelsDirectory(join(dataPath, 'local-models', LOCAL_GGUF_CATALOG[0].file)), /不能指向文件/)

  const next = await manager.setModelsDirectory(customDir)
  assert.equal(next, customDir)
  assert.equal(manager.snapshot().modelsDirectory, customDir)
  assert.equal(manager.snapshot().installedModels.length, 0, 'new directory has no models yet')
  assert.equal(manager.modelPath(LOCAL_GGUF_CATALOG[0].id), join(customDir, LOCAL_GGUF_CATALOG[0].file))
  assert.ok(existsSync(join(dataPath, 'local-models', LOCAL_GGUF_CATALOG[0].file)), 'switching directory must not delete old files')
  await manager.shutdown()
})

test('custom GGUF models can be registered by URL or local file, downloaded and removed', async () => {
  const root = join(tempRoot, 'case-4')
  const dataPath = join(root, 'data')
  mkdirSync(join(dataPath, 'local-engine'), { recursive: true })
  writeFileSync(join(dataPath, 'local-engine', 'llama-server.exe'), 'binary')
  const externalFile = join(root, 'My-Custom-7B.gguf')
  writeFileSync(externalFile, 'custom-gguf-bytes')
  const downloaded: string[] = []
  const downloads: string[] = []

  const manager = new LocalEngineManager({
    dataPath,
    platform: 'win32',
    exec: fakeExec(() => ({ stdout: '' })),
    download: (async (url, _dest, _onProgress, _signal, customs) => {
      assert.ok(
        isAllowedEngineDownloadUrl(url, 'win32', customs),
        'custom URL must pass the download allowlist check before transfer'
      )
      downloads.push(url)
      return 0
    }) as DownloadLike,
    probeHealth: async () => false,
    sleep: async () => {}
  })
  const url = 'https://huggingface.co/org/custom-7b-GGUF/resolve/main/custom-7b-Q4_K_M.gguf'
  await assert.rejects(() => manager.addCustomModel({ url: 'https://evil.example/x.gguf' }), /Hugging Face/)
  const snapshot = await manager.addCustomModel({ url, name: 'Custom 7B', sizeGb: 5 })
  const custom = snapshot.customModels[0]
  assert.ok(custom)
  assert.equal(custom.name, 'Custom 7B')
  assert.equal(custom.url, url)
  assert.equal(manager.snapshot().customModels.length, 1)

  await assert.rejects(() => manager.addCustomModel({ url, sizeGb: 5 }), /已添加/)
  downloaded.push(manager.modelPath(custom.id))
  await manager.downloadModel(custom.id)
  assert.deepEqual(downloads, [url])

  const imported = await manager.addCustomModel({ filePath: externalFile })
  assert.equal(imported.customModels.length, 2)
  const fileSpec = imported.customModels[1]
  assert.equal(fileSpec.source, 'file')
  assert.ok(existsSync(join(dataPath, 'local-models', fileSpec.file)), 'local GGUF must be copied into the managed directory')
  assert.ok(imported.installedModels.some((item) => item.id === fileSpec.id))

  await manager.deleteModel(fileSpec.id)
  assert.equal(manager.snapshot().customModels.length, 1)
  assert.equal(existsSync(join(dataPath, 'local-models', fileSpec.file)), false)
  await manager.shutdown()
})
