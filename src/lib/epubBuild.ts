import { zipSync, strToU8 } from 'fflate'

export interface Chapter { title: string; paragraphs: string[]; heading?: boolean }
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function buildEpub(title: string, author: string, chapters: Chapter[]): Blob {
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {}
  files['mimetype'] = [strToU8('application/epub+zip'), { level: 0 }]
  files['META-INF/container.xml'] = [strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`), { level: 6 }]
  const items = chapters.map((_, i) => `<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')
  const spine = chapters.map((_, i) => `<itemref idref="c${i}"/>`).join('')
  const navLis = chapters.map((c, i) => `<li><a href="c${i}.xhtml">${esc(c.title)}</a></li>`).join('')
  files['OEBPS/content.opf'] = [strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uid" version="3.0">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:kaijuan:${Date.now()}</dc:identifier>
<dc:title>${esc(title)}</dc:title><dc:creator>${esc(author || '佚名')}</dc:creator>
<dc:language>zh-CN</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
</metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items}</manifest>
<spine>${spine}</spine></package>`), { level: 6 }]
  files['OEBPS/nav.xhtml'] = [strToU8(`<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>目录</title></head>
<body><nav epub:type="toc"><h1>目录</h1><ol>${navLis}</ol></nav></body></html>`), { level: 6 }]
  chapters.forEach((c, i) => {
    const body = c.paragraphs.map(p => p.startsWith('\u0001') ? `<h3>${esc(p.slice(1))}</h3>` : `<p>${esc(p)}</p>`).join('\n')
    files[`OEBPS/c${i}.xhtml`] = [strToU8(`<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${esc(c.title)}</title></head>
<body><h2>${esc(c.title)}</h2>\n${body}</body></html>`), { level: 6 }]
  })
  const zipped = zipSync(files as never)
  return new Blob([zipped.buffer as ArrayBuffer], { type: 'application/epub+zip' })
}
