import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, LibraryBig, Search, Plus, MoreHorizontal, X, ChevronRight, SunMoon } from 'lucide-react'
import { useSettings, type Appearance } from '../lib/settings'
import type { BookMeta } from '../lib/types'
import { getCover } from '../lib/db'

// 封面 objectURL 全局缓存：切标签/滚动不重复解码
const coverCache = new Map<string, Promise<string>>()
function coverUrl(book: BookMeta): Promise<string> {
  let p = coverCache.get(book.id)
  if (!p) {
    p = book.hasCover
      ? getCover(book.id).then(b => (b ? URL.createObjectURL(b) : '')).catch(() => '')
      : Promise.resolve('')
    coverCache.set(book.id, p)
  }
  return p
}

const Cover = memo(function Cover({ book }: { book: BookMeta }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let live = true
    void coverUrl(book).then(u => { if (live) setUrl(u) })
    return () => { live = false }
  }, [book])
  return (
    <span className="cover-wrap">
      {url
        ? <img className="cover-img" src={url} alt="" loading="lazy" decoding="async" draggable={false} />
        : <span className="cover-fallback" style={{ background: fallbackColor(book.title) }}>
            <span className="cover-title">{book.title}</span>
            {book.author && <span className="cover-author">{book.author}</span>}
          </span>}
    </span>
  )
})

const FALLBACK_COLORS = ['#232326', '#173a3d', '#3a2430', '#1f2c4d', '#2e3a24', '#45301f', '#33254d', '#123c33']
function fallbackColor(title: string) {
  let h = 0
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length]
}
const fmtLabel = (b: BookMeta) => b.format === 'pdf' ? `PDF${b.pageCount ? ` · ${b.pageCount} 页` : ''}` : b.format === 'txt' ? 'TXT' : 'EPUB'
const pct = (b: BookMeta) => Math.round(b.fraction * 100)

type Tab = 'reading' | 'library' | 'search'

export default function Bookshelf({ books, importing, onImport, onOpen, onDelete }: {
  books: BookMeta[]; importing: string
  onImport: (files: FileList) => void; onOpen: (b: BookMeta) => void; onDelete: (b: BookMeta) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [menuId, setMenuId] = useState('')
  const [query, setQuery] = useState('')
  const [confirmDel, setConfirmDel] = useState<BookMeta | null>(null)
  const [showAppearance, setShowAppearance] = useState(false)
  const { s: settings, update: updateSettings } = useSettings()
  const inProgress = useMemo(() => books.filter(b => b.fraction > 0.001 && b.fraction < 0.995), [books])
  const [tab, setTab] = useState<Tab>(inProgress.length ? 'reading' : 'library')
  const recent = inProgress[0] ?? books[0]
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? books.filter(b => (b.title + b.author).toLowerCase().includes(q)) : books
  }, [books, query])
  const pick = () => inputRef.current?.click()

  const bookCell = (b: BookMeta) => (
    <div key={b.id} className="book-cell">
      <button className="book-main" onClick={() => onOpen(b)}>
        <Cover book={b} />
        <span className="book-title">{b.title}</span>
        <span className="book-author">{b.author || fmtLabel(b)}</span>
        {b.fraction > 0.001 && (
          <span className="progress-line"><span style={{ width: pct(b) + '%' }} /></span>
        )}
      </button>
      <button className="book-menu-btn" aria-label="书籍操作"
        onClick={() => setMenuId(menuId === b.id ? '' : b.id)}><MoreHorizontal size={15} strokeWidth={2.2} /></button>
      {menuId === b.id && (
        <div className="book-menu">
          <button onClick={() => { setMenuId(''); onOpen(b) }}>打开</button>
          <button className="danger" onClick={() => { setMenuId(''); setConfirmDel(b) }}>删除</button>
        </div>
      )}
    </div>
  )

  const listRow = (b: BookMeta) => (
    <button key={b.id} className="list-row" onClick={() => onOpen(b)}>
      <span className="list-cover"><Cover book={b} /></span>
      <span className="list-info">
        <span className="list-title">{b.title}</span>
        <span className="list-meta">{[b.author, fmtLabel(b)].filter(Boolean).join(' · ')}</span>
        {b.fraction > 0.001
          ? <span className="list-progress"><span className="progress-line"><span style={{ width: pct(b) + '%' }} /></span><em>已读 {pct(b)}%</em></span>
          : <span className="list-meta dim">未读</span>}
      </span>
      <ChevronRight size={17} className="list-chev" />
    </button>
  )

  return (
    <div className="shelf">
      <input ref={inputRef} type="file" multiple hidden accept=".epub,.txt,.pdf,*/*"
        onChange={e => { if (e.target.files?.length) onImport(e.target.files); e.target.value = '' }} />
      {importing && <div className="import-toast" role="status">{importing}</div>}

      {tab === 'reading' && (
        <div className="tab-page" key="reading">
          <header className="shelf-head">
            <div><h1>阅读中</h1><p className="head-sub">{books.length ? `书库共 ${books.length} 本` : '开卷有益'}</p></div>
            <span className="head-actions">
              <button className="head-icon-btn" aria-label="外观设置" onClick={() => setShowAppearance(true)}><SunMoon size={20} strokeWidth={1.8} /></button>
              <button className="head-icon-btn" aria-label="导入书籍" onClick={pick}><Plus size={21} strokeWidth={2} /></button>
            </span>
          </header>
          {recent ? (
            <>
              <section className="hero" onClick={() => onOpen(recent)} role="button" tabIndex={0}
                onKeyDown={e => e.key === 'Enter' && onOpen(recent)}>
                <span className="hero-cover"><Cover book={recent} /></span>
                <div className="hero-info">
                  <p className="hero-kicker">{recent.fraction > 0.001 ? '上次读到' : '最近添加'}</p>
                  <h2>{recent.title}</h2>
                  <p className="hero-author">{[recent.author, fmtLabel(recent)].filter(Boolean).join(' · ')}</p>
                  {recent.fraction > 0.001 && (
                    <span className="hero-progress">
                      <span className="progress-line"><span style={{ width: pct(recent) + '%' }} /></span>
                      <em>{pct(recent)}%</em>
                    </span>
                  )}
                  <span className="continue-btn">{recent.fraction > 0.001 ? '继续阅读' : '开始阅读'}</span>
                </div>
              </section>
              {inProgress.length > 1 && (
                <>
                  <h3 className="section-title">还在读</h3>
                  <div className="list-card">{inProgress.slice(1, 6).map(listRow)}</div>
                </>
              )}
              {books.length > 1 && (
                <>
                  <h3 className="section-title">最近阅读</h3>
                  <div className="recent-row">{books.slice(0, 10).map(b => (
                    <button key={b.id} className="recent-item" onClick={() => onOpen(b)}>
                      <Cover book={b} /><span>{b.title}</span>
                    </button>
                  ))}</div>
                </>
              )}
              <button className="import-banner" onClick={pick}>
                <span className="import-banner-icon"><Plus size={20} strokeWidth={2} /></span>
                <span className="import-banner-text"><strong>导入书籍</strong><small>EPUB、TXT、PDF，存在这台设备上</small></span>
                <ChevronRight size={17} className="list-chev" />
              </button>
            </>
          ) : (
            <div className="shelf-empty">
              <span className="empty-badge"><BookOpen size={30} strokeWidth={1.4} /></span>
              <p className="empty-big">还没有书</p>
              <p>导入一本 EPUB、TXT 或 PDF，<br />读到哪里都会记着。</p>
              <button className="continue-btn" onClick={pick}>导入书籍</button>
            </div>
          )}
        </div>
      )}

      {tab === 'library' && (
        <div className="tab-page" key="library">
          <header className="shelf-head">
            <div><h1>书库</h1><p className="head-sub">{books.length} 本 · 按最近阅读排序</p></div>
            <span className="head-actions">
              <button className="head-icon-btn" aria-label="外观设置" onClick={() => setShowAppearance(true)}><SunMoon size={20} strokeWidth={1.8} /></button>
              <button className="head-icon-btn" aria-label="导入书籍" onClick={pick}><Plus size={21} strokeWidth={2} /></button>
            </span>
          </header>
          {books.length ? (
            <main className="book-grid">
              {books.map(bookCell)}
              <button className="import-tile" onClick={pick}>
                <span className="import-tile-box"><span className="import-plus"><Plus size={22} strokeWidth={2} /></span></span>
                <span>导入书籍</span>
              </button>
            </main>
          ) : (
            <div className="shelf-empty">
              <span className="empty-badge"><LibraryBig size={30} strokeWidth={1.4} /></span>
              <p className="empty-big">书库是空的</p>
              <p>把书放进来，这里就是你的书架。</p>
              <button className="continue-btn" onClick={pick}>导入书籍</button>
            </div>
          )}
        </div>
      )}

      {tab === 'search' && (
        <div className="tab-page" key="search">
          <header className="shelf-head"><div><h1>搜索</h1><p className="head-sub">按书名或作者找书</p></div>
            <button className="head-icon-btn" aria-label="外观设置" onClick={() => setShowAppearance(true)}><SunMoon size={20} strokeWidth={1.8} /></button></header>
          <div className="shelf-search">
            <Search size={18} />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="书名或作者" autoFocus />
            {query && <button aria-label="清除" onClick={() => setQuery('')}><X size={17} /></button>}
          </div>
          {query.trim() && !filtered.length
            ? <p className="empty-note center">没有找到「{query}」</p>
            : query.trim()
              ? <main className="book-grid">{filtered.map(bookCell)}</main>
              : books.length
                ? <><h3 className="section-title">全部书籍</h3><div className="list-card">{books.map(listRow)}</div></>
                : <p className="empty-note center">书库还没有书</p>}
        </div>
      )}

      {confirmDel && (
        <div className="modal-scrim" onClick={() => setConfirmDel(null)}>
          <div className="modal" role="alertdialog" aria-label="删除确认" onClick={e => e.stopPropagation()}>
            <p className="modal-title">删除《{confirmDel.title}》？</p>
            <p className="modal-body">书和阅读进度会一起删掉，无法恢复。</p>
            <div className="modal-actions">
              <button className="modal-cancel" onClick={() => setConfirmDel(null)}>取消</button>
              <button className="modal-danger" onClick={() => { onDelete(confirmDel); setConfirmDel(null) }}>删除</button>
            </div>
          </div>
        </div>
      )}

      {showAppearance && <>
        <div className="scrim fixed" onClick={() => setShowAppearance(false)} />
        <div className="sheet fixed" role="dialog" aria-label="外观设置"><div className="sheet-handle" />
          <div className="drawer-head"><span>外观</span>
            <button className="icon-btn" onClick={() => setShowAppearance(false)} aria-label="关闭"><X size={20} strokeWidth={1.8} /></button></div>
          <div className="appearance-grid">
            {([['light', '浅色'], ['dark', '深色'], ['system', '跟随系统'], ['schedule', '按时间自动']] as [Appearance, string][]).map(([v, label]) => (
              <button key={v} className={settings.appearance === v ? 'on' : ''}
                onClick={() => updateSettings({ appearance: v })}>{label}</button>
            ))}
          </div>
          {settings.appearance === 'schedule' && (
            <div className="set-row"><span>浅色时段</span>
              <span className="time-inputs">
                <input type="time" aria-label="浅色开始" value={settings.lightStart}
                  onChange={e => updateSettings({ lightStart: e.target.value || '07:00' })} />
                <span>至</span>
                <input type="time" aria-label="深色开始" value={settings.darkStart}
                  onChange={e => updateSettings({ darkStart: e.target.value || '19:00' })} />
              </span>
            </div>
          )}
          <div className="set-row"><span>阅读页跟随外观</span>
            <button className={'switch' + (settings.readerFollow ? ' on' : '')} role="switch" aria-checked={settings.readerFollow}
              aria-label="阅读页跟随外观" onClick={() => updateSettings({ readerFollow: !settings.readerFollow })}><span /></button>
          </div>
        </div>
      </>}
      <nav className="tab-bar" aria-label="主导航">
        <button className={tab === 'reading' ? 'on' : ''} onClick={() => setTab('reading')}>
          <BookOpen size={23} strokeWidth={1.7} /><span>阅读中</span>
        </button>
        <button className={tab === 'library' ? 'on' : ''} onClick={() => setTab('library')}>
          <LibraryBig size={23} strokeWidth={1.7} /><span>书库</span>
        </button>
        <button className={tab === 'search' ? 'on' : ''} onClick={() => setTab('search')}>
          <Search size={23} strokeWidth={1.7} /><span>搜索</span>
        </button>
      </nav>
    </div>
  )
}
