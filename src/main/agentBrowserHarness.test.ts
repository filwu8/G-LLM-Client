/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const harnessPath = join(repoRoot, 'scripts', 'test-agent-browser.mjs')

test('the browser harness copies every runtime shared module it imports', async () => {
  const harness = await readFile(harnessPath, 'utf8')
  const listed = [...harness.matchAll(/'((?:main|shared)\/[A-Za-z0-9._-]+)'/g)].map((match) => match[1])
  const sharedSources = new Set(
    listed.filter((name) => name.startsWith('shared/')).map((name) => name.slice('shared/'.length))
  )
  assert.ok(sharedSources.has('approvalQuiet'), 'workspaceAgentPolicy imports approvalQuiet at runtime')
  assert.ok(sharedSources.has('serialTaskQueue'), 'windowControl imports serialTaskQueue at runtime')

  const missing: string[] = []
  for (const name of listed.filter((source) => source.startsWith('main/'))) {
    const path = join(repoRoot, 'src', `${name}.ts`)
    const parsed = ts.createSourceFile(path, await readFile(path, 'utf8'), ts.ScriptTarget.Latest, true)
    for (const statement of parsed.statements) {
      if (!ts.isImportDeclaration(statement) || statement.importClause?.isTypeOnly) continue
      if (!ts.isStringLiteral(statement.moduleSpecifier)) continue
      const specifier = statement.moduleSpecifier.text
      const dependency = specifier.match(/^\.\.\/shared\/([^'.]+)(?:\.ts)?$/)?.[1]
      if (dependency && !sharedSources.has(dependency)) missing.push(`${name} -> ${dependency}`)
    }
  }
  assert.deepEqual(missing, [])
})

test('the browser harness creates the shared directory on every platform', async () => {
  const harness = await readFile(harnessPath, 'utf8')
  assert.match(harness, /^  await mkdir\(join\(temporary, 'shared'\)\)$/m)
})

test('the browser harness fails fast when a copied module is missing', async () => {
  const harness = await readFile(harnessPath, 'utf8')
  assert.match(harness, /requires \$\{dependency\} but the harness did not copy it/)
})
