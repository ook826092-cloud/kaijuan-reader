import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { Bookmark, TocItem } from '../lib/types'
import { THEMES, FONTS, useSettings, useAppearanceDark, effectiveReaderTheme, type ThemeName, type FontName } from '../lib/settings'

export function TocPanel({ toc, current, currentLabel, onGo, onClose }: {
  toc: TocItem[]; current?: string; currentLabel?: string; onGo: (href: string) => void; onClose: () => void
}) {
  const flat = toc.flatMap(function walk(i: TocItem): TocItem[] { return [i, ...(i.subitems ?? []).flatMap(walk)] })
  const curIdx = flat.findIndex(i => i.href === current || i.label === currentLabel)
  const [showAll, setShowAll] = useState(curIdx >= 200)
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bodyRef.current?.querySelector('[data-current="1"]')?.scrollIntoView({ block: 'center' })
  }, [])
  const render = (items: TocItem[], depth: number): React.ReactNode => items.map((it, i) => (
    <div key={depth + '-' + i}>
      <button data-current={current === it.href || currentLabel === it.label ? '1' : undefined}
        className={'toc-item' + (current === it.href || currentLabel === it.label ? ' current' : '')}
        style={{ paddingLeft: 18 + depth * 18 }} onClick={() => { onGo(it.href); onClose() }}>
        {it.label}
      </button>
      {it.subitems?.length ? render(it.subitems, depth + 1) : null}
    </div>
  ))
  return (
    <div className="drawer" role="dialog" aria-label="目录">
      <div className="drawer-head"><span>目录</span><button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={20} strokeWidth={1.8} /></button></div>
      <div className="drawer-body" ref={bodyRef}>{toc.length ? <>
        {render(showAll ? toc : toc.slice(0, 200), 0)}
        {!showAll && toc.length > 200 && <button className="more-btn" onClick={() => setShowAll(true)}>显示全部 {toc.length} 项</button>}
      </> : <p className="empty-note">这本书没有目录</p>}</div>
    </div>
  )
}

export interface SearchHit { label: string; excerpt: string; target: string }
export function SearchPanel({ onSearch, onGo, onClose }: {
  onSearch: (q: string) => Promise<SearchHit[]>; onGo: (target: string) => void; onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [submitted, setSubmitted] = useState('')
  const [busy, setBusy] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const run = async () => {
    if (!q.trim()) return
    setBusy(true); setHits(null); setSubmitted(q.trim())
    try { setHits(await onSearch(q.trim())) } finally { setBusy(false) }
  }
  return (
    <div className="drawer" role="dialog" aria-label="搜索">
      <div className="drawer-head"><span>全书搜索</span><button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={20} strokeWidth={1.8} /></button></div>
      <div className="search-row">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="输入要找的词"
          onKeyDown={e => e.key === 'Enter' && run()} autoFocus />
        <button className="primary-btn" onClick={run} disabled={busy}>{busy ? '搜索中' : '搜索'}</button>
      </div>
      <div className="drawer-body">
        {hits === null && !busy && <p className="empty-note">输入词语，在全书中查找</p>}
        {hits !== null && hits.length === 0 && <p className="empty-note">没有找到「{q}」</p>}
        {(showAll ? hits : hits?.slice(0, 60))?.map((h, i) => (
          <button key={i} className="hit-item" onClick={() => { onGo(h.target); onClose() }}>
            <span className="hit-label">{h.label}</span>
            <span className="hit-excerpt">{highlight(h.excerpt, submitted)}</span>
          </button>
        ))}
        {!showAll && hits && hits.length > 60 && <button className="more-btn" onClick={() => setShowAll(true)}>显示全部 {hits.length} 条</button>}
      </div>
    </div>
  )
}

export function BookmarksPanel({ bookmarks, onGo, onDelete, onClose }: {
  bookmarks: Bookmark[]; onGo: (b: Bookmark) => void; onDelete: (id: string) => void; onClose: () => void
}) {
  return (
    <div className="drawer" role="dialog" aria-label="书签">
      <div className="drawer-head"><span>书签</span><button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={20} strokeWidth={1.8} /></button></div>
      <div className="drawer-body">
        {!bookmarks.length && <p className="empty-note">还没有书签。阅读时点底栏的书签按钮添加。</p>}
        {bookmarks.map(b => (
          <div key={b.id} className="bookmark-row">
            <button className="bookmark-main" onClick={() => { onGo(b); onClose() }}>
              <span>{b.label}</span>
              <span className="bookmark-meta">{Math.round(b.fraction * 100)}%</span>
            </button>
            <button className="icon-btn" aria-label="删除书签" onClick={() => onDelete(b.id)}><X size={18} strokeWidth={1.8} /></button>
          </div>
        ))}
      </div>
    </div>
  )
}

export function SettingsPanel({ onClose, showFlow = true }: { onClose: () => void; showFlow?: boolean }) {
  const { s, update } = useSettings()
  const dark = useAppearanceDark()
  const effTheme = effectiveReaderTheme(s, dark)
  const stepper = (label: string, val: string, dec: () => void, inc: () => void) => (
    <div className="set-row"><span>{label}</span>
      <div className="stepper">
        <button onClick={dec} aria-label={label + '减小'}>−</button><span>{val}</span>
        <button onClick={inc} aria-label={label + '增大'}>+</button>
      </div>
    </div>
  )
  return (
    <div className="sheet" role="dialog" aria-label="排版设置"><div className="sheet-handle" />
      <div className="drawer-head"><span>排版</span><button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={20} strokeWidth={1.8} /></button></div>
      {stepper('字号', String(s.fontSize), () => update({ fontSize: Math.max(13, s.fontSize - 1) }), () => update({ fontSize: Math.min(30, s.fontSize + 1) }))}
      {stepper('行距', s.lineHeight.toFixed(2), () => update({ lineHeight: Math.max(1.3, +(s.lineHeight - 0.1).toFixed(2)) }), () => update({ lineHeight: Math.min(2.4, +(s.lineHeight + 0.1).toFixed(2)) }))}
      {stepper('页边距', String(s.margin), () => update({ margin: Math.max(8, s.margin - 4) }), () => update({ margin: Math.min(48, s.margin + 4) }))}
      <div className="set-row"><span>字体</span>
        <div className="seg">{(Object.keys(FONTS) as FontName[]).map(f => (
          <button key={f} className={s.font === f ? 'on' : ''} onClick={() => update({ font: f })}>{FONTS[f].label}</button>))}
        </div>
      </div>
      <div className="set-row"><span>主题</span>
        <div className="theme-row">{(Object.keys(THEMES) as ThemeName[]).map(t => (
          <button key={t} className={'theme-dot' + (effTheme === t ? ' on' : '')}
            style={{ background: THEMES[t].bg, color: THEMES[t].fg }} onClick={() => update({ theme: t, readerFollow: false })}>{THEMES[t].label}</button>))}
        </div>
      </div>
      <div className="set-row"><span>阅读页跟随外观</span>
        <button className={'switch' + (s.readerFollow ? ' on' : '')} role="switch" aria-checked={s.readerFollow}
          aria-label="阅读页跟随外观" onClick={() => update({ readerFollow: !s.readerFollow })}><span /></button>
      </div>
      <div className="set-row"><span>首行缩进</span>
        <button className={'switch' + (s.indent ? ' on' : '')} role="switch" aria-checked={s.indent}
          onClick={() => update({ indent: !s.indent })}><span /></button>
      </div>
      {showFlow && <div className="set-row"><span>阅读方式</span>
        <div className="seg">
          <button className={s.flow === 'paginated' ? 'on' : ''} onClick={() => update({ flow: 'paginated' })}>分页</button>
          <button className={s.flow === 'scrolled' ? 'on' : ''} onClick={() => update({ flow: 'scrolled' })}>滚动</button>
        </div>
      </div>}
    </div>
  )
}

function highlight(text: string, q: string): React.ReactNode {
  if (!q) return text
  const parts = text.split(q)
  if (parts.length === 1) return text
  return parts.flatMap((part, i) => i === 0 ? [part] : [<mark key={i}>{q}</mark>, part])
}
