/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import type { DroppedPathInfo, ClipboardAttachmentInput } from '@shared/types'

export type DroppedFileEntry =
  | { kind: 'file'; file: File }
  | { kind: 'directory'; path: string; name: string }
  | { kind: 'unsupported'; name: string }

/**
 * Resolve native drag-and-drop items before reading them. Windows Explorer
 * gives a directory a File-like object, and FileReader.readAsDataURL() on a
 * directory fails with "A requested file or directory could not be found at
 * the time an operation was processed." Ask the main process for the real path
 * first so directories can be routed to the folder importer instead.
 */
export async function classifyDroppedFiles(files: File[]): Promise<DroppedFileEntry[]> {
  return Promise.all(files.slice(0, 8).map(async (file): Promise<DroppedFileEntry> => {
    let path = ''
    let info: DroppedPathInfo | null = null
    try {
      path = window.gllm.pathForFile(file)
      if (path) info = await window.gllm.describeDroppedPath(path)
    } catch {
      info = null
    }
    if (info?.kind === 'directory') return { kind: 'directory', path, name: info.name }
    if (info && (info.kind === 'symlink' || info.kind === 'missing' || info.kind === 'other')) {
      return { kind: 'unsupported', name: info.name }
    }
    return { kind: 'file', file }
  }))
}

/**
 * Collect every dragged file-like item. Windows Explorer reports a dragged
 * directory through dataTransfer.items even when dataTransfer.files is empty;
 * relying on `.files` alone makes folders silently no-op. Fall back to items
 * so the drop handler never sees an empty list for a real folder drag.
 */
export function droppedFilesFromTransfer(transfer: DataTransfer | null | undefined): File[] {
  if (!transfer) return []
  const direct = Array.from(transfer.files ?? [])
  if (direct.length) return direct
  const fromItems = Array.from(transfer.items ?? [])
    .filter(item => item.kind === 'file')
    .map(item => item.getAsFile())
    .filter((file): file is File => Boolean(file))
  return fromItems
}

/** Whether a drag carries a file payload (files or file-kinded items). */
export function transferHasFiles(transfer: DataTransfer | null | undefined): boolean {
  if (!transfer) return false
  if (Array.from(transfer.types ?? []).includes('Files')) return true
  return Array.from(transfer.items ?? []).some(item => item.kind === 'file')
}

export async function droppedFileInputs(files: File[]): Promise<ClipboardAttachmentInput[]> {
  return Promise.all(files.slice(0, 8).map(async file => {
    if (file.size > 12 * 1024 * 1024) throw new Error('拖入文件上限为 12 MB；更大的文件请使用“添加文件” / Use Add files for files larger than 12 MB')
    const dataUrl = await new Promise<string>((fulfil, reject) => {
      const reader = new FileReader()
      reader.onload = () => fulfil(String(reader.result))
      reader.onerror = () => reject(reader.error ?? new Error('Cannot read file'))
      reader.readAsDataURL(file)
    })
    return { name: file.name, mimeType: file.type || 'application/octet-stream', kind: file.type.startsWith('image/') ? 'image' as const : 'file' as const, size: file.size, dataUrl }
  }))
}
