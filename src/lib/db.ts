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
      await d.put('files', file, b.id + ':file')
      if (cover) await d.put('files', cover, b.id + ':cover')
      if (reflowBlob) await d.put('files', reflowBlob, b.id + ':reflow')
      await d.put('books', { ...meta, hasCover: !!cover })
    }
  }
  // 0.2 初版 files 是整条记录对象，拆成独立键，封面读取不再带出整本书
  const keys = await d.getAllKeys('files')
  for (const k of keys) {
    if (typeof k === 'string' && !k.includes(':')) {
      const rec = await d.get('files', k) as BookFiles | undefined
      if (rec?.file) {
        await d.put('files', rec.file, k + ':file')
        if (rec.cover) await d.put('files', rec.cover, k + ':cover')
        if (rec.reflowBlob) await d.put('files', rec.reflowBlob, k + ':reflow')
        await d.delete('files', k)
      }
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
  const d = await db()
  const file = await d.get('files', id + ':file') as Blob | undefined
  if (!file) return undefined
  return { file }
}
export async function getCover(id: string): Promise<Blob | undefined> {
  return (await db()).get('files', id + ':cover') as Promise<Blob | undefined>
}
export async function getReflow(id: string): Promise<Blob | undefined> {
  return (await db()).get('files', id + ':reflow') as Promise<Blob | undefined>
}
export async function putBook(b: BookRecord) {
  const d = await db()
  const tx = d.transaction(['books', 'files'], 'readwrite')
  const fs = tx.objectStore('files')
  void fs.put(b.file, b.id + ':file')
  if (b.cover) void fs.put(b.cover, b.id + ':cover')
  if (b.reflowBlob) void fs.put(b.reflowBlob, b.id + ':reflow')
  void tx.objectStore('books').put(strip(b))
  await tx.done
}
/** 进度/状态更新：只写元数据小记录，绝不重写书本体 */
export async function putMeta(m: BookMeta) { await (await db()).put('books', m) }
export async function putReflow(id: string, reflowBlob: Blob) {
  await (await db()).put('files', reflowBlob, id + ':reflow')
}
export async function deleteBook(id: string) {
  const d = await db()
  const tx = d.transaction(['books', 'files', 'bookmarks'], 'readwrite')
  await tx.objectStore('books').delete(id)
  const fs = tx.objectStore('files')
  void fs.delete(id + ':file'); void fs.delete(id + ':cover'); void fs.delete(id + ':reflow')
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
