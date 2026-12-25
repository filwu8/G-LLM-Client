/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  LOCAL_ENGINE_ASSETS,
  LOCAL_GGUF_CATALOG,
  buildCustomGgufSpec,
  buildLlamaServerArgs,
  isAllowedEngineDownloadUrl,
  localEngineProvider,
  modelFit,
  parseCustomGgufUrl,
  recommendGgufModels,
  sanitizeCustomGgufModels
} from './localEngine.ts'

test('GGUF catalog recommends models that fit detected VRAM and falls back to smallest when unknown', () => {
  const eightGb = recommendGgufModels(8)
  assert.equal(eightGb[0].id, 'qwen3-8b-q4', '8GB VRAM should recommend the balanced 8B Q4_K_M first')
  assert.equal(eightGb[0].fit, 'comfortable')
  const firstInsufficient = eightGb.findIndex((item) => item.fit === 'insufficient')
  assert.ok(firstInsufficient > 0, 'suitable models must be ranked before models that exceed VRAM')
  assert.ok(eightGb.slice(0, firstInsufficient).every((item) => item.fit !== 'insufficient'))

  const fourGb = recommendGgufModels(4)
  assert.equal(fourGb[0].id, 'qwen3-4b-q4')
  assert.notEqual(fourGb[0].fit, 'insufficient')
  assert.ok((fourGb[0].vramGb ?? 0) <= 4)

  const unknown = recommendGgufModels(null)
  assert.equal(unknown[0].id, 'qwen3-4b-q4', 'unknown VRAM must prefer the smallest download')
  assert.equal(modelFit({ vramGb: 10 }, 11.5), 'tight')
  assert.equal(modelFit({ vramGb: 10 }, 8), 'insufficient')
})

test('download allowlist rejects arbitrary URLs and only accepts catalog GGUF plus engine assets', () => {
  const win = LOCAL_ENGINE_ASSETS.win32
  assert.ok(isAllowedEngineDownloadUrl(win.url, 'win32'))
  assert.ok(isAllowedEngineDownloadUrl(LOCAL_GGUF_CATALOG[0].repo && `https://huggingface.co/${LOCAL_GGUF_CATALOG[0].repo}/resolve/main/${LOCAL_GGUF_CATALOG[0].file}`, 'win32'))
  assert.equal(isAllowedEngineDownloadUrl('https://evil.example/model.gguf', 'win32'), false)
  assert.equal(isAllowedEngineDownloadUrl('https://huggingface.co/attacker/repo/resolve/main/x.gguf', 'win32'), false)
  assert.equal(isAllowedEngineDownloadUrl(win.url, 'linux'), false, 'platform-specific assets must not cross-accept')
})

test('llama-server args enforce managed model path, port range and deterministic flags', () => {
  const args = buildLlamaServerArgs({
    modelPath: 'C:/data/local-models/qwen3-8b-q4.gguf',
    port: 18434,
    contextSize: 8192,
    gpuLayers: 99
  })
  assert.deepEqual(args, [
    '-m', 'C:/data/local-models/qwen3-8b-q4.gguf',
    '--host', '127.0.0.1',
    '--port', '18434',
    '-c', '8192',
    '--no-webui',
    '-ngl', '99'
  ])
  assert.throws(() => buildLlamaServerArgs({ modelPath: 'C:/Windows/System32/evil.gguf', port: 18434 }))
  assert.throws(() => buildLlamaServerArgs({ modelPath: 'C:/data/local-models/a.gguf', port: 80 }))
  assert.ok(buildLlamaServerArgs({ modelPath: 'C:/data/local-models/a.gguf', port: 18434, gpuLayers: 5000 }).includes('999'))
  const custom = buildLlamaServerArgs({
    modelPath: 'D:/AI Models/Qwen3-8B-Q4_K_M.gguf',
    port: 18434,
    modelsDir: 'D:/AI Models'
  })
  assert.equal(custom[1], 'D:/AI Models/Qwen3-8B-Q4_K_M.gguf')
  assert.throws(() => buildLlamaServerArgs({
    modelPath: 'D:/AI Models/../Windows/evil.gguf',
    port: 18434,
    modelsDir: 'D:/AI Models'
  }))
})

test('local engine provider uses loopback OpenAI-compatible endpoint without a key', () => {
  const provider = localEngineProvider(18434, ['qwen3-8b-q4'])
  assert.equal(provider.apiBaseUrl, 'http://127.0.0.1:18434/v1')
  assert.equal(provider.requiresApiKey, false)
  assert.equal(provider.defaultModel, 'qwen3-8b-q4')
  assert.deepEqual(provider.models.map((model) => model.id), ['qwen3-8b-q4'])
})

test('custom GGUF URLs only accept Hugging Face resolve links and reject path tricks', () => {
  const valid = 'https://huggingface.co/Qwen/Qwen3-8B-GGUF/resolve/main/Qwen3-8B-Q4_K_M.gguf'
  assert.deepEqual(parseCustomGgufUrl(valid), {
    repo: 'Qwen/Qwen3-8B-GGUF',
    file: 'Qwen3-8B-Q4_K_M.gguf',
    url: valid
  })
  for (const invalid of [
    'http://huggingface.co/a/b/resolve/main/x.gguf',
    'https://huggingface.co.evil.test/a/b/resolve/main/x.gguf',
    'https://huggingface.co/a/b/resolve/main/../x.gguf',
    'https://huggingface.co/a/b/resolve/main/x.safetensors',
    'https://huggingface.co/a/b/resolve/main/x.gguf?download=true',
    'https://evil.example/x.gguf'
  ]) {
    assert.equal(parseCustomGgufUrl(invalid), null, `must reject ${invalid}`)
  }
})

test('custom GGUF specs are sanitized, listed after curated models and allowed by the download allowlist', () => {
  const url = 'https://huggingface.co/org/my-model-GGUF/resolve/main/my-model-Q4_K_M.gguf'
  const custom = buildCustomGgufSpec({ url, name: 'My Model', sizeGb: 6.4 })
  assert.match(custom.id, /^custom-[a-z0-9]+$/)
  assert.match(custom.file, /^my-model-Q4_K_M-[a-z0-9]+\.gguf$/)
  assert.equal(custom.vramGb, 8)
  assert.equal(custom.source, 'url')
  assert.equal(custom.url, url)

  const fromFile = buildCustomGgufSpec({ filePath: 'C:/models/../../unsafe/Local-7B.gguf', sizeGb: 4 })
  assert.equal(fromFile.source, 'file')
  assert.equal(fromFile.name, 'Local-7B')
  assert.ok(!fromFile.file.includes('..'))

  assert.ok(isAllowedEngineDownloadUrl(url, 'win32', [custom]))
  assert.equal(isAllowedEngineDownloadUrl('https://evil.example/x.gguf', 'win32', [custom]), false)
  assert.deepEqual(sanitizeCustomGgufModels([custom, { id: 'bogus', file: '../../evil.gguf' }]), [custom])

  const catalog = recommendGgufModels(8, Number.POSITIVE_INFINITY, [custom])
  assert.equal(catalog.length, LOCAL_GGUF_CATALOG.length + 1)
  assert.equal(catalog.at(-1)?.id, custom.id, 'custom models must be appended after curated recommendations')
  assert.equal(catalog.at(-1)?.custom, true)
})
