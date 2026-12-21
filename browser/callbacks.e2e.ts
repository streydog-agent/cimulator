import { expect, test } from '@playwright/test'

test('choose a callback lesson by keyboard and rewind its inline resolution', async ({ page }) => {
  await page.goto('./')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Browse examples').press('Enter')
  const search = page.getByLabel('Search examples')
  await search.fill('missing lesson 999')
  await expect(page.getByText(/No matches/)).toBeVisible()
  await search.fill('Function pointers')
  await page.getByRole('dialog').getByRole('button', { name: 'Function pointers', exact: true }).press('Enter')
  await button('Open example').press('Enter')
  await page.getByTitle('Simulate', { exact: true }).click()
  await expect(page.locator('.operation')).toContainText('Ready')
  for (let i = 0; i < 12; i++) {
    await button('Step forward').click()
    await expect(page.locator('.track output')).toContainText((i + 1) + ' / ')
    if ((await page.locator('.operation').innerText()).includes('Resolved function pointer')) break
  }
  const line = page.locator('.cm-line').filter({ hasText: 'int first' })
  await expect(line).toContainText('add(2, 3)')
  await button('Step backward').click()
  await expect(line).toContainText('op(2, 3)')
  await button('Step forward').click()
  await expect(line).toContainText('add(2, 3)')
  await button('Step forward').click()
  await expect(page.locator('.operation')).toContainText('Called add')
})
