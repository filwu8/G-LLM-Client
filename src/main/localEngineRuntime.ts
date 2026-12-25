/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { LOCAL_ENGINE_PORT, type LocalEngineSnapshot } from '../shared/localEngine'
import type { ApiProvider } from '../shared/types'
import { LocalEngineManager } from './localEngine'
import { getLocalEnginePreferences, saveLocalEnginePreferences } from './storage'

let manager: LocalEngineManager | null = null

export function initLocalEngineRuntime(
  dataPath: string,
  onProgress?: (snapshot: LocalEngineSnapshot) => void
): LocalEngineManager {
  if (manager) return manager
  const saved = getLocalEnginePreferences()
  manager = new LocalEngineManager({
    dataPath,
    onProgress,
    initialState: {
      resident: saved.resident,
      activeModelId: saved.activeModelId,
      modelsDirectory: saved.modelsDirectory ?? undefined,
      customModels: saved.customModels
    },
    onStateChange: () => {
      const snapshot = manager?.snapshot()
      if (!snapshot) return
      saveLocalEnginePreferences({
        resident: snapshot.resident,
        activeModelId: snapshot.activeModelId,
        modelsDirectory: snapshot.modelsDirectory,
        customModels: snapshot.customModels
      })
    }
  })
  void manager.refresh().then(async () => {
    if (manager?.snapshot().resident) await manager.setResident(true)
  }).catch(() => { /* GPU probe must never block startup */ })
  return manager
}

export function getLocalEngineRuntime(): LocalEngineManager | null {
  return manager
}

/** Start the on-demand local CUDA server when a request targets its loopback endpoint. */
export async function ensureLocalEngineRunning(provider: ApiProvider): Promise<void> {
  if (!manager) return
  const isLocalEngine = provider.id === 'local-engine'
    || provider.apiBaseUrl.startsWith(`http://127.0.0.1:${LOCAL_ENGINE_PORT}`)
  if (!isLocalEngine) return
  await manager.ensureRunning()
}
