import { create } from 'zustand'
import { kvGet, kvSet } from './db'

export type ThemeName = 'white' | 'paper' | 'eye' | 'night' | 'black'
export type FontName = 'song' | 'hei' | 'kai'
export interface Settings {
  fontSize: number; lineHeight: number; margin: number
  font: FontName; theme: ThemeName; indent: boolean; flow: 'paginated' | 'scrolled'
}
export const defaultSettings: Settings = {
  fontSize: 19, lineHeight: 1.75, margin: 22, font: 'song', theme: 'white', indent: true, flow: 'paginated',
}
export const THEMES: Record<ThemeName, { label: string; bg: string; fg: string; muted: string; line: string }> = {
  white: { label: '白', bg: '#ffffff', fg: '#1c1e21', muted: '#6b7280', line: '#e7e7e7' },
  paper: { label: '米纸', bg: '#f7f2e7', fg: '#2b2620', muted: '#857a68', line: '#e3dac7' },
  eye: { label: '护眼', bg: '#dfe9d8', fg: '#24301f', muted: '#5f7055', line: '#c4d4b8' },
  night: { label: '夜间', bg: '#1d1f24', fg: '#c9ccd4', muted: '#7d828e', line: '#33363e' },
  black: { label: '纯黑', bg: '#000000', fg: '#b8bcc4', muted: '#6e7278', line: '#26282c' },
}
export const FONTS: Record<FontName, { label: string; stack: string }> = {
  song: { label: '宋体', stack: '"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC",SimSun,serif' },
  hei: { label: '黑体', stack: '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif' },
  kai: { label: '楷体', stack: '"Kaiti SC","STKaiti","KaiTi","Noto Serif CJK SC",serif' },
}
export function bookCss(s: Settings): string {
  const t = THEMES[s.theme]
  return `
    html { background: ${t.bg} !important; }
    body { background: ${t.bg} !important; color: ${t.fg} !important;
      font-family: ${FONTS[s.font].stack} !important;
      font-size: ${s.fontSize}px !important; line-height: ${s.lineHeight} !important; margin: 0 !important; padding: 0 !important;
      text-align: justify; }
    p, div, section, article { max-width: none !important; }
    p { margin: 0 0 0.55em 0 !important; ${s.indent ? 'text-indent: 2em;' : 'text-indent: 0;'} }
    h1,h2,h3,h4 { color: ${t.fg} !important; line-height: 1.45; text-indent: 0; }
    a { color: #0071e3 !important; }
    img { max-width: 100% !important; height: auto !important; }
  `
}
let saveT = 0
interface Store { s: Settings; loaded: boolean; load: () => Promise<void>; update: (p: Partial<Settings>) => void }
export const useSettings = create<Store>((set, get) => ({
  s: defaultSettings, loaded: false,
  load: async () => {
    const saved = await kvGet<Partial<Settings>>('settings')
    set({ s: { ...defaultSettings, ...saved }, loaded: true })
  },
  update: (p) => {
    const s = { ...get().s, ...p }
    set({ s })
    window.clearTimeout(saveT)
    saveT = window.setTimeout(() => void kvSet('settings', s), 350)
  },
}))
