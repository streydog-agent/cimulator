import { chromium, firefox, webkit, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'

// Exercise the actual extracted file without a server or a development origin.
const file = pathToFileURL(process.argv[2] ?? 'offline/Cimulator.html').href
const engines = { chromium, firefox, webkit }
const engine = engines[process.env.OFFLINE_BROWSER || 'chromium']
const browser = await engine.launch()
try {
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' })
  const errors = []
  const workers = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()) })
  page.on('worker', worker => workers.push(worker.url()))
  await page.goto(file)
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Browse examples').click()
  await button('Nested calls').click()
  await button('Open example').click()
  await page.getByTitle('Simulate', { exact: true }).click()
  await page.getByLabel('Playback speed').selectOption('16')
  await button('Play').click()
  await expect(page.getByRole('log')).toContainText('10')
  await button('Step backward').click()
  await button('Step forward').click()
  await expect(page.locator('.operation')).toContainText('main returned 0')
  await page.getByTitle('Close execution').click()
  await page.locator('nav').getByText('Statics', { exact: true }).click()
  await page.getByTitle('Simulate', { exact: true }).click()
  await button('Play').click()
  await expect(page.locator('.operation')).toContainText('main returned 3')
  for (const [name, result] of [['Malloc and free', 20], ['Function pointers', 4], ['Struct padding', 20], ['Bit masks', 2], ['Float precision', 0]]) {
    await page.getByTitle('Close execution').click()
    await page.locator('nav').getByText(name, { exact: true }).click()
    await page.getByTitle('Simulate', { exact: true }).click()
    await button('Play').click()
    await expect(page.locator('.operation')).toHaveText('main returned ' + result)
    await button('Step backward').click()
    await button('Step forward').click()
    await expect(page.locator('.operation')).toHaveText('main returned ' + result)
  }
  await page.getByRole('link', { name: 'About', exact: true }).click()
  await button('Next').click()
  await expect(page.locator('.demo-title')).toContainText('Step 1')
  await page.getByRole('link', { name: 'Inspecting values', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: 'Inspecting values', exact: true })).toBeVisible()
  expect(workers.length).toBeGreaterThanOrEqual(3)
  expect(workers.every(url => url.startsWith('blob:') || url.startsWith('data:'))).toBeTruthy()
  expect(errors).toEqual([])
  console.log('Offline checks passed in', engine.name())
} finally {
  await browser.close()
}
