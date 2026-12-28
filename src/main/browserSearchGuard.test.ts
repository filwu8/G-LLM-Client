/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

async function readMainFile(name: string): Promise<string> {
  return readFile(fileURLToPath(new URL(`../main/${name}`, import.meta.url)), 'utf8')
}

test('both browser navigation entry points enforce the Google search guard', async () => {
  const cdp = await readMainFile('browserCdp.ts')
  assert.ok(cdp.includes('assertBrowserNavigationAllowed'), 'browser_window navigate must enforce the search guard')
  assert.ok(
    (cdp.match(/assertBrowserNavigationAllowed\(args\.url\)/gu) ?? []).length >= 2,
    'both prepareRaw and prepareLegacy navigate must be guarded'
  )

  const embedded = await readMainFile('agentBrowser.ts')
  assert.ok(embedded.includes('assertBrowserNavigationAllowed'), 'browser_action navigate must enforce the search guard')
})

test('browser tool descriptions steer research to built-in web_search', async () => {
  const policy = await readMainFile('browserCdpPolicy.ts')
  assert.ok(/web_search/u.test(policy), 'browser_window description must recommend built-in web_search')
  const desktopPolicy = await readMainFile('desktopToolPolicy.ts')
  assert.ok(/web_search/u.test(desktopPolicy), 'browser_action description must recommend built-in web_search')
  const agent = await readMainFile('workspaceAgent.ts')
  assert.ok(/web_search/u.test(agent), 'Agent must have built-in web_search available')
})
