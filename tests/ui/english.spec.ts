import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '清空', exact: true }).click()
  await page.getByRole('button', { name: '中英文切换' }).click()
})

test('English prefixes and missing consonants are suggested without automatic replacement', async ({ page }) => {
  const field = page.getByRole('textbox', { name: '输入文字或公式' })
  const first = page.locator('.candidates button').first()
  await field.pressSequentially('Morn')
  await expect(first).toHaveText('Morning')
  await first.click()
  await field.pressSequentially(' keyb')
  await expect(first).toHaveText('keyboard')
  await field.pressSequentially(' thnks')
  await expect(first).toHaveText('thanks')
  await field.press('Space')
  await expect(field).toHaveText('Morning keyb thnks ')
})

test('learned completions respect capitalization and personal spellings override automatic corrections', async ({ page }) => {
  const field = page.getByRole('textbox', { name: '输入文字或公式' })
  const options = page.locator('.candidates button')
  await field.pressSequentially('worl')
  await expect(options.first()).toHaveText('world')
  await options.first().click()
  await field.pressSequentially(' Wo')
  await expect(options.first()).toHaveText('World')
  await expect(options.filter({ hasText: /^world$/i })).toHaveCount(1)
  await options.first().click()
  await field.pressSequentially(' Teh ')
  await expect(field).toHaveText('world World The ')
  await field.press('Backspace')
  await field.pressSequentially(' teh ')
  await expect(field).toHaveText('world World Teh teh ')
})
