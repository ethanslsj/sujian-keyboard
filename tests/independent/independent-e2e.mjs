import { chromium } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import path from 'node:path'
import { readFile } from 'node:fs/promises'

const here = fileURLToPath(new URL('../../test-results/independent/', import.meta.url))
const browser = await chromium.launch({ headless: true, executablePath: process.env.SUJIAN_TEST_BROWSER || undefined })
const baseURL = process.env.SUJIAN_URL || 'http://127.0.0.1:4173'
const results = []
const filter = process.argv.slice(2).join('|')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
await mkdir(here, { recursive: true })

async function open(options = {}) {
  const context = await browser.newContext({ viewport: options.viewport || { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block', ...options.context })
  await context.addInitScript(({ storage, blocked }) => {
    if (blocked) {
      for (const method of ['getItem', 'setItem', 'removeItem']) Object.defineProperty(Storage.prototype, method, { value() { throw new DOMException('Denied', 'SecurityError') } })
    } else {
      localStorage.clear()
      localStorage.setItem('sujian:started', 'true')
      for (const [key, value] of Object.entries(storage || {})) localStorage.setItem('sujian:' + key, JSON.stringify(value))
    }
    window.__testInjection = false
  }, { storage: options.storage, blocked: options.blocked })
  if (options.init) await context.addInitScript(options.init)
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  if (options.route) await options.route(page)
  await page.goto(baseURL)
  return { context, page, errors }
}
const editor = page => page.getByRole('textbox', { name: '输入文字或公式' })
const text = page => editor(page).textContent()
const key = (page, id) => page.locator(`button[data-key=${JSON.stringify(id)}]`).first()
async function press(page, id) { await key(page, id).click() }
async function typing(page, value) { await editor(page).focus(); await page.keyboard.type(value) }
async function paste(page, value) {
  await editor(page).evaluate((el, value) => {
    el.focus()
    const data = new DataTransfer(); data.setData('text/plain', value)
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  }, value)
}
async function select(page, start, end = start) {
  await editor(page).evaluate((el, [start, end]) => {
    el.focus()
    const point = offset => {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let n
      while ((n = w.nextNode())) {
        if (offset <= n.length) return [n, offset]
        offset -= n.length
      }
      return [el, el.childNodes.length]
    }
    const range = new Range()
    range.setStart(...point(start)); range.setEnd(...point(end))
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  }, [start, end])
  await wait(30)
}
async function expectText(page, expected) { assert.equal(await text(page), expected) }
async function closePanel(page) { await page.getByRole('button', { name: '关闭', exact: true }).click() }
async function dictionary(page) { await page.getByRole('button', { name: '词库管理', exact: true }).click() }
async function math(page, tab) {
  await page.getByRole('button', { name: '数理键盘', exact: true }).click()
  if (tab) await page.getByRole('button', { name: tab, exact: true }).click()
}
function noErrors(errors) { assert.deepEqual(errors, [], 'uncaught page errors') }
async function test(id, group, name, fn, options = {}) {
  if (filter && !new RegExp(filter).test(id + ' ' + name)) return
  let fixture
  const start = performance.now()
  try {
    fixture = await open(options)
    const details = await fn(fixture)
    noErrors(fixture.errors)
    results.push({ id, group, name, pass: true, ms: Math.round(performance.now() - start), details: details || '' })
    console.log('PASS', id, name)
  } catch (error) {
    const screenshot = path.join(here, `${id}-failure.png`)
    await fixture?.page.screenshot({ path: screenshot, fullPage: true }).catch(() => {})
    const result = { id, group, name, pass: false, ms: Math.round(performance.now() - start), error: String(error.stack || error), pageErrors: fixture?.errors, screenshot }
    results.push(result)
    console.log('FAIL', id, name, '\n', String(error.message).slice(0, 1500))
  } finally { await fixture?.context.close() }
  await writeFile(path.join(here, 'results.json'), JSON.stringify({ at: new Date().toISOString(), baseURL, results }, null, 2))
}

await test('S01', 'Storage', 'corrupt JSON falls back and typing works', async ({ page }) => {
  await editor(page).waitFor(); await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
}, { init: () => { localStorage.setItem('sujian:settings', '{'); localStorage.setItem('sujian:words', '{'); localStorage.setItem('sujian:draft', '{') } })

await test('S02', 'Storage', 'incorrect settings types fall back to boolean defaults', async ({ page }) => {
  await page.getByRole('button', { name: '键盘设置', exact: true }).click()
  assert.equal(await page.getByRole('switch', { name: '智能纠错', exact: true }).getAttribute('aria-checked'), 'true')
  assert.equal(await page.getByRole('switch', { name: '按键音', exact: true }).getAttribute('aria-checked'), 'false')
  await closePanel(page); await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
}, { storage: { settings: { correct: 'false', sound: 1, keepDraft: [], dark: {} } } })

await test('S03', 'Storage', 'non-string saved draft does not crash application', async ({ page }) => {
  await editor(page).waitFor(); await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
  await page.screenshot({ path: path.join(here, 'S03-fixed.png'), fullPage: true })
}, { storage: { settings: { keepDraft: true }, draft: { text: 'broken' } } })

await test('S04', 'Storage', 'all localStorage operations unavailable retains session typing', async ({ page }) => {
  await editor(page).waitFor(); await page.getByRole('button', { name: '清空', exact: true }).click()
  await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
  await dictionary(page)
  await page.getByText('本地存储不可用，设置和词库仅在本次页面内有效。').waitFor()
}, { blocked: true })

await test('S05', 'Storage', 'settings stored as primitive value retains safe defaults', async ({ page }) => {
  await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
}, { storage: { settings: 7, words: { invalid: true } } })

await test('I01', 'Input', 'switch language commits raw composition and subsequent English at same caret', async ({ page }) => {
  await typing(page, 'nihao'); await press(page, 'lang'); await expectText(page, 'nihao')
  assert.equal(await page.locator('.pending').count(), 0)
  await typing(page, 'ABC'); await expectText(page, 'nihaoABC')
})

await test('I02', 'Input', 'switch math commits phrase and preserves one-letter variable', async ({ page }) => {
  await typing(page, 'nihao'); await math(page); await expectText(page, '你好')
  await press(page, 'abc'); await typing(page, 'x'); await math(page); await press(page, 'x²'); await expectText(page, '你好x²')
})

await test('I03', 'Input', 'selection change cancels composition without losing raw text', async ({ page }) => {
  await paste(page, '前缀 '); await typing(page, 'nihao'); await select(page, 0, 2); await typing(page, 'x'); await page.keyboard.press('Enter')
  await expectText(page, 'x nihao')
})

await test('I04', 'Input', 'selection replacement survives language and math switches', async ({ page }) => {
  await paste(page, 'alpha beta gamma'); await select(page, 6, 10); await press(page, 'lang')
  await typing(page, 'B'); await expectText(page, 'alpha B gamma')
  await select(page, 6, 7); await math(page); await press(page, '√'); await expectText(page, 'alpha √(B) gamma')
})

await test('I05', 'Input', 'mixed sentence and punctuation commit at expected boundaries', async ({ page }) => {
  await typing(page, 'wozaiyongpythonbiancheng'); await page.keyboard.press(','); await expectText(page, '我在用Python编程，')
  await typing(page, 'nihaohelloworld'); await press(page, 'space'); await expectText(page, '我在用Python编程，你好hello world')
})

await test('I06', 'Input', 'pinyin longer than 192 safely retains literal input', async ({ page }) => {
  const raw = 'z'.repeat(205); const start = performance.now(); await typing(page, raw); await press(page, 'enter'); await expectText(page, raw)
  await press(page, 'delete'); await expectText(page, raw.slice(0, -1))
  assert.ok(performance.now() - start < 15000, 'bounded long-input work')
  await page.screenshot({ path: path.join(here, 'I06-long-input.png'), fullPage: true })
  return `205 letters + Enter + delete: ${Math.round(performance.now() - start)}ms`
})

await test('I07', 'Input', 'apostrophe syllable boundaries and literal Enter do not alter content', async ({ page }) => {
  await typing(page, "xi'an"); await press(page, 'space'); await expectText(page, '西安')
  await press(page, '，'); await typing(page, 'unknownzzzz'); await press(page, 'enter'); await expectText(page, '西安，unknownzzzz')
})

await test('I08', 'Input', 'grapheme backspace and forward-delete remove complete emoji', async ({ page }) => {
  await paste(page, 'A👨‍👩‍👧‍👦áB'); await select(page, 1); await page.keyboard.press('Delete'); await expectText(page, 'AáB')
  await select(page, 3); await press(page, 'delete'); await expectText(page, 'AB')
})

await test('I09', 'Input', 'undo of candidate and raw pinyin restores whole composition', async ({ page }) => {
  await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
  await page.getByRole('button', { name: '撤销', exact: true }).click(); await expectText(page, 'nihao')
  await page.getByRole('button', { name: '撤销', exact: true }).click(); await expectText(page, '')
  await page.getByRole('button', { name: '重做', exact: true }).click(); await expectText(page, 'nihao')
})

await test('I10', 'Input', 'native composition synchronizes multiline DOM and following input caret', async ({ page }) => {
  await editor(page).evaluate(el => {
    el.focus(); el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }))
    el.innerHTML = '<div>原生中文</div><div>第二行👨‍👩‍👧‍👦</div>'
    const range = new Range(); range.selectNodeContents(el); range.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(range)
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data: '中文' }))
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '中文' }))
  })
  await expectText(page, '原生中文\n第二行👨‍👩‍👧‍👦')
  await press(page, 'delete'); await expectText(page, '原生中文\n第二行')
  await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '原生中文\n第二行你好')
  return 'Synthetic composition events exercise synchronization; native platform IME remains untested.'
})

await test('I11', 'Input', 'pasted CRLF normalizes newlines and selection replacement preserves suffix', async ({ page }) => {
  await paste(page, '一\r\n二\r三\n四'); await expectText(page, '一\n二\n三\n四')
  await select(page, 2, 5); await paste(page, '新\r\n段'); await expectText(page, '一\n新\n段\n四')
})

await test('I12', 'Input', 'expanded partial candidate leaves exact pinyin remainder until committed', async ({ page }) => {
  await typing(page, 'nihao'); await page.getByRole('button', { name: '展开候选词', exact: true }).click()
  await page.locator('.all-choices button').filter({ hasText: /^你$/ }).click(); await expectText(page, '你hao')
  await press(page, 'lang'); await expectText(page, '你hao'); await typing(page, 'X'); await expectText(page, '你haoX')
})

await test('M01', 'Math', 'nested Unicode templates keep next-slot selection usable', async ({ page }) => {
  await math(page, '模板'); await press(page, 'a⁄b')
  const first = await text(page); assert.ok(first.includes('□'))
  await press(page, '√'); await press(page, '1')
  await page.getByRole('button', { name: '下一个公式空位', exact: true }).click(); await press(page, '2')
  const actual = await text(page); assert.ok(actual.includes('√(1)') && actual.includes('2') && !actual.includes('□'), actual)
  await page.screenshot({ path: path.join(here, 'M01-fixed.png'), fullPage: true })
})

await test('M02', 'Math', 'nested LaTeX template has one dollar wrapper and fills slots', async ({ page }) => {
  await math(page, '模板'); await page.getByRole('button', { name: '切换数学输出格式', exact: true }).click()
  await press(page, 'a⁄b'); await press(page, '√'); await press(page, '1')
  await page.getByRole('button', { name: '下一个公式空位', exact: true }).click(); await press(page, '2')
  await expectText(page, '$\\frac{\\sqrt{1}}{2}$')
})

await test('M03', 'Math', 'Tab and Shift+Tab wrap placeholder selection', async ({ page }) => {
  await math(page, '模板'); await press(page, '矩阵')
  const before = await text(page); assert.equal([...before].filter(c => c === '□').length, 4)
  await editor(page).focus(); await page.keyboard.press('Shift+Tab'); await typing(page, '9')
  assert.ok((await text(page)).lastIndexOf('9') > (await text(page)).lastIndexOf('□'))
  await page.keyboard.press('Tab'); await typing(page, '1'); assert.ok((await text(page)).indexOf('1') < (await text(page)).indexOf('□'))
})

await test('M04', 'Math', 'superscript and subscript selection transform and exit on space', async ({ page }) => {
  await paste(page, 'n12'); await select(page, 1, 3); await math(page); await press(page, 'xⁿ'); await expectText(page, 'n¹²')
  await select(page, 3); await press(page, 'xₙ'); await press(page, '1'); await press(page, 'space'); await press(page, '2'); await expectText(page, 'n¹²₁2')
})

await test('M05', 'Math', 'paired brackets remove together and closing bracket is skipped', async ({ page }) => {
  await math(page); await press(page, '('); await expectText(page, '()'); await press(page, 'delete'); await expectText(page, '')
  await press(page, '('); await press(page, '1'); await press(page, ')'); await expectText(page, '(1)')
})

await test('M06', 'Math', 'command completions preserve selection and nested wrapper', async ({ page }) => {
  await typing(page, '\\fr'); await press(page, 'space'); await expectText(page, '$\\frac{□}{□}$')
  await typing(page, '\\sq'); await press(page, 'space'); assert.equal((await text(page)).split('$').length - 1, 2)
  assert.ok((await text(page)).includes('\\sqrt{□}'))
})

await test('W01', 'Words/privacy', 'malformed and empty dictionary imports preserve existing entries', async ({ page }) => {
  await dictionary(page)
  await page.getByRole('textbox', { name: '词条', exact: true }).fill('边界词条'); await page.getByRole('textbox', { name: '拼音', exact: true }).fill('bjct')
  await page.getByRole('button', { name: '添加词条', exact: true }).click()
  for (const contents of ['{', '[]', 'null', '{"__proto__":{"polluted":true}}']) {
    await page.locator('input[type=file]').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(contents) })
    await page.getByText('无法导入，请使用素键或轻键导出的 JSON 词库文件').waitFor()
    assert.equal(await page.locator('.word-row').count(), 1)
  }
})

await test('W02', 'Words/privacy', 'hostile imported text renders inert and invalid entries are discarded', async ({ page }) => {
  await dictionary(page)
  const payload = JSON.stringify([{ code: 'xss', text: '<img src=x onerror="window.__testInjection=true">', manual: true }, { code: 'bad9', text: 'bad' }, null, { code: 'a', text: 'x'.repeat(61) }, { code: 'safe', text: '安全词' }])
  await page.locator('input[type=file]').setInputFiles({ name: 'hostile.json', mimeType: 'application/json', buffer: Buffer.from(payload) })
  await page.getByText('合并完成，现有 2 个词条').waitFor()
  assert.equal(await page.locator('.word-row img').count(), 0); assert.equal(await page.evaluate(() => window.__testInjection), false)
  await closePanel(page); await typing(page, 'xss'); await press(page, 'space')
  assert.equal(await editor(page).locator('img').count(), 0); assert.ok((await text(page)).includes('<img'))
})

await test('W03', 'Words/privacy', 'oversized dictionary import rejects without freezing', async ({ page }) => {
  await dictionary(page)
  await page.locator('input[type=file]').setInputFiles({ name: 'too-large.json', mimeType: 'application/json', buffer: Buffer.from(' '.repeat(2_000_001)) })
  await page.getByText('无法导入，请使用素键或轻键导出的 JSON 词库文件').waitFor(); assert.equal(await page.locator('.word-row').count(), 0)
})

await test('W04', 'Words/privacy', 'incognito content and history do not enter saved draft or words', async ({ page }) => {
  await typing(page, 'nihao'); await press(page, 'space'); await wait(300)
  const previous = await page.evaluate(() => ({ draft: localStorage.getItem('sujian:draft'), words: localStorage.getItem('sujian:words') }))
  await page.getByRole('button', { name: '开启无痕输入', exact: true }).click(); await expectText(page, '')
  await typing(page, 'PRIVATEsecret2233'); await press(page, 'space'); await wait(300)
  assert.equal(await page.getByRole('button', { name: '输入助手', exact: true }).isDisabled(), true)
  assert.deepEqual(await page.evaluate(() => ({ draft: localStorage.getItem('sujian:draft'), words: localStorage.getItem('sujian:words') })), previous)
  await page.getByRole('button', { name: '退出无痕输入', exact: true }).click(); await expectText(page, '你好')
  assert.equal(await page.getByRole('button', { name: '撤销', exact: true }).isDisabled(), true)
  await page.getByRole('button', { name: '开启无痕输入', exact: true }).click(); await expectText(page, '')
}, { storage: { settings: { keepDraft: true } } })

await test('W05', 'Words/privacy', 'manual dictionary priority and deletion immediately affect candidates', async ({ page }) => {
  await dictionary(page)
  await page.getByRole('textbox', { name: '词条', exact: true }).fill('西安自定义'); await page.getByRole('textbox', { name: '拼音', exact: true }).fill('xian')
  await page.getByRole('button', { name: '添加词条', exact: true }).click(); await closePanel(page)
  await typing(page, 'xian'); assert.equal(await page.locator('.candidates button').first().textContent(), '西安自定义')
  await press(page, 'delete'); await press(page, 'delete'); await press(page, 'delete'); await press(page, 'delete')
  await dictionary(page); await page.getByRole('button', { name: '删除西安自定义', exact: true }).click(); await closePanel(page)
  await typing(page, 'xian'); assert.equal(await page.locator('.candidates button').first().textContent(), '先')
})

await test('E01', 'Extension', 'network failure leaves core typing functional then retry enables pack', async ({ page }) => {
  let fail = true
  await page.route('**/dictionaries/extended.json.gz', route => fail ? route.abort('failed') : route.continue())
  await dictionary(page); await page.getByRole('button', { name: '下载并启用', exact: true }).click()
  await page.getByRole('button', { name: '重新下载', exact: true }).waitFor(); await closePanel(page)
  await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
  fail = false; await dictionary(page); await page.getByRole('button', { name: '重新下载', exact: true }).click()
  await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor({ timeout: 30000 })
})

await test('E02', 'Extension', 'corrupt downloaded pack rejects then clean retry succeeds', async ({ page }) => {
  let corrupt = true
  await page.route('**/dictionaries/extended.json.gz', route => corrupt ? route.fulfill({ status: 200, body: 'broken' }) : route.continue())
  await dictionary(page); await page.getByRole('button', { name: '下载并启用', exact: true }).click()
  await page.getByText('词库文件不完整，请重新下载').waitFor()
  corrupt = false; await page.getByRole('button', { name: '重新下载', exact: true }).click()
  await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor({ timeout: 30000 })
})

await test('E03', 'Extension', 'corrupt cached pack can recover using visible redownload action', async ({ page }) => {
  await page.evaluate(async () => { const c = await caches.open('sujian-dictionary-v1'); await c.put(new URL('./dictionaries/extended.json.gz', document.baseURI).href, new Response('broken', { status: 200 })) })
  await page.reload(); await dictionary(page); await page.getByText('本地扩展词库已损坏，已停用。请重新下载，基础输入不受影响').waitFor()
  await page.getByRole('button', { name: '重新下载', exact: true }).click()
  await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor({ timeout: 12000 })
  await page.screenshot({ path: path.join(here, 'E03-fixed.png'), fullPage: true })
})

await test('E04', 'Extension', 'cached pack restores offline then removal preserves core and removes cache', async ({ page, context }) => {
  await dictionary(page); await page.getByRole('button', { name: '下载并启用', exact: true }).click()
  await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor({ timeout: 30000 })
  await page.route('**/dictionaries/extended.json.gz', route => route.abort('internetdisconnected'))
  await page.reload(); await dictionary(page); await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor({ timeout: 30000 })
  await page.getByRole('button', { name: '移除扩展包', exact: true }).click(); await page.getByRole('button', { name: '下载并启用', exact: true }).waitFor()
  assert.equal(await page.evaluate(async () => (await caches.keys()).includes('sujian-dictionary-v1')), false)
  await closePanel(page); await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
  return 'Pack request blocked after initial download; shell remains online for reload.'
})

await test('E05', 'Extension', 'unavailable cache storage permits transient extension use', async ({ page }) => {
  await dictionary(page); await page.getByRole('button', { name: '下载并启用', exact: true }).click()
  await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor({ timeout: 30000 })
  await page.getByText('扩展词库已启用；此环境仅在本次打开期间保留').waitFor()
}, { init: () => { Object.defineProperty(window, 'caches', { get() { throw new DOMException('Denied', 'SecurityError') } }) } })

await test('E06', 'Extension', 'installed shell and extension restore with full browser network offline', async ({ page, context }) => {
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await dictionary(page); await page.getByRole('button', { name: '下载并启用', exact: true }).click()
  await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor({ timeout: 30000 })
  await context.setOffline(true); await page.reload(); await editor(page).waitFor()
  await typing(page, 'limancaixiang'); await page.locator('.candidates').getByRole('button', { name: '黎曼猜想', exact: true }).waitFor({ timeout: 30000 })
  await press(page, 'space'); await expectText(page, '黎曼猜想')
  await dictionary(page); await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor()
  await context.setOffline(false)
}, { context: { serviceWorkers: 'allow' } })

await test('E07', 'Extension', 'same-length corrupted pack fails checksum then retries cleanly', async ({ page }) => {
  const original = await readFile(new URL('../../public/dictionaries/extended.json.gz', import.meta.url))
  const damaged = Buffer.from(original); damaged[100] ^= 1
  let corrupt = true
  await page.route('**/dictionaries/extended.json.gz', route => corrupt ? route.fulfill({ status: 200, body: damaged }) : route.continue())
  await dictionary(page); await page.getByRole('button', { name: '下载并启用', exact: true }).click()
  await page.getByText('词库校验失败，请重新下载').waitFor()
  corrupt = false; await page.getByRole('button', { name: '重新下载', exact: true }).click()
  await page.getByRole('button', { name: '移除扩展包', exact: true }).waitFor({ timeout: 30000 })
})

await test('E08', 'Extension', 'unsupported decompression reports error while core typing remains usable', async ({ page }) => {
  await dictionary(page); await page.getByRole('button', { name: '重新下载', exact: true }).click()
  await page.getByText('当前浏览器不支持压缩词库，请使用新版 Chrome、Edge 或 Safari').waitFor()
  await closePanel(page); await typing(page, 'nihao'); await press(page, 'space'); await expectText(page, '你好')
}, { init: () => { delete window.DecompressionStream } })

await test('P01', 'Pointer', 'cancelled long press emits no alternate and next tap works', async ({ page }) => {
  const a = key(page, 'a'); const r = await a.boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down()
  await wait(440); await page.locator('.alternates').waitFor()
  await a.dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', bubbles: true }); await page.mouse.up()
  await expectText(page, ''); assert.equal(await page.locator('.alternates').count(), 0)
  await press(page, 'a'); await expectText(page, 'a')
})

await test('P02', 'Pointer', 'long press digit and accented alternate insert only one item', async ({ page }) => {
  const q = key(page, 'q'); let r = await q.boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await wait(430); await page.mouse.up(); await expectText(page, '1')
  const a = key(page, 'a'); r = await a.boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await wait(430)
  const rect = await page.locator('.alternates span').nth(3).boundingBox(); await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2); await page.mouse.up(); await expectText(page, '1á')
})

await test('P03', 'Pointer', 'cancelled repeat delete stops and next normal tap deletes once', async ({ page }) => {
  await paste(page, 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz')
  const d = key(page, 'delete'); const r = await d.boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await wait(560)
  await d.dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', bubbles: true }); await page.mouse.up(); const stopped = await text(page); await wait(500); await expectText(page, stopped)
  await press(page, 'delete'); await expectText(page, stopped.slice(0, -1))
})

await test('P04', 'Pointer', 'space swipe moves caret without adding a space', async ({ page }) => {
  await paste(page, 'abcd'); const s = key(page, 'space'); const r = await s.boundingBox(); const x = r.x + r.width / 2; const y = r.y + r.height / 2
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 18, y, { steps: 2 }); await page.mouse.up(); await press(page, 'lang'); await typing(page, 'X'); await expectText(page, 'abXcd')
})

await test('P05', 'Pointer', 'vertical swipe top letter emits digit without pinyin', async ({ page }) => {
  const q = key(page, 'q'); const r = await q.boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2 - 30); await page.mouse.up(); await expectText(page, '1')
})

await test('P06', 'Pointer', 'lost pointer capture dismisses alternate and stops repeat timer', async ({ page }) => {
  const a = key(page, 'a'); const r = await a.boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down()
  await wait(430); await page.locator('.alternates').waitFor()
  await a.evaluate(el => el.releasePointerCapture(1)); await page.mouse.move(r.x + r.width / 2 + 1, r.y + r.height / 2); await page.mouse.up()
  await expectText(page, ''); assert.equal(await page.locator('.alternates').count(), 0)
  await press(page, 'a'); await expectText(page, 'a')
})

for (const [id, viewport, dark] of [
  ['V01', { width: 320, height: 568 }, false], ['V02', { width: 360, height: 480 }, true], ['V03', { width: 844, height: 390 }, true], ['V04', { width: 740, height: 320 }, false], ['V05', { width: 280, height: 653 }, true],
]) await test(id, 'Viewport', `${viewport.width}x${viewport.height} ${dark ? 'dark' : 'light'} keys accessible`, async ({ page }) => {
  await press(page, 'n'); await press(page, 'i'); await press(page, 'h'); await press(page, 'a'); await press(page, 'o'); await press(page, 'space'); await expectText(page, '你好')
  const measures = await page.evaluate(() => {
    const keyboard = document.querySelector('.keyboard').getBoundingClientRect(); const root = document.documentElement
    return { width: innerWidth, height: innerHeight, keyboard: { x: keyboard.x, y: keyboard.y, right: keyboard.right, bottom: keyboard.bottom }, horizontal: root.scrollWidth - root.clientWidth, vertical: root.scrollHeight - root.clientHeight }
  })
  assert.ok(measures.keyboard.right <= viewport.width + 1 && measures.keyboard.x >= -1, JSON.stringify(measures))
  assert.ok(measures.keyboard.bottom <= viewport.height + 1, JSON.stringify(measures))
  assert.ok(measures.horizontal <= 1, JSON.stringify(measures))
  await page.screenshot({ path: path.join(here, `${id}.png`), fullPage: true })
  return measures
}, { viewport, storage: { settings: { dark } } })

await browser.close()
console.log(JSON.stringify({ total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass).length }))
process.exitCode = results.some(r => !r.pass) ? 1 : 0
