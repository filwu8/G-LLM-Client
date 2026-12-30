/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { findMissingRendererAssets } from '../../scripts/verify-renderer-chunks.mjs'

function createFixture(): { renderer: string; assets: string } {
  const renderer = mkdtempSync(join(tmpdir(), 'gllm-renderer-chunks-'))
  const assets = join(renderer, 'assets')
  mkdirSync(assets)
  writeFileSync(join(renderer, 'index.html'), '<script type="module" src="./assets/index.js"></script>')
  writeFileSync(join(assets, 'index.js'), [
    'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./App.js","./QuickChat.js"])))=>i.map(i=>d[i]);',
    'const load = () => import("./App.js");',
    'const require2 = (name) => require(name); require2("./elk-api.js");',
    '// not a real dependency: "./CommentOnly.js"'
  ].join('\n'))
  writeFileSync(join(assets, 'App.js'), 'export default {}')
  writeFileSync(join(assets, 'QuickChat.js'), 'export default {}')
  return { renderer, assets }
}

test('renderer chunk integrity detects missing lazy chunks without false positives', () => {
  const { renderer, assets } = createFixture()
  try {
    assert.deepEqual(findMissingRendererAssets(renderer), [])
    rmSync(join(assets, 'App.js'))
    assert.deepEqual(findMissingRendererAssets(renderer), ['App.js'])
    rmSync(join(assets, 'QuickChat.js'))
    assert.deepEqual(findMissingRendererAssets(renderer), ['App.js', 'QuickChat.js'])
  } finally {
    rmSync(renderer, { recursive: true, force: true })
  }
})
