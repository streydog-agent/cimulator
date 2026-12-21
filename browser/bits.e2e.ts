import { expect, test, type Page } from '@playwright/test'

async function open(page: Page, name: string) {
  await page.goto('./')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Browse examples').click()
  await page.getByLabel('Search examples').fill(name)
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  await button('Open example').click()
  await page.getByTitle('Simulate', { exact: true }).click()
  await expect(page.locator('.operation')).toContainText('Ready')
  return button
}

test('inspect promoted mask operands, rewind and replay the result', async ({ page }) => {
  const button = await open(page, 'Bit masks')
  const diagram = page.getByRole('group', { name: 'AND bits' })
  for (let i = 1; i <= 12; i++) {
    await button('Step forward').click()
    await expect(page.locator('.track output')).toContainText(i + ' / ')
    if (await diagram.count()) break
  }
  await expect(diagram).toContainText('42 & 15 = 10')
  await expect(diagram.locator('[data-result=true]')).toHaveText('00001010')
  await button('Bits 31–24').click()
  await expect(diagram.locator('[data-result=true]')).toHaveText('00000000')
  await page.locator('.bit-conversion summary').first().click()
  await expect(page.locator('.bit-conversion').first()).toContainText('Zero extension')
  await button('Step backward').click()
  await expect(diagram).toHaveCount(0)
  await button('Step forward').click()
  await expect(diagram).toContainText('42 & 15 = 10')
})

test('inspect a 64-bit high bit and its memory offset on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const button = await open(page, 'Integer widths')
  await page.getByLabel('Playback speed').selectOption('16')
  await button('Play').click()
  await expect(page.locator('.operation')).toContainText('main returned 247')
  await button('Step backward').click()
  await page.locator('.storage-address').filter({hasText:'long long top'}).click()
  const detail = page.getByRole('group', { name: 'Integer bits' })
  await expect(detail).toContainText('0x8000000000000000')
  await detail.getByRole('button', { name: 'Byte +7, bits 63–56' }).click()
  await expect(detail.locator('.bit-row').last()).toHaveText('10000000')
  await expect(detail).toContainText('−9223372036854775808')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
