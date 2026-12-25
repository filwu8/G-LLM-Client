/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { readFile, readdir } from 'node:fs/promises'
import ts from 'typescript'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const localeFiles = ['zh-CN.json', 'en-US.json']
const assistantPresetLocaleFiles = ['en-US.json']

function flattenKeys(value, prefix = '') {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return child && typeof child === 'object' && !Array.isArray(child) ? flattenKeys(child, path) : [path]
  })
}

const locales = await Promise.all(
  localeFiles.map(async (file) => ({
    file,
    value: JSON.parse(await readFile(resolve(root, 'src/shared/locales', file), 'utf8'))
  }))
)

const referenceKeys = new Set(flattenKeys(locales[0].value))
let failed = false

async function checkSourceKeys(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) { await checkSourceKeys(path); continue }
    if (!/\.(ts|tsx)$/.test(entry.name) || /\.(test|integration)\./.test(entry.name)) continue
    const source = ts.createSourceFile(path, await readFile(path, 'utf8'), ts.ScriptTarget.Latest, true)
    const visit = node => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)
        && ['t', 'mainT', 'storageT'].includes(node.expression.text)
        && node.arguments[0] && ts.isStringLiteral(node.arguments[0])
        && !referenceKeys.has(node.arguments[0].text)) {
        failed = true
        console.error(`${path}: missing translation ${node.arguments[0].text}`)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
}
await checkSourceKeys(resolve(root, 'src'))

for (const locale of locales.slice(1)) {
  const keys = new Set(flattenKeys(locale.value))
  const missing = [...referenceKeys].filter((key) => !keys.has(key))
  const extra = [...keys].filter((key) => !referenceKeys.has(key))

  if (missing.length || extra.length) {
    failed = true
    console.error(`${locale.file}: missing [${missing.join(', ')}], extra [${extra.join(', ')}]`)
  }
}

const providerTemplateSource = await readFile(resolve(root, 'src/shared/providers.ts'), 'utf8')
const providerTemplateIds = [...providerTemplateSource.matchAll(/id:\s*'([a-z0-9-]+)'/g)].map((match) => match[1])
for (const locale of locales) {
  const templates = locale.value?.provider?.templates ?? {}
  const missing = providerTemplateIds.flatMap((id) =>
    ['name', 'description'].filter((field) => typeof templates[id]?.[field] !== 'string').map((field) => `${id}.${field}`)
  )
  if (missing.length) {
    failed = true
    console.error(`${locale.file}: missing provider template translations [${missing.join(', ')}]`)
  }
}

const assistantPresetSource = await readFile(resolve(root, 'src/shared/assistantPresets.ts'), 'utf8')
const assistantPresetIds = [...assistantPresetSource.matchAll(/preset\(\r?\n\s*'([^']+)'/g)].map((match) => match[1])
const assistantPresetIdSet = new Set(assistantPresetIds)

for (const file of assistantPresetLocaleFiles) {
  const catalog = JSON.parse(
    await readFile(resolve(root, 'src/shared/locales/assistant-presets', file), 'utf8')
  )
  const catalogIds = Object.keys(catalog)
  const missing = assistantPresetIds.filter((id) => !catalog[id])
  const extra = catalogIds.filter((id) => !assistantPresetIdSet.has(id))
  const incomplete = catalogIds.filter((id) =>
    !['name', 'title', 'description'].every((field) => typeof catalog[id]?.[field] === 'string' && catalog[id][field].trim())
  )

  if (missing.length || extra.length || incomplete.length) {
    failed = true
    console.error(
      `assistant-presets/${file}: missing [${missing.join(', ')}], extra [${extra.join(', ')}], incomplete [${incomplete.join(', ')}]`
    )
  }
}

if (failed) process.exit(1)
console.log(
  `Validated ${referenceKeys.size} translation keys across ${localeFiles.length} locales and ${assistantPresetIds.length} assistant presets.`
)
