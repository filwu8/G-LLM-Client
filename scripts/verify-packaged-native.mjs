/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { execFileSync } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'

// electron-builder decides the .app bundle name and the unpack root from the
// product name, and both have changed between 26.x patch releases. Asserting a
// single hard-coded absolute path makes a healthy package look broken, and a
// bare `test -f` failure leaves no clue in the check annotations. Locate the
// unpacked native files instead and keep checking their exact names and
// architectures.
const NATIVE_REQUIREMENTS = {
  windows: [
    { file: 'skia.win32-x64-msvc.node', label: 'Windows x64 canvas', architecture: null }
  ],
  linux: [
    { file: 'skia.linux-x64-gnu.node', label: 'Linux x64 canvas', architecture: null }
  ],
  macos: [
    { file: 'skia.darwin-x64.node', label: 'macOS x64 canvas', architecture: /x86_64|x86-64/ },
    { file: 'skia.darwin-arm64.node', label: 'macOS arm64 canvas', architecture: /arm64|aarch64/ }
  ]
}

export function nativeRequirements(platform) {
  const requirements = NATIVE_REQUIREMENTS[platform]
  if (!requirements) throw new Error(`Unsupported release platform: ${platform}`)
  return requirements
}

/**
 * @param {string} platform
 * @param {{ path: string, fileOutput?: string }[]} files
 * @returns {string[]} human-readable problems; empty means the package is sound
 */
export function verifyNativeFiles(platform, files) {
  const issues = []
  for (const requirement of nativeRequirements(platform)) {
    const matches = files.filter(file => basename(file.path) === requirement.file)
    if (matches.length === 0) {
      issues.push(
        `${requirement.label}: packaged file ${requirement.file} not found among ` +
        `${files.length} unpacked native file(s)`
      )
      continue
    }
    if (!requirement.architecture) continue
    if (!matches.some(file => requirement.architecture.test(file.fileOutput ?? ''))) {
      issues.push(
        `${requirement.label}: unexpected architecture for ${requirement.file}: ` +
        matches.map(file => `${file.path} -> ${file.fileOutput || '(unknown)'}`).join(' | ')
      )
    }
  }
  return issues
}

function workflowText(text) {
  return String(text).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
}

async function walk(directory) {
  const found = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name)
    if (entry.isDirectory()) {
      found.push(...await walk(full))
    } else if (
      entry.isFile() &&
      entry.name.endsWith('.node') &&
      full.split(/[\\/]/).includes('app.asar.unpacked')
    ) {
      found.push(full)
    }
  }
  return found
}

function describeFile(path) {
  try {
    return execFileSync('file', ['-b', '--', path], { encoding: 'utf8' }).trim()
  } catch (error) {
    return `file inspection failed: ${error.message}`
  }
}

async function main() {
  const args = process.argv.slice(2)
  const valueOf = flag => {
    const index = args.indexOf(flag)
    return index >= 0 ? args[index + 1] : undefined
  }
  const platform = valueOf('--platform')
  const distDirectory = valueOf('--dist') ?? 'dist'
  if (!platform) throw new Error('usage: node verify-packaged-native.mjs --platform <windows|macos|linux> [--dist dist]')

  // Only macOS files need `file` output; avoid spawning it for every platform.
  const needsArchitecture = nativeRequirements(platform).some(requirement => requirement.architecture)
  const paths = await walk(distDirectory)
  const files = paths.map(path => ({
    path,
    fileOutput: needsArchitecture ? describeFile(path) : undefined
  }))

  console.log(`Packaged native files under ${distDirectory}:`)
  for (const file of files) {
    console.log(`  ${file.path}${file.fileOutput ? ` -> ${file.fileOutput}` : ''}`)
  }

  const issues = verifyNativeFiles(platform, files)
  if (issues.length > 0) {
    for (const issue of issues) console.error(`::error::${workflowText(issue)}`)
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
