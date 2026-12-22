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

test('the format string previews and animates into its global address before printf', async ({page}) => {
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto('./')
  await page.locator('.cm-content').first().click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('int main(){printf("Result: %d",42);return 0;}')
  await page.getByTitle('Simulate',{exact:true}).click()
  await page.getByLabel('Playback speed').selectOption('0.5')
  const step = page.getByRole('button',{name:'Step forward',exact:true})
  await step.click()
  await step.click()
  const active = page.locator('.cm-reduction[data-active=true]').first()
  await expect(active).toHaveText('"Result: %d"')
  // Check each animation frame. Playwright's assertion backoff can skip
  // the entire outgoing span during the one-second preview delay.
  await page.waitForFunction(() =>
    document.querySelector('.cm-reduction[data-active=true] .cm-outgoing')?.textContent === '"Result: %d"',
    undefined, {polling:'raf',timeout:5000})
  await expect(active).toHaveText(/^0x[0-9a-f]+$/i)
  await expect(page.locator('.operation')).toContainText('global memory')
})
