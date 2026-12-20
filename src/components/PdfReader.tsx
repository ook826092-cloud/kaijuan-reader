import { useEffect, useRef, useState, useCallback } from 'react'
import type { BookMeta, Bookmark, TocItem } from '../lib/types'
import { openPdf, pdfOutline, extractPages, type PdfDoc, type OutlineItem } from '../lib/pdf'
import { reflowPages } from '../lib/reflow'
import { buildEpub } from '../lib/epubBuild'
import { listBookmarks, putBookmark, deleteBookmark, getReflow, putReflow } from '../lib/db'
import { THEMES, useSettings, useAppearanceDark, effectiveReaderTheme } from '../lib/settings'
import { ArrowLeft, List, Search, BookmarkPlus, Bookmark as BookmarkIcon, SlidersHorizontal, Minus, Plus } from 'lucide-react'
import { TocPanel, SearchPanel, BookmarksPanel, SettingsPanel, type SearchHit } from './panels'
import FoliateReader from './FoliateReader'
import SimpleReader from './SimpleReader'

type Panel = 'toc' | 'search' | 'bookmarks' | 'settings' | null
const toToc = (items: OutlineItem[]): TocItem[] =>
  items.map(i => ({ label: i.title, href: String(i.page), subitems: toToc(i.children) }))

export default function PdfReader({ book, fileBlob, onBack, onUpdate }: {
  book: BookMeta; fileBlob: Blob; onBack: () => void; onUpdate: (patch: Partial<BookMeta>) => void
}) {
  const [reflowBlob, setReflowBlob] = useState<Blob | null>(null)
  useEffect(() => { void getReflow(book.id).then(b => setReflowBlob(b ?? null)) }, [book.id])
  const [mode, setMode] = useState<'original' | 'reflow'>(book.pdfMode ?? 'original')
  const [page, setPage] = useState(book.pdfPage ?? 1)
  const [dragPage, setDragPage] = useState<number | null>(null)
  const [zoom, setZoom] = useState(1)
  const [chrome, setChrome] = useState(false)
  const hideTimer = useRef<number>(0)
  const [panel, setPanel] = useState<Panel>(null)
  const [toc, setToc] = useState<TocItem[]>([])
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [notice, setNotice] = useState('')
  const [extracting, setExtracting] = useState('')
  const docRef = useRef<PdfDoc | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const settings = useSettings(st => st.s)
  const dark = useAppearanceDark()
  const theme = THEMES[effectiveReaderTheme(settings, dark)]
  const total = book.pageCount ?? 1

  useEffect(() => { listBookmarks(book.id).then(setBookmarks) }, [book.id])
  useEffect(() => {
    let cancelled = false
    openPdf(fileBlob).then(async doc => {
      if (cancelled) return
      docRef.current = doc
      setToc(toToc(await pdfOutline(doc)))
      renderPage(doc, page, zoom)
    }).catch(e => setNotice('PDF 打开失败：' + (e instanceof Error ? e.message : e)))
    return () => { cancelled = true; docRef.current?.loadingTask.destroy() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id])

  const renderTask = useRef<{ cancel: () => void } | null>(null)
  const renderPage = useCallback(async (doc: PdfDoc, n: number, z: number) => {
    const canvas = canvasRef.current, wrap = wrapRef.current
    if (!canvas || !wrap) return
    renderTask.current?.cancel()
    const p = await doc.getPage(n)
    const base = p.getViewport({ scale: 1 })
    const fit = (wrap.clientWidth - 16) / base.width
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    const viewport = p.getViewport({ scale: fit * z * dpr })
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height)
    canvas.style.width = (viewport.width / dpr) + 'px'
    canvas.style.height = (viewport.height / dpr) + 'px'
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    const task = p.render({ canvas, canvasContext: ctx, viewport })
    renderTask.current = task
    try { await task.promise } catch { /* 被新渲染取消 */ }
    // 空闲预取下一页，翻页少等一拍
    if (n < doc.numPages) void doc.getPage(n + 1).catch(() => {})
  }, [])

  useEffect(() => {
    if (mode === 'original' && docRef.current) renderPage(docRef.current, page, zoom)
  }, [page, zoom, mode, renderPage])

  const goPage = (n: number) => {
    const clamped = Math.max(1, Math.min(total, n))
    setPage(clamped)
    onUpdate({ pdfPage: clamped, fraction: total > 1 ? (clamped - 1) / (total - 1) : 0, pdfMode: 'original' })
  }

  const switchReflow = async () => {
    if (reflowBlob) {
      setMode('reflow'); onUpdate({ pdfMode: 'reflow' }); return
    }
    const doc = docRef.current
    if (!doc) return
    setExtracting('正在抽取文本 0 / ' + total)
    try {
      const pages = await extractPages(doc, (d, t) => setExtracting(`正在抽取文本 ${d} / ${t} 页`))
      const { chapters, totalChars } = reflowPages(pages)
      setExtracting('')
      if (totalChars < 50) {
        setNotice('此 PDF 无文本层，无法重排，可用原版式阅读')
        return
      }
      const blob = buildEpub(book.title, book.author, chapters)
      await putReflow(book.id, blob)
      setReflowBlob(blob)
      onUpdate({ pdfMode: 'reflow' })
      setMode('reflow')
    } catch (e) {
      setExtracting('')
      setNotice('重排失败：' + (e instanceof Error ? e.message : e))
    }
  }

  if (mode === 'reflow' && reflowBlob) {
    const Reader = location.protocol === 'file:' ? SimpleReader : FoliateReader
    return (
      <Reader book={book} fileBlob={reflowBlob}
        initialCfi={book.reflowCfi}
        initialSection={book.reflowCfi ? undefined : Math.max(0, page - 1)}
        onProgress={(cfi, fraction, section) => {
          onUpdate({ reflowCfi: cfi, reflowFraction: fraction, pdfPage: section + 1, fraction, pdfMode: 'reflow' })
          setPage(section + 1)
        }}
        onBack={onBack}
        modeSwitch={<button className="mode-btn" onClick={() => { setMode('original'); onUpdate({ pdfMode: 'original', pdfPage: page }) }}>原版式</button>}
      />
    )
  }

  const search = async (q: string): Promise<SearchHit[]> => {
    const doc = docRef.current
    if (!doc) return []
    const hits: SearchHit[] = []
    for (let n = 1; n <= doc.numPages && hits.length < 100; n++) {
      const p = await doc.getPage(n)
      const tc = await p.getTextContent()
      const text = tc.items.map(it => ('str' in it ? it.str : '')).join('')
      let idx = text.indexOf(q)
      while (idx >= 0 && hits.length < 100) {
        hits.push({ label: `第 ${n} 页`, excerpt: '…' + text.slice(Math.max(0, idx - 18), idx + q.length + 18) + '…', target: String(n) })
        idx = text.indexOf(q, idx + q.length)
      }
      if (n % 10 === 0) await new Promise(r => setTimeout(r, 0))
    }
    return hits
  }

  let pinchDist = 0
  return (
    <div className="reader" style={{ background: theme.bg, color: theme.fg, ['--panel-bg' as never]: theme.bg, ['--panel-fg' as never]: theme.fg, ['--panel-line' as never]: theme.line, ['--reader-bg' as never]: theme.bg }}>
      <div ref={wrapRef} className="pdf-wrap"
        onClick={e => {
          const w = (e.currentTarget as HTMLDivElement).clientWidth
          const x = e.clientX
          if (x < w * 0.28) goPage(page - 1)
          else if (x > w * 0.72) goPage(page + 1)
          else setChrome(c => { if (!c) { window.clearTimeout(hideTimer.current); hideTimer.current = window.setTimeout(() => setChrome(false), 4500) } return !c })
        }}
        onDoubleClick={() => setZoom(z => (z > 1.4 ? 1 : 2))}
        onTouchStart={e => { if (e.touches.length === 2) pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) }}
        onTouchMove={e => {
          if (e.touches.length === 2 && pinchDist && canvasRef.current) {
            const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
            canvasRef.current.style.transform = `scale(${Math.max(0.6, Math.min(4, d / pinchDist))})`
          }
        }}
        onTouchEnd={e => {
          if (pinchDist && canvasRef.current) {
            const m = /scale\(([\d.]+)\)/.exec(canvasRef.current.style.transform)
            canvasRef.current.style.transform = ''
            if (m) setZoom(z => Math.max(0.6, Math.min(4, +(z * Number(m[1])).toFixed(2))))
            pinchDist = 0
          }
        }}>
        <canvas ref={canvasRef} className="pdf-canvas" />
      </div>
      {notice && <div className="toast long" onClick={() => setNotice('')}>{notice}</div>}
      {extracting && <div className="toast long">{extracting}</div>}
      <header className={'reader-bar top' + (chrome ? ' show' : '')} style={{ background: theme.bg, borderColor: theme.line }}>
        <button className="icon-btn" onClick={onBack} aria-label="回书架"><ArrowLeft size={21} strokeWidth={1.8} /></button>
        <div className="reader-title"><span>{book.title}</span><small style={{ color: theme.muted }}>第 {page} / {total} 页</small></div>
        <button className="mode-btn" onClick={switchReflow}>重排</button>
      </header>
      <footer className={'reader-bar bottom' + (chrome ? ' show' : '')} style={{ background: theme.bg, borderColor: theme.line }}>
        <div className="progress-row">
          <button className="icon-btn" onClick={() => setZoom(z => Math.max(0.6, +(z - 0.25).toFixed(2)))} aria-label="缩小"><Minus size={18} /></button>
          <span>{Math.round(zoom * 100)}%</span>
          <button className="icon-btn" onClick={() => setZoom(z => Math.min(4, +(z + 0.25).toFixed(2)))} aria-label="放大"><Plus size={18} /></button>
          <input type="range" min={1} max={total} value={dragPage ?? page} aria-label="页码"
            onChange={e => setDragPage(Number(e.target.value))}
            onPointerUp={e => { goPage(Number((e.target as HTMLInputElement).value)); setDragPage(null) }}
            onPointerCancel={() => setDragPage(null)}
            onKeyUp={e => { goPage(Number((e.target as HTMLInputElement).value)); setDragPage(null) }} />
          <span>{dragPage ?? page}/{total}</span>
        </div>
        <nav className="reader-nav">
          <button onClick={() => setPanel('toc')}><List size={21} strokeWidth={1.7} /><span>目录</span></button>
          <button onClick={() => setPanel('search')}><Search size={21} strokeWidth={1.7} /><span>搜索</span></button>
          <button onClick={async () => {
            const b: Bookmark = { id: Math.random().toString(36).slice(2), bookId: book.id, label: `第 ${page} 页`, pdfPage: page, fraction: total > 1 ? (page - 1) / (total - 1) : 0, createdAt: Date.now() }
            await putBookmark(b); setBookmarks(await listBookmarks(book.id)); setNotice('书签已添加')
          }}><BookmarkPlus size={21} strokeWidth={1.7} /><span>加书签</span></button>
          <button onClick={() => setPanel('bookmarks')}><BookmarkIcon size={21} strokeWidth={1.7} /><span>书签</span></button>
          <button onClick={() => setPanel('settings')}><SlidersHorizontal size={21} strokeWidth={1.7} /><span>排版</span></button>
        </nav>
      </footer>
      {panel && <div className="scrim" onClick={() => setPanel(null)} />}
      {panel === 'toc' && <TocPanel toc={toc} current={String(page)} onGo={href => goPage(Number(href))} onClose={() => setPanel(null)} />}
      {panel === 'search' && <SearchPanel onSearch={search} onGo={t => goPage(Number(t))} onClose={() => setPanel(null)} />}
      {panel === 'bookmarks' && <BookmarksPanel bookmarks={bookmarks}
        onGo={b => b.pdfPage && goPage(b.pdfPage)}
        onDelete={async id => { await deleteBookmark(id); setBookmarks(await listBookmarks(book.id)) }}
        onClose={() => setPanel(null)} />}
      {panel === 'settings' && <SettingsPanel onClose={() => setPanel(null)} showFlow={false} />}
    </div>
  )
}
