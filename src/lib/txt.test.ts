import { describe, it, expect } from 'vitest'
import { splitChapters, decodeText, cleanTitle } from './txt'
import { bookCss, defaultSettings } from './settings'
import { reflowPages, type PageText } from './reflow'

describe('TXT 分章', () => {
  it('识别第X章并分章', () => {
    const text = '序言一段。\n第一章 起点\n正文一。\n正文二。\n第二章 远行\n正文三。'
    const ch = splitChapters(text)
    expect(ch.map(c => c.title)).toEqual(['正文', '第一章 起点', '第二章 远行'])
    expect(ch[1].paragraphs).toEqual(['正文一。', '正文二。'])
  })
  it('无章节标记长文本自动切节', () => {
    const text = Array.from({ length: 300 }, (_, i) => `段落${i}，` + '字'.repeat(60)).join('\n')
    const ch = splitChapters(text)
    expect(ch.length).toBeGreaterThan(1)
  })
  it('GBK 解码不乱码', () => {
    // 「中文阅读」GBK 字节
    const bytes = new Uint8Array([0xd6, 0xd0, 0xce, 0xc4, 0xd4, 0xc4, 0xb6, 0xc1])
    expect(decodeText(bytes.buffer)).toBe('中文阅读')
  })
  it('怪后缀文件名清理', () => {
    expect(cleanTitle('县乡中国.epub (2026-12-02 备份)')).toBe('县乡中国')
    expect(cleanTitle('某书.txt')).toBe('某书')
  })
})

describe('排版设置', () => {
  it('CSS 含字号主题与缩进', () => {
    const css = bookCss({ ...defaultSettings, fontSize: 21, theme: 'night', indent: true })
    expect(css).toContain('21px')
    expect(css).toContain('#1d1f24')
    expect(css).toContain('text-indent: 2em')
  })
})

describe('PDF 重排', () => {
  const page = (n: number, lines: [string, number, number][]): PageText => ({
    page: n, pageHeight: 800,
    items: lines.map(([str, y, fs]) => ({ str, x: 60, y, width: 400, height: fs, fontSize: fs })),
  })
  it('合并断行、识别标题、去掉页码与重复页眉', () => {
    const pages = [1, 2, 3, 4, 5].map(n => page(n, [
      ['开卷测试报告', 770, 10],
      ...(n === 1 ? [['第一章 开始', 720, 20] as [string, number, number]] : []),
      ['这是正文的第一行，句子还没有说', 680, 12],
      ['完，第二行接着说完。', 660, 12],
      ['新的段落从这里开始。', 620, 12],
      [String(n), 30, 10],
    ]))
    const { chapters, totalChars } = reflowPages(pages)
    expect(totalChars).toBeGreaterThan(50)
    const all = chapters.flatMap(c => c.paragraphs).join('|')
    expect(all).not.toContain('开卷测试报告')
    expect(all).toContain('这是正文的第一行，句子还没有说完，第二行接着说完。')
    expect(chapters[0].title).toBe('第一章 开始')
    expect(all).not.toMatch(/(^|\|)1(\||$)/)
  })
  it('无文本层时总字数为零', () => {
    const { totalChars } = reflowPages([page(1, []), page(2, [])])
    expect(totalChars).toBe(0)
  })
})
