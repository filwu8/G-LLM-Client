/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, realpath, rm, stat } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { WorkspaceFolderImportResult } from '../shared/types'
import { assertWorkspacePathAllowed, isProtectedWorkspacePath } from './workspaceAgentPolicy.ts'

export const FOLDER_IMPORT_MAX_FILES = 1000
export const FOLDER_IMPORT_MAX_BYTES = 500 * 1024 * 1024

function isInside(root: string, target: string): boolean {
  const diff = relative(root, target)
  return !isAbsolute(diff) && diff !== '' && diff !== '..' && !diff.startsWith(`..${sep}`)
}

/**
 * Copy a whole folder into the workspace so file management happens at folder
 * level. Symlinks and protected paths are never followed; the original folder
 * is left untouched. A folder already inside the workspace is referenced
 * in place instead of being duplicated.
 */
export async function importWorkspaceFolder(root: string, source: string): Promise<WorkspaceFolderImportResult> {
  const canonicalRoot = await realpath(root)
  const sourceInfo = await lstat(source)
  if (!sourceInfo.isDirectory() || sourceInfo.isSymbolicLink()) {
    throw new Error('Only a regular folder can be imported')
  }
  const canonicalSource = await realpath(source)
  if (isInside(canonicalRoot, canonicalSource)) {
    const diff = relative(canonicalRoot, canonicalSource).split(sep).join('/')
    assertWorkspacePathAllowed(diff)
    // Already inside the workspace: this is not a new external folder link.
    return { relativePath: diff, fileCount: 0, skippedCount: 0, sourcePath: '' }
  }

  const name = basename(canonicalSource)
  assertWorkspacePathAllowed(name)
  const incoming = resolve(canonicalRoot, 'incoming')
  await mkdir(incoming, { recursive: true })
  if ((await lstat(incoming)).isSymbolicLink()) throw new Error('Import folder cannot be a symbolic link')

  let target = join(incoming, name)
  let created = false
  for (let index = 1; index < 10_000; index++) {
    try {
      await mkdir(target)
      created = true
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      target = join(incoming, `${name} (${index})`)
    }
  }
  if (!created) throw new Error('Too many folders with the same name')

  let fileCount = 0
  let skippedCount = 0
  let totalBytes = 0
  try {
    async function copyTree(from: string, to: string): Promise<void> {
      for (const item of await readdir(from, { withFileTypes: true })) {
        if (item.isSymbolicLink() || isProtectedWorkspacePath(item.name)) {
          skippedCount++
          continue
        }
        const childSource = join(from, item.name)
        const childTarget = join(to, item.name)
        if (item.isDirectory()) {
          await mkdir(childTarget)
          await copyTree(childSource, childTarget)
        } else if (item.isFile()) {
          const info = await stat(childSource)
          totalBytes += info.size
          if (totalBytes > FOLDER_IMPORT_MAX_BYTES) {
            throw new Error(`Folder import exceeds the ${Math.round(FOLDER_IMPORT_MAX_BYTES / 1024 / 1024)} MB limit`)
          }
          fileCount++
          if (fileCount > FOLDER_IMPORT_MAX_FILES) {
            throw new Error(`Folder import exceeds the ${FOLDER_IMPORT_MAX_FILES} file limit`)
          }
          await copyFile(childSource, childTarget, constants.COPYFILE_EXCL)
        } else {
          skippedCount++
        }
      }
    }
    await copyTree(canonicalSource, target)
  } catch (error) {
    await rm(target, { recursive: true, force: true })
    throw error
  }

  return {
    relativePath: relative(canonicalRoot, target).split(sep).join('/'),
    fileCount,
    skippedCount,
    sourcePath: canonicalSource
  }
}
