import { openDB, type IDBPDatabase } from 'idb'
import type { BookMeta, BookRecord, BookFiles, Bookmark } from './types'

let dbp: Promise<IDBPDatabase> | null = null
function db() {
  dbp ??= openDB('kaijuan-reader', 2, {
    upgrade(d) {
      if (!d.objectStoreNames.contains('books')) d.createObjectStore('books', { keyPath: 'id' })
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files')
      if (!d.objectStoreNames.contains('bookmarks')) {
        const bm = d.createObjectStore('bookmarks', { keyPath: 'id' })
        bm.createIndex('by-book', 'bookId')
      }
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv')
    },
  }).then(async d => { await migrate(d); return d })
  return dbp
}
/** 0.1 旧库：books 记录里塞着整本书 Blob，迁到 files 店，books 只留元数据 */
async function migrate(d: IDBPDatabase) {
  const all = await d.getAll('books') as BookRecord[]
  for (const b of all) {
    if (b && (b as BookRecord).file) {
      const { file, cover, reflowBlob, ...meta } = b
      await d.put('files', { file, cover, reflowBlob } satisfies BookFiles, b.id)
      await d.put('books', { ...meta, hasCover: !!cover })
    }
  }
}
const strip = (b: BookRecord): BookMeta => {
  const { file: _f, cover: _c, reflowBlob: _r, ...meta } = b
  return { ...meta, hasCover: b.hasCover ?? !!b.cover }
}
export async function listBooks(): Promise<BookMeta[]> {
  const all = await (await db()).getAll('books') as BookRecord[]
  return all.map(strip).sort((a, b) => b.lastReadAt - a.lastReadAt)
}
export async function getBookFiles(id: string): Promise<BookFiles | undefined> {
  return (await db()).get('files', id) as Promise<BookFiles | undefined>
}
export async function getCover(id: string): Promise<Blob | undefined> {
  return (await getBookFiles(id))?.cover
}
export async function putBook(b: BookRecord) {
  const d = await db()
  const tx = d.transaction(['books', 'files'], 'readwrite')
  await tx.objectStore('files').put({ file: b.file, cover: b.cover, reflowBlob: b.reflowBlob } satisfies BookFiles, b.id)
  await tx.objectStore('books').put(strip(b))
  await tx.done
}
/** 进度/状态更新：只写元数据小记录，绝不重写书本体 */
export async function putMeta(m: BookMeta) { await (await db()).put('books', m) }
export async function putReflow(id: string, reflowBlob: Blob) {
  const d = await db()
  const cur = await d.get('files', id) as BookFiles | undefined
  if (cur) await d.put('files', { ...cur, reflowBlob }, id)
}
export async function deleteBook(id: string) {
  const d = await db()
  const tx = d.transaction(['books', 'files', 'bookmarks'], 'readwrite')
  await tx.objectStore('books').delete(id)
  await tx.objectStore('files').delete(id)
  const idx = tx.objectStore('bookmarks').index('by-book')
  let cur = await idx.openCursor(id)
  while (cur) { await cur.delete(); cur = await cur.continue() }
  await tx.done
}
export async function listBookmarks(bookId: string): Promise<Bookmark[]> {
  const all = await (await db()).getAllFromIndex('bookmarks', 'by-book', bookId) as Bookmark[]
  return all.sort((a, b) => a.fraction - b.fraction)
}
export async function putBookmark(b: Bookmark) { await (await db()).put('bookmarks', b) }
export async function deleteBookmark(id: string) { await (await db()).delete('bookmarks', id) }
export async function kvGet<T>(key: string): Promise<T | undefined> { return (await db()).get('kv', key) }
export async function kvSet(key: string, val: unknown) { await (await db()).put('kv', val, key) }
