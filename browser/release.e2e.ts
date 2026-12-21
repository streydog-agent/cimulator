import { expect, test, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function accessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(result.violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => [n.target, n.failureSummary])])).toEqual([])
}
test.beforeEach(async ({page}) => {
  page.on('pageerror', error => { throw error })
  await page.goto('./')
})

test('open a lesson, run fast, rewind, branch, reset and enforce a step limit', async ({page}) => {
  await button(page,'Browse examples').click()
  await page.getByLabel('Search examples').fill('Nested calls')
  await button(page,'Nested calls').click()
  await button(page,'Open example').click()
  await page.getByTitle('Simulate', {exact:true}).click()
  await page.getByLabel('Playback speed').selectOption('16')
  await button(page,'Play').click()
  await expect(page.locator('.operation')).toContainText('main returned 0')
  await expect(page.getByRole('log')).toContainText('10')
  await button(page,'Step backward').click()
  await button(page,'Branch here').click()
  await expect(page.locator('.operation')).toContainText('main returned 0')
  await button(page,'Reset execution').click()
  await expect(page.locator('.operation')).toContainText('Ready')
  await button(page,'Execution limits').click()
  await page.getByLabel('Execution steps').fill('2')
  await button(page,'Apply and restart').click()
  await button(page,'Play').click()
  await expect(page.locator('.problem-heading')).toHaveText('Simulator limit')
  await button(page,'Go back one step').click()
  await expect(page.locator('.problem-heading')).toHaveCount(0)
})

test('About preserves a multi-file run, supports back, keyboard, guide, filters and direct reload', async ({page}) => {
  await page.locator('nav').getByText('Statics', {exact:true}).click()
  await page.getByTitle('Simulate', {exact:true}).click()
  await button(page,'Step forward').click()
  await expect(page.locator('.track output')).toContainText('1 / 1')
  const doc = await page.locator('.cm-content').innerText()
  const about = page.getByRole('link',{name:'About',exact:true})
  await about.press('Enter')
  await button(page,'Next').click()
  await expect(page.locator('.demo-title')).toContainText('Step 1')
  await button(page,'Back').click()
  await expect(page.locator('.demo-title')).toContainText('Step 0')
  await page.goBack()
  await expect(page.locator('.track output')).toHaveText('1 / 1')
  await expect(page.locator('.cm-content')).toHaveText(doc,{useInnerText:true})
  await about.click()
  await page.getByRole('link',{name:'Errors',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Error reference'})).toBeVisible()
  await page.reload()
  await page.getByRole('searchbox').fill('division')
  await page.getByRole('combobox',{name:'Stage',exact:true}).selectOption('Runtime')
  await page.getByRole('combobox',{name:'What can I try?',exact:true}).selectOption('Yes')
  await expect(page.locator('.error-entry')).toHaveCount(1)
  await page.getByRole('link',{name:'Return to editor'}).click()
  await expect(page.locator('.cm-content')).toBeVisible()
})

test('responsive navigation and keyboard-accessible controls', async ({page}) => {
  for (const width of [320,375,430,768,1440]) {
    await page.setViewportSize({width,height:800})
    await expect(button(page,'Browse examples')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.setViewportSize({width:320,height:740})
  await button(page,'Browse examples').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTitle('Simulate',{exact:true}).click()
  await button(page,'Step forward').click()
  for (const selector of ['.toolbar','.controls','.execution .toolbar']) {
    const fits = await page.locator(selector).first().evaluate(el => el.scrollWidth <= el.clientWidth)
    expect(fits, selector).toBeTruthy()
  }
  await page.getByRole('link',{name:'About',exact:true}).click()
  await page.getByRole('link',{name:'Functions',exact:true}).click()
  await expect(page.locator('.signature').first()).toBeVisible()
  expect(await page.locator('.about').evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy()
})

test('WCAG scans in the editor and guide', async ({page}) => {
  await expect(page.locator('.cm-content')).toBeVisible()
  await accessible(page)
  await page.getByTitle('Toggle color theme').click()
  await page.getByRole('link',{name:'About',exact:true}).click()
  await expect(button(page,'Next')).toBeEnabled()
  await accessible(page)
})
