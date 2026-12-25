import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page) => page.getByRole('textbox', { name: '输入文字或公式' })
const rows = (page: Page) => page.locator('.clip-paste')
const open = (page: Page) => button(page, '剪贴板历史').click()

async function enable(page: Page) {
  await open(page)
  await button(page, '开启剪贴板历史').click()
  await button(page, '返回键盘').click()
}

// Write only to the test page's event. Never use the host clipboard.
async function clipboard(page: Page, action: 'paste' | 'cut' | 'copy', text = '') {
  await field(page).evaluate((el, { action, text }) => {
    el.focus()
    const data = new DataTransfer()
    data.setData('text/plain', text)
    el.dispatchEvent(new ClipboardEvent(action, { bubbles: true, cancelable: true, clipboardData: data }))
  }, { action, text })
}

async function select(page: Page, start: number, length: number) {
  await field(page).evaluate((el, [start, length]) => {
    el.focus()
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!
    getSelection()!.setBaseAndExtent(text, start, text, start + length)
    document.dispatchEvent(new Event('selectionchange'))
  }, [start, length])
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sujian:started', 'true'))
  await page.goto('/')
})

test('operators stay in place across all math tabs including the formula list', async ({ page }) => {
  await button(page, '数理键盘').click()
  const strip = page.getByRole('group', { name: '常用数理符号' })
  const position = await strip.boundingBox()
  for (const tab of ['常用', '变量', '函数', '符号', '希腊', '单位', '模板', '公式']) {
    await button(page, tab).click()
    await expect(strip.locator('.legend')).toHaveText([...'+−×÷=()', 'xⁿ上标', 'xₙ下标'])
    expect(await strip.boundingBox()).toEqual(position)
  }
  for (const symbol of '(+−×÷)=') await strip.getByRole('button', { name: symbol, exact: true }).click()
  await expect(field(page)).toHaveText('(+−×÷)=')
  await open(page)
  await button(page, '返回键盘').click()
  await expect(button(page, '公式')).toHaveAttribute('aria-pressed', 'true')
})

test('variable keyboard types Latin letters, capitals and indices inside a fraction', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await field(page).pressSequentially('fenshi')
  await button(page, '模板 分式').click()
  await expect(button(page, '变量')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.math-board .letter')).toHaveCount(26)
  expect(await page.locator('.math-tabs').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  for (const name of ['大写切换', 'F', '=', 'm', 'a', '下一个公式空位', 'v', 'xₙ', 'ᵢ', '空格', '+', 'q']) {
    await button(page, name).click()
  }
  await expect(field(page)).toHaveText('(F=ma)/(vᵢ+q)')
  await button(page, '大写切换').dblclick()
  for (const name of ['R', 'T', '大写切换', 'p']) await button(page, name).click()
  await expect(field(page)).toHaveText('(F=ma)/(vᵢ+qRTp)')
  await expect(page.locator('.candidates')).toHaveCount(0)
  await button(page, '返回字母键盘').click()
  await field(page).pressSequentially('nihao')
  await expect(page.locator('.candidates button').first()).toHaveText('你好')
})

test('formula search fills LaTeX slots without leaving math or entering the query in the document', async ({ page }) => {
  await button(page, '数理键盘').click()
  await button(page, '切换数学输出格式').click()
  await button(page, '公式').click()
  await page.locator('.formula-search').click()
  const search = page.getByRole('search', { name: '查找公式' })
  for (const letter of 'frac') await search.getByRole('button', { name: letter, exact: true }).click()
  await expect(field(page)).toHaveText('')
  await search.getByRole('button', { name: '分式' }).click()
  await expect(field(page)).toHaveText('$\\frac{□}{□}$')
  for (const name of ['大写切换', 'Q', '+', 'r', '下一个公式空位', 'u', 'xⁿ', 'k']) await button(page, name).click()
  await expect(field(page)).toHaveText('$\\frac{Q + r}{u^{k}}$')
  await button(page, '返回字母键盘').click()
  await button(page, '清空').click()
  await field(page).pressSequentially('qiugen')
  await button(page, '公式 求根公式').click()
  await expect(field(page)).toHaveText('$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$')
})

test('indices stay active across math tabs, preserve case and exit cleanly', async ({ page }) => {
  await button(page, '数理键盘').click()
  for (const name of ['x', 'xₙ', 'i', '+', '1', 'xₙ', '+', '希腊', 'β', 'xₙ', '变量', 'ᵢ', '大写切换', 'B', '1', '空格', '+', 'p']) {
    await button(page, name).click()
  }
  await expect(field(page)).toHaveText('xᵢ₊₁+β_{iB1}+p')
  await expect(button(page, 'xₙ')).toHaveAttribute('aria-pressed', 'false')
  await field(page).pressSequentially('_j2 +r')
  await expect(field(page)).toHaveText('xᵢ₊₁+β_{iB1}+pⱼ₂+r')
  for (const name of ['公式', 'xₙ', 'ᵢ', '空格']) await button(page, name).click()
  await expect(field(page)).toHaveText('xᵢ₊₁+β_{iB1}+pⱼ₂+rᵢ')
})

test('LaTeX index exit stays in the fraction, backspace cancels an empty index', async ({ page }) => {
  await button(page, '数理键盘').click()
  await button(page, '切换数学输出格式').click()
  for (const name of ['模板', 'a⁄b', 'x', 'xₙ', 'i', '+', '1', '空格', '+', 'n', '下一个公式空位', 'y', 'xₙ', '退格']) {
    await button(page, name).click()
  }
  await expect(field(page)).toHaveText('$\\frac{x_{i+1} + n}{y}$')
  for (const name of ['xₙ', '变量', '大写切换', 'B', '1', 'xⁿ', '1', '空格', '+', 'k']) await button(page, name).click()
  await expect(field(page)).toHaveText('$\\frac{x_{i+1} + n}{y_{B1}^{1} + k}$')
})

test('long press on a parenthesis offers paired square and curly brackets', async ({ page }) => {
  await button(page, '数理键盘').click()
  await page.locator('.math-shortcuts [data-key="("]').hover()
  await page.mouse.down()
  await expect(page.locator('.alternates span')).toHaveText(['[', '{', '⟨', '（'])
  await page.mouse.up()
  await expect(field(page)).toHaveText('[]')
})

test('history starts off, ignores pre-enable events and disappears on reload', async ({ page }) => {
  await clipboard(page, 'paste', 'before')
  await enable(page)
  await clipboard(page, 'paste', 'after')
  await open(page)
  await expect(rows(page)).toHaveText(['after'])
  await page.reload()
  await open(page)
  await expect(button(page, '开启剪贴板历史')).toBeVisible()
  await button(page, '开启剪贴板历史').click()
  await expect(rows(page)).toHaveCount(0)
})

test('copy, cut and paste preserve different selections, deduplicate and replace only the selection', async ({ page }) => {
  await enable(page)
  await clipboard(page, 'paste', 'ABCDE')
  await select(page, 1, 2)
  await clipboard(page, 'copy')
  await clipboard(page, 'copy')
  await select(page, 3, 1)
  await clipboard(page, 'cut')
  await expect(field(page)).toHaveText('ABCE')
  await select(page, 1, 2)
  await open(page)
  await expect(rows(page)).toHaveText(['D', 'BC', 'ABCDE'])
  await rows(page).first().click()
  await expect(field(page)).toHaveText('ADE')
  await expect(page.locator('.clipboard-sheet')).toHaveCount(0)
})

test('pinned items survive eviction and are limited to five', async ({ page }) => {
  await enable(page)
  await clipboard(page, 'paste', 'keep')
  await open(page)
  await button(page, '固定第1条').click()
  await button(page, '返回键盘').click()
  for (let i = 0; i < 55; i++) await clipboard(page, 'paste', `item${i}`)
  await open(page)
  await expect(rows(page)).toHaveCount(50)
  await expect(page.getByText('50/50')).toBeVisible()
  await expect(rows(page).first()).toHaveText('keep')
  await expect(rows(page).last()).toHaveText('item6')
  for (let i = 2; i <= 6; i++) await button(page, `固定第${i}条`).click()
  await expect(page.locator('.clip-pin[aria-pressed="true"]')).toHaveCount(5)
  await expect(page.getByText('最多固定 5 条')).toBeVisible()
  await button(page, '取消固定第1条').click()
  await button(page, '删除第5条').click()
  await expect(rows(page)).toHaveCount(49)
  await expect(page.locator('.clip-pin[aria-pressed="true"]')).toHaveCount(4)
})

test('UTF-16 length limit skips oversized clips without truncating valid content', async ({ page }) => {
  await enable(page)
  const limit = '🌙'.repeat(2048)
  for (const value of ['', '   ', limit, limit + 'x']) await clipboard(page, 'paste', value)
  await open(page)
  await expect(rows(page)).toHaveText([limit])
  await expect(page.getByText('已跳过超过 4096 字符的内容')).toBeVisible()
  expect(await rows(page).locator('span').evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)
})

test('clear and disable both ask for confirmation and remove pins', async ({ page }) => {
  await enable(page)
  for (const action of ['清空', '关闭']) {
    await clipboard(page, 'paste', action)
    await open(page)
    await button(page, '固定第1条').click()
    await button(page, action + '剪贴板历史').click()
    await button(page, '取消').click()
    await expect(rows(page)).toHaveText([action])
    await button(page, action + '剪贴板历史').click()
    await button(page, '确认' + action).click()
    if (action === '关闭') await button(page, '开启剪贴板历史').click()
    await expect(rows(page)).toHaveCount(0)
    await button(page, '返回键盘').click()
  }
})

test('history pauses during incognito and stays out of the way during pinyin composition', async ({ page }) => {
  await enable(page)
  await clipboard(page, 'paste', 'normal')
  await button(page, '开启无痕输入').click()
  await clipboard(page, 'paste', 'private')
  await expect(button(page, '剪贴板历史')).toHaveCount(0)
  await button(page, '退出无痕输入').click()
  await field(page).pressSequentially('nihao')
  await expect(button(page, '剪贴板历史')).toHaveCount(0)
  await field(page).press('Space')
  await open(page)
  await expect(rows(page)).toHaveText(['normal'])
})

test('copies from Input Assistant and Preview mode are recorded in web clipboard history', async ({ page }) => {
  // Stub clipboard.writeText inside the page so the host clipboard is never touched.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    })
  })
  await enable(page)
  await clipboard(page, 'paste', 'x^2 + pi')

  // 1. Copy from Input Assistant (排版 -> x² + π)
  await button(page, '输入助手').click()
  await page.locator('dialog.panel').getByRole('button', { name: '复制', exact: true }).click()
  await button(page, '关闭').click()

  // 2. Copy selection inside Preview mode (排版预览)
  await button(page, '排版预览').click()
  await page.locator('.formatted-note').evaluate(el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const node = walker.nextNode()!
    const text = node.textContent || ''
    getSelection()!.setBaseAndExtent(node, 0, node, text.length)
    el.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true }))
  })
  await button(page, '笔记').click()

  await open(page)
  await expect(rows(page)).toHaveText(['x^2 + pi', 'x² + π'])
})
