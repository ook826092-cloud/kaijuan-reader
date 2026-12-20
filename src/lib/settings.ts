import { create } from 'zustand'
import { useEffect, useState } from 'react'
import { kvGet, kvSet } from './db'

export type ThemeName = 'white' | 'eye' | 'night' | 'black'
export type FontName = 'song' | 'hei' | 'kai'
export type Appearance = 'light' | 'dark' | 'system' | 'schedule'
export interface Settings {
  fontSize: number; lineHeight: number; margin: number
  font: FontName; theme: ThemeName; indent: boolean; flow: 'paginated' | 'scrolled'
  appearance: Appearance; lightStart: string; darkStart: string; readerFollow: boolean
}
export const defaultSettings: Settings = {
  fontSize: 19, lineHeight: 1.75, margin: 22, font: 'song', theme: 'white', indent: true, flow: 'paginated',
  appearance: 'schedule', lightStart: '07:00', darkStart: '19:00', readerFollow: true,
}
export const THEMES: Record<ThemeName, { label: string; bg: string; fg: string; muted: string; line: string }> = {
  white: { label: '白', bg: '#ffffff', fg: '#1c1e21', muted: '#6b7280', line: '#e7e7e7' },
  eye: { label: '护眼', bg: '#dfe9d8', fg: '#24301f', muted: '#5f7055', line: '#c4d4b8' },
  night: { label: '夜间', bg: '#1d1f24', fg: '#c9ccd4', muted: '#7d828e', line: '#33363e' },
  black: { label: '纯黑', bg: '#000000', fg: '#b8bcc4', muted: '#6e7278', line: '#26282c' },
}
export const FONTS: Record<FontName, { label: string; stack: string }> = {
  song: { label: '宋体', stack: '"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC",SimSun,serif' },
  hei: { label: '黑体', stack: '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif' },
  kai: { label: '楷体', stack: '"Kaiti SC","STKaiti","KaiTi","Noto Serif CJK SC",serif' },
}
export function bookCss(s: Settings, themeName: ThemeName = s.theme): string {
  const t = THEMES[themeName]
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
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return (h || 0) * 60 + (m || 0) }
export function isDarkNow(s: Settings, now = new Date()): boolean {
  if (s.appearance === 'light') return false
  if (s.appearance === 'dark') return true
  if (s.appearance === 'system') return window.matchMedia('(prefers-color-scheme: dark)').matches
  const cur = now.getHours() * 60 + now.getMinutes()
  const lo = toMin(s.lightStart), hi = toMin(s.darkStart)
  const light = lo <= hi ? cur >= lo && cur < hi : cur >= lo || cur < hi
  return !light
}
/** 阅读页主题与外壳分开；跟随开关默认开（自动模式下随外壳昼夜），手动选阅读主题即退出跟随 */
export function effectiveReaderTheme(s: Settings, dark: boolean): ThemeName {
  if (s.readerFollow) return dark ? 'black' : 'white'
  return s.theme
}
export function useAppearanceDark(): boolean {
  const s = useSettings(st => st.s)
  const [dark, setDark] = useState(() => isDarkNow(s))
  useEffect(() => {
    const tick = () => setDark(isDarkNow(useSettings.getState().s))
    tick()
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', tick)
    const iv = window.setInterval(tick, 30000)
    document.addEventListener('visibilitychange', tick)
    return () => { mq.removeEventListener('change', tick); window.clearInterval(iv); document.removeEventListener('visibilitychange', tick) }
  }, [s.appearance, s.lightStart, s.darkStart])
  return dark
}
let saveT = 0
interface Store { s: Settings; loaded: boolean; load: () => Promise<void>; update: (p: Partial<Settings>) => void }
export const useSettings = create<Store>((set, get) => ({
  s: defaultSettings, loaded: false,
  load: async () => {
    const saved = await kvGet<Partial<Settings>>('settings')
    const merged = { ...defaultSettings, ...saved }
    if (!(merged.theme in THEMES)) merged.theme = 'white'
    if (!['light', 'dark', 'system', 'schedule'].includes(merged.appearance)) merged.appearance = 'schedule'
    set({ s: merged, loaded: true })
  },
  update: (p) => {
    const s = { ...get().s, ...p }
    set({ s })
    try { localStorage.setItem('kaijuan-appearance', JSON.stringify({ a: s.appearance, lo: s.lightStart, hi: s.darkStart })) } catch { /* noop */ }
    window.clearTimeout(saveT)
    saveT = window.setTimeout(() => void kvSet('settings', s), 350)
  },
}))
