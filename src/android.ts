import type { Frame } from './text'

export type Session = {
  id: number
  secret: boolean
  numeric: boolean
  numberKeys: string
  privateField: boolean
  latin: boolean
  noSuggestions?: boolean
  context?: '微积分' | '高等代数' | '物理'
  action: string
  voiceEligible: boolean
  clipboardEligible: boolean
}

export type ClipItem = { key: string; text: string; pinned: boolean }
export type ClipState = { enabled: boolean; items: ClipItem[]; notice: string }
export type VoiceState = { id: number; phase: 'idle' | 'permission' | 'preparing' | 'listening' | 'finishing' | 'review' | 'error'; text: string; engine?: 'system' | 'offline'; candidates?: string[] }

declare global {
  interface Window {
    SujianHost?: { post(message: string): void }
    sujianSession?: (session: Session | null) => void
    sujianCursor?: (id: number) => void
    sujianRestored?: (id: number, request: number, success: boolean) => void
    sujianClips?: (id: number, state: ClipState) => void
    sujianClipCommit?: (id: number) => void
    sujianNotePaste?: (text: string) => void
    sujianVoice?: (state: VoiceState) => void
    sujianVoiceOptions?: (state: { granted: boolean; sensor: boolean; automatic: boolean }) => void
  }
}

export const android = typeof window !== 'undefined' && !!window.SujianHost
export const systemKeyboard = android && location.hash === '#ime'

export function send(type: string, id?: number, data?: Record<string, unknown>) {
  window.SujianHost?.post(JSON.stringify({ type, id, ...data }))
}

function committed(doc: Frame) {
  const start = doc.start - doc.py.length
  return { text: doc.text.slice(0, start) + doc.text.slice(doc.end), start, end: start }
}

export function changeBetween(previous: Frame, next: Frame) {
  const old = previous.py ? committed(previous) : previous
  const current = next.py ? committed(next) : next
  if (old.text === current.text) {
    if (current.start === old.start && current.end === old.end) return null
    return { type: 'select', start: current.start - old.start, end: current.end - old.start }
  }
  let prefix = 0, suffix = 0
  while (prefix < old.start && prefix < current.text.length && old.text[prefix] === current.text[prefix]) prefix++
  while (suffix < old.text.length - old.end && suffix < current.text.length - prefix && old.text[old.text.length - 1 - suffix] === current.text[current.text.length - 1 - suffix]) suffix++
  if (prefix && /[\uD800-\uDBFF]/.test(old.text[prefix - 1])) prefix--
  if (suffix && /[\uDC00-\uDFFF]/.test(old.text[old.text.length - suffix])) suffix--
  const cursor = current.text.length - suffix
  return {
    type: 'edit', left: old.start - prefix, right: old.text.length - old.end - suffix,
    text: current.text.slice(prefix, cursor), start: current.start - cursor, end: current.end - cursor,
  }
}
