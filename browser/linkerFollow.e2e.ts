import { expect, test } from '@playwright/test'

test('linker follow visits the caller declaration before the definition in both views', async ({page}) => {
  await page.goto('./')
  const button = (name: string) => page.getByRole('button',{name,exact:true})
  await page.locator('nav').getByText('Headers',{exact:true}).click()
  await button('Simulate').click()
  const follow = page.getByRole('checkbox',{name:'Linker follow'})
  await expect(follow).not.toBeChecked()
  await follow.check()
  const hints = page.locator('.cm-implicit-extern')
  const focus = page.locator('.cm-content .execution-active')
  for (const expanded of [true,false]) {
    if (!expanded) await button('Unexpanded').click()
    await expect(follow).toBeChecked()
    await expect(hints).toHaveCount(expanded ? 2 : 0)
    // Declare and initialize score, enter main, then follow the call.
    for (let i = 0; i < 4; i++) await button('Step forward').click()
    const call = 'add_points(2)' // BONUS has already been evaluated.
    await expect(focus).toHaveText(call)
    await button('Step forward').click()
    await expect(page.locator('.operation')).toContainText('Linker follow')
    await expect(focus).toHaveText(expanded ? 'void add_points(int points);' : '#include "score.h"')
    await button('Step forward').click()
    await expect(focus).toHaveText('void add_points(int points)')
    await expect(page.locator('.execution .location').first()).toContainText('score.c')
    await button('Step backward').click()
    await expect(page.locator('.operation')).toContainText('Linker follow')
    await button('Step backward').click()
    await expect(focus).toHaveText(call)
  }
  await follow.uncheck()
  // Declare and initialize score, enter main, then follow the call.
  for (let i = 0; i < 4; i++) await button('Step forward').click()
  await expect(page.locator('.operation')).toHaveText('Called add_points')
})
