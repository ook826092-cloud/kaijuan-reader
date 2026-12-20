import { makeBook } from 'foliate-js/view.js'
import type { BookRecord } from './types'
import { cleanTitle, decodeText, splitChapters } from './txt'
import { buildEpub } from './epubBuild'
import { openPdf, pdfCover } from './pdf'

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36)
function metaText(v: unknown): string {
  if (!v) return ''
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return v.map(metaText).filter(Boolean).join('、')
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    return metaText(o.name ?? o['zh-CN'] ?? o.zh ?? o.en ?? Object.values(o)[0])
  }
  return String(v)
}

export async function importFile(file: File): Promise<BookRecord> {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46
  const isZip = head[0] === 0x50 && head[1] === 0x4b
  const base = { id: uid(), addedAt: Date.now(), lastReadAt: Date.now(), fraction: 0 }
  if (isPdf) {
    const doc = await openPdf(file)
    const meta = await doc.getMetadata().catch(() => null)
    const info = (meta?.info ?? {}) as Record<string, unknown>
    const cover = await pdfCover(doc)
    const rec: BookRecord = {
      ...base, format: 'pdf', file,
      title: metaText(info.Title) || cleanTitle(file.name),
      author: metaText(info.Author),
      cover, pageCount: doc.numPages, pdfPage: 1, pdfMode: 'original',
    }
    await doc.loadingTask.destroy()
    return rec
  }
  if (isZip) {
    const book = await makeBook(file)
    const cover = await book.getCover?.().catch(() => undefined)
    return {
      ...base, format: 'epub', file,
      title: metaText(book.metadata?.title) || cleanTitle(file.name),
      author: metaText(book.metadata?.author),
      cover: cover ?? undefined,
    }
  }
  // 其余按文本处理（扩展名宽容：怪后缀也认内容）
  const text = decodeText(await file.arrayBuffer())
  if (!text.trim()) throw new Error('文件为空或无法识别')
  const title = cleanTitle(file.name)
  const epub = buildEpub(title, '', splitChapters(text))
  return { ...base, format: 'txt', file: epub, title, author: '' }
}
