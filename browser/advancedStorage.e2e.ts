import { expect, test, type Page } from '@playwright/test'

async function runAndRewind(page: Page, name: string, result: number) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('./')
  await button('Browse examples').click()
  await page.getByLabel('Search examples').fill(name)
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  await button('Open example').click()
  await page.getByTitle('Simulate', {exact:true}).click()
  await page.getByLabel('Playback speed').selectOption('16')
  await button('Play').click()
  await expect(page.locator('.operation')).toContainText('main returned ' + result)
  await button('Step backward').click()
  return button
}

test('inspect a reassigned callback and jump to its definition without changing execution', async ({page}) => {
  const button = await runAndRewind(page, 'Function pointers', 4)
  await page.locator('.storage-tabs').getByRole('button', { name:'Pointers' }).click()
  const target = button('Show definition of subtract')
  await expect(target).toContainText('int subtract(int, int)')
  const position = await page.locator('.track output').textContent()
  await target.click()
  await expect(page.locator('.execution-active').filter({hasText:'subtract'}).first()).toBeVisible()
  await expect(page.locator('.track output')).toHaveText(position!)
})

test('narrow-screen record field navigation preserves byte offsets and padding', async ({page}) => {
  await page.setViewportSize({width:375,height:800})
  const button = await runAndRewind(page, 'Struct padding', 20)
  const score = page.locator('.record-field').filter({hasText:'s.score'})
  await expect(score).toContainText('95')
  await score.click()
  await expect(button('Memory')).toHaveAttribute('aria-pressed','true')
  await expect(score).toContainText('+4')
  await expect(score).toContainText('5F 00 00 00')
  await expect(page.locator('.padding-row')).toContainText('3 B')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
