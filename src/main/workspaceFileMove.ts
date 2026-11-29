/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { lstat } from 'node:fs/promises'

/**
 * Refuse to move onto an existing target. The `move_file` tool description
 * promises "不覆盖已有目标", but POSIX `rename(2)` silently overwrites a
 * non-empty destination, so the existence check must happen before rename.
 * `target` is already resolved and symlink-checked by `resolveWritable`.
 */
export async function assertMoveTargetVacant(target: string): Promise<void> {
  const exists = await lstat(target).then(
    () => true,
    (error) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
  )
  if (exists) throw new Error('目标已存在，不覆盖；请先删除目标或改用其他文件名')
}
