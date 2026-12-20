import { useEffect, useRef, useState } from 'react'
import { BookOpen, MoreHorizontal, Plus } from 'lucide-react'
import type { BookRecord } from '../lib/types'

function Cover({ book }: { book: BookRecord }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!book.cover) return
    const u = URL.createObjectURL(book.cover)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [book.cover])
  if (url) return <img className="cover-img" src={url} alt="" />
  return (
    <div className="cover-fallback">
      <span className="cover-seal">开卷</span>
      <span className="cover-title">{book.title}</span>
      {book.author && <span className="cover-author">{book.author}</span>}
    </div>
  )
}

export default function Bookshelf({ books, importing, onImport, onOpen, onDelete }: {
  books: BookRecord[]; importing: string
  onImport: (files: FileList) => void; onOpen: (b: BookRecord) => void; onDelete: (b: BookRecord) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [menuId, setMenuId] = useState('')
  const recent = books[0]
  return (
    <div className="shelf">
      <header className="shelf-head">
        <h1>开卷<span className="title-seal">读</span></h1>
        <button className="primary-btn" onClick={() => inputRef.current?.click()}><Plus size={17} strokeWidth={2} />导入书籍</button>
        <input ref={inputRef} type="file" multiple hidden accept=".epub,.txt,.pdf,*/*"
          onChange={e => { if (e.target.files?.length) onImport(e.target.files); e.target.value = '' }} />
      </header>
      {importing && <p className="importing">{importing}</p>}
      {!books.length && !importing && (
        <div className="shelf-empty">
          <BookOpen size={44} strokeWidth={1.1} className="empty-icon" /><p className="empty-big">书架还是空的</p>
          <p>导入 EPUB、TXT 或 PDF，书存在这台设备上，关掉重开接着读。</p>
          <button className="primary-btn big" onClick={() => inputRef.current?.click()}>选一本书导入</button>
        </div>
      )}
      {recent && recent.fraction > 0 && recent.fraction < 0.995 && (
        <button className="continue-strip" onClick={() => onOpen(recent)}>
          <span className="continue-label">继续阅读</span>
          <span className="continue-title">{recent.title}</span>
          <span className="continue-pct">{Math.round(recent.fraction * 100)}%</span>
        </button>
      )}
      <main className="book-grid">
        {books.map(b => (
          <div key={b.id} className="book-cell">
            <button className="book-main" onClick={() => onOpen(b)}>
              <Cover book={b} />
              <span className="book-title">{b.title}</span>
              <span className="book-author">{b.author || (b.format === 'pdf' ? `PDF · ${b.pageCount ?? ''} 页` : b.format.toUpperCase())}</span>
              <span className="progress-line"><span style={{ width: Math.round(b.fraction * 100) + '%' }} /></span>
              <span className="book-pct">{b.fraction > 0 ? `已读 ${Math.round(b.fraction * 100)}%` : '未读'}</span>
            </button>
            <button className="book-menu-btn" aria-label="书籍操作"
              onClick={() => setMenuId(menuId === b.id ? '' : b.id)}><MoreHorizontal size={18} /></button>
            {menuId === b.id && (
              <div className="book-menu">
                <button onClick={() => { setMenuId(''); onOpen(b) }}>打开</button>
                <button className="danger" onClick={() => { setMenuId(''); if (confirm(`删除《${b.title}》？书和阅读进度会一起删掉。`)) onDelete(b) }}>删除</button>
              </div>
            )}
          </div>
        ))}
      </main>
      <footer className="shelf-foot">共 {books.length} 本 · 书只存在这台设备上</footer>
    </div>
  )
}
