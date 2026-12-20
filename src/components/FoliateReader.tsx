import { useEffect, useRef, useState, useCallback } from 'react'
import 'foliate-js/view.js'
import type { BookMeta, Bookmark, TocItem } from '../lib/types'
import { bookCss, THEMES, useSettings, useAppearanceDark, effectiveReaderTheme } from '../lib/settings'
import { listBookmarks, putBookmark, deleteBookmark } from '../lib/db'
import { ArrowLeft, List, Search, BookmarkPlus, Bookmark as BookmarkIcon, SlidersHorizontal } from 'lucide-react'
import { TocPanel, SearchPanel, BookmarksPanel, SettingsPanel, type SearchHit } from './panels'

type Panel = 'toc' | 'search' | 'bookmarks' | 'settings' | null

export default function FoliateReader({ book, fileBlob, initialCfi, initialSection, onProgress, onBack, modeSwitch }: {
  book: BookMeta
  fileBlob: Blob
  initialCfi?: string
  initialSection?: number
  onProgress: (cfi: string, fraction: number, sectionIndex: number) => void
  onBack: () => void
  modeSwitch?: React.ReactNode
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<any>(null)
  const [chrome, setChrome] = useState(false)
  const [panel, setPanel] = useState<Panel>(null)
  const [toc, setToc] = useState<TocItem[]>([])
  const [fraction, setFraction] = useState(0)
  const [chapter, setChapter] = useState('')
  const [chapterHref, setChapterHref] = useState('')
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const settings = useSettings(st => st.s)
  const dark = useAppearanceDark()
  const hideTimer = useRef<number>(0)
  const stateRef = useRef({ cfi: initialCfi ?? '', fraction: 0, chapter: '' })


  useEffect(() => { listBookmarks(book.id).then(setBookmarks) }, [book.id])

  useEffect(() => {
    let cancelled = false
    const host = hostRef.current!
    const view = document.createElement('foliate-view') as any
    view.style.cssText = 'display:block;width:100%;height:100%'
    host.append(view)
    viewRef.current = view
    view.addEventListener('relocate', (e: CustomEvent) => {
      const d = e.detail
      const frac = d.fraction ?? 0
      stateRef.current = { cfi: d.cfi ?? '', fraction: frac, chapter: d.tocItem?.label ?? '' }
      setFraction(prev => Math.abs(prev - frac) > 0.0005 ? frac : prev)
      const label = d.tocItem?.label ?? ''
      setChapter(prev => prev === label ? prev : label)
      const href = d.tocItem?.href ?? ''
      setChapterHref(prev => prev === href ? prev : href)
      onProgress(d.cfi ?? '', frac, d.index ?? 0)
    })
    view.addEventListener('load', (e: CustomEvent) => {
      const doc: Document = e.detail.doc
      let startX = 0, startY = 0
      doc.addEventListener('touchstart', (ev: TouchEvent) => {
        startX = ev.touches[0].clientX; startY = ev.touches[0].clientY
      }, { passive: true })
      // capture 阶段拦下 touchend：否则 paginator 的 snap 会把点按翻页抢回去
      doc.addEventListener('touchend', (ev: TouchEvent) => {
        const dx = ev.changedTouches[0].clientX - startX
        const dy = ev.changedTouches[0].clientY - startY
        ev.stopPropagation()
        if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) {
          if (dx < 0) view.next(); else view.prev()
        } else if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
          view.renderer?.snap?.(0, 0)
        }
      }, { capture: true, passive: true })
      doc.addEventListener('click', (ev: MouseEvent) => {
        if ((ev.target as Element).closest('a')) return
        if (doc.getSelection()?.toString()) return
        // iframe 宽度是展开的栏宽，clientX 不能直接分三区；按屏幕坐标比例算
        const parentWin = doc.defaultView?.parent
        let ratio = ev.clientX / doc.documentElement.clientWidth
        const frameEl = doc.defaultView?.frameElement as HTMLElement | null
        if (parentWin?.innerWidth && frameEl) {
          const r = (frameEl.getBoundingClientRect().left + ev.clientX) / parentWin.innerWidth
          if (r >= -0.1 && r <= 1.1) ratio = r
        }
        if (ratio < 0.3) view.prev()
        else if (ratio > 0.7) view.next()
        else setChrome(c => { if (!c) { window.clearTimeout(hideTimer.current); hideTimer.current = window.setTimeout(() => setChrome(false), 4500) } return !c })
      })
    })
    ;(async () => {
      try {
        const file = new File([fileBlob], 'book.epub', { type: 'application/epub+zip' })
        await view.open(file)
        if (cancelled) return
        setToc(view.book.toc ?? [])
        applySettings(view, settings, dark)
        if (initialCfi) await view.init({ lastLocation: initialCfi })
        else if (initialSection !== undefined) await view.init({ lastLocation: initialSection })
        else await view.init({ showTextStart: true })
      } catch (err) {
        if (!cancelled) setError('打开失败：' + (err instanceof Error ? err.message : String(err)))
      }
    })()
    return () => { cancelled = true; try { view.close() } catch { /* noop */ } view.remove() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id])

  useEffect(() => {
    const view = viewRef.current
    if (!view?.renderer) return
    const t = window.setTimeout(() => applySettings(view, settings, dark), 160)
    return () => window.clearTimeout(t)
  }, [settings, dark])

  const theme = THEMES[effectiveReaderTheme(settings, dark)]
  const addBookmark = async () => {
    const { cfi, fraction: f, chapter: ch } = stateRef.current
    const b: Bookmark = {
      id: Math.random().toString(36).slice(2), bookId: book.id,
      label: ch || book.title, cfi, fraction: f, createdAt: Date.now(),
    }
    await putBookmark(b)
    setBookmarks(await listBookmarks(book.id))
    setToast('书签已添加')
    window.setTimeout(() => setToast(''), 1800)
  }
  const search = async (q: string): Promise<SearchHit[]> => {
    const view = viewRef.current
    const hits: SearchHit[] = []
    for await (const r of view.search({ query: q })) {
      if (r === 'done') break
      if (r.subitems) for (const sub of r.subitems) {
        const ex = sub.excerpt
        hits.push({ label: r.label ?? '', excerpt: typeof ex === 'string' ? ex : ex ? `${ex.pre ?? ''}${ex.match ?? ''}${ex.post ?? ''}` : '', target: sub.cfi })
        if (hits.length >= 200) return hits
      }
    }
    return hits
  }

  return (
    <div className="reader" style={{ background: theme.bg, color: theme.fg, ['--panel-bg' as never]: theme.bg, ['--panel-fg' as never]: theme.fg, ['--panel-line' as never]: theme.line, ['--reader-bg' as never]: theme.bg }}>
      <div ref={hostRef} className="reader-host" />
      {error && <div className="reader-error">{error}<button className="primary-btn" onClick={onBack}>回书架</button></div>}
      {toast && <div className="toast">{toast}</div>}
      <header className={'reader-bar top' + (chrome ? ' show' : '')} style={{ background: theme.bg, borderColor: theme.line }}>
        <button className="icon-btn" onClick={onBack} aria-label="回书架"><ArrowLeft size={21} strokeWidth={1.8} /></button>
        <div className="reader-title"><span>{book.title}</span><small style={{ color: theme.muted }}>{chapter}</small></div>
        {modeSwitch}
      </header>
      <footer onPointerDown={() => { window.clearTimeout(hideTimer.current); hideTimer.current = window.setTimeout(() => setChrome(false), 4500) }} className={'reader-bar bottom' + (chrome ? ' show' : '')} style={{ background: theme.bg, borderColor: theme.line }}>
        <div className="progress-row">
          <span>{Math.round(fraction * 100)}%</span>
          <input type="range" min={0} max={1000} value={Math.round(fraction * 1000)} aria-label="阅读进度"
            onChange={e => setFraction(Number(e.target.value) / 1000)}
            onPointerUp={e => viewRef.current?.goToFraction(Number((e.target as HTMLInputElement).value) / 1000)} />
        </div>
        <nav className="reader-nav">
          <button onClick={() => setPanel('toc')}><List size={21} strokeWidth={1.7} /><span>目录</span></button>
          <button onClick={() => setPanel('search')}><Search size={21} strokeWidth={1.7} /><span>搜索</span></button>
          <button onClick={addBookmark}><BookmarkPlus size={21} strokeWidth={1.7} /><span>加书签</span></button>
          <button onClick={() => setPanel('bookmarks')}><BookmarkIcon size={21} strokeWidth={1.7} /><span>书签</span></button>
          <button onClick={() => setPanel('settings')}><SlidersHorizontal size={21} strokeWidth={1.7} /><span>排版</span></button>
        </nav>
      </footer>
      {panel && <div className="scrim" onClick={() => setPanel(null)} />}
      {panel === 'toc' && <TocPanel toc={toc} current={chapterHref} currentLabel={chapter}
        onGo={href => viewRef.current?.goTo(href)} onClose={() => setPanel(null)} />}
      {panel === 'search' && <SearchPanel onSearch={search}
        onGo={t => viewRef.current?.goTo(t)} onClose={() => setPanel(null)} />}
      {panel === 'bookmarks' && <BookmarksPanel bookmarks={bookmarks}
        onGo={b => b.cfi && viewRef.current?.goTo(b.cfi)}
        onDelete={async id => { await deleteBookmark(id); setBookmarks(await listBookmarks(book.id)) }}
        onClose={() => setPanel(null)} />}
      {panel === 'settings' && <SettingsPanel onClose={() => setPanel(null)} />}
    </div>
  )
}

function applySettings(view: any, s: ReturnType<typeof useSettings.getState>['s'], dark = false) {
  const r = view.renderer
  if (!r) return
  r.setAttribute('flow', s.flow)
  r.setAttribute('margin', String(Math.round(s.margin * 0.85)))
  r.setAttribute('gap', s.margin + 'px')
  r.setAttribute('max-inline-size', '9999px')
  r.setStyles?.(bookCss(s, effectiveReaderTheme(s, dark)))
}
