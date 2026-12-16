/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import { lstat } from 'node:fs/promises'
import { basename } from 'node:path'
import type { DroppedPathInfo } from '../shared/types'

/**
 * Describe a path that came from a native drag-and-drop operation.
 *
 * Electron hands the renderer a File-like object for every dragged item,
 * including directories. Reading a directory with FileReader fails on Windows
 * with a cryptic shell error, so the renderer asks the main process to inspect
 * the real path first and routes directories to the folder importer instead.
 */
export async function describeDroppedPath(path: string): Promise<DroppedPathInfo> {
  const name = basename(path) || path
  try {
    const info = await lstat(path)
    if (info.isSymbolicLink()) return { kind: 'symlink', name, size: info.size }
    if (info.isDirectory()) return { kind: 'directory', name, size: info.size }
    if (info.isFile()) return { kind: 'file', name, size: info.size }
    return { kind: 'other', name, size: info.size }
  } catch {
    return { kind: 'missing', name, size: 0 }
  }
}
