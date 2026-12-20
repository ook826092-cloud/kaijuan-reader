import * as pdfjs from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'
import type { PageText } from './reflow'

// worker 内联打包：单文件版、安卓壳、离线场景都不依赖外部文件
// file:// 下 blob worker 可能被拦，单文件版改走主线程 fake worker
if (import.meta.env.VITE_SINGLE) {
  // @ts-expect-error pdf worker module has no types
  const pdfWorker = await import('pdfjs-dist/build/pdf.worker.min.mjs')
  ;(globalThis as Record<string, unknown>).pdfjsWorker = pdfWorker
} else {
  pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker()
}
export type PdfDoc = Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>

export async function openPdf(blob: Blob): Promise<PdfDoc> {
  const data = await blob.arrayBuffer()
  return pdfjs.getDocument({ data }).promise
}
export async function pdfCover(doc: PdfDoc): Promise<Blob | undefined> {
  try {
    const page = await doc.getPage(1)
    const vp = page.getViewport({ scale: 1 })
    const scale = 320 / vp.width
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: ctx, viewport }).promise
    return await new Promise<Blob | undefined>(r => canvas.toBlob(b => r(b ?? undefined), 'image/jpeg', 0.82))
  } catch { return undefined }
}
export interface OutlineItem { title: string; page: number; children: OutlineItem[] }
export async function pdfOutline(doc: PdfDoc): Promise<OutlineItem[]> {
  try {
    const outline = await doc.getOutline()
    if (!outline) return []
    const convert = async (items: typeof outline): Promise<OutlineItem[]> => {
      const out: OutlineItem[] = []
      for (const it of items) {
        let page = 1
        try {
          const dest = typeof it.dest === 'string' ? await doc.getDestination(it.dest) : it.dest
          if (dest?.[0]) page = (await doc.getPageIndex(dest[0] as never)) + 1
        } catch { /* keep 1 */ }
        out.push({ title: it.title, page, children: it.items?.length ? await convert(it.items) : [] })
      }
      return out
    }
    return convert(outline)
  } catch { return [] }
}
export async function extractPages(doc: PdfDoc, onProgress: (done: number, total: number) => void): Promise<PageText[]> {
  const pages: PageText[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const items = tc.items.flatMap(it => {
      if (!('str' in it)) return []
      const tr = it.transform as number[]
      const fontSize = Math.hypot(tr[2], tr[3]) || it.height || 12
      return [{ str: it.str, x: tr[4], y: tr[5], width: it.width, height: it.height, fontSize }]
    })
    pages.push({ page: n, items, pageHeight: vp.height })
    if (n % 5 === 0 || n === doc.numPages) {
      onProgress(n, doc.numPages)
      await new Promise(r => setTimeout(r, 0))
    }
  }
  return pages
}
