import { chromium } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
const here = fileURLToPath(new URL('../../test-results/independent/', import.meta.url))
await mkdir(here, { recursive: true })
const browser = await chromium.launch({ headless: true, executablePath: process.env.SUJIAN_TEST_BROWSER || undefined })
const results = []
const cycles = +(process.argv[2] || 20)
const baseURL = process.env.SUJIAN_URL || 'http://127.0.0.1:4173'
const inputLength = +(process.env.SUJIAN_STRESS_LENGTH || 205)
const keyDelay = +(process.env.SUJIAN_STRESS_DELAY || 0)
for (let i = 1; i <= cycles; i++) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' })
  await context.addInitScript(() => { localStorage.clear(); localStorage.setItem('sujian:started', 'true') })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.stack))
  await page.goto(baseURL)
  const e = page.getByRole('textbox', { name: '输入文字或公式' })
  await e.focus()
  await page.keyboard.type('z'.repeat(inputLength), { delay: keyDelay })
  const pending = await e.textContent().catch(() => null)
  await page.locator('[data-key="enter"]').click().catch(() => {})
  const actual = await e.textContent().catch(() => null)
  const result = { cycle: i, pass: !errors.length && actual === 'z'.repeat(inputLength), pendingLength: pending?.length, committedLength: actual?.length, errors, dom: await page.evaluate(() => ({ selection: getSelection().toString(), anchorOffset: getSelection().anchorOffset, focusOffset: getSelection().focusOffset, state: document.querySelector('.keyboard-state')?.textContent, html: document.querySelector('.writing')?.innerHTML })).catch(() => null) }
  results.push(result)
  console.log(result.pass ? 'PASS' : 'FAIL', i, result.pendingLength, result.committedLength, errors.length)
  if (!result.pass) await page.screenshot({ path: path.join(here, `long-stress-${i}-failure.png`), fullPage: true })
  await context.close()
  await writeFile(path.join(here, process.env.SUJIAN_STRESS_REPORT || 'long-stress-results.json'), JSON.stringify({ cycles, baseURL, inputLength, keyDelay, results }, null, 2))
}
await browser.close()
console.log(JSON.stringify({ total: results.length, failed: results.filter(r => !r.pass).length }))

process.exitCode = results.some(result => !result.pass) ? 1 : 0
