import { openDB, type IDBPDatabase } from 'idb'
import type { BookRecord, Bookmark } from './types'

let dbp: Promise<IDBPDatabase> | null = null
function db() {
  dbp ??= openDB('kaijuan-reader', 1, {
    upgrade(d) {
      d.createObjectStore('books', { keyPath: 'id' })
      const bm = d.createObjectStore('bookmarks', { keyPath: 'id' })
      bm.createIndex('by-book', 'bookId')
      d.createObjectStore('kv')
    },
  })
  return dbp
}
export async function listBooks(): Promise<BookRecord[]> {
  const all = await (await db()).getAll('books') as BookRecord[]
  return all.sort((a, b) => b.lastReadAt - a.lastReadAt)
}
export async function getBook(id: string) { return (await db()).get('books', id) as Promise<BookRecord | undefined> }
export async function putBook(b: BookRecord) { await (await db()).put('books', b) }
export async function deleteBook(id: string) {
  const d = await db()
  const tx = d.transaction(['books', 'bookmarks'], 'readwrite')
  await tx.objectStore('books').delete(id)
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
