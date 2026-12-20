import { Suspense, lazy, useEffect, useRef, useState, useCallback } from 'react'
import type { BookMeta } from './lib/types'
import { listBooks, putBook, putMeta, deleteBook, getBookFiles, kvGet, kvSet } from './lib/db'
import { sampleBook } from './lib/sample'
import { useSettings, THEMES, useAppearanceDark, effectiveReaderTheme } from './lib/settings'
import Bookshelf from './components/Bookshelf'

// 阅读器与 PDF 引擎按需加载：书架首屏不背 1.9MB 主包
const FoliateReader = lazy(() => import('./components/FoliateReader'))
const SimpleReader = lazy(() => import('./components/SimpleReader'))
const PdfReader = lazy(() => import('./components/PdfReader'))

export default function App() {
  const [books, setBooks] = useState<BookMeta[]>([])
  const [current, setCurrent] = useState<BookMeta | null>(null)
  const [currentFile, setCurrentFile] = useState<Blob | null>(null)
  const [importing, setImporting] = useState('')
  const [ready, setReady] = useState(false)
  const saveTimer = useRef<number>(0)
  const metaRef = useRef<BookMeta | null>(null)
  const loadSettings = useSettings(st => st.load)
  const settings = useSettings(st => st.s)
  const dark = useAppearanceDark()
  const themeName = effectiveReaderTheme(settings, dark)
  useEffect(() => {
    document.documentElement.dataset.appearance = dark ? 'dark' : 'light'
    document.documentElement.style.background = dark ? '#0b0b0d' : '#ffffff'
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', current ? THEMES[themeName].bg : dark ? '#0b0b0d' : '#ffffff')
  }, [current, themeName, dark])

  const openBook = useCallback(async (b: BookMeta) => {
    const files = await getBookFiles(b.id)
    if (!files?.file) { setImporting(`《${b.title}》文件已损坏，请删除后重新导入`); return }
    const updated = { ...b, lastReadAt: Date.now() }
    metaRef.current = updated
    setCurrentFile(files.file)
    setCurrent(updated)
    void putMeta(updated)
    void kvSet('lastView', 'reader')
    void kvSet('lastBookId', b.id)
  }, [])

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
      setReady(true)
      const lastView = await kvGet<string>('lastView')
      const lastId = await kvGet<string>('lastBookId')
      if (lastView === 'reader' && lastId) {
        const b = all.find(x => x.id === lastId)
        if (b) void openBook(b)
      }
    })()
  }, [loadSettings, openBook])

  const back = useCallback(async () => {
    window.clearTimeout(saveTimer.current)
    if (metaRef.current) await putMeta(metaRef.current)
    metaRef.current = null
    setCurrent(null)
    setCurrentFile(null)
    void kvSet('lastView', 'shelf')
    setBooks(await listBooks())
  }, [])

  const onImport = useCallback(async (files: FileList) => {
    const list = [...files] // FileList 是活对象，input 清空即失效，必须先复制
    setImporting('正在导入…')
    const { importFile } = await import('./lib/importBook')
    let failed = 0
    for (let i = 0; i < list.length; i++) {
      setImporting(`正在导入 ${list[i].name}（${i + 1}/${list.length}）`)
      try {
        await putBook(await importFile(list[i]))
      } catch (e) {
        failed++
        setImporting(`导入失败：${list[i].name}，${e instanceof Error ? e.message : '无法识别'}`)
        await new Promise(r => setTimeout(r, 2600))
      }
    }
    setImporting(failed ? `${failed} 本导入失败，其余已上架` : '')
    if (failed) window.setTimeout(() => setImporting(''), 3000)
    setBooks(await listBooks())
  }, [])

  /** 进度更新只改 ref + 防抖写元数据小记录，不触发整树重渲染、不重写书本体 */
  const updateCurrent = useCallback((patch: Partial<BookMeta>) => {
    const cur = metaRef.current
    if (!cur) return
    metaRef.current = { ...cur, ...patch, lastReadAt: Date.now() }
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      if (metaRef.current) void putMeta(metaRef.current)
    }, 700)
  }, [])

  if (!ready) return <div className="boot"><span>开卷</span></div>
  if (current && currentFile) {
    const fallback = <div className="boot" style={{ background: THEMES[themeName].bg }}><span>开卷</span></div>
    if (current.format === 'pdf') {
      return <Suspense fallback={fallback}><PdfReader book={current} fileBlob={currentFile} onBack={back} onUpdate={updateCurrent} /></Suspense>
    }
    const Reader = location.protocol === 'file:' ? SimpleReader : FoliateReader
    return (
      <Suspense fallback={fallback}>
        <Reader book={current} fileBlob={currentFile} initialCfi={current.cfi}
          onProgress={(cfi, fraction) => updateCurrent({ cfi, fraction })} onBack={back} />
      </Suspense>
    )
  }
  return (
    <Bookshelf books={books} importing={importing} onImport={onImport} onOpen={b => void openBook(b)}
      onDelete={async b => { await deleteBook(b.id); setBooks(await listBooks()) }} />
  )
}
