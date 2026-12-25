import { useEffect, useState } from 'react'

export interface PersonalWord {
  code: string
  text: string
  uses: number
  manual?: boolean
  /** Epoch day of the latest use, for recency decay. */
  at?: number
}

/** After the context `key` (1–2 trailing Han characters), the user entered `text`. */
export interface PersonalPair {
  key: string
  text: string
  uses: number
  at: number
}

export const today = () => Math.floor(Date.now() / 86_400_000)
const pairLimit = 4000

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
  const [pairs, setPairs] = useState<PersonalPair[]>(() => validPairs(readLocal('pairs', [])))
  const [temporary, setTemporary] = useState(false)
  useEffect(() => { if (!writeLocal('settings', settings)) setTemporary(true) }, [settings])
  useEffect(() => { if (!writeLocal('words', words)) setTemporary(true) }, [words])
  useEffect(() => { if (!writeLocal('pairs', pairs)) setTemporary(true) }, [pairs])
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === 'sujian:settings') setSettings(readSettings())
      if (event.key === 'sujian:words') setWords(validWords(readLocal('words', [])))
      if (event.key === 'sujian:pairs') setPairs(validPairs(readLocal('pairs', [])))
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  return { settings, setSettings, words, setWords, pairs, setPairs, temporary }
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
    const at = Number.isFinite(item.at) ? Math.floor(item.at) : undefined
    if (!words.has(id)) words.set(id, { code, text, uses, manual: !!item.manual || !!item.trigger, ...(at === undefined ? {} : { at }) })
  }
  return [...words.values()].sort((a, b) => Number(b.manual) - Number(a.manual)).slice(0, 5000)
}

export function remember(words: PersonalWord[], code: string, text: string, manual = false, day = today()) {
  const [entry] = validWords([{code, text, manual}])
  if (!entry) return words
  const index = words.findIndex((w) => w.code === entry.code && w.text === entry.text)
  const previous = words[index]
  entry.uses = Math.min(1000, (previous?.uses || 0) + 1)
  entry.manual = !!(manual || previous?.manual)
  entry.at = day
  const result = words.slice()
  if (index >= 0) result.splice(index, 1)
  const firstLearned = entry.manual ? 0 : result.findIndex(w => !w.manual)
  result.splice(firstLearned === -1 ? result.length : firstLearned, 0, entry)
  if (result.length > 5000) result.pop()
  return result
}

const han = /^\p{Script=Han}+$/u

export function validPairs(data: unknown): PersonalPair[] {
  if (!Array.isArray(data)) return []
  const pairs = new Map<string, PersonalPair>()
  for (const item of data.slice(-pairLimit * 2)) {
    const key = item?.key, text = item?.text
    if (typeof key !== 'string' || typeof text !== 'string') continue
    if (!han.test(key) || key.length > 2 || !han.test(text) || text.length > 6) continue
    const uses = Math.max(1, Math.min(1000, Math.floor(+item.uses) || 1))
    const at = Number.isFinite(item.at) ? Math.floor(item.at) : today()
    pairs.delete(key + ' ' + text)
    pairs.set(key + ' ' + text, { key, text, uses, at })
  }
  return [...pairs.values()].slice(-pairLimit)
}

/** Record what followed the trailing context. The newest entries stay at the end. */
export function rememberPair(pairs: PersonalPair[], before: string, text: string, day = today()) {
  if (!han.test(text) || text.length > 6) return pairs
  const chars = [...before.slice(-2)]
  if (!chars.length || !han.test(chars[chars.length - 1])) return pairs
  const keys = [chars[chars.length - 1]]
  if (chars.length === 2 && han.test(chars[0])) keys.push(chars.join(''))
  let result = pairs.slice()
  for (const key of keys) {
    const index = result.findIndex(pair => pair.key === key && pair.text === text)
    const uses = Math.min(1000, (index >= 0 ? result[index].uses : 0) + 1)
    if (index >= 0) result.splice(index, 1)
    result.push({ key, text, uses, at: day })
  }
  if (result.length > pairLimit) result = result.slice(-pairLimit)
  return result
}

/** Weight of a learned item: more uses count more, and old habits fade (half-life 60 days). */
export function strengthOf(uses: number, at: number | undefined, day = today()) {
  const age = at === undefined ? 30 : Math.max(0, day - at)
  return Math.log1p(uses) * 1.2 * 0.5 ** (age / 60)
}
