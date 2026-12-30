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
  // Verify the actual file:// bundle can sample the worker and encode
  // a slide. No dev server, dynamic script request or external fonts.
  await button('Export Animation').click()
  const studio = page.getByRole('dialog', { name: 'Animation Studio' })
  await studio.getByLabel('Selection').selectOption({label:'Current step'})
  await studio.getByLabel('Format').selectOption('pptx')
  const download = page.waitForEvent('download', {timeout:10000})
  await button('Download PPTX').click()
  const {readFile} = await import('node:fs/promises')
  const {unzipSync} = await import('fflate')
  const parts = unzipSync(await readFile(await (await download).path()))
  expect(parts['ppt/slides/slide1.xml']).toBeDefined()
  const image = Object.keys(parts).find(name => name.startsWith('ppt/media/'))
  expect(Buffer.from(parts[image]).readUInt32BE(16)).toBe(1280)
  await page.keyboard.press('Escape')
  await page.getByTitle('Close execution').click()
  for (const [lesson,expected] of [['Tokenize a buffer',6],['Time-seeded dice',1]]) {
    await button('Browse examples').click()
    await button(lesson).click()
    await button('Open example').click()
    await page.getByTitle('Simulate', {exact:true}).click()
    if (lesson === 'Time-seeded dice') {
      await page.locator('.system-clock summary').click()
      await button('Advance time').click()
      await expect(page.locator('.operation')).toContainText('1000 ms')
    }
    await button('Play').click()
    await expect(page.locator('.operation')).toContainText('main returned '+expected)
    await button('Step backward').click()
    await button('Step forward').click()
    await expect(page.locator('.operation')).toContainText('main returned '+expected)
    await page.getByTitle('Close execution').click()
  }
  // Exercise the separate preprocessor worker and pass multiple units to the interpreter.
  await page.locator('nav').getByText('Statics', { exact: true }).click()
  await button('Preprocess').click()
  await button('View expanded code').click()
  await button('Run project').click()
  await button('Play').click()
  await expect(page.locator('.operation')).toContainText('main returned 3')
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
