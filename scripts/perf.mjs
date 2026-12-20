// 性能剖析：CPU 6x 节流模拟中端安卓，测首屏/导入/打开/翻页长任务
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`
const sleep = ms => new Promise(r => setTimeout(r, ms))
const server = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', '4174', '--strictPort', '--bypass-lock'], { stdio: 'ignore' })
await sleep(2200)
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
const cdp = await page.createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
await page.evaluateOnNewDocument(() => {
  window.__long = []
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime),Math.round(e.duration)]) })
    .observe({ entryTypes: ['longtask'] })
})
const out = {}
let t0 = Date.now()
await page.goto('http://localhost:4174', { waitUntil: 'load' })
await page.waitForFunction(() => document.body.innerText.includes('开卷使用说明') || document.body.innerText.includes('书库'))
out.shelfMs = Date.now() - t0
await sleep(600)
const input = await page.$('input[type=file]')
t0 = Date.now()
await input.uploadFile('test-samples/book.epub', 'test-samples/book.pdf')
await page.waitForFunction(() => !document.querySelector('.import-toast'), { timeout: 60000 }).catch(() => {})
await page.evaluate(() => document.querySelectorAll('.tab-bar button')[1]?.click())
await sleep(500)
out.importMs = Date.now() - t0
out.cells = await page.evaluate(() => document.querySelectorAll('.book-cell').length)
await page.evaluate(() => { window.__long = [] })
t0 = Date.now()
await page.evaluate(() => {
  const cells = [...document.querySelectorAll('.book-cell')]
  const cell = cells.find(c => c.textContent.includes('县乡中国')) ?? cells[0]
  cell.querySelector('.book-main').click()
})
await page.waitForFunction(() => !!document.querySelector('foliate-view'), { timeout: 30000 }).catch(() => {})
await sleep(2500)
out.openEpubMs = Date.now() - t0
await page.evaluate(() => { window.__long = [] })
t0 = Date.now()
out.turnStart = await page.evaluate(()=>Math.round(performance.now()))
for (let i = 0; i < 20; i++) { await page.touchscreen.tap(345, 420); await sleep(120) }
await sleep(1500)
out.turn20Ms = Date.now() - t0
out.longTasks = await page.evaluate(() => window.__long)
out.longTotal = out.longTasks.reduce((a, b) => a + b[1], 0)
out.longMax = Math.max(0, ...out.longTasks.map(x=>x[1]))
// 书架滚动帧率
await page.touchscreen.tap(195, 420); await sleep(500)
await page.evaluate(() => document.querySelector('[aria-label="回书架"]')?.click())
await sleep(800)
out.fpsShelf = await page.evaluate(async () => {
  let frames = 0; const start = performance.now()
  await new Promise(res => { const tick = () => { frames++; performance.now() - start < 1000 ? requestAnimationFrame(tick) : res() }; requestAnimationFrame(tick) })
  return frames
})
console.log(JSON.stringify(out, null, 1))
await browser.close(); server.kill()
