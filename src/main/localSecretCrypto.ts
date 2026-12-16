/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/**
 * macOS build is distributed ad-hoc signed. The keychain ACL for Electron's
 * safeStorage key is bound to the build's code hash, so every upgrade makes
 * the OS treat the app as a stranger and show "wants to access your keychain".
 * Keeping secrets in a user-owned key file avoids that prompt entirely while
 * retaining encryption at rest (AES-256-GCM, 0600 key file).
 *
 * This is deliberately weaker than the macOS keychain: any process running as
 * the same OS account can read the key file. It is a conscious UX trade-off,
 * not a plaintext fallback, and only applies to macOS.
 */
export const LOCAL_SECRET_PREFIX = 'gllm-local-encrypted:v1:'
export const LOCAL_KEY_FILENAME = 'local-secret-key-v1.bin'

const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16
const AAD = Buffer.from('gllm-local-secret:v1', 'utf8')

export function usesLocalSecretCrypto(platform: NodeJS.Platform): boolean {
  return platform === 'darwin'
}

export function localKeyPath(userData: string): string {
  return resolve(userData, LOCAL_KEY_FILENAME)
}

/** Portable archives must never ship ciphertext together with its local key. */
export function isLocalSecretKeyArchiveEntry(relativePath: string): boolean {
  return relativePath.replace(/\\/g, '/').split('/').filter(Boolean).some(
    segment => segment === LOCAL_KEY_FILENAME || segment.startsWith(`${LOCAL_KEY_FILENAME}.corrupt-`)
  )
}

export interface LocalSecretCrypto {
  prefix: string
  available(): boolean
  encrypt(value: string): Buffer
  decrypt(value: Buffer): string
}

export function createLocalSecretCrypto(keyPath: string): LocalSecretCrypto {
  let cached: Buffer | undefined

  function loadKey(): Buffer {
    if (cached) return cached
    let data: Buffer | undefined
    try {
      data = readFileSync(keyPath)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    if (data && data.length !== KEY_BYTES) {
      // Never silently reuse a truncated/tampered key. Keep the damaged file
      // for forensics and start with a fresh key; old ciphertext then needs
      // to be re-entered rather than being read as garbage.
      renameSync(keyPath, `${keyPath}.corrupt-${Date.now()}`)
      data = undefined
    }
    if (!data) {
      mkdirSync(dirname(keyPath), { recursive: true, mode: 0o700 })
      data = randomBytes(KEY_BYTES)
      try {
        writeFileSync(keyPath, data, { mode: 0o600, flag: 'wx' })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        data = readFileSync(keyPath)
        if (data.length !== KEY_BYTES) throw new Error('Local secret key has an invalid length')
      }
    }
    cached = data
    return data
  }

  return {
    prefix: LOCAL_SECRET_PREFIX,
    available: () => {
      try { loadKey(); return true } catch { return false }
    },
    encrypt: (value: string) => {
      const iv = randomBytes(IV_BYTES)
      const cipher = createCipheriv('aes-256-gcm', loadKey(), iv)
      cipher.setAAD(AAD)
      const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted])
    },
    decrypt: (value: Buffer) => {
      if (value.length < IV_BYTES + TAG_BYTES) throw new Error('Invalid local ciphertext')
      const decipher = createDecipheriv('aes-256-gcm', loadKey(), value.subarray(0, IV_BYTES))
      decipher.setAAD(AAD)
      decipher.setAuthTag(value.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
      return Buffer.concat([decipher.update(value.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8')
    }
  }
}
