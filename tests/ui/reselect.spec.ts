import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const cursor = (page: Page) => page.getByRole('slider', { name: '拼音光标' })
const key = (page: Page, name: string) => page.locator(`[data-key="${name}"]`).click()
const reselect = (page: Page) => button(page, '重选上一个候选词')

async function note(page: Page) {
  await page.goto('/')
  await button(page, '清空').click()
  return page.getByRole('textbox', { name: '输入文字或公式' })
}

function uses(page: Page, text: string) {
  return page.evaluate(value => {
    const words: { text: string; uses: number }[] = JSON.parse(localStorage.getItem('sujian:words') || '[]')
    return words.find(word => word.text === value)?.uses ?? 0
  }, text)
}

test('reselect restores the original pinyin caret and the previous word frequency', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('nihao')
  await field.press('Space')
  await expect.poll(() => uses(page, '你好')).toBe(1)
  await field.pressSequentially('nihao')
  await field.press('ArrowLeft')
  await field.press('ArrowLeft')
  await button(page, '你好').click()
  await expect(field).toHaveText('你好你好')
  await expect.poll(() => uses(page, '你好')).toBe(2)
  await reselect(page).click()
  await expect(field).toHaveText('你好nihao')
  await expect(cursor(page)).toHaveText('nihao')
  await expect(cursor(page)).toHaveAttribute('aria-valuenow', '3')
  await expect.poll(() => uses(page, '你好')).toBe(1)
  await expect(reselect(page)).toHaveCount(0)
})

test('expanded filters reset on collapse and number keys choose from the displayed list', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('nihao')
  await button(page, '展开候选词').click()
  const choices = page.locator('.all-choices')
  await button(page, '整段').click()
  await expect(choices.getByText('你好', { exact: true })).toBeVisible()
  await expect(choices.getByText('你', { exact: true })).toHaveCount(0)
  await button(page, '首字').click()
  await expect(choices.getByText('你好', { exact: true })).toHaveCount(0)
  await button(page, '收起候选词').click()
  await expect(page.locator('.candidates button').first()).toHaveText('你好')
  await button(page, '展开候选词').click()
  await expect(button(page, '全部')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '首字').click()
  await expect(choices.locator('button').first()).toHaveText('你')
  await field.press('1')
  await expect(field).toHaveText('你hao')
  await expect(cursor(page)).toHaveText('hao')
  await button(page, '展开候选词').click()
  await button(page, '取消本次输入').click()
  await expect(field).toHaveText('你')
  await expect(cursor(page)).toHaveCount(0)
  await expect.poll(() => uses(page, '你')).toBe(1)
})

test('a long custom candidate wraps and remains selectable at 320px', async ({ page }) => {
  const phrase = '今天的实验数据已经整理完毕请大家核对记录并及时反馈'
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(text => {
    localStorage.setItem('sujian:words', JSON.stringify([{ code: 'jintian', text, uses: 1, manual: true }]))
  }, phrase)
  const field = await note(page)
  await field.pressSequentially('jintian')
  await button(page, '展开候选词').click()
  const candidate = button(page, phrase)
  await expect(candidate).toBeInViewport({ ratio: 1 })
  expect(await candidate.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
  await candidate.click()
  await expect(field).toHaveText(phrase)
  await reselect(page).click()
  await expect(cursor(page)).toHaveText('jintian')
})

async function session(page: Page, id: number) {
  await page.evaluate(id => window.sujianSession?.({ id, secret: false, privateField: false, latin: false,
    numeric: false, numberKeys: '', action: '换行', voiceEligible: true, clipboardEligible: true }), id)
  await page.waitForFunction(id => Reflect.get(window, 'activeEditor') === id, id)
}

async function typeKeys(page: Page, text: string) {
  for (const letter of text) await key(page, letter)
}

// Drain only editing commands so a second edit, delete or cursor move fails the assertion.
const changes = (page: Page) => page.evaluate(() => Reflect.get(window, 'changes').splice(0))

async function restoreRequest(page: Page, expected: string, id = 8): Promise<number> {
  const sent = await changes(page)
  expect(sent).toEqual([{ type: 'restore', id, request: expect.any(Number), expected, text: '' }])
  return sent[0].request
}

function reply(page: Page, request: number, success: boolean, id = 8) {
  return page.evaluate(data => window.sujianRestored?.(data.id, data.request, data.success), { id, request, success })
}

test.describe('IME restore acknowledgements', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 290 })
    await page.addInitScript(() => {
      const changes: unknown[] = []
      Object.assign(window, { changes, SujianHost: { post(raw: string) {
        if (!raw.startsWith('{')) return
        const message = JSON.parse(raw)
        if (message.type === 'voiceConfig') Reflect.set(window, 'activeEditor', message.id)
        if (['move', 'select', 'delete', 'edit', 'text', 'restore'].includes(message.type)) changes.push(message)
      } } })
    })
    await page.goto('/#ime')
    await page.waitForFunction(() => typeof window.sujianSession === 'function')
    await session(page, 8)
  })

  test('backspace after 2048 characters restores only the correction and waits to unlearn', async ({ page }) => {
    const prefix = 'A'.repeat(2048)
    await button(page, '语音听写').click()
    await page.evaluate(text => window.sujianVoice?.({ id: 8, phase: 'review', text }), prefix)
    await button(page, '确认输入').click()
    expect(await changes(page)).toEqual([expect.objectContaining({ type: 'edit', text: prefix })])
    await typeKeys(page, 'nihap')
    await page.locator('.candidates button').filter({ hasText: /你好.*纠错/ }).click()
    expect(await changes(page)).toEqual([expect.objectContaining({ type: 'edit', text: '你好', left: 0, right: 0 })])
    await expect.poll(() => uses(page, '你好')).toBe(1)
    await key(page, 'delete')
    const request = await restoreRequest(page, '你好')
    expect(await uses(page, '你好')).toBe(1)
    await reply(page, request, true)
    await expect(cursor(page)).toHaveText('nihap')
    await expect.poll(() => uses(page, '你好')).toBe(0)
    expect(await changes(page)).toEqual([])
  })

  test('host rejection clears the remaining pinyin and keeps the selected character learned', async ({ page }) => {
    await typeKeys(page, 'nihao')
    await button(page, '展开候选词').click()
    await button(page, '首字').click()
    await button(page, '你').click()
    await expect(cursor(page)).toHaveText('hao')
    expect(await changes(page)).toEqual([expect.objectContaining({ type: 'edit', text: '你' })])
    await expect.poll(() => uses(page, '你')).toBe(1)
    await reselect(page).click()
    const request = await restoreRequest(page, '你')
    await reply(page, request, false)
    await expect(cursor(page)).toHaveCount(0)
    await expect(reselect(page)).toHaveCount(0)
    await typeKeys(page, 'ma')
    await expect(cursor(page)).toHaveText('ma')
    expect(await uses(page, '你')).toBe(1)
    expect(await changes(page)).toEqual([])
  })

  test('a quick space after reselect commits once and counts only the new choice', async ({ page }) => {
    await typeKeys(page, 'nihao')
    await key(page, 'space')
    await changes(page)
    await reselect(page).click()
    const request = await restoreRequest(page, '你好')
    await key(page, 'space')
    expect(await changes(page)).toEqual([])
    await reply(page, request, true)
    expect(await changes(page)).toEqual([expect.objectContaining({ type: 'edit', text: '你好' })])
    await expect.poll(() => uses(page, '你好')).toBe(1)
    await reselect(page).click()
    const again = await restoreRequest(page, '你好')
    await typeKeys(page, 'ma')
    await key(page, 'space')
    await reply(page, again, true)
    expect(await changes(page)).toEqual([expect.objectContaining({ type: 'edit', text: '你好吗' })])
    await expect.poll(() => uses(page, '你好')).toBe(0)
  })

  test('a rejected restore keeps new letters without committing the old candidate again', async ({ page }) => {
    await typeKeys(page, 'nihao')
    await key(page, 'space')
    await changes(page)
    await reselect(page).click()
    const request = await restoreRequest(page, '你好')
    await button(page, '你好').click()
    await typeKeys(page, 'ma')
    expect(await changes(page)).toEqual([])
    await reply(page, request, false)
    await expect(cursor(page)).toHaveText('ma')
    expect(await changes(page)).toEqual([])
    expect(await uses(page, '你好')).toBe(1)
  })

  test('a missing reply releases queued typing and a late success is ignored', async ({ page }) => {
    await page.clock.install()
    await typeKeys(page, 'nihao')
    await key(page, 'space')
    await changes(page)
    await reselect(page).click()
    const request = await restoreRequest(page, '你好')
    await typeKeys(page, 'zaijian')
    await page.clock.fastForward(2300)
    await expect(cursor(page)).toHaveText('zaijian')
    await reply(page, request, true)
    await expect(cursor(page)).toHaveText('zaijian')
    expect(await uses(page, '你好')).toBe(1)
    expect(await changes(page)).toEqual([])
  })

  test('reselect between identical characters targets the one to the left', async ({ page }) => {
    await typeKeys(page, 'ni')
    await button(page, '你').click()
    const space = (await page.locator('[data-key="space"]').boundingBox())!
    const x = space.x + space.width / 2
    const y = space.y + space.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 11, y)
    await page.mouse.up()
    await typeKeys(page, 'ni')
    await button(page, '你').click()
    expect(await changes(page)).toEqual([
      expect.objectContaining({ type: 'edit', text: '你' }),
      expect.objectContaining({ type: 'select', start: -1, end: -1 }),
      expect.objectContaining({ type: 'edit', text: '你', left: 0, right: 0 }),
    ])
    await reselect(page).click()
    const request = await restoreRequest(page, '你')
    await reply(page, request, true)
    await expect(cursor(page)).toHaveText('ni')
    await expect.poll(() => uses(page, '你')).toBe(1)
    expect(await changes(page)).toEqual([])
  })

  test('a late acknowledgement cannot resolve the next editor’s pending restore', async ({ page }) => {
    await typeKeys(page, 'nihao')
    await button(page, '你好').click()
    await expect.poll(() => uses(page, '你好')).toBe(1)
    await changes(page)
    await reselect(page).click()
    const oldRequest = await restoreRequest(page, '你好')
    await session(page, 9)
    await typeKeys(page, 'ni')
    await button(page, '你').click()
    await expect.poll(() => uses(page, '你')).toBe(1)
    await changes(page)
    await reselect(page).click()
    const newRequest = await restoreRequest(page, '你', 9)
    await reply(page, oldRequest, false, 8)
    await reply(page, newRequest, true, 9)
    await expect(cursor(page)).toHaveText('ni')
    await expect.poll(() => uses(page, '你')).toBe(0)
    expect(await uses(page, '你好')).toBe(1)
    expect(await changes(page)).toEqual([])
  })
})
