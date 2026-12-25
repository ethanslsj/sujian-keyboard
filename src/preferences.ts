import { useEffect, useState } from 'react'

export interface PersonalWord {
  code: string
  text: string
  uses: number
  manual?: boolean
  /** Epoch day of the latest use, for recency decay. */
  at?: number
}

export interface PersonalPair {
  key: string
  text: string
  uses: number
  at: number
  manual?: boolean
}

export const today = () => Math.floor(Date.now() / 86_400_000)
export const pairLimit = 8000
export const contextLimit = 8
export const wordLimit = 5000

export const defaults = {
  dark: false,
  haptics: true,
  sound: false,
  preview: true,
  correct: true,
  emojiSuggestions: true,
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
    const backup = data as { words?: unknown[]; lexicon?: unknown[]; shortcuts?: unknown[] }
    data = [backup.words, backup.lexicon, backup.shortcuts].filter(Array.isArray).flat()
  }
  if (!Array.isArray(data)) return []
  const words = new Map<string, PersonalWord>()
  for (const item of data.slice(0, wordLimit * 2)) {
    const inputCode = item?.code ?? item?.key ?? item?.trigger
    const inputText = item?.text ?? item?.expansion
    if (typeof inputCode !== 'string' || typeof inputText !== 'string') continue
    const code = codeFor(inputCode)
    const text = inputText.trim()
    if (!/^[a-z]{1,64}$/.test(code) || !text || text.length > 60 || text.includes('\n')) continue
    const uses = Math.max(1, Math.min(1000, Math.floor(+(item.uses ?? item.count)) || 1))
    const id = `${code}:${text}`
    const at = Number.isFinite(item.at) ? Math.floor(item.at) : undefined
    const previous = words.get(id)
    const manual = !!(item.manual || item.trigger || previous?.manual)
    const latest = at === undefined ? previous?.at : Math.max(previous?.at ?? at, at)
    words.set(id, { code, text, uses: Math.max(uses, previous?.uses ?? 0), manual, at: latest })
  }
  return [...words.values()].sort((a, b) => Number(b.manual) - Number(a.manual)).slice(0, wordLimit)
}

export function remember(words: PersonalWord[], code: string, text: string, manual = false, day = today()) {
  const [entry] = validWords([{code, text, manual}])
  if (!entry) return words
  const index = words.findIndex((w) => w.code === entry.code && w.text === entry.text)
  const previous = words[index]
  if (!previous && words.length >= wordLimit && words.every(word => word.manual)) return words
  entry.uses = Math.min(1000, (previous?.uses || 0) + 1)
  entry.manual = !!(manual || previous?.manual)
  entry.at = day
  const result = words.slice()
  if (index >= 0) result.splice(index, 1)
  const firstLearned = entry.manual ? 0 : result.findIndex(w => !w.manual)
  result.splice(firstLearned === -1 ? result.length : firstLearned, 0, entry)
  if (result.length > wordLimit) result.pop()
  return result
}

const han = /^\p{Script=Han}+$/u

function trimPairs(pairs: PersonalPair[]) {
  if (pairs.length <= pairLimit) return pairs
  let excess = pairs.length - pairLimit
  const kept = pairs.filter(pair => {
    if (pair.manual || !excess) return true
    excess--
    return false
  })
  return kept.slice(0, pairLimit)
}

export function validPairs(data: unknown): PersonalPair[] {
  if (!Array.isArray(data)) return []
  const pairs = new Map<string, PersonalPair>()
  for (const item of data.slice(0, pairLimit * 2)) {
    const key = item?.key, text = item?.text
    if (typeof key !== 'string' || typeof text !== 'string') continue
    if (!han.test(key) || [...key].length > contextLimit) continue
    if (item.manual === true ? !text.trim() || text.length > 32 || /[\r\n]/.test(text) : !han.test(text) || text.length > 8) continue
    const uses = Math.max(1, Math.min(1000, Math.floor(+item.uses) || 1))
    const at = Number.isFinite(item.at) ? Math.floor(item.at) : today()
    const id = key + ' ' + text
    const previous = pairs.get(id)
    const manual = item.manual === true || !!previous?.manual
    pairs.set(id, { key, text, uses: Math.max(uses, previous?.uses ?? 0), at: Math.max(at, previous?.at ?? at), ...(manual && { manual }) })
  }
  return trimPairs([...pairs.values()])
}

export function memoryBackup(words: PersonalWord[], pairs: PersonalPair[]) {
  return JSON.stringify({ version: 2, words, pairs })
}

export function mergeMemory(data: unknown, words: PersonalWord[], pairs: PersonalPair[]) {
  const incomingWords = validWords(data)
  const incomingPairs = data && typeof data === 'object' && 'pairs' in data ? validPairs(data.pairs) : []
  if (!incomingWords.length && !incomingPairs.length) throw new Error('Empty dictionary')
  return {
    words: incomingWords.length ? validWords([...words, ...incomingWords]) : words,
    pairs: incomingPairs.length ? validPairs([...pairs, ...incomingPairs]) : pairs,
  }
}

/** Record what followed the trailing context. The newest entries stay at the end. */
export function rememberPair(pairs: PersonalPair[], before: string, text: string, day = today(), manual = false) {
  if (manual) {
    if (!validPairs([{ key: before, text, manual }]).length) return pairs
  } else if (!han.test(text) || text.length > 8) return pairs
  const tail = before.slice(-contextLimit * 2).match(/\p{Script=Han}+$/u)?.[0]
  if (!tail) return pairs
  const chars = [...tail].slice(-contextLimit)
  const lengths = manual ? [chars.length] : [1, 2, 4, contextLimit]
  const updates = new Map<string, PersonalPair>()
  for (const length of lengths) {
    const key = chars.slice(-length).join('')
    updates.set(key, { key, text, uses: 1, at: day, ...(manual && { manual }) })
    if (length >= chars.length) break
  }
  const result = pairs.filter(pair => {
    const next = pair.text === text && updates.get(pair.key)
    if (!next) return true
    next.uses = Math.min(1000, pair.uses + 1)
    if (pair.manual) next.manual = true
    return false
  })
  if (result.length >= pairLimit && result.every(pair => pair.manual)) return pairs
  result.push(...updates.values())
  return trimPairs(result)
}

/** Weight of a learned item: more uses count more, and old habits fade (half-life 60 days). */
export function strengthOf(uses: number, at: number | undefined, day = today()) {
  const age = at === undefined ? 30 : Math.max(0, day - at)
  return Math.log1p(uses) * 1.2 * 0.5 ** (age / 60)
}
