/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

// Fail-closed Gatekeeper verification for GitHub Releases macOS artifacts.
// electron-builder skips notarization with only a warning when Apple credentials
// are absent, so the release workflow must prove the packaged .app itself is
// Developer ID signed, has a stapled notarization ticket, and is assessed
// `accepted` under the same quarantine path a downloaded file takes.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const distDirectory = resolve(process.argv[2] ?? 'dist')
const expectedIdentity = 'Developer ID Application: GPROPHET LIMITED (AYSK9XHCD8)'
const version = String(JSON.parse(await readFile('package.json', 'utf8')).version ?? '').trim()

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options })
  if (result.error) throw new Error(`${command} failed to start: ${result.error.message}`)
  return result
}

function requireSuccess(command, args, label) {
  const result = run(command, args)
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
  if (result.status !== 0) {
    throw new Error(`${label} failed (exit ${result.status}): ${output.trim().slice(0, 1200)}`)
  }
  return output
}

function findAppRoot(directory) {
  const entries = run('find', [directory, '-name', '*.app', '-type', 'd', '-prune'])
  if (entries.status !== 0) throw new Error(`Unable to inspect ${directory}`)
  const app = entries.stdout.split('\n').map((line) => line.trim()).find(Boolean)
  return app ? resolve(app) : null
}

function verifyApp(appPath, label) {
  assert.ok(appPath, `${label}: no .app bundle found`)
  console.log(`Verifying ${label}: ${appPath}`)

  const details = requireSuccess('codesign', ['-dv', '--verbose=4', appPath], `${label}: codesign -dv`)
  assert.match(details, /^Authority=Developer ID Application:/mu, `${label}: not Developer ID signed`)
  assert.ok(details.includes(`Authority=${expectedIdentity}`), `${label}: unexpected signing identity (expected ${expectedIdentity})`)
  assert.match(details, /^TeamIdentifier=[A-Z0-9]+$/mu, `${label}: missing TeamIdentifier`)
  assert.doesNotMatch(details, /^Signature=adhoc$/mu, `${label}: ad-hoc signature is not acceptable`)

  requireSuccess('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], `${label}: codesign --verify`)
  requireSuccess('xcrun', ['stapler', 'validate', appPath], `${label}: stapler validate`)

  // Gatekeeper evaluates downloaded files with com.apple.quarantine. Stamping it
  // here makes spctl exercise the exact path that otherwise shows a verification prompt.
  const quarantine = `0081;${Math.floor(Date.now() / 1000).toString(16)};G-LLM-Release-Verify;`
  requireSuccess('xattr', ['-w', 'com.apple.quarantine', quarantine, appPath], `${label}: stamp quarantine`)
  try {
    const assessment = requireSuccess('spctl', ['--assess', '--type', 'execute', '--verbose=4', appPath], `${label}: spctl`)
    assert.match(assessment, /\baccepted\b/u, `${label}: Gatekeeper did not accept the app: ${assessment.trim()}`)
  } finally {
    run('xattr', ['-d', 'com.apple.quarantine', appPath])
  }
}

function verifyDmg(dmgPath, label, index, workspace) {
  // The DMG carries an EULA (build/license_*.txt), so `hdiutil attach` fails in
  // non-interactive CI until a user accepts it. Converting to UDTO strips the
  // EULA banner while preserving the exact .app payload, so the same codesign,
  // stapler and Gatekeeper checks still run on the DMG's app bundle.
  console.log(`Verifying ${label}: ${dmgPath}`)
  const base = join(workspace, `dmg-${index}`)
  const cdr = `${base}.cdr`
  const mountPoint = join(workspace, `dmg-${index}-mount`)
  requireSuccess('hdiutil', ['convert', '-quiet', dmgPath, '-format', 'UDTO', '-o', base], `convert ${label}`)
  requireSuccess('mkdir', ['-p', mountPoint], `create mount point for ${label}`)
  requireSuccess('hdiutil', ['attach', '-quiet', '-nobrowse', '-noautoopen', '-mountpoint', mountPoint, cdr], `mount ${label}`)
  try {
    verifyApp(findAppRoot(mountPoint), label)
  } finally {
    run('hdiutil', ['detach', '-force', mountPoint])
  }
}

const files = (await readdir(distDirectory)).sort()
const metadata = 'latest-mac.yml'
assert.ok(files.includes(metadata), `Missing ${metadata} in ${distDirectory}`)
const metadataText = await readFile(join(distDirectory, metadata), 'utf8')
assert.match(metadataText, new RegExp(`^version:\\s*["']?${version.replace(/\./g, '\\.')}(?:["']?\\s*)$`, 'mu'), `${metadata} version mismatch`)

const zips = files.filter((name) => new RegExp(`^G-LLM-Client-Setup-${version.replace(/\./g, '\\.')}-(?:x64|arm64)\\.zip$`, 'u').test(name))
const dmgs = files.filter((name) => new RegExp(`^G-LLM-Client-Setup-${version.replace(/\./g, '\\.')}-(?:x64|arm64)\\.dmg$`, 'u').test(name))
assert.ok(zips.length > 0, `Missing version ${version} macOS zip artifacts`)
assert.ok(dmgs.length > 0, `Missing version ${version} macOS dmg artifacts`)

const workspace = await mkdtemp(join(tmpdir(), 'gllm-gatekeeper-'))
try {
  for (const [index, zipName] of zips.entries()) {
    const unpack = join(workspace, `zip-${index}`)
    requireSuccess('unzip', ['-q', '-o', join(distDirectory, zipName), '-d', unpack], `unzip ${zipName}`)
    verifyApp(findAppRoot(unpack), zipName)
  }

  for (const [index, dmgName] of dmgs.entries()) {
    verifyDmg(join(distDirectory, dmgName), dmgName, index, workspace)
  }
} finally {
  await rm(workspace, { recursive: true, force: true })
}

console.log(`macOS Gatekeeper verification passed for ${zips.length} zip and ${dmgs.length} dmg artifacts (${expectedIdentity}).`)
