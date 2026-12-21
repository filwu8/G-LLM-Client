/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  extractReadableText,
  isThinPageExcerpt,
  resolvePageExcerpt,
  setPageTextRenderer
} from './webPageReader.ts'

test('extracts readable text and drops scripts and styles', () => {
  const html = '<html><head><style>.a{color:red}</style></head><body><h1>PICO Space Pro</h1><script>alert(1)</script><p>售价 3999 元，2026 年发售。</p></body></html>'
  const text = extractReadableText(html)

  assert.match(text, /PICO Space Pro/)
  assert.match(text, /3999/)
  assert.ok(!/alert\(1\)|color:red/.test(text))
})

test('a dynamic-rendering shell is detected as thin, a real article is not', () => {
  assert.equal(isThinPageExcerpt('PICO 首页 登录 注册 购物车'), true)
  assert.equal(isThinPageExcerpt(' '.repeat(20)), true)
  assert.equal(isThinPageExcerpt('PICO Space Pro 是一头显设备'.repeat(12)), false)
})

test('falls back to a rendered snapshot when the fetched page is only a shell', async () => {
  const shell = '<html><body><div id="root"></div><nav>首页 登录</nav></body></html>'
  const rendered = 'PICO Space Pro 产品页正文：售价 3999 元，搭载骁龙 XR2 Gen 2，2026 年 6 月发售。'.repeat(6)

  let receivedUrl = ''
  setPageTextRenderer(async (url) => {
    receivedUrl = url
    return rendered
  })
  try {
    const result = await resolvePageExcerpt(shell, 'https://www.picoxr.com/cn/products/pico-space-pro', 900)

    assert.equal(result.rendered, true)
    assert.match(result.text, /PICO Space Pro/)
    assert.match(result.text, /3999/)
    assert.equal(receivedUrl, 'https://www.picoxr.com/cn/products/pico-space-pro')
  } finally {
    setPageTextRenderer(undefined)
  }
})

test('a content-rich page is not sent to the renderer', async () => {
  const article = `<html><body><article>${'PICO Space Pro 参数详情与用户评测内容。'.repeat(20)}</article></body></html>`
  let calls = 0
  setPageTextRenderer(async () => {
    calls += 1
    return '不应被调用'
  })
  try {
    const result = await resolvePageExcerpt(article, 'https://example.com/review', 900)

    assert.equal(result.rendered, false)
    assert.equal(calls, 0)
    assert.match(result.text, /PICO Space Pro/)
  } finally {
    setPageTextRenderer(undefined)
  }
})

test('a failing renderer never loses the text already fetched', async () => {
  const shell = '<html><body><nav>首页</nav></body></html>'
  setPageTextRenderer(async () => {
    throw new Error('browser unavailable')
  })
  try {
    const result = await resolvePageExcerpt(shell, 'https://example.com', 900)

    assert.equal(result.rendered, false)
    assert.equal(result.text, '首页')
  } finally {
    setPageTextRenderer(undefined)
  }
})

test('without an injected renderer a thin shell stays thin instead of throwing', async () => {
  setPageTextRenderer(undefined)
  const result = await resolvePageExcerpt('<html><body><nav>首页</nav></body></html>', 'https://example.com', 900)

  assert.equal(result.rendered, false)
  assert.equal(result.text, '首页')
})
