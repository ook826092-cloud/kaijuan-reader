export type BookFormat = 'epub' | 'txt' | 'pdf'
export interface BookRecord {
  id: string
  title: string
  author: string
  format: BookFormat
  file: Blob
  cover?: Blob
  addedAt: number
  lastReadAt: number
  fraction: number
  cfi?: string
  pdfPage?: number
  pdfMode?: 'original' | 'reflow'
  pageCount?: number
  reflowBlob?: Blob
  reflowCfi?: string
  reflowFraction?: number
}
export interface Bookmark {
  id: string
  bookId: string
  label: string
  cfi?: string
  pdfPage?: number
  fraction: number
  createdAt: number
}
export interface TocItem { label: string; href: string; subitems?: TocItem[] }
