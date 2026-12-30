/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const assetNamePattern = '[A-Za-z0-9._-]+\\.(?:js|mjs|css)'
const dynamicImportPattern = new RegExp(`\\bimport\\s*\\(\\s*["']\\.\\/(${assetNamePattern})["']\\s*\\)`, 'gu')
const mapDepsPattern = /__vite__mapDeps\s*=[\s\S]{0,400}?\[([^\]]*)\]/gu
const quotedRelativePattern = new RegExp(`["']\\.\\/(${assetNamePattern})["']`, 'gu')
const htmlAssetPattern = /(?:src|href)=["'](?:\.\/)?assets\/([A-Za-z0-9._-]+\.(?:js|mjs|css))["']/gu

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//gu, ' ')
    .replace(/(?<!:)\/\/[^\n]*/gu, ' ')
}

/**
 * Vite emits lazy chunks as `import("./name.js")` and lists them in
 * `__vite__mapDeps`. A partially built or partially copied `out/renderer/assets`
 * still loads its entry chunk, so the app opens to a blank window with only a
 * `net::ERR_FILE_NOT_FOUND` in the renderer console. Validate every Vite-managed
 * asset reference before packaging.
 *
 * @param {string} rendererDirectory Absolute path to `out/renderer`.
 * @returns {string[]} Sorted list of missing referenced asset file names.
 */
export function findMissingRendererAssets(rendererDirectory) {
  const assetsDirectory = join(rendererDirectory, 'assets')
  if (!existsSync(assetsDirectory)) return ['assets/']
  const present = new Set(readdirSync(assetsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name))
  const missing = new Set()

  const htmlPath = join(rendererDirectory, 'index.html')
  if (existsSync(htmlPath)) {
    const html = stripComments(readFileSync(htmlPath, 'utf8'))
    for (const match of html.matchAll(htmlAssetPattern)) {
      if (!present.has(match[1])) missing.add(match[1])
    }
  }

  for (const entry of readdirSync(assetsDirectory, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:js|mjs)$/u.test(entry.name)) continue
    const source = stripComments(readFileSync(join(assetsDirectory, entry.name), 'utf8'))
    for (const match of source.matchAll(dynamicImportPattern)) {
      if (!present.has(match[1])) missing.add(match[1])
    }
    for (const deps of source.matchAll(mapDepsPattern)) {
      for (const ref of deps[1].matchAll(quotedRelativePattern)) {
        if (!present.has(ref[1])) missing.add(ref[1])
      }
    }
  }
  return [...missing].sort()
}

export function verifyRendererAssets(rendererDirectory) {
  const missing = findMissingRendererAssets(rendererDirectory)
  if (missing.length > 0) {
    throw new Error(
      `Missing renderer assets referenced by the build in ${rendererDirectory}: ${missing.join(', ')}`
    )
  }
  return missing
}
