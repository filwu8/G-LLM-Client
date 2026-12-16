/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1 — Change Date: 2030-08-01 */
import { app, safeStorage } from 'electron'
import { resolve } from 'node:path'
import { createLocalSecretCrypto, localKeyPath, usesLocalSecretCrypto } from './localSecretCrypto.ts'
import { PROVIDER_SECRET_PREFIX } from './providerCredentials.ts'
import { WorkspaceVault } from './workspaceVault'
let vault: WorkspaceVault | undefined

export function systemSecretCrypto() {
  // The macOS GitHub build is ad-hoc signed, so safeStorage's keychain item is
  // re-authorised after every upgrade and even on first use. Use a private key
  // file there instead; no keychain API is touched on that platform.
  if (usesLocalSecretCrypto(process.platform)) {
    return createLocalSecretCrypto(localKeyPath(app.getPath('userData')))
  }
  return {
    prefix: PROVIDER_SECRET_PREFIX,
    available: () => app.isReady() && safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    encrypt: (value: string) => safeStorage.encryptString(value),
    decrypt: (value: Buffer) => safeStorage.decryptString(value)
  }
}
export function workspaceVault() {
  return vault ??= new WorkspaceVault(resolve(app.getPath('userData'), 'agent-credentials'), systemSecretCrypto())
}
