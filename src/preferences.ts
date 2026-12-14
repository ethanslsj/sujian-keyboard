import { useEffect, useState } from 'react'

export interface PersonalWord {
  code: string
  text: string
  uses: number
  manual?: boolean
}

export const defaults = {
  dark: false,
  haptics: true,
  sound: false,
  preview: true,
  correct: true,
  fuzzy: false,
  learning: true,
  keepDraft: false,
  latex: false,
  systemSpeech: false,
  doubleSpace: true,
}
export type Preferences = typeof defaults

export function readLocal<T>(key: string, initial: T): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem('sujian:' + key) || localStorage.getItem('keyflow:' + key) || 'null')
    if (value === null || value === undefined) return initial
    if (Array.isArray(initial)) return (Array.isArray(value) ? value : initial) as T
    if (typeof initial === 'object') return (typeof value === 'object' && !Array.isArray(value) ? value : initial) as T
    return (typeof value === typeof initial ? value : initial) as T
  } catch {
    return initial
  }
}

export function writeLocal(key: string, value: unknown) {
  try {
    if (value === null) { localStorage.removeItem('sujian:' + key); localStorage.removeItem('keyflow:' + key) }
    else localStorage.setItem('sujian:' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function readSettings() {
  const stored = readLocal<Record<string, unknown>>('settings', {})
  return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, typeof stored[key] === 'boolean' ? stored[key] : value])) as Preferences
}

export function usePreferences() {
  const [settings, setSettings] = useState<Preferences>(readSettings)
  const [words, setWords] = useState<PersonalWord[]>(() => validWords(readLocal('words', [])))
  const [temporary, setTemporary] = useState(false)
  useEffect(() => { if (!writeLocal('settings', settings)) setTemporary(true) }, [settings])
  useEffect(() => { if (!writeLocal('words', words)) setTemporary(true) }, [words])
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === 'sujian:settings') setSettings(readSettings())
      if (event.key === 'sujian:words') setWords(validWords(readLocal('words', [])))
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  return { settings, setSettings, words, setWords, temporary }
}

export const codeFor = (value: string) => value.toLowerCase().replace(/ü/g, 'v').replace(/[\s']/g, '')

export function validWords(data: unknown): PersonalWord[] {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const legacy = data as { lexicon?: unknown[]; shortcuts?: unknown[] }
    data = [...(Array.isArray(legacy.lexicon) ? legacy.lexicon : []), ...(Array.isArray(legacy.shortcuts) ? legacy.shortcuts : [])]
  }
  if (!Array.isArray(data)) return []
  const words = new Map<string, PersonalWord>()
  for (const item of data.slice(0, 10000)) {
    const inputCode = item?.code ?? item?.key ?? item?.trigger
    const inputText = item?.text ?? item?.expansion
    if (typeof inputCode !== 'string' || typeof inputText !== 'string') continue
    const code = codeFor(inputCode)
    const text = inputText.trim()
    if (!/^[a-z]{1,64}$/.test(code) || !text || text.length > 60 || text.includes('\n')) continue
    const uses = Math.max(1, Math.min(1000, Math.floor(+(item.uses ?? item.count)) || 1))
    const id = `${code}:${text}`
    if (!words.has(id)) words.set(id, { code, text, uses, manual: !!item.manual || !!item.trigger })
  }
  return [...words.values()].sort((a, b) => Number(b.manual) - Number(a.manual)).slice(0, 5000)
}

export function remember(words: PersonalWord[], code: string, text: string, manual = false) {
  const [entry] = validWords([{code, text, manual}])
  if (!entry) return words
  const index = words.findIndex((w) => w.code === entry.code && w.text === entry.text)
  const previous = words[index]
  entry.uses = Math.min(1000, (previous?.uses || 0) + 1)
  entry.manual = !!(manual || previous?.manual)
  const result = words.slice()
  if (index >= 0) result.splice(index, 1)
  const firstLearned = entry.manual ? 0 : result.findIndex(w => !w.manual)
  result.splice(firstLearned === -1 ? result.length : firstLearned, 0, entry)
  if (result.length > 5000) result.pop()
  return result
}
