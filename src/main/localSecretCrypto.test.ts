/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createLocalSecretCrypto, isLocalSecretKeyArchiveEntry, LOCAL_KEY_FILENAME, LOCAL_SECRET_PREFIX, localKeyPath, usesLocalSecretCrypto } from './localSecretCrypto.ts'

function tempKeyPath(): { dir: string; keyPath: string } {
  const dir = mkdtempSync(join(tmpdir(), 'gllm-local-secret-'))
  return { dir, keyPath: localKeyPath(dir) }
}

test('macOS uses the local key file; other platforms keep the OS credential store', () => {
  assert.equal(usesLocalSecretCrypto('darwin'), true)
  for (const platform of ['win32', 'linux', 'freebsd', 'openbsd', 'android', 'ios'] as NodeJS.Platform[]) {
    assert.equal(usesLocalSecretCrypto(platform), false)
  }
})

test('the macOS backend selection never calls safeStorage on that platform', async (t) => {
  const source = await readFile(new URL('./workspaceSecrets.ts', import.meta.url), 'utf8')
  assert.match(source, /usesLocalSecretCrypto\(process\.platform\)/)
  const branch = source.match(/if \(usesLocalSecretCrypto\(process\.platform\)\) \{([\s\S]*?)\n  \}/)
  assert.ok(branch, 'the macOS branch must be explicit')
  assert.doesNotMatch(branch[1], /safeStorage/, 'macOS secret access must never touch the keychain API')
  t.diagnostic('macOS secret backend is isolated from safeStorage')
})

test('built account acceptance does not gate macOS on the retired keychain backend', async () => {
  const source = await readFile(new URL('../../scripts/test-gllm-account.mjs', import.meta.url), 'utf8')
  assert.match(source, /const secure = process\.platform==='darwin'/, 'macOS must be checked against the local key-file backend')
  assert.match(source, /local-secret-key-v1\.bin/, 'the fixture must use the same key file as the product')
  assert.match(source, /expectedPrefix=process\.platform==='darwin'\?'gllm-local-encrypted:v1:':'gllm-os-encrypted:v1:'/, 'the sealed prefix must match the current platform backend')
  const secureBlock = source.slice(source.indexOf('const secure ='), source.indexOf('if(!secure)'))
  const darwinIndex = secureBlock.indexOf("process.platform==='darwin'")
  const safeStorageIndex = secureBlock.indexOf('safeStorage.isEncryptionAvailable()')
  assert.ok(darwinIndex > -1, 'macOS must have its own backend branch')
  assert.ok(safeStorageIndex > darwinIndex, 'the keychain gate must only be the non-macOS fallback')
})

test('local ciphertext round-trips, hides plaintext and reuses the same key file', () => {
  const { dir, keyPath } = tempKeyPath()
  try {
    const crypto = createLocalSecretCrypto(keyPath)
    const secret = 'fixture-only-personal-key'
    const sealed = crypto.encrypt(secret)
    const stored = LOCAL_SECRET_PREFIX + sealed.toString('base64')
    assert.ok(stored.startsWith(LOCAL_SECRET_PREFIX))
    assert.equal(stored.includes(secret), false)
    assert.equal(crypto.decrypt(sealed), secret)
    assert.equal(createLocalSecretCrypto(keyPath).decrypt(sealed), secret)
    const key = readFileSync(keyPath)
    assert.equal(key.length, 32)
    if (process.platform !== 'win32') assert.equal(statSync(keyPath).mode & 0o777, 0o600)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('tampered ciphertext and a different key file are rejected', () => {
  const first = tempKeyPath(), second = tempKeyPath()
  try {
    const crypto = createLocalSecretCrypto(first.keyPath)
    const sealed = crypto.encrypt('fixture-secret')
    const tampered = Buffer.from(sealed)
    tampered[tampered.length - 1] ^= 1
    assert.throws(() => crypto.decrypt(tampered), /unable to authenticate|auth/i)
    assert.throws(() => createLocalSecretCrypto(second.keyPath).decrypt(sealed), /unable to authenticate|auth/i)
    assert.throws(() => crypto.decrypt(Buffer.from('short')), /Invalid local ciphertext/)
  } finally { rmSync(first.dir, { recursive: true, force: true }); rmSync(second.dir, { recursive: true, force: true }) }
})

test('portable archives never include the local secret key', () => {
  assert.equal(isLocalSecretKeyArchiveEntry(LOCAL_KEY_FILENAME), true)
  assert.equal(isLocalSecretKeyArchiveEntry(`${LOCAL_KEY_FILENAME}.corrupt-123`), true)
  assert.equal(isLocalSecretKeyArchiveEntry(`nested/${LOCAL_KEY_FILENAME}`), true)
  assert.equal(isLocalSecretKeyArchiveEntry('config.json'), false)
  assert.equal(isLocalSecretKeyArchiveEntry('agent-credentials/abc.json'), false)
})

test('a corrupt key file is preserved instead of being silently reused', () => {
  const { dir, keyPath } = tempKeyPath()
  try {
    writeFileSync(keyPath, Buffer.from('broken'))
    const crypto = createLocalSecretCrypto(keyPath)
    assert.equal(crypto.available(), true)
    assert.equal(readFileSync(keyPath).length, 32)
    const backups = readdirSync(dir).filter(name => name.startsWith(LOCAL_KEY_FILENAME + '.corrupt-'))
    assert.equal(backups.length, 1)
    assert.equal(readFileSync(join(dir, backups[0])).toString(), 'broken')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
