/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { assertMoveTargetVacant } from './workspaceFileMove.ts'

test('move refuses a target that already exists, files and directories alike', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gllm-move-'))
  t.after(() => rm(dir, { recursive: true, force: true }))

  // 目标不存在时应放行（不抛错）。
  await assertMoveTargetVacant(join(dir, 'vacant.txt'))

  // 已存在的普通文件：POSIX rename(2) 会静默覆盖，这里必须拒绝。
  const existingFile = join(dir, 'existing.txt')
  await writeFile(existingFile, '内容', 'utf8')
  await assert.rejects(assertMoveTargetVacant(existingFile), /目标已存在/)

  // 已存在的目录同理。
  const existingDir = join(dir, 'sub')
  await mkdir(existingDir)
  await assert.rejects(assertMoveTargetVacant(existingDir), /目标已存在/)
})
