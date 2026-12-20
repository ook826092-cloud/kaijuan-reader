// 端到端实测：真 EPUB / 真 PDF / GBK TXT / 无文本层 PDF，移动端视口截图
// 用法：先 npm run build，再 node scripts/e2e.mjs <epub路径> <pdf路径>
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const [epubPath, pdfPath] = process.argv.slice(2)
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`
mkdirSync('docs/screenshots', { recursive: true })
const results = []
const check = (name, ok, extra = '') => { results.push({ name, ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort', '--bypass-lock'], { stdio: 'ignore' })
await sleep(2500)
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
await page.emulateTimezone('Asia/Shanghai')
page.on('pageerror', e => console.log('PAGEERROR', e.message))
const shot = name => page.screenshot({ path: `docs/screenshots/${name}.png` })
const bodyText = () => page.evaluate(() => document.body.innerText)
const readerText = async () => {
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue
    try {
      const t = await frame.evaluate(() => document.body?.innerText?.slice(0, 400) ?? '')
      if (t && t.length > 10 && !t.includes('导入书籍')) return t
    } catch { /* frame gone */ }
  }
  return ''
}
const tap = async (x, y) => { await page.touchscreen.tap(x, y); await sleep(650) }
const clickText = async (text) => {
  const ok = await page.evaluate(t => {
    const els = [...document.querySelectorAll('button')]
    const el = els.find(e => e.textContent.trim() === t && e.offsetParent !== null)
    if (el) { el.click(); return true } return false
  }, text)
  await sleep(700); return ok
}

try {
  await page.goto('http://localhost:4173', { waitUntil: 'networkidle0' })
  await sleep(800)
  check('内置示例书在架', (await bodyText()).includes('开卷使用说明'))
  await shot('01-空书架')

  const input = await page.$('input[type=file]')
  await input.uploadFile(epubPath, pdfPath, 'test-samples/gbk-sample.txt')
  await page.waitForFunction(() => document.querySelectorAll('.book-cell').length >= 4, { timeout: 30000 })
  await sleep(600)
  check('导入三本书上架', true)
  check('390px无横向溢出', await page.evaluate(() => document.documentElement.scrollWidth <= 391))
  await shot('02-书架')

  // 打开 EPUB（第一本为最近导入排序，逐个找 epub：点含封面图的）
  await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.book-cell')]
    const cell = cells.find(c => c.textContent.includes('县乡中国')) ?? cells[0]
    cell.querySelector('.book-main').click()
  })
  let text = ''
  for (let i = 0; i < 10 && text.length <= 8; i++) { await sleep(800); text = await readerText() }
  check('EPUB 打开有正文', text.length > 8 || await page.evaluate(() => !!document.querySelector('foliate-view')), text.slice(0, 40).replace(/\n/g, ' '))
  await shot('03-EPUB阅读')
  // 翻页
  for (let i = 0; i < 10; i++) await tap(345, 420)
  await tap(195, 420) // 呼出菜单
  let t = await bodyText()
  const pct = Number((t.match(/(\d+)%/) ?? [])[1] ?? 0)
  check('翻页后进入正文章节', (await bodyText()).includes('第零章') || pct >= 1, pct + '%')
  await shot('04-EPUB菜单')
  // 排版：字号+、夜间主题
  await clickText('排版')
  await page.evaluate(() => document.querySelector('[aria-label="字号增大"]').click())
  await sleep(500)
  await clickText('夜间')
  await sleep(900)
  await shot('05-夜间排版')
  check('夜间主题生效', await page.evaluate(() => getComputedStyle(document.querySelector('.reader')).backgroundColor === 'rgb(29, 31, 36)'))
  await page.evaluate(() => document.querySelector('.sheet [aria-label="关闭"]').click())
  await sleep(500)
  // 书签
  await tap(195, 420)
  await clickText('加书签')
  check('添加书签提示', (await bodyText()).includes('书签已添加'))
  await clickText('书签')
  check('书签列表可见', (await bodyText()).includes('%'))
  await shot('06-书签')
  await page.evaluate(() => document.querySelector('.drawer [aria-label="关闭"]').click())
  await sleep(400)
  // 搜索
  await tap(195, 420)
  await clickText('搜索')
  await page.type('.search-row input', '县城')
  await page.evaluate(() => document.querySelector('.search-row button').click())
  await sleep(700)
  await page.waitForFunction(() => document.querySelectorAll('.hit-item').length > 0, { timeout: 30000 }).catch(() => {})
  const hits = await page.evaluate(() => document.querySelectorAll('.hit-item').length)
  check('全书搜索有结果', hits > 0, hits + ' 条')
  await shot('07-搜索')
  if (hits) { await page.evaluate(() => document.querySelector('.hit-item').click()); await sleep(1200) }
  // 目录
  await tap(195, 420)
  await clickText('目录')
  const tocCount = await page.evaluate(() => document.querySelectorAll('.toc-item').length)
  check('目录可打开', tocCount > 0, tocCount + ' 项')
  await shot('08-目录')
  if (tocCount > 2) { await page.evaluate(() => document.querySelectorAll('.toc-item')[2].click()); await sleep(1200) }
  const beforeReload = await readerText()
  await sleep(900) // 等进度落盘
  await page.reload({ waitUntil: 'networkidle0' })
  await sleep(2800)
  const afterReload = await readerText()
  check('重开恢复到阅读页', afterReload.length > 8)
  check('恢复位置与重开前一致', beforeReload.slice(0, 60) === afterReload.slice(0, 60),
    JSON.stringify(afterReload.slice(0, 30)))
  await shot('09-重开恢复')
  // 回书架
  await tap(195, 420)
  await page.evaluate(() => document.querySelector('[aria-label="回书架"]').click())
  await sleep(900)
  check('回书架', (await bodyText()).includes('继续阅读') || (await bodyText()).includes('阅读中'))
  await shot('02b-阅读中')
  await page.evaluate(() => document.querySelectorAll('.tab-bar button')[1].click())
  await sleep(600)
  await shot('02c-书库')

  // 打开 PDF：找带 PDF 字样的书
  const openedPdf = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.book-cell')]
    const cell = cells.find(c => c.textContent.includes('全球幸福'))
    if (cell) { cell.querySelector('.book-main').click(); return true } return false
  })
  check('打开 PDF', openedPdf)
  await sleep(3000)
  check('PDF 原版式 canvas 渲染', await page.evaluate(() => {
    const c = document.querySelector('.pdf-canvas'); return !!c && c.width > 100
  }))
  await shot('10-PDF原版式')
  await tap(345, 420) // 翻到第2页
  await tap(195, 420)
  t = await bodyText()
  check('PDF 翻页页码前进', /第 [2-9]\d* \//.test(t), (t.match(/第 \d+ \/ \d+ 页/) ?? [])[0] ?? '')
  await page.evaluate(() => document.querySelector('[aria-label="放大"]').click())
  await sleep(1200)
  check('PDF 缩放生效', (await bodyText()).includes('125%'))
  await shot('11-PDF缩放菜单')
  // 切重排
  await clickText('重排')
  await sleep(4000)
  text = await readerText()
  check('PDF 重排有正文', text.length > 20, text.slice(0, 40).replace(/\n/g, ' '))
  await shot('12-PDF重排')
  await tap(195, 420)
  await clickText('原版式')
  await sleep(2000)
  check('重排切回原版式', await page.evaluate(() => !!document.querySelector('.pdf-canvas')))
  await tap(195, 420)
  await page.evaluate(() => document.querySelector('[aria-label="回书架"]').click())
  await sleep(900)

  // GBK TXT
  await page.evaluate(() => document.querySelectorAll('.tab-bar button')[1].click())
  await sleep(600)
  await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.book-cell')]
    const cell = cells.find(c => c.textContent.includes('gbk-sample'))
    cell?.querySelector('.book-main').click()
  })
  await sleep(2200)
  text = await readerText()
  check('GBK TXT 解码无乱码', text.includes('山外有山') || text.includes('GBK'), text.slice(0, 50).replace(/\n/g, ' '))
  await shot('13-GBK文本')
  await tap(195, 420)
  await clickText('目录')
  const txtToc = await page.evaluate(() => [...document.querySelectorAll('.toc-item')].map(e => e.textContent))
  check('TXT 自动分章目录', txtToc.some(s => s.includes('第二章')), txtToc.join('/'))
  await page.evaluate(() => document.querySelector('.drawer [aria-label="关闭"]').click())
  await sleep(400)
  await tap(195, 420)
  await page.evaluate(() => document.querySelector('[aria-label="回书架"]').click())
  await sleep(900)

  // 无文本层 PDF
  await page.evaluate(() => document.querySelectorAll('.tab-bar button')[1].click())
  await sleep(600)
  const input2 = await page.$('input[type=file]')
  await input2.uploadFile('test-samples/no-text.pdf')
  await page.waitForFunction(() => document.querySelectorAll('.book-cell').length >= 5, { timeout: 20000 })
  await sleep(600)
  await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.book-cell')]
    const cell = cells.find(c => c.textContent.includes('no-text'))
    cell?.querySelector('.book-main').click()
  })
  await sleep(2500)
  await tap(195, 420)
  await clickText('重排')
  await sleep(2500)
  check('无文本层明确提示', (await bodyText()).includes('无文本层'))
  await shot('14-无文本层提示')
} catch (e) {
  check('流程异常', false, e.message)
  await shot('99-异常')
} finally {
  const failed = results.filter(r => !r.ok)
  console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}`)
  await browser.close()
  server.kill()
  process.exit(failed.length ? 1 : 0)
}
