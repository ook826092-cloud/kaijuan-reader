// 单文件版（file://）专用简易渲染器：foliate-js 靠 blob URL iframe，
// file:// 不透明源下读不到 iframe 文档，故这里直接解 EPUB 在本页渲染。
// 接口与 FoliateReader 一致，进度用「节:节内比例」代替 CFI。
import { useEffect, useMemo, useRef, useState } from 'react'
import { unzipSync, strFromU8 } from 'fflate'
import { ArrowLeft, List, Search, BookmarkPlus, Bookmark as BookmarkIcon, SlidersHorizontal } from 'lucide-react'
import type { BookMeta, Bookmark, TocItem } from '../lib/types'
import { THEMES, FONTS, useSettings, useAppearanceDark, effectiveReaderTheme } from '../lib/settings'
import { listBookmarks, putBookmark, deleteBookmark } from '../lib/db'
import { TocPanel, SearchPanel, BookmarksPanel, SettingsPanel, type SearchHit } from './panels'

interface Section { href: string; html: string; text: string }
type Panel = 'toc' | 'search' | 'bookmarks' | 'settings' | null

async function parseEpub(blob: Blob): Promise<{ sections: Section[]; toc: TocItem[] }> {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  const names = Object.keys(files)
  const container = strFromU8(files['META-INF/container.xml'])
  const opfPath = container.match(/full-path="([^"]+)"/)?.[1] ?? names.find(n => n.endsWith('.opf'))!
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : ''
  const opf = new DOMParser().parseFromString(strFromU8(files[opfPath]), 'application/xml')
  const manifest = new Map<string, string>()
  opf.querySelectorAll('manifest item').forEach(it => manifest.set(it.getAttribute('id')!, it.getAttribute('href')!))
  const blobUrls = new Map<string, string>()
  const urlFor = (path: string) => {
    if (!blobUrls.has(path)) {
      const data = files[path]
      if (!data) return ''
      const type = path.endsWith('.png') ? 'image/png' : path.endsWith('.gif') ? 'image/gif' : path.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg'
      blobUrls.set(path, URL.createObjectURL(new Blob([data.buffer as ArrayBuffer], { type })))
    }
    return blobUrls.get(path)!
  }
  const sections: Section[] = []
  opf.querySelectorAll('spine itemref').forEach(ref => {
    const href = manifest.get(ref.getAttribute('idref')!)
    if (!href) return
    const path = base + href
    if (!files[path]) return
    const doc = new DOMParser().parseFromString(strFromU8(files[path]), 'text/html')
    doc.querySelectorAll('script,link,style').forEach(el => el.remove())
    doc.querySelectorAll('img').forEach(img => {
      const src = img.getAttribute('src') ?? ''
      const resolved = src.startsWith('../') ? base + src.slice(3) : base + src
      img.setAttribute('src', urlFor(resolved) || urlFor(src))
    })
    sections.push({ href, html: doc.body.innerHTML, text: doc.body.textContent ?? '' })
  })
  const toc: TocItem[] = []
  const navName = names.find(n => /nav\.xhtml$/.test(n))
  if (navName) {
    const nav = new DOMParser().parseFromString(strFromU8(files[navName]), 'text/html')
    nav.querySelectorAll('nav a, ol a').forEach(a => {
      const href = (a.getAttribute('href') ?? '').split('#')[0]
      if (href) toc.push({ label: a.textContent?.trim() ?? href, href })
    })
  }
  if (!toc.length) sections.forEach((s, i) => toc.push({ label: `第 ${i + 1} 节`, href: s.href }))
  return { sections, toc }
}

export default function SimpleReader({ book, fileBlob, initialCfi, initialSection, onProgress, onBack, modeSwitch }: {
  book: BookMeta; fileBlob: Blob; initialCfi?: string; initialSection?: number
  onProgress: (cfi: string, fraction: number, section: number) => void
  onBack: () => void; modeSwitch?: React.ReactNode
}) {
  const [sections, setSections] = useState<Section[]>([])
  const [toc, setToc] = useState<TocItem[]>([])
  const [section, setSection] = useState(initialSection ?? 0)
  const [chrome, setChrome] = useState(false)
  const hideTimer = useRef<number>(0)
  const [panel, setPanel] = useState<Panel>(null)
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [toast, setToast] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const settings = useSettings(st => st.s)
  const dark = useAppearanceDark()
  const theme = THEMES[effectiveReaderTheme(settings, dark)]
  const fraction = sections.length ? section / sections.length : 0

  useEffect(() => { listBookmarks(book.id).then(setBookmarks) }, [book.id])
  useEffect(() => {
    let cancelled = false
    parseEpub(fileBlob).then(({ sections: secs, toc: t }) => {
      if (cancelled) return
      setSections(secs); setToc(t)
      const m = initialCfi?.match(/^(\d+):([\d.]+)$/)
      if (m) setSection(Math.min(secs.length - 1, Number(m[1])))
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id])

  const goSection = (i: number) => {
    const clamped = Math.max(0, Math.min(sections.length - 1, i))
    setSection(clamped)
    scrollRef.current?.scrollTo({ top: 0, left: 0 })
    onProgress(`${clamped}:0`, sections.length ? clamped / sections.length : 0, clamped)
  }
  const pageTurn = (dir: 1 | -1) => {
    const el = scrollRef.current
    if (!el) return
    if (settings.flow === 'scrolled') { el.scrollBy({ top: dir * el.clientHeight * 0.9, behavior: 'smooth' }); return }
    const max = el.scrollWidth - el.clientWidth
    const next = el.scrollLeft + dir * el.clientWidth
    if (next > max + 4 && dir > 0) goSection(section + 1)
    else if (next < -4 && dir < 0) goSection(section - 1)
    else el.scrollTo({ left: Math.max(0, Math.min(max, next)), behavior: 'smooth' })
  }
  const chapter = useMemo(() => {
    const href = sections[section]?.href
    return toc.find(t => t.href === href)?.label ?? ''
  }, [sections, section, toc])

  const search = async (q: string): Promise<SearchHit[]> => {
    const hits: SearchHit[] = []
    sections.forEach((s, i) => {
      let idx = s.text.indexOf(q)
      while (idx >= 0 && hits.length < 100) {
        hits.push({ label: toc.find(t => t.href === s.href)?.label ?? `第 ${i + 1} 节`,
          excerpt: '…' + s.text.slice(Math.max(0, idx - 18), idx + q.length + 18) + '…', target: String(i) })
        idx = s.text.indexOf(q, idx + q.length)
      }
    })
    return hits
  }

  return (
    <div className="reader" style={{ background: theme.bg, color: theme.fg,
      ['--panel-bg' as never]: theme.bg, ['--panel-fg' as never]: theme.fg, ['--panel-line' as never]: theme.line }}>
      <div ref={scrollRef} className={'simple-scroll' + (settings.flow === 'scrolled' ? ' scrolled' : '')}
        onClick={e => {
          if ((e.target as Element).closest('a')) return
          const r = e.clientX / window.innerWidth
          if (r < 0.3) pageTurn(-1); else if (r > 0.7) pageTurn(1); else setChrome(c => { if (!c) { window.clearTimeout(hideTimer.current); hideTimer.current = window.setTimeout(() => setChrome(false), 4500) } return !c })
        }}>
        <article className="simple-article" style={{
          fontFamily: FONTS[settings.font].stack, fontSize: settings.fontSize,
          lineHeight: settings.lineHeight, padding: `28px ${settings.margin}px 40px`,
          ['--indent' as never]: settings.indent ? '2em' : '0',
        }} dangerouslySetInnerHTML={{ __html: sections[section]?.html ?? '<p>正在打开…</p>' }} />
      </div>
      {toast && <div className="toast">{toast}</div>}
      <header className={'reader-bar top' + (chrome ? ' show' : '')} style={{ background: theme.bg, borderColor: theme.line }}>
        <button className="icon-btn" onClick={onBack} aria-label="回书架"><ArrowLeft size={21} strokeWidth={1.8} /></button>
        <div className="reader-title"><span>{book.title}</span><small style={{ color: theme.muted }}>{chapter}</small></div>
        {modeSwitch}
      </header>
      <footer className={'reader-bar bottom' + (chrome ? ' show' : '')} style={{ background: theme.bg, borderColor: theme.line }}>
        <div className="progress-row"><span>{Math.round(fraction * 100)}%</span>
          <input type="range" min={0} max={Math.max(0, sections.length - 1)} value={section} aria-label="阅读进度"
            onChange={e => goSection(Number(e.target.value))} />
        </div>
        <nav className="reader-nav">
          <button onClick={() => setPanel('toc')}><List size={21} strokeWidth={1.7} /><span>目录</span></button>
          <button onClick={() => setPanel('search')}><Search size={21} strokeWidth={1.7} /><span>搜索</span></button>
          <button onClick={async () => {
            const b: Bookmark = { id: Math.random().toString(36).slice(2), bookId: book.id, label: chapter || book.title, cfi: `${section}:0`, fraction, createdAt: Date.now() }
            await putBookmark(b); setBookmarks(await listBookmarks(book.id)); setToast('书签已添加')
            window.setTimeout(() => setToast(''), 1800)
          }}><BookmarkPlus size={21} strokeWidth={1.7} /><span>加书签</span></button>
          <button onClick={() => setPanel('bookmarks')}><BookmarkIcon size={21} strokeWidth={1.7} /><span>书签</span></button>
          <button onClick={() => setPanel('settings')}><SlidersHorizontal size={21} strokeWidth={1.7} /><span>排版</span></button>
        </nav>
      </footer>
      {panel && <div className="scrim" onClick={() => setPanel(null)} />}
      {panel === 'toc' && <TocPanel toc={toc} currentLabel={chapter}
        onGo={href => { const i = sections.findIndex(s => s.href === href); if (i >= 0) goSection(i) }}
        onClose={() => setPanel(null)} />}
      {panel === 'search' && <SearchPanel onSearch={search} onGo={t => goSection(Number(t))} onClose={() => setPanel(null)} />}
      {panel === 'bookmarks' && <BookmarksPanel bookmarks={bookmarks}
        onGo={b => { const m = b.cfi?.match(/^(\d+):/); if (m) goSection(Number(m[1])) }}
        onDelete={async id => { await deleteBookmark(id); setBookmarks(await listBookmarks(book.id)) }}
        onClose={() => setPanel(null)} />}
      {panel === 'settings' && <SettingsPanel onClose={() => setPanel(null)} />}
    </div>
  )
}
