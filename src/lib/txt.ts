import type { Chapter } from './epubBuild'

export function decodeText(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(buf)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) }
  catch { return new TextDecoder('gbk').decode(buf) }
}

const CHAPTER_RE = /^\s*(第[0-9一二三四五六七八九十百千零〇两]+[章节回卷部篇集].{0,40}|序章|楔子|引子|前言|后记|尾声|番外.{0,30}|Chapter\s+\d+.{0,40})\s*$/

export function splitChapters(text: string): Chapter[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const chapters: Chapter[] = []
  let cur: Chapter = { title: '正文', paragraphs: [] }
  let started = false
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (CHAPTER_RE.test(line) && line.length <= 50) {
      if (started || cur.paragraphs.length) chapters.push(cur)
      cur = { title: line, paragraphs: [] }
      started = true
    } else {
      cur.paragraphs.push(line)
    }
  }
  if (cur.paragraphs.length || !chapters.length) chapters.push(cur)
  // 无章节标记的长文本按约 6000 字切分，避免单节过大
  if (chapters.length === 1 && chapters[0].paragraphs.join('').length > 12000) {
    const out: Chapter[] = []
    let buf: string[] = [], n = 0, idx = 1
    for (const p of chapters[0].paragraphs) {
      buf.push(p); n += p.length
      if (n > 6000) { out.push({ title: `第 ${idx++} 节`, paragraphs: buf }); buf = []; n = 0 }
    }
    if (buf.length) out.push({ title: `第 ${idx} 节`, paragraphs: buf })
    return out
  }
  return chapters
}

export function cleanTitle(filename: string): string {
  return filename
    .replace(/\.(epub|txt|pdf)(\s*\(.*\))?$/i, '')
    .replace(/\s*\(\d{4}-\d{2}-\d{2}.*\)\s*$/, '')
    .trim() || '未命名'
}
