import { useEffect, useRef, useState } from 'react'
import { BookOpen, LibraryBig, Search, Plus, MoreHorizontal, X } from 'lucide-react'
import type { BookRecord } from '../lib/types'

function Cover({ book, large }: { book: BookRecord; large?: boolean }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!book.cover) return
    const u = URL.createObjectURL(book.cover)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [book.cover])
  return (
    <span className={'cover-wrap' + (large ? ' large' : '')}>
      {url
        ? <img className="cover-img" src={url} alt="" />
        : <span className="cover-fallback" style={{ background: fallbackColor(book.title) }}><span className="cover-title">{book.title}</span>
            {book.author && <span className="cover-author">{book.author}</span>}</span>}
    </span>
  )
}

const FALLBACK_COLORS = ['#2c2c2e', '#1f3a3d', '#3d2c35', '#26324d', '#37402c', '#4a3226']
function fallbackColor(title: string) {
  let h = 0
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length]
}

type Tab = 'reading' | 'library' | 'search'

export default function Bookshelf({ books, importing, onImport, onOpen, onDelete }: {
  books: BookRecord[]; importing: string
  onImport: (files: FileList) => void; onOpen: (b: BookRecord) => void; onDelete: (b: BookRecord) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [menuId, setMenuId] = useState('')
  const [query, setQuery] = useState('')
  const inProgress = books.filter(b => b.fraction > 0.001 && b.fraction < 0.995)
  const [tab, setTab] = useState<Tab>(inProgress.length ? 'reading' : 'library')
  const recent = inProgress[0] ?? books[0]
  const filtered = query.trim()
    ? books.filter(b => (b.title + b.author).toLowerCase().includes(query.trim().toLowerCase()))
    : books

  const bookCell = (b: BookRecord) => (
    <div key={b.id} className="book-cell">
      <button className="book-main" onClick={() => onOpen(b)}>
        <Cover book={b} />
        {b.fraction > 0.001 && (
          <span className="progress-line"><span style={{ width: Math.round(b.fraction * 100) + '%' }} /></span>
        )}
        <span className="book-title">{b.title}</span>
        <span className="book-author">{b.author || ' '}</span>
      </button>
      <button className="book-menu-btn" aria-label="书籍操作"
        onClick={() => setMenuId(menuId === b.id ? '' : b.id)}><MoreHorizontal size={17} /></button>
      {menuId === b.id && (
        <div className="book-menu">
          <button onClick={() => { setMenuId(''); onOpen(b) }}>打开</button>
          <button className="danger" onClick={() => { setMenuId(''); if (confirm(`删除《${b.title}》？书和阅读进度会一起删掉。`)) onDelete(b) }}>删除</button>
        </div>
      )}
    </div>
  )

  return (
    <div className="shelf">
      <input ref={inputRef} type="file" multiple hidden accept=".epub,.txt,.pdf,*/*"
        onChange={e => { if (e.target.files?.length) onImport(e.target.files); e.target.value = '' }} />

      {tab === 'reading' && (
        <>
          <header className="shelf-head"><h1>阅读中</h1></header>
          {importing && <p className="importing">{importing}</p>}
          {recent ? (
            <>
              <section className="hero">
                <button className="hero-cover" onClick={() => onOpen(recent)}><Cover book={recent} large /></button>
                <div className="hero-info">
                  <p className="hero-kicker">{recent.fraction > 0.001 ? '继续阅读' : '最近添加'}</p>
                  <h2>{recent.title}</h2>
                  {recent.author && <p className="hero-author">{recent.author}</p>}
                  {recent.fraction > 0.001 && (
                    <>
                      <span className="progress-line hero-progress"><span style={{ width: Math.round(recent.fraction * 100) + '%' }} /></span>
                      <p className="hero-pct">已读 {Math.round(recent.fraction * 100)}%</p>
                    </>
                  )}
                  <button className="continue-btn" onClick={() => onOpen(recent)}>
                    {recent.fraction > 0.001 ? '继续阅读' : '开始阅读'}
                  </button>
                </div>
              </section>
              {books.length > 1 && (
                <>
                  <h3 className="section-title">最近阅读</h3>
                  <div className="recent-row">{books.slice(0, 8).map(b => (
                    <button key={b.id} className="recent-item" onClick={() => onOpen(b)}>
                      <Cover book={b} /><span>{b.title}</span>
                    </button>
                  ))}</div>
                </>
              )}
            </>
          ) : (
            <div className="shelf-empty">
              <span className="empty-badge"><BookOpen size={30} strokeWidth={1.4} /></span>
              <p className="empty-big">还没有在读的书</p>
              <p>去书库导入一本，读到哪里都会记着。</p>
              <button className="continue-btn" onClick={() => setTab('library')}>去书库</button>
            </div>
          )}
        </>
      )}

      {tab === 'library' && (
        <>
          <header className="shelf-head">
            <h1>书库</h1>
            <button className="head-icon-btn" aria-label="导入书籍" onClick={() => inputRef.current?.click()}>
              <Plus size={22} strokeWidth={1.9} />
            </button>
          </header>
          {importing && <p className="importing">{importing}</p>}
          <main className="book-grid">
            {books.map(bookCell)}
            <button className="import-tile" onClick={() => inputRef.current?.click()}>
              <span className="import-tile-box"><Plus size={26} strokeWidth={1.5} /></span>
              <span>导入书籍</span>
            </button>
          </main>
        </>
      )}

      {tab === 'search' && (
        <>
          <header className="shelf-head"><h1>搜索</h1></header>
          <div className="shelf-search">
            <Search size={18} />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="书名或作者" autoFocus />
            {query && <button aria-label="清除" onClick={() => setQuery('')}><X size={17} /></button>}
          </div>
          {query.trim() && !filtered.length
            ? <p className="empty-note center">没有找到「{query}」</p>
            : <main className="book-grid">{filtered.map(bookCell)}</main>}
        </>
      )}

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
