import type { Chapter } from './epubBuild'

export interface TextItem { str: string; x: number; y: number; width: number; height: number; fontSize: number }
export interface PageText { page: number; items: TextItem[]; pageHeight: number }

interface Line { text: string; y: number; fontSize: number; x: number }

function toLines(items: TextItem[]): Line[] {
  const sorted = [...items].filter(i => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
  const lines: Line[] = []
  for (const it of sorted) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(last.y - it.y) <= Math.max(2, it.fontSize * 0.4)) {
      const gap = it.x - last.x
      last.text += (gap > it.fontSize * 2.6 ? ' | ' : gap > it.fontSize * 1.2 && !last.text.endsWith(' ') ? ' ' : '') + it.str
      last.x = it.x + it.width
      last.fontSize = Math.max(last.fontSize, it.fontSize)
    } else {
      lines.push({ text: it.str, y: it.y, fontSize: it.fontSize, x: it.x + it.width })
    }
  }
  return lines
}

const PAGE_NUM_RE = /^[-—·\s]*\d{1,4}[-—·\s]*$/

/** 把多页文本层重组为段落章节（每页一节，标题行提升为节标题候选）。
 *  保守原则：只删纯页码行与跨页重复的页眉页脚，宁可保留不可误删正文。 */
export function reflowPages(pages: PageText[]): { chapters: Chapter[]; totalChars: number } {
  // 页眉页脚：出现在过半页、且位于页面上下边缘的相同文本
  const edgeCount = new Map<string, number>()
  const perPageLines = pages.map(p => toLines(p.items))
  pages.forEach((p, i) => {
    const seen = new Set<string>()
    for (const l of perPageLines[i]) {
      const edge = l.y > p.pageHeight * 0.92 || l.y < p.pageHeight * 0.08
      if (edge && l.text.trim().length <= 40 && !seen.has(l.text.trim())) {
        seen.add(l.text.trim())
        edgeCount.set(l.text.trim(), (edgeCount.get(l.text.trim()) ?? 0) + 1)
      }
    }
  })
  const furniture = new Set([...edgeCount].filter(([, n]) => pages.length >= 4 && n > pages.length * 0.6).map(([t]) => t))

  const sizes = pages.flatMap(p => p.items.map(i => i.fontSize)).filter(s => s > 0).sort((a, b) => a - b)
  const bodySize = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 12

  let totalChars = 0
  const chapters: Chapter[] = pages.map((p, i) => {
    const lines = perPageLines[i].filter(l => {
      const t = l.text.trim()
      if (PAGE_NUM_RE.test(t) && (l.y > p.pageHeight * 0.9 || l.y < p.pageHeight * 0.1)) return false
      if (furniture.has(t)) return false
      return true
    })
    const paragraphs: string[] = []
    let buf = ''
    let prevY: number | null = null
    let title = `第 ${p.page} 页`
    for (const l of lines) {
      const t = l.text.trim()
      totalChars += t.length
      const isHeading = l.fontSize >= bodySize * 1.3 && t.length <= 60
      if (isHeading) {
        if (buf) { paragraphs.push(buf); buf = '' }
        paragraphs.push('\u0001' + t)
        if (title === `第 ${p.page} 页`) title = t
        prevY = l.y
        continue
      }
      const gapBreak = prevY !== null && (prevY - l.y) > bodySize * 1.9
      const endsSentence = /[。！？…」』）]$/.test(buf)
      if (buf && (gapBreak || (endsSentence && /^[「『（【“]/.test(t)))) {
        paragraphs.push(buf); buf = t
      } else {
        buf = buf ? buf + t : t
      }
      prevY = l.y
    }
    if (buf) paragraphs.push(buf)
    return { title, paragraphs: paragraphs.length ? paragraphs : ['（本页无可重排文本）'] }
  })
  return { chapters, totalChars }
}
