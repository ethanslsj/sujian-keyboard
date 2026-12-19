import { expect, test, type Locator, type Page } from '@playwright/test'

const field = (page: Page) => page.getByRole('textbox', { name: '输入文字或公式' })
const key = (page: Page, id: string) => page.locator(`[data-key="${id}"]`)

async function center(element: Locator) {
  const box = (await element.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function start(page: Page, id: string) {
  const point = await center(key(page, id))
  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  return point
}

test.beforeEach(async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: '清空', exact: true }).click()
})

// Synthetic touches can be lifted independently. Dispatch directly to each captured key.
async function touches(page: Page, events: [string, number, 'down' | 'up' | 'cancel'][]) {
  await page.evaluate(steps => {
    for (const [id, pointerId, phase] of steps) {
      const button = document.querySelector<HTMLButtonElement>(`[data-key="${id}"]`)!
      const rect = button.getBoundingClientRect()
      const capture = button.setPointerCapture
      button.setPointerCapture = () => {}
      button.dispatchEvent(new PointerEvent(`pointer${phase}`, {
        pointerType: 'touch', pointerId, bubbles: true, cancelable: true,
        clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
      }))
      button.setPointerCapture = capture
    }
  }, events)
}

test('overlapping letter touches follow press order even with reversed releases', async ({ page }) => {
  await touches(page, [['n', 2, 'down'], ['i', 3, 'down'], ['i', 3, 'up'], ['n', 2, 'up']])
  expect(await field(page).textContent()).toBe('ni')
  await touches(page, [['h', 4, 'down'], ['a', 5, 'down'], ['h', 4, 'up'], ['a', 5, 'up']])
  await key(page, 'o').click()
  await expect(page.locator('.candidates button').first()).toHaveText('你好')
})

test('cancelling either thumb commits just the other letter and clears the queue', async ({ page }) => {
  await touches(page, [['n', 2, 'down'], ['i', 3, 'down'], ['i', 3, 'up'], ['n', 2, 'cancel']])
  await touches(page, [['a', 4, 'down'], ['s', 5, 'down'], ['s', 5, 'cancel'], ['a', 4, 'up']])
  await page.clock.runFor(500)
  await expect(field(page)).toHaveText('ia')
  await expect(page.locator('.alternates')).toHaveCount(0)
})

test('opening a long press menu releases later taps while keeping the symbol selectable', async ({ page }) => {
  await key(page, 'lang').click()
  await touches(page, [['a', 2, 'down'], ['i', 3, 'down'], ['i', 3, 'up']])
  await page.clock.runFor(500)
  await expect(field(page)).toHaveText('i')
  await expect(page.locator('.alternates .on')).toHaveText('@')
  await touches(page, [['a', 2, 'up']])
  await expect(field(page)).toHaveText('i@')
})

test('one-shot Shift applies only to the first of two reversed releases', async ({ page }) => {
  await key(page, 'lang').click()
  await key(page, 'shift').click()
  await touches(page, [['n', 2, 'down'], ['i', 3, 'down'], ['i', 3, 'up'], ['n', 2, 'up']])
  await expect(field(page)).toHaveText('Ni')
})

test('a shifted menu restores its default anywhere on the original key', async ({ page }) => {
  const point = await start(page, 'l')
  await page.clock.runFor(500)
  const active = page.locator('.alternates .on')
  const second = await center(page.locator('.alternates span').nth(1))
  await page.mouse.move(second.x, second.y)
  await expect(active).toHaveText('λ')
  await page.mouse.move(point.x + 12, point.y)
  await expect(active).toHaveText(')')
  await page.mouse.up()
  await expect(field(page)).toHaveText(')')
  const plus = await start(page, '+')
  await page.clock.runFor(500)
  await page.mouse.move(plus.x, plus.y + 65)
  await page.mouse.up()
  await expect(field(page)).toHaveText(')')
})

test('fast left swipe deletes one word even if the final movement is coalesced', async ({ page }) => {
  await key(page, 'lang').click()
  await field(page).pressSequentially('hello world')
  const point = await start(page, 'delete')
  await key(page, 'delete').evaluate(el => el.addEventListener('pointermove', e => e.stopPropagation(), { once: true }))
  await page.mouse.move(point.x - 42, point.y)
  await page.mouse.up()
  await page.clock.runFor(900)
  expect(await field(page).textContent()).toBe('hello ')
})

test('only vertical number swipes and horizontal word deletion activate their shortcuts', async ({ page }) => {
  await key(page, 'lang').click()
  for (const [id, dx, dy] of [['q', 3, -38], ['w', 0, 65], ['e', 40, 27]] as const) {
    const point = await start(page, id)
    if (id === 'w') await page.clock.runFor(500)
    await page.mouse.move(point.x + dx, point.y + dy)
    await page.mouse.up()
  }
  await expect(field(page)).toHaveText('12e')
  const point = await start(page, 'delete')
  await page.mouse.move(point.x - 36, point.y - 48)
  await page.mouse.up()
  await expect(field(page)).toHaveText('12')
})

test('unrelated pointer cancellation leaves repeat active and sliding away stops it', async ({ page }) => {
  await field(page).pressSequentially('1234567890')
  const point = await start(page, 'delete')
  await key(page, 'delete').dispatchEvent('pointercancel', { pointerId: 77, pointerType: 'touch' })
  await page.clock.runFor(550)
  await page.mouse.move(point.x, point.y - 90)
  const remaining = (await field(page).textContent())!
  expect(remaining.length).toBeGreaterThan(0)
  expect(remaining.length).toBeLessThan(9)
  await page.clock.runFor(900)
  await page.mouse.up()
  await expect(field(page)).toHaveText(remaining)
})

test('letter keys show non-Greek subHints without enabling vertical swipe, and long-press popups annotate non-Greek symbols only', async ({ page }) => {
  await expect(key(page, 'a').locator('.hint')).toHaveText('@')
  await expect(key(page, 'm').locator('.hint')).toHaveText('/')
  await expect(key(page, 'x').locator('.hint')).toHaveText('×')
  await expect(key(page, 'v').locator('.hint')).toHaveText('=')

  // Vertical swipe on home/bottom-row subHint must not trigger swipe-shortcut (still types letter).
  await key(page, 'lang').click()
  const aPoint = await start(page, 'a')
  await page.mouse.move(aPoint.x, aPoint.y + 42)
  await page.mouse.up()
  await expect(field(page)).toHaveText('a')

  // Long press on m: non-Greek ∞ has data-note="无穷", Greek μ has no data-note, and textContent stays pure.
  await start(page, 'm')
  await page.clock.runFor(500)
  const mItems = page.locator('.alternates span')
  await expect(mItems).toHaveText(['/', 'μ', '∞'])
  await expect(mItems.nth(1)).not.toHaveAttribute('data-note')
  await expect(mItems.nth(2)).toHaveAttribute('data-note', '无穷')
  await page.mouse.up()

  // Long press on x: non-Greek × and ² are annotated, Greek χ is unannotated.
  await start(page, 'x')
  await page.clock.runFor(500)
  const xItems = page.locator('.alternates span')
  await expect(xItems).toHaveText(['×', 'χ', '²'])
  await expect(xItems.nth(0)).toHaveAttribute('data-note', '乘号')
  await expect(xItems.nth(1)).not.toHaveAttribute('data-note')
  await expect(xItems.nth(2)).toHaveAttribute('data-note', '平方')
  await page.mouse.up()
})
