export type BookFormat = 'epub' | 'txt' | 'pdf'
/** 书架/进度用的轻量元数据：不含书本体，翻页存进度只写这条小记录 */
export interface BookMeta {
  id: string
  title: string
  author: string
  format: BookFormat
  hasCover?: boolean
  addedAt: number
  lastReadAt: number
  fraction: number
  cfi?: string
  pdfPage?: number
  pdfMode?: 'original' | 'reflow'
  pageCount?: number
  reflowCfi?: string
  reflowFraction?: number
}
/** 导入时的一次性完整记录，落盘时拆成 meta + files 两条 */
export interface BookRecord extends BookMeta {
  file: Blob
  cover?: Blob
  reflowBlob?: Blob
}
export interface BookFiles { file: Blob; cover?: Blob; reflowBlob?: Blob }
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
