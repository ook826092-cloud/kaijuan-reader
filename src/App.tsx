import { useEffect, useRef, useState, useCallback } from 'react'
import type { BookRecord } from './lib/types'
import { listBooks, putBook, deleteBook, kvGet, kvSet } from './lib/db'
import { importFile } from './lib/importBook'
import { sampleBook } from './lib/sample'
import { useSettings, THEMES } from './lib/settings'
import Bookshelf from './components/Bookshelf'
import FoliateReader from './components/FoliateReader'
import SimpleReader from './components/SimpleReader'
import PdfReader from './components/PdfReader'

export default function App() {
  const [books, setBooks] = useState<BookRecord[]>([])
  const [current, setCurrent] = useState<BookRecord | null>(null)
  const [importing, setImporting] = useState('')
  const [ready, setReady] = useState(false)
  const saveTimer = useRef<number>(0)
  const loadSettings = useSettings(st => st.load)
  const themeName = useSettings(st => st.s.theme)
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', current ? THEMES[themeName].bg : '#fbfaf7')
  })

  useEffect(() => {
    ;(async () => {
      await loadSettings()
      let all = await listBooks()
      if (!all.length && !(await kvGet<boolean>('sampleSeeded'))) {
        await putBook(sampleBook())
        await kvSet('sampleSeeded', true)
        all = await listBooks()
      }
      setBooks(all)
      // 恢复上次状态：上次在读就直接回到那本书那一页，在书架就停在书架
      const lastView = await kvGet<string>('lastView')
      const lastId = await kvGet<string>('lastBookId')
      if (lastView === 'reader' && lastId) {
        const b = all.find(x => x.id === lastId)
        if (b) setCurrent(b)
      }
      setReady(true)
    })()
  }, [loadSettings])

  const persist = useCallback((book: BookRecord) => {
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => { void putBook(book) }, 400)
  }, [])

  const open = (b: BookRecord) => {
    const updated = { ...b, lastReadAt: Date.now() }
    setCurrent(updated)
    void putBook(updated)
    void kvSet('lastView', 'reader')
    void kvSet('lastBookId', b.id)
  }
  const back = async () => {
    setCurrent(null)
    void kvSet('lastView', 'shelf')
    setBooks(await listBooks())
  }
  const onImport = async (files: FileList) => {
    const list = [...files]
    for (let i = 0; i < list.length; i++) {
      setImporting(`正在导入 ${list[i].name}（${i + 1}/${list.length}）`)
      try {
        const rec = await importFile(list[i])
        await putBook(rec)
      } catch (e) {
        setImporting(`导入失败：${list[i].name} ${e instanceof Error ? e.message : ''}`)
        await new Promise(r => setTimeout(r, 2200))
      }
    }
    setImporting('')
    setBooks(await listBooks())
  }
  const updateCurrent = (patch: Partial<BookRecord>) => {
    setCurrent(prev => {
      if (!prev) return prev
      const next = { ...prev, ...patch, lastReadAt: Date.now() }
      persist(next)
      return next
    })
  }

  if (!ready) return <div className="boot">开卷</div>
  if (current) {
    if (current.format === 'pdf') {
      return <PdfReader book={current} onBack={back} onUpdate={updateCurrent} />
    }
    const Reader = location.protocol === 'file:' ? SimpleReader : FoliateReader
    return (
      <Reader book={current} fileBlob={current.file} initialCfi={current.cfi}
        onProgress={(cfi, fraction) => updateCurrent({ cfi, fraction })} onBack={back} />
    )
  }
  return (
    <Bookshelf books={books} importing={importing} onImport={onImport} onOpen={open}
      onDelete={async b => { await deleteBook(b.id); setBooks(await listBooks()) }} />
  )
}
