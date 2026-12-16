/* Copyright (c) 2026 GPROPHET LIMITED — SPDX-License-Identifier: BUSL-1.1  — Change Date: 2030-08-01 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { droppedFilesFromTransfer, transferHasFiles } from './droppedFiles.ts'

// Minimal DataTransfer stand-ins: the renderer helpers only read .files,
// .items (with kind + getAsFile) and .types.
function fakeFile(name: string): File {
  return { name, size: 0, type: '', readAsDataURL: () => {} } as unknown as File
}

function transfer(opts: {
  files?: File[]
  items?: Array<{ kind: string; getAsFile: () => File | null }>
  types?: string[]
}): DataTransfer {
  return {
    files: opts.files ?? [],
    items: opts.items ?? [],
    types: opts.types ?? [],
  } as unknown as DataTransfer
}

test('transferHasFiles accepts the Files type', () => {
  assert.equal(transferHasFiles(transfer({ types: ['Files'] })), true)
})

test('transferHasFiles accepts file-kinded items even when types lacks Files', () => {
  const item = { kind: 'file', getAsFile: () => fakeFile('Project Folder') }
  assert.equal(transferHasFiles(transfer({ types: ['text/plain'], items: [item] })), true)
})

test('transferHasFiles rejects a drag with no file payload', () => {
  assert.equal(transferHasFiles(transfer({ types: ['text/plain'] })), false)
  assert.equal(transferHasFiles(null), false)
})

test('droppedFilesFromTransfer prefers dataTransfer.files when present', () => {
  const direct = fakeFile('direct.txt')
  const fromItem = fakeFile('via-item.txt')
  const result = droppedFilesFromTransfer(transfer({
    files: [direct],
    items: [{ kind: 'file', getAsFile: () => fromItem }],
    types: ['Files'],
  }))
  assert.deepEqual(result.map(file => file.name), ['direct.txt'])
})

test('droppedFilesFromTransfer falls back to items when files is empty (dragged folder)', () => {
  const folder = fakeFile('Project Folder')
  const result = droppedFilesFromTransfer(transfer({
    files: [],
    items: [
      { kind: 'file', getAsFile: () => folder },
      { kind: 'string', getAsFile: () => null },
    ],
    types: ['Files'],
  }))
  assert.deepEqual(result.map(file => file.name), ['Project Folder'])
})
