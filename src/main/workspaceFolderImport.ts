/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import { lstat, realpath } from "node:fs/promises"
import { isAbsolute, relative, sep } from "node:path"
import type { WorkspaceFolderImportResult } from "../shared/types"
import { assertWorkspacePathAllowed } from "./workspaceAgentPolicy.ts"

/**
 * Authorize an existing folder for in-place read/write access. Nothing is
 * copied into the session workspace: the agent addresses the original files
 * by their absolute path, which is recorded on the conversation so the grant
 * can be revoked per folder. Symlinks and protected names are refused.
 */
export async function authorizeWorkspaceFolder(root: string, source: string): Promise<WorkspaceFolderImportResult> {
  const canonicalRoot = await realpath(root)
  const info = await lstat(source)
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Only a regular folder can be authorized")
  const canonicalSource = await realpath(source)
  if ((await lstat(canonicalSource)).isSymbolicLink()) throw new Error("Authorized folder cannot be a symbolic link")
  const diff = relative(canonicalRoot, canonicalSource)
  const inside = !isAbsolute(diff) && diff !== ".." && !diff.startsWith(".." + sep)
  assertWorkspacePathAllowed(inside ? diff : canonicalSource)
  return {
    relativePath: inside ? diff.split(sep).join("/") : "",
    fileCount: 0,
    skippedCount: 0,
    sourcePath: inside ? "" : canonicalSource
  }
}

/** Backward-compatible name used by the existing IPC boundary. */
export const importWorkspaceFolder = authorizeWorkspaceFolder
