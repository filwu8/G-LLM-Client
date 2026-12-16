/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import { LOCAL_SECRET_PREFIX } from './localSecretCrypto.ts'

/** Legacy Electron safeStorage format (macOS keychain / Windows DPAPI). */
export const PROVIDER_SECRET_PREFIX = 'gllm-os-encrypted:v1:'

/** True for any sealed form, regardless of which backend produced it. */
export function isSealedProviderKey(stored: string): boolean {
  return stored.startsWith(PROVIDER_SECRET_PREFIX) || stored.startsWith(LOCAL_SECRET_PREFIX)
}

export interface ProviderSecretCrypto {
  /** Prefix written by this backend. Sealed values from another backend stay unreadable. */
  prefix: string
  available(): boolean
  encrypt(value: string): Buffer
  decrypt(value: Buffer): string
}

export function sealProviderKey(key: string, crypto: ProviderSecretCrypto): string {
  if (!key) return ''
  if (!crypto.available()) throw new Error('System credential encryption is unavailable. Unlock your OS account and retry.')
  try {
    const encrypted = crypto.encrypt(key)
    if (crypto.decrypt(encrypted) !== key) throw new Error('roundtrip')
    return crypto.prefix + encrypted.toString('base64')
  } catch { throw new Error('Could not securely save the provider credential. No plaintext fallback was used.') }
}

export function openProviderKey(stored: string, crypto: ProviderSecretCrypto): { key: string; unavailable: boolean } {
  if (!stored) return { key: '', unavailable: false }
  // Reject a foreign backend before touching the OS credential store: on macOS
  // even asking whether safeStorage is available triggers a keychain prompt.
  if (isSealedProviderKey(stored) && !stored.startsWith(crypto.prefix)) return { key: '', unavailable: true }
  if (!crypto.available()) return { key: '', unavailable: true }
  if (!stored.startsWith(crypto.prefix)) return { key: stored, unavailable: false }
  try {
    const encoded = stored.slice(crypto.prefix.length)
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('invalid encoding')
    const key = crypto.decrypt(Buffer.from(encoded, 'base64'))
    if (!key) throw new Error('empty credential')
    return { key, unavailable: false }
  } catch { return { key: '', unavailable: true } }
}
