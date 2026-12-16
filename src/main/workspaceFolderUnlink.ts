/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import { lstat, readdir, realpath, rm } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { assertWorkspacePathAllowed } from './workspaceAgentPolicy.ts'

/**
 * Delete exactly one imported folder's copy inside the workspace. The workspace
 * root itself, paths outside it and symbolic links are always refused, so
 * revoking one folder can never remove the other authorized folders.
 */
export async function unlinkWorkspaceFolderCopy(root: string, relativePath: string): Promise<void> {
  const value = relativePath.trim().replace(/\\/g, '/')
  if (!value || value === '.' || value === '/') {
    throw new Error('不能解除整个工作区，只能解除单个文件夹')
  }
  assertWorkspacePathAllowed(value)

  const canonicalRoot = await realpath(root)
  const target = resolve(canonicalRoot, value)
  const diff = relative(canonicalRoot, target)
  if (!diff || isAbsolute(diff) || diff === '..' || diff.startsWith(`..${sep}`)) {
    throw new Error('路径超出当前会话工作区')
  }

  const info = await lstat(target)
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error('只能解除已导入的文件夹')
  }
  await rm(target, { recursive: true, force: true })
}

/**
 * Revoke a link recorded before copy mappings existed. Falls back to the
 * uniquely named copy under `incoming/`; ambiguous names are refused rather
 * than guessing, so one folder can never delete another's copy.
 */
export async function unlinkLinkedFolder(root: string, sourcePath: string, relativePath?: string): Promise<void> {
  if (relativePath) return unlinkWorkspaceFolderCopy(root, relativePath)

  // Normalise Windows separators before taking the basename: a sourcePath
  // recorded on Windows (e.g. C:\Data\Proj) must resolve to "Proj" on POSIX
  // too, where a backslash is an ordinary character, not a path separator.
  const name = basename(sourcePath.trim().replace(/[\\/]+$/, '').replace(/\\/g, '/'))
  if (!name || name === '.' || name === '..') throw new Error('无法确定要解除的文件夹')
  assertWorkspacePathAllowed(name)

  const incoming = join(await realpath(root), 'incoming')
  let entries: string[] = []
  try {
    entries = await readdir(incoming)
  } catch {
    return
  }
  const matches = entries.filter(entry => entry === name || entry.startsWith(`${name} (`))
  if (matches.length === 0) return
  if (matches.length > 1) {
    throw new Error('检测到多个同名文件夹副本，无法确定对应关系；请重新添加该文件夹后再解除授权')
  }
  await unlinkWorkspaceFolderCopy(root, `incoming/${matches[0]}`)
}
