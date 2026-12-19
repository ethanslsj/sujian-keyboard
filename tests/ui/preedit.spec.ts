import { expect, test, type Locator, type Page } from '@playwright/test'

async function note(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: '清空', exact: true }).click()
  return page.getByRole('textbox', { name: '输入文字或公式' })
}

const cursor = (page: Page) => page.getByRole('slider', { name: '拼音光标' })
const key = (page: Page, name: string) => page.locator(`[data-key="${name}"]`).click()

function selectText(root: Locator, start: number, end: number) {
  return root.evaluate((el, offsets) => {
    const point = (target: number): [Node, number] => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) {
        const length = node.textContent!.length
        if (target <= length) return [node, target]
        target -= length
      }
      return [el, el.childNodes.length]
    }
    const range = new Range()
    const [startNode, startOffset] = point(offsets.start)
    const [endNode, endOffset] = point(offsets.end)
    range.setStart(startNode, startOffset)
    range.setEnd(endNode, endOffset)
    const selection = getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  }, { start, end })
}

test('tap the pinyin strip, correct one letter, and restore the cursor on undo', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('nixao')
  const code = page.locator('.preedit-code')
  const box = (await code.boundingBox())!
  await code.click({ position: { x: box.width * 3 / 5, y: box.height / 2 } })
  await expect(cursor(page)).toHaveAttribute('aria-valuenow', '3')
  await key(page, 'delete')
  await key(page, 'h')
  await expect(field.locator('.pending')).toHaveText('nihao')
  await expect(page.locator('.candidates button').first()).toHaveText('你好')
  await field.press('Space')
  await expect(field).toHaveText('你好')
  await field.press('Control+z')
  await expect(cursor(page)).toHaveText('nihao')
  await expect(cursor(page)).toHaveAttribute('aria-valuenow', '3')
  await field.press('Control+z')
  await expect(cursor(page)).toHaveText('niao')
  await field.press('Control+y')
  await expect(cursor(page)).toHaveText('nihao')
  await field.press('Control+y')
  await expect(field).toHaveText('你好')
})

test('edit with hardware arrows, Delete and a separator between existing characters', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('12')
  await field.press('ArrowLeft')
  await field.pressSequentially('xixan')
  await field.press('Home')
  await field.press('Backspace')
  await field.press('End')
  await field.press('Delete')
  await expect(field).toHaveText('1xixan2')
  for (let i = 0; i < 3; i++) await field.press('ArrowLeft')
  await field.press('Delete')
  await field.pressSequentially("''")
  await expect(cursor(page)).toHaveText("xi'an")
  await field.press('ArrowRight')
  await expect(cursor(page)).toHaveAttribute('aria-valuenow', '4')
  await field.press('Space')
  await expect(field).toHaveText('1西安2')
})

test('long preedit text scrolls to the caret and can be edited directly in the note', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const field = await note(page)
  const raw = 'woxiangshuruyigeshuxuegongshi'
  await field.pressSequentially(raw)
  expect(await cursor(page).evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  await field.press('Home')
  expect(await cursor(page).evaluate(el => el.scrollLeft)).toBe(0)
  await field.locator('.pending').evaluate(el => getSelection()!.collapse(el.firstChild, 4))
  await expect(cursor(page)).toHaveAttribute('aria-valuenow', '4')
  await field.press('x')
  await expect(cursor(page)).toHaveText('woxixangshuruyigeshuxuegongshi')
  await field.press('Backspace')
  await field.press('End')
  await expect(page.locator('.preedit-caret')).toBeInViewport()
  await field.press('Space')
  await expect(field).toHaveText('我想输入一个数学公式')
})

test('a fast swipe without a move event and a held backspace stay inside the preedit', async ({ page }) => {
  await page.clock.install()
  const field = await note(page)
  await field.pressSequentially('1ni')
  const space = page.locator('[data-key="space"]')
  const box = (await space.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await space.evaluate(el => el.addEventListener('pointermove', e => e.stopPropagation(), { once: true }))
  await page.mouse.move(box.x + box.width / 2 - 10, box.y + box.height / 2)
  await page.mouse.up()
  await expect(cursor(page)).toHaveAttribute('aria-valuenow', '1')
  await field.press('End')
  await page.locator('[data-key="delete"]').hover()
  await page.mouse.down()
  await page.clock.runFor(1250)
  await page.mouse.up()
  await expect(field).toHaveText('1')
  await expect(cursor(page)).toHaveCount(0)
})

test('IME arrows and a space swipe edit only the pending text until a candidate is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 290 })
  await page.addInitScript(() => {
    const changes: unknown[] = []
    Object.assign(window, { changes, SujianHost: { post(raw: string) {
      if (!raw.startsWith('{')) return
      const message = JSON.parse(raw)
      if (['move', 'select', 'delete', 'edit', 'text'].includes(message.type)) changes.push(message)
    } } })
  })
  await page.goto('/#ime')
  await page.waitForFunction(() => typeof window.sujianSession === 'function')
  await page.evaluate(() => window.sujianSession?.({ id: 8, secret: false, privateField: false, latin: false,
    numeric: false, numberKeys: '', action: '换行', voiceEligible: true, clipboardEligible: true }))
  const changes = () => page.evaluate(() => Reflect.get(window, 'changes'))
  for (const letter of 'niao') await key(page, letter)
  const space = (await page.locator('[data-key="space"]').boundingBox())!
  await page.mouse.move(space.x + space.width / 2, space.y + space.height / 2)
  await page.mouse.down()
  await page.mouse.move(space.x + space.width / 2 - 20, space.y + space.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(cursor(page)).toHaveAttribute('aria-valuenow', '2')
  await page.getByRole('button', { name: '拼音光标左移' }).click()
  await expect(cursor(page)).toHaveAttribute('aria-valuenow', '1')
  await page.getByRole('button', { name: '拼音光标右移' }).click()
  await key(page, 'h')
  await expect(cursor(page)).toHaveText('nihao')
  expect(await changes()).toEqual([])
  await key(page, 'space')
  expect(await changes()).toEqual([expect.objectContaining({ type: 'edit', id: 8, text: '你好', left: 0, right: 0 })])
  await page.evaluate(() => Reflect.set(window, 'changes', []))
  for (const letter of 'ni') await key(page, letter)
  await key(page, 'delete')
  await key(page, 'delete')
  expect(await changes()).toEqual([])
  await expect(cursor(page)).toHaveCount(0)
})

test('Escape or clearing a preedit restores replaced text and selection', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('红苹果')
  await selectText(field, 1, 3)
  await field.pressSequentially('nihao')
  await field.press('Escape')
  await expect(field).toHaveText('红苹果')
  await expect.poll(() => field.evaluate(el => getSelection()!.toString())).toBe('苹果')
  await field.pressSequentially('nihao')
  for (let i = 0; i < 5; i++) await field.press('Backspace')
  await expect(field).toHaveText('红苹果')
  await expect.poll(() => field.evaluate(el => getSelection()!.toString())).toBe('苹果')
  await field.press('Control+z')
  await expect(field).toHaveText('红苹')
  await expect.poll(() => field.evaluate(el => getSelection()!.toString())).toBe('')
})

test('paired Chinese brackets skip the existing closer after pinyin selection', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('[nihao] (nihao)')
  await expect(field).toHaveText('【你好】 （你好）')
})

test('Chinese punctuation follows the chosen word after a digit', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('3dian,')
  await expect(field).toHaveText('3点，')
  await field.pressSequentially('3.14')
  await expect(field).toHaveText('3点，3.14')
})

test('a LaTeX command typed after pinyin starts a separate composition', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('nihao\\alpha')
  await field.press('Space')
  await expect(field).toHaveText('你好$\\alpha$')
})

test('uppercase letter commits multi-letter pinyin while keeping single-letter and literal prefixes', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('woshiP')
  await expect(field).toHaveText('我是P')
  await field.press('Space')
  await field.pressSequentially('pH')
  await expect(field).toHaveText('我是P pH')
  await field.press('Space')
  await field.pressSequentially('macO')
  await expect(field).toHaveText('我是P pH macO')
})

test('editing one line preserves unchanged line DOM nodes across typing and newlines', async ({ page }) => {
  const field = await note(page)
  await field.pressSequentially('111')
  await field.press('Enter')
  await field.pressSequentially('222')
  await field.press('Enter')
  await field.pressSequentially('333')
  await expect(field).toHaveText('111\n222\n333')

  await page.evaluate(() => {
    const lines = document.querySelectorAll('.writing > .line')
    ;(window as unknown as Record<string, Element>).__firstLine = lines[0]
    ;(window as unknown as Record<string, Element>).__lastLine = lines[2]
  })

  for (let i = 0; i < 4; i++) await field.press('ArrowLeft')
  await field.pressSequentially('nihao')
  await field.press('Space')
  await expect(field).toHaveText('111\n222你好\n333')

  const preserved = await page.evaluate(() => {
    const lines = document.querySelectorAll('.writing > .line')
    const w = window as unknown as Record<string, Element>
    return lines[0] === w.__firstLine && lines[2] === w.__lastLine
  })
  expect(preserved).toBe(true)

  await field.press('Enter')
  await field.pressSequentially('444')
  await expect(field).toHaveText('111\n222你好\n444\n333')
  const preservedAfterNewline = await page.evaluate(() => {
    const lines = document.querySelectorAll('.writing > .line')
    const w = window as unknown as Record<string, Element>
    return lines[0] === w.__firstLine && lines[3] === w.__lastLine
  })
  expect(preservedAfterNewline).toBe(true)
})

