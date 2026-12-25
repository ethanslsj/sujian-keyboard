import science from './data/science.txt?raw'
import { mixedKeys, matchesSyllables } from './mixed'
import dictionary from './data/pinyin.txt?raw'
import hints from './data/hints.txt?raw'
import { abbreviations, mathAliases, mixedTerms, supplement } from './data/vocabulary'
import { isEnglish, pinyinRepairs, variations } from './spelling'
import { codeFor, contextLimit, strengthOf, today, type PersonalPair, type PersonalWord } from './preferences'
import { respellings, syllables } from './respell'
import { PINYIN_DICT, ZH_NEXT_WORDS } from './legacy/pinyinDict'
import { mathPairs } from './data/math-pairs'
import { commonPairs } from './data/offline-model'
import { formulaByCode } from './math'
import { SortedRows } from './lexicon'
import type { readPacked } from './packed'

export interface Candidate {
  text: string
  code: string
  used: number
  /** `respell` replaces the typed pinyin with a repaired spelling instead of committing text. */
  kind?: 'literal' | 'correction' | 'prediction' | 'template' | 'fuzzy' | 'respell'
  label?: string
  latex?: string
}

interface Word {
  text: string
  code: string
  lengths?: string
  weight: number
}

interface Path { text: string; score: number }
type Index = Map<string, Word[]>
const full: Index = new Map()
// Exact spellings from the auditable supplement/science sources. Repair probes
// use this compact set and never scan the large legacy or downloaded dictionary.
const repairKeys = new Set<string>()
const initials: Index = new Map()
const prefixes: Index = new Map()
const entries = new SortedRows(dictionary)
const hintRows = new SortedRows(hints)
const exactCache: Index = new Map()
const missing = new Map<string, boolean>()
const completionCache: Index = new Map()
const initialPrefixes = new Set<string>()
const mixedCache: Index = new Map()
const shorthandCache: Index = new Map()
const wordCache = new Map<number, Word>()
const nextCharacters = new Map<string, Map<string, number>>()
// Prefixes let a multi-character learned/common continuation support its first
// character too (超市 → 买东西 should support the in-progress 买).
const commonPairPrefixes = new Set<string>()
for (const [key, words] of commonPairs) for (const text of words)
  for (let n = 1; n <= Math.min(4, text.length); n++) commonPairPrefixes.add(key + '\0' + text.slice(0, n))
const baseWeight = Math.log(95_200_000)
let extraRows = new SortedRows('')
let extraHints = new SortedRows('')
let packed: ReturnType<typeof readPacked> | undefined
const extraCache = new Map<number, Word>()
const repairOptions = new Map<string, Array<[Word, number]>>()
type RepairPath = { text: string; score: number; key: string; edits: number; tail?: boolean }
let repairLattice: { code: string; before: string; revision: number; beams: RepairPath[][] } | undefined
// Bumped whenever ranking inputs change (dictionary pack, learned pairs).
let revision = 0

export function installExtension(dictionary: string | ReturnType<typeof readPacked>, hints = '') {
  if (typeof dictionary === 'string') {
    extraRows = new SortedRows(dictionary)
    extraHints = new SortedRows(hints)
    packed = undefined
  } else {
    packed = dictionary
    extraRows = dictionary.rows
    extraHints = dictionary.hints
  }
  extraCache.clear()
  repairOptions.clear()
  revision++
  exactCache.clear()
  missing.clear()
  completionCache.clear()
  shorthandCache.clear()
  mixedCache.clear()
}

function boundedSet<K, V>(map: Map<K, V>, key: K, value: V, limit = 6000) {
  if (map.has(key)) map.delete(key)
  else if (map.size >= limit) {
    // Evict the oldest 20% rather than clearing the entire cache to avoid latency spikes.
    let drop = Math.max(1, Math.floor(limit * 0.2))
    for (const oldKey of map.keys()) {
      map.delete(oldKey)
      if (--drop <= 0) break
    }
  }
  map.set(key, value)
}

function extraDecode(i: number): Word {
  const cached = extraCache.get(i)
  if (cached) return cached
  const word = packed ? packed.word(i) : decodeRow(extraRows, i)
  boundedSet(extraCache, i, word)
  return word
}

function extraHint(tag: string) {
  const index = extraHints.findExact(tag)
  if (index < 0) return []
  if (packed) return Array.from(packed.ids(index), extraDecode)
  return extraHints.row(index).split(' ').slice(1).map(n => extraDecode(parseInt(n, 36)))
}

const pairIndexes = new WeakMap<readonly PersonalPair[], Map<string, PersonalPair[]>>()
function pairsByContext(pairs: readonly PersonalPair[]) {
  let groups = pairIndexes.get(pairs)
  if (!groups) {
    groups = new Map<string, PersonalPair[]>()
    for (const pair of pairs) {
      const list = groups.get(pair.key)
      if (list) list.push(pair)
      else groups.set(pair.key, [pair])
    }
    pairIndexes.set(pairs, groups)
  }
  return groups
}

let personalContexts = new Map<string, PersonalPair[]>()
const pairScores = new Map<string, Map<string, number> | null>()
export function setPersonalPairs(pairs: readonly PersonalPair[]) {
  personalContexts = pairsByContext(pairs)
  pairScores.clear()
  revision++
}

function pairBonus(before: string, text: string) {
  if (!personalContexts.size || !before) return 0
  const tail = before.slice(-contextLimit * 2)
  let scores = pairScores.get(tail)
  if (scores === undefined) {
    scores = null
    for (let length = tail.length; length > 0; length--) {
      const matches = personalContexts.get(tail.slice(-length))
      if (!matches) continue
      scores ??= new Map()
      const day = today()
      for (const pair of matches) {
        if (scores.has(pair.text)) continue
        const strength = strengthOf(pair.uses, pair.at, day)
        scores.set(pair.text, pair.manual ? 12 : 1 + 2 * strength + Math.max(0, length - 2) * 0.7)
      }
    }
    boundedSet(pairScores, tail, scores, 256)
  }
  return scores?.get(text) ?? 0
}

const personalIndexes = new WeakMap<readonly PersonalWord[], Map<string, PersonalWord[]>>()
function personalIndex(words: readonly PersonalWord[]) {
  const cached = personalIndexes.get(words)
  if (cached) return cached
  const groups = new Map<string, PersonalWord[]>()
  function add(key: string, word: PersonalWord) {
    const list = groups.get(key)
    if (list) list.push(word)
    else groups.set(key, [word])
  }
  for (const word of words) {
    const code = word.code.includes("'") ? codeFor(word.code) : word.code
    add(code[0], word)
    if (code.length >= 2) add(code.slice(0, 2), word)
    if (word.text.length >= 3 && /^\p{Script=Han}{2}/u.test(word.text)) add(word.text.slice(0, 2), word)
  }
  personalIndexes.set(words, groups)
  return groups
}

function matchingWords(words: PersonalWord[], code: string) {
  if (words.length < 128) return words
  const groups = personalIndex(words)
  const keys = new Set([code[0]])
  for (let offset = 1; offset + 1 < code.length; offset++) {
    if (code[offset] !== code[0]) keys.add(code.slice(offset, offset + 2))
  }
  return Array.from(keys).flatMap(key => groups.get(key) ?? [])
}

function personalNext(before: string, pairs: readonly PersonalPair[], words: readonly PersonalWord[]) {
  const contexts = pairsByContext(pairs)
  const phrases = personalIndex(words)
  const day = today()
  const scores = new Map<string, number>()
  const offer = (text: string, score: number) => scores.set(text, Math.max(score, scores.get(text) ?? 0))
  for (let n = Math.min(before.length, contextLimit * 2); n > 0; n--) {
    const key = before.slice(-n)
    const list = contexts.get(key)
    if (list) for (const pair of list) {
      const strength = strengthOf(pair.uses, pair.at, day)
      if (pair.manual || strength >= 0.1) offer(pair.text, n * 3 + Math.min(2.9, strength) + (pair.manual ? 4 : 0))
    }
    if (n < 2) continue
    const matches = phrases.get(key.slice(0, 2))
    if (matches) for (const word of matches) {
      if (word.text.length <= n || !word.text.startsWith(key)) continue
      const strength = strengthOf(word.uses, word.at, day)
      if (word.manual || strength >= 0.8) offer(word.text.slice(n), n * 3 + (word.manual ? 2 : 0) + Math.min(1, strength))
    }
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([text]) => text)
}

const phraseRows = new Map<string, number[]>()
const phraseExtras = new Map<string, Word[]>()
const phraseCache = new Map<string, string[]>()
function indexPhrases() {
  let start = 0
  for (let i = 0; i < entries.length; i++) {
    const offset = dictionary.indexOf(' ', start) + 1
    start = dictionary.indexOf('\n', offset) + 1
    if (dictionary[offset + 1] === ' ') continue
    const first = dictionary[offset]
    const list = phraseRows.get(first)
    if (list) list.push(offset)
    else phraseRows.set(first, [offset])
  }
  for (const words of full.values()) for (const word of words) {
    if (word.text.length < 2) continue
    const first = word.text[0]
    const list = phraseExtras.get(first)
    if (list) list.push(word)
    else phraseExtras.set(first, [word])
  }
}

const particles = new Set('的了吗呢吧啊呀哦们是在和也都就还很要会能说去来到过着得地')
function continuations(start: string) {
  const cached = phraseCache.get(start)
  if (cached) return cached
  if (!phraseRows.size) indexPhrases()
  const matches = new Map<string, number>()
  const add = (rest: string, weight: number) => {
    if (!rest || rest.length > 6 || !/^[\u3400-\u9fff]+$/.test(rest)) return
    if (start.length < 3 && rest.length === 1 && !particles.has(rest)) return
    matches.set(rest, Math.max(weight, matches.get(rest) ?? 0))
  }
  for (const offset of phraseRows.get(start[0]) ?? []) {
    if (!dictionary.startsWith(start, offset)) continue
    const end = dictionary.indexOf(' ', offset)
    const count = parseInt(dictionary.slice(end + 1, end + 9), 36)
    add(dictionary.slice(offset + start.length, end), Math.log(count + 1))
  }
  for (const word of phraseExtras.get(start[0]) ?? []) {
    if (word.text.startsWith(start)) add(word.text.slice(start.length), word.weight)
  }
  const results = [...matches].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([rest]) => rest)
  boundedSet(phraseCache, start, results, 1024)
  return results
}

const emptyPairs: readonly PersonalPair[] = []
const emptyWords: readonly PersonalWord[] = []
export function predictNext(before: string, pairs = emptyPairs, words = emptyWords): string[] {
  const han = /\p{Script=Han}$/u.test(before)
  const result = new Set<string>(han && (pairs.length || words.length) ? personalNext(before, pairs, words) : [])
  const subject = han ? scienceContext(before)?.subject : undefined
  const technicalStem = subject !== undefined && before.endsWith('的')
  const minimum = technicalStem ? 2 : 1
  const tail = before.slice(-termLength).match(/[\u3400-\u9fff]+$/)?.[0] ?? ''
  for (let n = Math.max(tail.length, Math.min(8, before.length)); n >= minimum && result.size < 6; n--) {
    const context = before.slice(-n)
    const terms = termPrefixes.get(context)
    if (terms && (n >= 3 || subject !== undefined || termSubjects.has(context))) {
      for (const rest of terms) {
        result.add(rest)
        if (result.size >= (technicalStem ? 6 : 3)) break
      }
    }
    const legacy = ZH_NEXT_WORDS[context]
    if (Array.isArray(legacy)) for (const item of legacy) result.add(item)
    const next = commonPairs.get(context)
    if (next) for (const item of next) result.add(item)
    if (result.size < 6 && n >= 3 && n <= tail.length && !technicalStem) {
      for (const rest of continuations(context)) result.add(rest)
    }
  }
  if (technicalStem && result.size < 4) for (const char of scienceSingles[subject].slice(0, 6)) result.add(char)
  if (result.size < 6 && tail && !technicalStem) {
    for (const rest of continuations(tail.slice(-2))) result.add(rest)
  }
  return [...result].slice(0, 6)
}

// Index omitted initials by the remainder of a real syllable. Only try gaps
// whose untouched prefix and suffix can both be segmented as pinyin.
const initialsByRemainder = new Map<string, string[]>()
for (const syllable of syllables) {
  if (syllable.length < 2 || 'aeioug'.includes(syllable[0])) continue
  const rest = syllable.slice(1)
  if (!initialsByRemainder.has(rest)) initialsByRemainder.set(rest, [])
  initialsByRemainder.get(rest)!.push(syllable[0])
}

function missingInitials(code: string, visit: (key: string) => void) {
  const n = code.length
  const suffix = new Uint8Array(n + 1)
  suffix[n] = 1
  for (let i = n - 1; i >= 0; i--) {
    for (let j = Math.min(n, i + 6); j > i; j--) {
      if (suffix[j] && syllables.has(code.slice(i, j))) { suffix[i] = 1; break }
    }
  }
  const prefix = new Uint8Array(n + 1)
  prefix[0] = 1
  for (let i = 0; i < n; i++) {
    if (!prefix[i]) continue
    const letters = new Set<string>()
    for (let j = i + 1; j <= Math.min(n, i + 6); j++) {
      const part = code.slice(i, j)
      if (syllables.has(part)) prefix[j] = 1
      if (!suffix[j]) continue
      for (const c of initialsByRemainder.get(part) ?? []) letters.add(c)
    }
    for (const c of letters) visit(code.slice(0, i) + c + code.slice(i))
  }
}

/** Syllables of a spelling separated by apostrophes (gaodengshuxue → gao'deng'shu'xue). */
function spell(code: string, count: number) {
  return (syllablesOf(code, count) ?? (count > 1 ? undefined : [code]))?.join("'")
}

// Split a learned full spelling into exactly `count` syllables to find its shorthand.
function syllablesOf(code: string, count: number): string[] | undefined {
  if (count > 60 || count > code.length || count * 6 < code.length) return undefined
  const failed = new Set<number>()
  const walk = (pos: number, left: number): string[] | undefined => {
    if (pos === code.length) return left ? undefined : []
    const state = pos * (count + 1) + left
    if (left > code.length - pos || left * 6 < code.length - pos || failed.has(state)) return undefined
    for (let end = Math.min(code.length, pos + 6); end > pos; end--) {
      if (!syllables.has(code.slice(pos, end))) continue
      const rest = walk(end, left - 1)
      if (rest) return [code.slice(pos, end), ...rest]
    }
    failed.add(state)
    return undefined
  }
  return walk(0, count)
}

const learnedSyllables = new Map<string, string[] | null>()
/**
 * How `code` abbreviates a learned spelling: each syllable typed in full, as its
 * initial or as a prefix (wzkh, wzkaihui, wozaikh → 我在开会). Returns undefined when it
 * does not fit; `whole` is false when only the first syllables were typed.
 */
function abbreviates(code: string, key: string, count: number) {
  if (code[0] !== key[0] || code.length >= key.length) return undefined
  let parts = learnedSyllables.get(key + count)
  if (parts === undefined) { parts = syllablesOf(key, count) ?? null; boundedSet(learnedSyllables, key + count, parts, 6000) }
  if (!parts) return undefined
  // reach[i]: syllables fully matched when code[0, i) is consumed, best = most syllables typed in full.
  let states = new Map<number, number>([[0, 0]])
  for (let s = 0; s < parts.length && states.size; s++) {
    const next = new Map<number, number>()
    for (const [pos, full] of states) {
      if (pos === code.length) continue
      const part = parts[s]
      for (let n = 1; n <= part.length && pos + n <= code.length; n++) {
        if (code[pos + n - 1] !== part[n - 1]) break
        const value = full + (n === part.length ? 1 : 0)
        if ((next.get(pos + n) ?? -1) < value) next.set(pos + n, value)
      }
    }
    states = next
    const done = states.get(code.length)
    if (done !== undefined) {
      const typed = s + 1
      if (typed === parts.length) return { whole: true, typed }
      if (typed >= 2) return { whole: false, typed }
    }
  }
  return undefined
}

function index(store: Index, key: string, word: Word, limit: number) {
  const items = store.get(key)
  if (!items) store.set(key, [word])
  else if (items.length < limit && !items.some((item) => item.text === word.text)) items.push(word)
}

function addWord(line: string) {
  const [spelling, text, count] = line.split(' ')
  const parts = spelling.split("'")
  const code = spelling.replace(/'/g, '')
  repairKeys.add(code)
  const lengths = parts.slice(0, -1).map((p) => p.length).join('')
  const word = { lengths, text, code, weight: Math.log(Number(count) + 1) }
  index(full, code, word, 320)
  const tag = parts.map((s) => s[0]).join('')
  index(initials, tag, word, 128)
  for (let i = 2; i <= tag.length; i++) initialPrefixes.add(tag.slice(0, i))
  for (let i = 1; i < code.length; i++) index(prefixes, code.slice(0, i), word, 14)
}

for (const entry of supplement.trim().split('\n')) addWord(entry)
export const scienceTerms = science.trim().split('\n').map(line => {
  const [subject, spelling, text, frequency] = line.trim().split(' ')
  addWord(`${spelling} ${text} ${frequency}`)
  const alternate = spelling.replace("dui'chen'", "dui'cheng'").replace("jia'li'lve'", "jia'li'lue'")
  if (alternate !== spelling) addWord(`${alternate} ${text} ${frequency}`)
  return { subject, spelling, text, frequency: Number(frequency) }
})
// Science context: which subject the recent text is about. Terms mentioned in the
// last few dozen characters lift other terms and the short nouns used with them.
const termSubjects = new Map<string, string>()
for (const { subject, text } of scienceTerms) if (!termSubjects.has(text)) termSubjects.set(text, subject)
// Objects of discussion from the math pairs table also mark a science context, without a subject.
const scienceNouns = new Set([...mathPairs.map(([key]) => key), '函数', '矩阵', '向量', '级数', '积分', '物体', '力']
  .filter(key => key.length >= 2 || key === '力'))
const termLength = Math.max(...[...termSubjects.keys()].map(text => text.length))
const termLengths = new Map<string, number[]>()
for (const text of [...termSubjects.keys(), ...scienceNouns]) {
  if (text.length < 2 || text.length > termLength) continue
  const lengths = termLengths.get(text[0]) ?? []
  if (!lengths.includes(text.length)) lengths.push(text.length)
  termLengths.set(text[0], lengths)
}
for (const lengths of termLengths.values()) lengths.sort((a, b) => b - a)
// One-character nouns and verbs that are common in proofs and physics but rare elsewhere.
const scienceSingles: Record<string, string> = {
  '': '解根点值项和式组秩基',
  微积分: '解根点项和积导界式域', 高等代数: '解根秩迹维基阶模逆核像元式组', 物理: '力功场波能热光速量质压功率荷流势',
}
const discourse = /(?:证明|求证|求解|求出|可得|易知|显然|不妨设|假设|满足|使得|其中|代入|化简|已知|即证|只需证|等价于)/
type ScienceContext = { subject: string; terms: number } | undefined
let contextKey = '', contextValue: ScienceContext
export function scienceContext(before: string): ScienceContext {
  const window = before.slice(-40).split(/[。！？!?\n]/).pop()!
  if (window === contextKey) return contextValue
  const counts = new Map<string, number>()
  for (let i = 0; i < window.length; i++) {
    const lengths = termLengths.get(window[i])
    if (!lengths) continue
    for (const n of lengths) {
      if (i + n > window.length) continue
      const piece = window.slice(i, i + n)
      const subject = termSubjects.get(piece) ?? (scienceNouns.has(piece) ? '' : undefined)
      if (subject === undefined) continue
      counts.set(subject, (counts.get(subject) ?? 0) + n)
      i += n - 1
      break
    }
  }
  let best: ScienceContext
  const general = counts.get('') ?? 0
  counts.delete('')
  for (const [subject, terms] of counts) if (!best || terms > best.terms) best = { subject, terms }
  if (!best && general) best = { subject: '', terms: general }
  if (!best && discourse.test(window)) best = { subject: '', terms: 0 }
  contextKey = window
  contextValue = best
  return best
}

// Set once per candidates() call from the full committed text; ranking inside the
// lattice only sees a few characters of context.
let activeContext: ScienceContext
const scienceBonusCache = new Map<string, number>()
function scienceBonus(before: string, text: string) {
  const context = activeContext
  const cacheKey = before.slice(-8) + '\0' + text + '\0' + (context ? `${context.subject}:${context.terms}` : '-')
  const cached = scienceBonusCache.get(cacheKey)
  if (cached !== undefined) return cached
  let bonus = 0
  // Completing a known term with the text just before it (矩阵的 + 秩) is the strongest signal.
  for (let n = 1; n <= 6 && n <= before.length; n++) {
    const head = before.slice(-n)
    if (termSubjects.has(head + text) && !termSubjects.has(head)) { bonus = 7; break }
    if (text.length <= 2 && scienceNouns.has(head + text) && !scienceNouns.has(head) && !termSubjects.has(head)) { bonus = 5; break }
  }
  if (!bonus && context) {
    const subject = termSubjects.get(text)
    if (subject) bonus = subject === context.subject ? 2.6 : context.subject ? 1.4 : 1.8
    else if (text.length === 1 && scienceSingles[context.subject]?.includes(text)) bonus = before.endsWith('的') ? 4.2 : 1.2
  }
  boundedSet(scienceBonusCache, cacheKey, bonus, 8000)
  return bonus
}

const termPrefixes = new Map<string, string[]>()
for (const { text } of [...scienceTerms].sort((a, b) => b.frequency - a.frequency)) {
  for (let n = Math.max(2, text.length - 6); n < text.length; n++) {
    const prefix = text.slice(0, n), rest = text.slice(n)
    const options = termPrefixes.get(prefix) ?? []
    if (!options.includes(rest)) options.push(rest)
    termPrefixes.set(prefix, options)
  }
}
for (const options of termPrefixes.values()) options.sort((a, b) => a.length - b.length)

const hours = ['yi 一', 'liang 两', 'san 三', 'si 四', 'wu 五', 'liu 六', 'qi 七', 'ba 八', 'jiu 九', 'shi 十', "shi'yi 十一", "shi'er 十二"]
for (const hour of hours) {
  const [spelling, value] = hour.split(' ')
  addWord(`${spelling}'dian ${value}点 1350`)
  addWord(`${spelling}'dian'ban ${value}点半 1700`)
}
for (const [code, items] of PINYIN_DICT) {
  for (const item of items) {
    if (!/^[a-z]+$/.test(code) || /[\\$□\s]/.test(item.text)) continue
    const word = { code, text: item.text, lengths: item.text.length === 1 ? '' : undefined, weight: Math.log(Math.max(20, item.freq * 4)) }
    index(full, code, word, 320)
    for (let i = 1; i < code.length; i++) index(prefixes, code.slice(0, i), word, 14)
  }
}

let cachedCoreWordCount: number | undefined
export function getCoreWordCount() {
  if (cachedCoreWordCount !== undefined) return cachedCoreWordCount
  cachedCoreWordCount = entries.length + [...full].reduce((count, [code, words]) => {
    const duplicates = new Set<string>()
    const key = code + ' '
    for (let i = entries.find(key); entries.starts(i, key); i++) duplicates.add(entries.row(i).split(' ')[1])
    return count + words.filter(word => !duplicates.has(word.text)).length
  }, 0)
  return cachedCoreWordCount
}

function decodeRow(rows: SortedRows, i: number) {
  const [code, text, frequency, lengths = ''] = rows.row(i).split(' ')
  return { code, text, lengths, weight: Math.log(parseInt(frequency, 36) + 1) }
}

function decode(i: number) {
  const cached = wordCache.get(i)
  if (cached) return cached
  const word = decodeRow(entries, i)
  boundedSet(wordCache, i, word)
  return word
}

function lookup(key: string) {
  if (missing.has(key)) return undefined
  const cached = exactCache.get(key)
  if (cached) return cached
  const core = full.get(key)
  let i = entries.findExact(key)
  let j = extraRows.findExact(key)
  if (!core && i < 0 && j < 0) {
    boundedSet(missing, key, true, 60000)
    return undefined
  }
  const tag = key + ' '
  const result = core ? core.slice() : []
  while (entries.starts(i, tag)) result.push(decode(i++))
  if (j >= 0) {
    // Only overlapping sources need frequency limits. Keep jian and ji'an distinct.
    const ceilings = result.length ? new Map<string, number>() : undefined
    let ceiling = result.length ? -Infinity : Infinity
    for (const word of result) {
      const limit = word.weight - 1.2
      ceiling = Math.max(ceiling, limit)
      if (ceilings && word.lengths !== undefined) {
        ceilings.set(word.lengths, Math.max(ceilings.get(word.lengths) ?? -Infinity, limit))
      }
    }
    do {
      const word = extraDecode(j++)
      const limit = ceilings?.get(word.lengths ?? '') ?? ceiling
      result.push({ ...word, weight: Math.min(limit, word.weight - 1.8) })
    } while (extraRows.starts(j, tag))
  }
  if (result.length > 1) result.sort((a,b) => b.weight - a.weight)
  boundedSet(exactCache, key, result)
  return result
}

function lookupHints(tag: string) {
  const row = hintRows.row(hintRows.find(tag + ' '))
  return row?.startsWith(tag + ' ') ? row.split(' ').slice(1).map((n) => decode(parseInt(n, 36))) : []
}

function complete(key: string) {
  const cached = completionCache.get(key)
  if (cached) return cached
  const matches = lookupHints('p' + key)
  if (!matches.length) {
    let i = entries.find(key + 'a')
    while (entries.starts(i, key) && matches.length < 24) matches.push(decode(i++))
  }
  const extra = extraHint('p' + key)
  if (key.length > 6) {
    let i = extraRows.find(key)
    while (extraRows.starts(i, key) && extra.length < 24) extra.push(extraDecode(i++))
  }
  const result = matches.concat(lookupHints('i' + key), prefixes.get(key) || [], initials.get(key) || [], extra, extraHint('i' + key))
  boundedSet(completionCache, key, result, 1400)
  return result
}

function contextWeight(before: string, text: string) {
  return dictionaryContext(before, text) + pairBonus(before, text) + scienceBonus(before, text)
}

function dictionaryContext(before: string, text: string) {
  if (!before) return 0
  const last = before.slice(-1)
  if (/^(?:十[一二]?|[一二两三四五六七八九])点半?$/.test(text) && /(?:早上|上午|明早|下午|晚上|中午|今晚|明天|今天|凌晨)$/.test(before)) return 5.8
  if (last === '点' && /^(见|半|开会|出发|左右|钟|到|开始|上课|多)$/.test(text)) return 3.7
  let pair = 0
  for (const n of [4, 3, 2]) {
    const context = before.slice(-n)
    if (commonPairs.get(context)?.has(text)) { pair = 3.2; break }
    if (text.length <= 2 && commonPairPrefixes.has(context + '\0' + text)) pair = Math.max(pair, 2.5)
  }
  if (!pair && commonPairs.get(last)?.has(text)) pair = last === '的' ? 1.9 : 2.8
  else if (!pair && commonPairPrefixes.has(last + '\0' + text)) pair = last === '的' ? 1.6 : 2.3
  if (text.length !== 1 || !/[\u3400-\u9fff]/.test(last)) return pair
  if (!nextCharacters.has(last)) {
    const next = new Map<string, number>()
    for (const word of lookupHints('b' + last)) {
      const char = word.text[1]
      if (!next.has(char)) next.set(char, Math.min(4.8, word.weight * .81 - 4))
    }
    boundedSet(nextCharacters, last, next, 2000)
  }
  return Math.max(pair, nextCharacters.get(last)?.get(text) || 0)
}

function rank(word: Word, before: string) {
  return word.weight + contextWeight(before, word.text)
}

function abbreviated(key: string) {
  const cached = shorthandCache.get(key)
  if (cached) return cached
  const words = new Map<string, Word>()
  const include = (word: Word, bonus: number) => {
    if (!word.lengths || word.text.length !== key.length) return
    // Apply the shorthand preference before pruning either half of a phrase.
    const weight = word.weight + bonus + (abbreviations[key] === word.text ? 2.1 : 0)
    if ((words.get(word.text)?.weight ?? -Infinity) < weight) words.set(word.text, { ...word, weight })
  }
  for (const word of initials.get(key) || []) include(word, 1.7)
  for (const word of lookupHints('i' + key)) include(word, 0)
  for (const word of extraHint('i' + key)) include(word, -1.8)
  const result = [...words.values()].sort((first, second) => second.weight - first.weight).slice(0, 14)
  boundedSet(shorthandCache, key, result, 800)
  return result
}

function hasInitialPrefix(key: string) {
  if (initialPrefixes.has(key)) return true
  for (const rows of [hintRows, extraHints]) {
    for (const prefix of ['i', 'm']) {
      const tag = prefix + key
      if (rows.starts(rows.find(tag), tag)) return true
    }
  }
  return false
}

function mixedWords(raw: string, code: string, cuts: number[]) {
  const cached = mixedCache.get(raw)
  if (cached) return cached
  const words = new Map<string, Word>()
  const check = (word: Word, bonus: number) => {
    if (!word.lengths || word.code.startsWith(code) && !cuts.length || !matchesSyllables(code, cuts, word.code, word.lengths)) return
    const weight = word.weight + bonus
    if ((words.get(word.text)?.weight ?? -Infinity) < weight) words.set(word.text, { ...word, weight })
  }
  for (const tag of mixedKeys(code, cuts, hasInitialPrefix)) {
    for (const word of initials.get(tag) || []) check(word, 1.7)
    for (const prefix of ['i', 'm']) {
      for (const word of lookupHints(prefix + tag)) check(word, 0)
      for (const word of extraHint(prefix + tag)) check(word, -1.8)
    }
  }
  const result = [...words.values()].sort((a, b) => b.weight - a.weight).slice(0, 80)
  boundedSet(mixedCache, raw, result, 480)
  return result
}

function shortPhrases(code: string, before: string) {
  const results: Array<Path & {key: string}> = []
  if (code.length < 3 || code.length > 15) return results
  if (!/[aeiouv]/.test(code) && code.length <= 10) {
    const paths: Array<Array<Path & {key: string}>> = [[{text:'',key:'',score:0}]]
    for (let start = 0; start < code.length - 1; start++) {
      if (!paths[start]) continue
      for (let end = start + 2; end <= Math.min(code.length, start + 8); end++) {
        if (end === code.length - 1) continue
        const tag = code.slice(start, end)
        const target = paths[end] ??= []
        for (const word of abbreviated(tag)) {
          for (const path of paths[start]) {
            const weight = rank(word, before.slice(-contextLimit) + path.text)
            const score = path.score + weight - baseWeight - (start ? 1 : 0)
            target.push({text:path.text + word.text, key:path.key + word.code, score})
          }
        }
        target.sort((first, second) => second.score - first.score)
        if (target.length > 4) target.length = 4
      }
    }
    if (paths[code.length]) results.push(...paths[code.length])
  }
  return results.sort((first, second) => second.score - first.score)
}

// Join two independently constrained readings, e.g. jt+tq | henhao, or
// xxkjian | de. Neither half recursively invokes the sentence decoder.
function mixedPhrases(code: string, before: string) {
  type Reading = Path & { key: string }
  const result: Reading[] = []
  if (code.length < 5 || code.length > 24 || !/[aeiouv]/.test(code) || !/[b-df-hj-np-tv-z]{3}/.test(code)) return result
  const readings = (part: string, left: string): Reading[] => {
    if (!/[aeiouv]/.test(part)) {
      if (part.length > 2) return shortPhrases(part, left)
      return abbreviated(part).map(word => ({text:word.text, key:word.code, score:rank(word, left) - baseWeight}))
        .sort((a, b) => b.score - a.score).slice(0, 4)
    }
    const words = [...(lookup(part)?.slice(0, 4) || []), ...mixedWords(part, part, []).slice(0, 4)]
    if (part.length >= 3) {
      for (const word of complete(part)) {
        if (word.code.length <= part.length + 2 && word.code.startsWith(part) && word.text.length >= 2) words.push(word)
      }
    }
    return words.map(word => ({text:word.text, key:word.code,
      score:rank(word, left) - baseWeight - (word.text.length === 1 ? 3 : 0)
        - (word.code.startsWith(part) ? (word.code.length - part.length) * .74 : 1.5)}))
      .sort((a,b) => b.score - a.score).slice(0, 5)
  }
  for (let split = 2; split <= code.length - 2; split++) {
    const heads = readings(code.slice(0, split), before)
    if (!heads.length) continue
    const tails = readings(code.slice(split), '')
    for (const head of heads) for (const tail of tails) {
      if (head.key.length + tail.key.length <= code.length) continue
      const score = head.score + tail.score + contextWeight(before + head.text, tail.text) - 2
      result.push({text: head.text + tail.text, key: head.key + tail.key, score})
    }
  }
  return result.sort((a, b) => b.score - a.score).slice(0, 6)
}

function chooseBest(path: Path | undefined, text: string, score: number) {
  return path && path.score >= score ? path : { text, score }
}

// Keep competing readings until the following word has had a chance to disambiguate them.
function offer(beam: Path[], text: string, score: number) {
  if (beam.length === 3 && beam[2].score >= score) return
  const same = beam.findIndex((p) => p.text === text)
  if (same !== -1) {
    if (beam[same].score >= score) return
    beam.splice(same, 1)
  }
  const pos = beam.findIndex((p) => p.score < score)
  beam.splice(pos < 0 ? beam.length : pos, 0, { text, score })
  if (beam.length > 3) beam.pop()
}

function fuzzyReadings(code: string) {
  const options = new Set<string>()
  for (const match of code.matchAll(/[zcs]h?|[nl](?=[aeiouv])|[ie]ng?(?![aeiouv])/g)) {
    const from = match[0]
    const to = from === 'l' ? 'n' : from === 'n' ? 'l' : /[ie]/.test(from[0]) ? (from.endsWith('g') ? from.slice(0,-1) : from + 'g') : (from.endsWith('h') ? from[0] : from + 'h')
    options.add(code.slice(0, match.index) + to + code.slice(match.index! + from.length))
  }
  return options
}

/**
 * Split a committed sentence back into dictionary words, preferring few, long words.
 * `changed` marks words that are not the dictionary's first choice for their spelling,
 * i.e. homophones the user chose on purpose.
 */
export function segmentChoice(code: string, text: string) {
  code = code.replace(/'/g, '')
  if (code.length > 96 || text.length > 32 || text.length < 2 || !/^[\u3400-\u9fff]+$/.test(text)) return undefined
  type Piece = { code: string; text: string; changed: boolean }
  // best[i][a]: fewest pieces covering code[0, i) and text[0, a)
  const best = new Map<number, { count: number; pieces: Piece[] }>()
  best.set(0, { count: 0, pieces: [] })
  const id = (i: number, a: number) => i * 64 + a
  for (let i = 0; i < code.length; i++) {
    for (let a = 0; a < text.length; a++) {
      const from = best.get(id(i, a))
      if (!from) continue
      for (let j = i + 1; j <= Math.min(code.length, i + 24); j++) {
        const words = lookup(code.slice(i, j))
        if (!words) continue
        for (let k = 0; k < words.length; k++) {
          const word = words[k]
          if (!text.startsWith(word.text, a)) continue
          const key = id(j, a + word.text.length)
          const count = from.count + 1
          if ((best.get(key)?.count ?? Infinity) <= count) continue
          best.set(key, { count, pieces: [...from.pieces, { code: word.code, text: word.text, changed: words[0].text !== word.text }] })
        }
      }
    }
  }
  return best.get(id(code.length, text.length))?.pieces
}

export function isKnownEnglishInput(raw: string) {
  if (raw.includes("'")) return false
  const code = raw.toLowerCase()
  return (code.length > 3 && isEnglish(code)) || mixedTerms.has(code) || code === 'abc'
}

export function candidates(raw: string, before: string, personal: PersonalWord[], correct: boolean, fuzzy = false): Candidate[] {
  activeContext = scienceContext(before)
  try {
    return decodeCandidates(raw, before, personal, correct, fuzzy)
  } finally {
    activeContext = undefined
  }
}

// A standalone d can be the initial of 的, not a stray key. Read the two
// sides separately so a mixed abbreviation or an unfinished final syllable
// need not itself be a dictionary phrase with the particle. Only the outer
// decoder tries a split; fragments never split again.
function modifierReading(code: string, before: string, personal: PersonalWord[], correct: boolean, paths: Path[], lead: Candidate) {
  const han = /^\p{Script=Han}+$/u
  const best = paths[code.length]
  const read = (part: string, left: string, repair = false) => {
    const results = decodeCandidates(part, left, personal, repair, false, false)
    return results.find(item => item.used === part.length && han.test(item.text)
      && (!item.kind || item.kind === 'correction' || (item.kind === 'prediction'
        && (item.code.startsWith(part) || abbreviates(part, item.code, item.text.length)?.whole))))
  }
  // Bound fragment work even on strings of repeated initials. A vowel after
  // d belongs to its syllable (dao, dian, du, ...), never to a shortened de.
  const sites = [...code.matchAll(/de|d(?![aeiouv])/g)].slice(-2)
  for (const site of sites.reverse()) {
    const i = site.index!, end = i + site[0].length, short = site[0] === 'd'
    const head = code.slice(0, i), rest = code.slice(end)
    if (i === 0 && !/\p{Script=Han}$/u.test(before)) continue
    if (i === 1 || (short && isKnownEnglishInput(code.slice(i))) || (!short && /^(ng|i)/.test(rest))) continue
    // Leave intact words such as 觉得, 得到, 德国 and longer syllables like deng alone.
    if (!short && paths[end] && !paths[end].text.endsWith('的')) continue
    if (best && han.test(best.text)) {
      // A repair elsewhere in the sentence may still be valuable. Intervene
      // only when it drops an actual particle from the unedited path.
      if (short || lead.kind !== 'correction' || !paths[end] || !best.text.startsWith(paths[end].text)
          || lead.text.split('的').length >= best.text.split('的').length) continue
    }
    if (rest && isKnownEnglishInput(rest) && !lookup(rest)) continue
    let left: Pick<Candidate, 'text' | 'code' | 'kind'> | undefined = paths[i] && { text: paths[i].text, code: head }
    if (!left) {
      if (head.length > 32) continue
      const mixed = read(head, before)
      if (mixed && abbreviates(head, mixed.code, mixed.text.length)?.whole) left = mixed
      else {
        const repaired = correct && repairLattice?.code === code && repairLattice.before === before
          && repairLattice.revision === revision && repairLattice.beams[i]?.[0]
        if (!repaired || !repaired.edits || repaired.key.startsWith(head)) continue
        left = { text: repaired.text, code: repaired.key, kind: 'correction' }
      }
    }
    if (i && (!han.test(left.text) || left.text.endsWith('的'))) continue
    const prefix: Candidate = {
      text: !short && paths[end] ? paths[end].text : left.text + '的',
      code: left.code + 'de', used: end, kind: left.kind ?? (short ? 'prediction' : undefined),
    }
    if (best?.text.startsWith(prefix.text)) return { full: { text: best.text, code, used: code.length }, prefix }
    if (lead.kind === 'correction' && lead.text.startsWith(prefix.text) && lead.code.startsWith(prefix.code)
        && lead.code.length >= code.length && lead.text.length > prefix.text.length) return { prefix }
    if (!rest) return { full: prefix, prefix }
    const context = before + prefix.text
    let right = read(rest, context)
    if (correct && rest.length >= 4 && rest.length <= 16 && /[aeiouv]/.test(rest)
        && (!right || (right.kind === 'prediction' && !right.code.startsWith(rest)))) {
      right = read(rest, context, true) ?? right
    }
    if (right?.text.startsWith('的')) continue
    if (!right) return { prefix }
    const full: Candidate = {
      text: prefix.text + right.text, code: prefix.code + right.code, used: code.length,
      kind: right.kind === 'correction' ? right.kind : prefix.kind ?? right.kind,
    }
    return { full, prefix }
  }
}

// A full path beats a literal or an accidental Latin bridge (mai+d → maid).
// Preserve strong whole-word repairs and competing mixed spellings otherwise.
function preferModifier(code: string, before: string, prefix: Candidate, full: Candidate, lead: Candidate) {
  if (lead.kind === 'literal' || /[a-z]/i.test(lead.text)) return true
  if (lead.kind === 'correction' && full.code === code) return true
  const possessive = /[我你他她它您谁]的$/.test(before + prefix.text)
  const hasContext = prefix.text === '的' && /\p{Script=Han}$/u.test(before)
  if (prefix.text.length < 3 && !possessive && !hasContext) return false
  if (lead.kind === 'prediction') return !lead.code.startsWith(code) && !abbreviations[code]
  if (lead.kind !== 'correction') return false
  const head = prefix.code.slice(0, -2)
  const short = code[prefix.used - 1] === 'd'
  const dropped = lead.code === head + full.code.slice(prefix.code.length)
  if (dropped && full.kind !== 'correction') return true
  const lostHead = prefix.kind === 'prediction' && head.length > prefix.used
    && lead.code.length < code.length && lead.text.length > 2
  if (!short && lostHead) return true
  const exactTail = full.code === prefix.code + code.slice(prefix.used)
  if (short && possessive && exactTail && prefix.used < code.length && !lead.text.includes('的')) return true
  if (lookup(lead.code)?.some(w => w.text === lead.text)) return false
  return lostHead || dropped || (!lead.text.includes('的') && (full.kind === 'correction' || short))
}

function decodeCandidates(raw: string, before: string, personal: PersonalWord[], correct: boolean, fuzzy: boolean, outer = true): Candidate[] {
  const code = raw.replace(/'/g, '')
  const length = code.length
  const literal: Candidate = { text: raw, used: raw.length, code, kind: 'literal' }
  if (!length || length > 192) return [literal]
  const cuts: number[] = []
  for (let i = 0; i < raw.length; i++) if (raw[i] === "'") cuts.push(i - cuts.length)
  const knownEnglish = isKnownEnglishInput(raw)
  const offset = (s: number) => s + cuts.filter((cut) => cut <= s).length
  const allowed = (w: Word, start: number) => {
    if (!cuts.length || w.lengths === undefined) return true
    const pieces = [...w.lengths]
    return cuts.every((cut) => {
      if (cut <= start || cut >= start + w.code.length) return true
      let n = start
      return pieces.some((p) => (n += Number(p)) === cut)
    })
  }

  const learned: Index = new Map()
  const shorthand: Array<{ word: Word; strength: number; whole: boolean }> = []
  const swaps: Array<{ key: string; from: string; to: string }> = []
  const day = today()
  let maxWordLength = 24, prefixCount = 0
  let custom = ''
  for (const { text, code: spelling, uses, manual, at } of matchingWords(personal, code)) {
    const key = spelling.includes("'") ? codeFor(spelling) : spelling
    if (key[0] !== code[0] && (key.length < 2 || !code.includes(key))) continue
    const exact = key === code
    if (manual && exact && !custom) custom = text
    // Habits fade: a choice made once long ago should not outrank the dictionary forever.
    const habit = manual ? Math.max(1.5, strengthOf(uses, at, day)) : strengthOf(uses, at, day)
    // Words and sentences learned from full pinyin are reachable by initials or a mix of
    // initials and syllables. A whole match after one use; three-plus characters only need one.
    if (!cuts.length && text.length >= 2 && key.length > code.length && length >= 2 && /^[\u3400-\u9fff]+$/.test(text)
      && (manual || habit >= 0.8)) {
      const match = abbreviates(code, key, text.length)
      if (match && (match.whole || (text.length >= 3 && match.typed >= 2 && length >= 3))) {
        // Two-character initials are ambiguous (zs: 这是 or 张三): a single use follows the dictionary's reading.
        const leads = match.whole && (manual || text.length >= 3 || habit >= 1.2)
        shorthand.push({ word: { text, code: key, lengths: '', weight: 0 }, strength: habit + (match.whole ? 1 : 0), whole: leads })
      }
    }
    const prefix = !exact && key.startsWith(code)
    if (prefix && ++prefixCount > 16) continue
    if (!prefix && !exact && (key.length < 2 || !code.includes(key))) continue
    const strength = Math.min(1.5, habit)
    let weight = exact ? (manual ? 23 : 19) + strength
      : prefix ? (manual ? 12 : 10) + strength
      : text.length === 1 ? 8.5 + strength : (manual ? 12 : 10.4) + strength
    if (!exact && !prefix && !manual && text.length > 1) {
      // Inside a sentence, compete with the dictionary's own reading of the same syllables:
      // one pick stays below it, repeated recent picks win.
      const top = lookup(key)?.find(word => word.text !== text)?.weight
      const rival = lookup(key)?.find(word => word.text !== text && word.text.length === text.length)
      if (top !== undefined) weight = Math.max(weight, top + (habit - 1) * 5)
      // A whole dictionary phrase (你好世界) can hide a learned word inside it; swap it afterwards.
      if (rival && habit > 1) swaps.push({ key, from: rival.text, to: text })
    }
    let lengths = !manual && text.length === 1 ? '' : undefined
    if (!manual && cuts.length && text.length > 1) {
      const reading = lookup(key)?.find(word => word.text === text && word.lengths !== undefined)
      if (reading) lengths = reading.lengths
      else if (exact && key.length !== text.length && !mixedWords(raw, code, cuts).some(word => word.text === text)) continue
    }
    index(learned, key, { text, code: key, lengths, weight }, 20)
    if (!prefix) maxWordLength = Math.max(maxWordLength, key.length)
  }
  const find = (key: string) => {
    const custom = learned.get(key)
    const words = lookup(key)
    return custom ? custom.concat(words || []) : words
  }
  const lattice: Path[][] = [[{ text: '', score: 0 }]]
  const leading: Word[] = []
  const completions: Array<Path & { key: string; whole: boolean }> = []
  // Viterbi over possible word boundaries, not just the longest matching syllable.
  for (let i = 0; i < length; i++) {
    const path = lattice[i]?.[0]
    if (!path) continue
    const left = before.slice(-contextLimit) + path.text
    const rest = code.slice(i)
    // Long technical terms are uncommon. Extend the window only on a real hit.
    const limit = rest.length > maxWordLength && rest.length <= 64 && find(rest) ? length : Math.min(length, i + maxWordLength)
    for (let j = i + 1; j <= limit; j++) {
      const segment = code.slice(i, j)
      const matches = find(segment)
      if (!matches) {
        // Let a known English term bridge two pinyin segments, without changing intentional casing on its own.
        if (!knownEnglish && !cuts.length && (i > 0 || j < length) && segment.length >= 3) {
          const term = mixedTerms.get(segment) ?? (segment.length > 3 && isEnglish(segment) ? segment : '')
          if (term) {
            const gap = /[a-z]$/i.test(path.text) ? ' ' : ''
            offer(lattice[j] ??= [], path.text + gap + term, path.score - (term === segment ? 15 : 10))
          }
        }
        continue
      }
      for (let k = 0; k < matches.length; k++) {
        const word = matches[k]
        if (!allowed(word, i)) continue
        if (i === 0) leading.push(word)
        if (k >= 12 && !cuts.length) {
          // A rare reading that the science context strongly favors (矩阵的 + 秩) still competes.
          if (i === 0 && j === length && activeContext && scienceBonus(before, word.text) >= 4) { /* keep */ }
          else if (i === 0) continue
          else break
        }
        const beam = lattice[j] ??= []
        for (const prior of lattice[i]) {
          const score = prior.score + rank(word, before.slice(-contextLimit) + prior.text) - baseWeight
          offer(beam, prior.text + word.text, score)
        }
      }
    }
    const options = [...complete(rest)]
    if (!i) for (const [key, words] of learned) if (key.startsWith(code)) options.push(...words)
    for (const word of options) {
      if (word.code === rest || !allowed(word, i)) continue
      const abbreviation = !word.code.startsWith(rest)
      const bonus = word.text === abbreviations[rest] ? 6 : 0
      const score = path.score + rank(word, left) - baseWeight + bonus - (abbreviation ? 1 : (word.code.length - rest.length) * 0.74)
      completions.push({ key: code.slice(0, i) + word.code, text: path.text + word.text, score, whole: !i && !abbreviation })
    }
  }
  const paths = lattice.map((beam) => beam[0])
  const list: Candidate[] = []
  const seen = new Set<string>()
  function push(text: string, key = code, used = raw.length, kind?: Candidate['kind']) {
    if (!text || seen.has(text) || list.length >= 150) return
    seen.add(text)
    list.push({ text, code: key, used, kind })
  }

  const best = paths[length]
  const sorted = leading.sort((a, b) => b.code.length - a.code.length || rank(b, before) - rank(a, before))
  const exact = sorted.filter((w) => w.code.length === length)
  const english = !exact.length && knownEnglish
  const learnedOnly = learned.has(code) && exact.length > 0 && exact.every(word => learned.get(code)?.includes(word))
  if ((learnedOnly || (cuts.length && !exact.length)) && length >= 2 && length <= 18) {
    for (const word of abbreviated(code)) {
      completions.push({key:word.code, text:word.text, score:rank(word,before) - baseWeight - 1, whole:false})
    }
  }
  if (!cuts.length && !best && !english) {
    for (const item of shortPhrases(code, before)) completions.push({ ...item, whole: item.key.startsWith(code) })
  }
  const mixed = !english && (!exact.length || learnedOnly) ? mixedWords(raw, code, cuts).map(word => ({
    key: word.code, text: word.text, score: rank(word, before) - baseWeight - .5, whole: false,
  })).sort((a, b) => b.score - a.score) : []
  completions.push(...mixed)
  // An abbreviated opening can be followed by several fully spelled words.
  // Reuse the same beam and apply separators at their original input offsets.
  if (!best && !english && length <= 32 && /^[^aeiouv]{2}/.test(code) && (!mixed.length || mixed[0].score < -10)) {
    for (let split = 2; split <= Math.min(4, length - 3); split++) {
      const tag = code.slice(0, split)
      if (!abbreviations[tag] || (/[aeiouv]/.test(code[split]) && !cuts.includes(split))) continue
      const head = abbreviated(tag).find(word => word.text === abbreviations[tag])
      if (!head || !/[aeiouv]/.test(code.slice(split))) continue
      const tails: Path[][] = []
      tails[split] = [{ text: head.text, score: rank(head, before) - baseWeight }]
      for (let start = split; start < length; start++) {
        if (!tails[start]) continue
        for (let end = start + 1; end <= length; end++) {
          const matches = lookup(code.slice(start, end))
          if (!matches) continue
          let valid = 0
          for (const word of matches) {
            if (!allowed(word, start)) continue
            for (const prior of tails[start]) {
              offer(tails[end] ??= [], prior.text + word.text, prior.score + rank(word, before + prior.text) - baseWeight)
            }
            if (++valid === 4) break
          }
        }
      }
      const sentence = tails[length]?.[0]
      if (sentence) {
        const key = head.code + code.slice(split)
        // Compare the mean of the opening and the fully spelled suffix with one mixed entry.
        completions.push({ key, text: sentence.text, score: sentence.score / 2, whole: false })
      }
    }
  }
  if (!best && !english && !cuts.length && !mixed.length && !completions.some(p => p.whole)) {
    for (const path of mixedPhrases(code, before)) completions.push({...path, whole:false})
  }
  const predictions = completions.sort((a, b) => b.score - a.score)
  // A valid but low-frequency exact reading should yield to a strong, short
  // completion of the same spelling (jinti → 今天). Keep the margin and
  // frequency guards so a user's ordinary exact word remains stable.
  const continuation = predictions.find(item => item.key.startsWith(code)
    && item.key.length > length && item.key.length <= length + 3)
  const continuationBeatsExact = correct && !!continuation && !!best
    && !/[a-z]/i.test(best.text)
    && (!exact.length || exact[0].weight < 7.5)
    && continuation.score > best.score + 1.2
  const corrections: Array<Path & { key: string }> = []
  // A single omitted vowel can invalidate the whole phrase lattice even though
  // the corrected full spelling is already a dictionary entry (xin-xing →
  // xian-xing). Probe that bounded class once before sentence repair runs.
  // The bounded repair probes target the compact supplement/science index. The
  // normal lattice already searches the large core/extension rows, so probing
  // those rows for every generated edit would put a binary search in the hot path.
  const hasExactSource = (key: string) => repairKeys.has(key)
  if (correct && !cuts.length && !english && !exact.length && length >= 8 && length <= 32) {
    for (const [variant, cost] of [...pinyinRepairs(code)].sort((a, b) => a[1] - b[1])) {
      if (!hasExactSource(variant)) continue
      const word = lookup(variant)?.find(item => item.text.length >= 2)
      if (!word) continue
      corrections.push({ key: variant, text: word.text, score: rank(word, before) - baseWeight - cost * 2.7 })
    }
    corrections.sort((a, b) => b.score - a.score)
  }
  // When a long input has no viable normal path, chain only the cheapest
  // pinyin-specific edits and probe exact dictionary keys. This catches a
  // dropped letter plus a nearby transposition without expanding the whole
  // dictionary or running a general two-edit beam for every keystroke.
  const hasNormalContinuation = predictions.some(item => item.key.startsWith(code) && item.key.length > length)
  if (correct && !cuts.length && !english && !exact.length && !best && !hasNormalContinuation && length >= 12 && length <= 32) {
    const firstEdits = [...pinyinRepairs(code)].sort((a, b) => a[1] - b[1]).slice(0, 12)
    const seen = new Set<string>()
    for (const [middle, firstCost] of firstEdits) {
      for (const [variant, secondCost] of [...pinyinRepairs(middle)].sort((a, b) => a[1] - b[1]).slice(0, 24)) {
        if (firstCost + secondCost > 2.8 || seen.has(variant) || !hasExactSource(variant)) continue
        seen.add(variant)
        const word = lookup(variant)?.find(item => item.text.length >= 2)
        if (word) corrections.push({ key: variant, text: word.text, score: rank(word, before) - baseWeight - (firstCost + secondCost) * 2.7 })
      }
    }
    corrections.sort((a, b) => b.score - a.score)
  }
  const weakEnglishTail = best && !exact.length && /[\u3400-\u9fff][a-z]{4,}$/.test(best.text) && !mixedTerms.has(best.text.match(/[a-z]+$/)?.[0] || '')
  const possessiveTail = best?.text.match(/[\u3400-\u9fff]的([a-z]{3,})$/i)?.[1].toLowerCase() || ''
  const possessiveEnglish = possessiveTail && (mixedTerms.has(possessiveTail) || isEnglish(possessiveTail)) ? possessiveTail : ''
  const breaksEnglishTail = (key: string) => possessiveEnglish && key.slice(-possessiveEnglish.length).toLowerCase() !== code.slice(-possessiveEnglish.length).toLowerCase()
  if (correct && (!exact.length || exact[0].weight < 6) && !cuts.length && !english && length >= 5 && length <= 24) {
    // A single adjacent-key slip can still spell a valid but unrelated phrase.
    // Search same-length neighboring-key and transposed spellings as alternatives,
    // while keeping a recognized English noun after a Chinese possessive intact.
    for (const [key, cost] of variations(code, '')) {
      if (key.length !== length || cost > 1.05) continue
      if (breaksEnglishTail(key)) continue
      const word = lookup(key)?.[0]
      if (!word || word.text.length < 2 || word.text === best?.text) continue
      corrections.push({key, text:word.text, score: rank(word, before) - baseWeight - cost * 2.7})
    }
    corrections.sort((a, b) => b.score - a.score)
  }
  if (correct && !cuts.length && !english && best && !exact.length && !weakEnglishTail && length >= 7 && length <= 48) {
    // Try a bounded repair when a missed character accidentally creates two valid words.
    const ends: number[] = []
    paths.forEach((path, i) => { if (best.text.startsWith(path.text)) ends.push(i) })
    let budget = 240
    for (let j = ends.length - 1; j >= 1 && budget > 0; j--) {
      const end = ends[j], right = paths[end]
      for (let k = j - 1; k >= 0 && budget > 0; k--) {
        const start = ends[k], left = paths[start]
        const count = right.text.length - left.text.length
        if (count > 4 || end - start > 13) break
        if (count < 2 || end - start < 4 || right.score - left.score > -5 * count - 3) continue
        const chunk = code.slice(start, end)
        for (let pos = 1; pos <= chunk.length && budget > 0; pos++) {
          for (const letter of 'ihunga') {
            const replacement = chunk.slice(0, pos) + letter + chunk.slice(pos)
            budget--
            const match = lookup(replacement)?.[0]
            if (!match || match.text.length !== count || match.weight < 7.5) continue
            const score = left.score + rank(match, before + left.text) - baseWeight - 4.4 + best.score - right.score
            if (score <= best.score + 1.8) continue
            const text = left.text + match.text + best.text.slice(right.text.length)
            corrections.push({ text, score, key: code.slice(0, start) + replacement + code.slice(end) })
          }
        }
      }
    }
    corrections.sort((a, b) => b.score - a.score)
  }
  // Repair the whole sentence only when normal decoding has no strong continuation;
  // continuing the typed spelling is both cheaper and safer for an in-progress prefix.
  const canContinue = predictions.some(item => item.whole && item.key.startsWith(code)
    && item.key.length > length && item.key.length <= length + 3)
  const hasTextContinuation = (text: string) => predictions.some(item => item.key.startsWith(code)
    && item.key.length > length && item.key.length <= length + 3 && item.text.startsWith(text))
  let sentenceRepair: RepairPath | undefined
  if (outer && correct && !cuts.length && !english && !knownEnglish && length >= 4 && length <= 32 && (!exact.length || exact[0].weight < 7) && !possessiveEnglish && !/[a-z]/i.test(best?.text ?? '')) {
    type Repair = RepairPath
    // Each key extends the previous input, so earlier positions of the lattice are reused.
    const reuse = repairLattice && repairLattice.before === before && repairLattice.revision === revision && code.startsWith(repairLattice.code)
    const done = reuse ? repairLattice!.code.length : 0
    const beams: Repair[][] = reuse ? repairLattice!.beams.slice(0, done + 1) : [[{ text: '', key: '', score: 0, edits: 0 }]]
    const offerRepair = (beam: Repair[], item: Repair) => {
      const same = beam.findIndex(other => other.text === item.text)
      if (same >= 0) { if (beam[same].score >= item.score) return; beam.splice(same, 1) }
      const sameEdits = beam.map((other, at) => ({ other, at })).filter(({ other }) => other.edits === item.edits)
      if (sameEdits.length >= 3) {
        const weakest = sameEdits.at(-1)!
        if (weakest.other.score >= item.score) return
        beam.splice(weakest.at, 1)
      }
      const pos = beam.findIndex(other => other.score < item.score)
      beam.splice(pos < 0 ? beam.length : pos, 0, item)
      if (beam.length > 8) beam.pop()
    }
    for (let i = Math.max(0, done - 12); i < length; i++) {
      const from = beams[i]
      if (!from?.length) continue
      for (let j = Math.max(i + 1, done + 1); j <= Math.min(length, i + 12); j++) {
        const segment = code.slice(i, j)
        const options = new Map<Word, number>()
        for (const word of lookup(segment)?.slice(0, 4) ?? []) options.set(word, 0)
        if (segment.length >= 2 && segment.length <= 7) {
          let repairs = repairOptions.get(segment)
          if (!repairs) {
            // Keep the best three distinct repaired words for this segment.
            const found = new Map<Word, number>()
            for (const [variant, cost] of pinyinRepairs(segment)) {
              const word = lookup(variant)?.[0]
              if (word && word.weight > 6 && cost < (found.get(word) ?? Infinity)) found.set(word, cost)
            }
            repairs = [...found].sort((a, b) => (b[0].weight - b[1] * 2.7) - (a[0].weight - a[1] * 2.7)).slice(0, 3)
            boundedSet(repairOptions, segment, repairs, 4000)
          }
          for (const [word, cost] of repairs) if (!options.has(word)) options.set(word, cost)
        }
        if (!options.size) continue
        const beam = beams[j] ??= []
        for (const prior of from) {
          const left = before.slice(-contextLimit) + prior.text
          for (const [word, cost] of options) {
            const edits = prior.edits + (cost ? 1 : 0)
            if (edits > 2) continue
            // A repair that yields a lone character is weak evidence (wozi → 我在 vs 我知道).
            const score = prior.score + rank(word, left) - baseWeight - cost * 2.7 - (cost ? (word.text.length === 1 ? 2.7 : 1.2) : 0)
            if (beam.length === 8 && beam[7].score >= score) continue
            // A repair near the end of the input may just be a syllable still being typed.
            let same = 0
            while (same < segment.length && segment[same] === word.code[same]) same++
            offerRepair(beam, { text: prior.text + word.text, key: prior.key + word.code, score, edits, tail: cost > 0 && same >= segment.length - 2 })
          }
        }
      }
    }
    // Finishing the last syllable is a completion, which predictions already offer.
    repairLattice = { code, before, revision, beams }
    const found = beams[length]?.find(item => item.edits > 0 && item.text !== best?.text && !item.key.startsWith(code))
    // If the repaired spelling is itself one dictionary entry, use that entry's
    // canonical Han text instead of the beam's accidental word segmentation
    // (tezhengxiangliang must become 特征向量, not 特征想两).
    if (found) {
      const exactWords = lookup(found.key)
      const exactText = exactWords?.find(word => word.text.length === found.text.length)?.text
        ?? (exactWords?.length === 1 ? exactWords[0].text : undefined)
      if (exactText) found.text = exactText
    }
    // While a word is still being typed, completing it beats repairing it (jinti → 今天, not 今日).
    const completing = predictions.some(item => item.whole && item.key.length > length && item.key.length <= length + 3 && item.score > (found?.score ?? Infinity) - 4)
    if (found && !completing) sentenceRepair = found
  }
  if (correct && !cuts.length && !english && (!best || weakEnglishTail) && length >= 4) {
    const bridge = (end: number, tail: Path) => {
      for (let i = Math.max(0, end - 16); i <= end - 3; i++) {
        const path = paths[i]
        if (!path) continue
        for (const [variant, cost] of variations(code.slice(i, end), 'hngi')) {
          const match = find(variant)?.[0]
          if (!match || match.weight < 6.1) continue
          const key = code.slice(0, i) + variant + code.slice(end)
          if (breaksEnglishTail(key)) continue
          const score = path.score + rank(match, before + path.text) - baseWeight - cost * 2.7 + tail.score
          corrections.push({ key, text: path.text + match.text + tail.text, score })
        }
      }
    }
    bridge(length, { score: 0, text: '' })
    if (/^([b-df-hj-np-tv-z])\1/.test(code) && length <= 12) {
      for (const vowel of 'iaoue') {
        const variant = code[0] + vowel + code.slice(2)
        const match = lookup(variant)?.[0]
        if (match && match.text.length >= 2 && match.weight > 8) {
          corrections.push({key:variant, text:match.text, score:rank(match, before) - baseWeight - 5.8})
        }
      }
    }
    // If typing continued past a slip, find an intact suffix and only repair the gap.
    if ((!corrections.length || length - paths.length >= 3) && !predictions.length && length >= 6) {
      const furthest = paths.length - 1
      const tails: (Path | undefined)[] = []
      tails[length] = { text: '', score: 0 }
      for (let i = length - 1; i >= Math.max(3, furthest - 1); i--) {
        for (let j = i + 1; j <= Math.min(i + 24, length); j++) {
          const remainder = tails[j]
          if (!remainder) continue
          const match = find(code.slice(i, j))?.[0]
          if (match) tails[i] = chooseBest(tails[i], match.text + remainder.text, match.weight - baseWeight + remainder.score)
        }
        const tail = tails[i]
        if (tail && i <= furthest + 8) bridge(i, tail)
      }
    }
    corrections.sort((a, b) => b.score - a.score)
  }

  if (correct && !cuts.length && !knownEnglish && !possessiveEnglish && !exact.length && length >= 4 && length <= 32) {
    // An extra tap can also look like a missing initial. Prefer a frequent
    // core reading after deleting one key over an extension-only expansion.
    let strongDeletion: boolean | undefined
    missingInitials(code, key => {
      if (length > 12 && !hasExactSource(key)) return
      const word = lookup(key)?.[0]
      if (!word || word.text.length < 2 || word.weight < 7 || word.text === best?.text) return
      if (!hasExactSource(key) && entries.findExact(key) < 0) {
        strongDeletion ??= [...code].some((_, i) => {
          const shorter = code.slice(0, i) + code.slice(i + 1)
          const match = lookup(shorter)?.[0]
          return !!match && match.text.length >= 2 && match.weight >= 8.5
            && (hasExactSource(shorter) || entries.findExact(shorter) >= 0)
        })
        if (strongDeletion) return
      }
      corrections.push({ key, text: word.text, score: rank(word, before) - baseWeight - 3.5 })
    })
    corrections.sort((a, b) => b.score - a.score)
  }
  const continuationWins = continuationBeatsExact && (!corrections[0] || continuation!.score > corrections[0].score + 1.2)
  const addPrediction = (item: typeof predictions[number]) => push(item.text, item.key, raw.length, 'prediction')
  const addCorrection = (item: typeof corrections[number]) => push(item.text, item.key, raw.length, 'correction')
  if (custom) push(custom)
  shorthand.sort((a, b) => b.strength - a.strength)
  // Whole matches lead; a learned phrase that the input only begins follows the typed reading.
  for (const { word } of shorthand.filter(item => item.whole).slice(0, 2)) push(word.text, word.code, raw.length, 'prediction')
  const started = shorthand.filter(item => !item.whole).slice(0, 2)
  const alias = mathAliases[code]
  if (!exact.length && typeof alias === 'string') push(alias)
  if (english) push(raw, code, raw.length, 'literal')
  if (!best && typeof abbreviations[code] === 'string') {
    const top = predictions.find((p) => p.text === abbreviations[code])
    if (top) addPrediction(top)
    else push(abbreviations[code])
  }
  if (!best && mixed.length && mixed[0] === predictions[0] && mixed[0].text.length >= 3 && length >= 5 && mixed[0].score > (corrections[0]?.score ?? -Infinity) + 1) addPrediction(mixed[0])
  if (best && !exact.length && !canContinue && !continuationWins && corrections[0] && !(corrections[0].key.length < length && hasTextContinuation(corrections[0].text)) && corrections[0].score > best.score + (weakEnglishTail ? 3 : 4)) addCorrection(corrections[0])
  // A doubled last letter that still reads (nihaoo → 你好哦) stays as typed; the repair comes second.
  // The last syllable may still be in progress (jinti, dite), so a repair there never takes first place.
  if (sentenceRepair && !(sentenceRepair.key.length < length && hasTextContinuation(sentenceRepair.text)) && !(best && (sentenceRepair.tail || /(.)\1$/.test(code))) && sentenceRepair.score > (best ? best.score + 2.5 : Math.max(predictions[0]?.score ?? -Infinity, corrections[0]?.score ?? -Infinity) + 1.5)) addCorrection(sentenceRepair)
  // A leading-syllable omission has no completion to compete with; let the
  // repaired full word beat a shorter single-character correction (ihao → 你好).
  if (!best && !predictions.length && sentenceRepair && sentenceRepair.key.length > length
    && sentenceRepair.score >= (corrections[0]?.score ?? -Infinity) - 1.2) addCorrection(sentenceRepair)
  if (!best && predictions[0]?.whole && predictions[0].key.startsWith(code) && predictions[0].key.length <= length + 2 && code.endsWith(code.slice(-1).repeat(2))) addPrediction(predictions[0])
  if (best) {
    if (continuationBeatsExact) addPrediction(continuation!)
    let personalized = best.text
    for (const { key, from, to } of swaps) {
      if (code.split(key).length === 2 && personalized.split(from).length === 2) personalized = personalized.replace(from, to)
    }
    if (personalized !== best.text) push(personalized)
    push(best.text)
  }
  if (best) {
    // A plausible repair is worth the second slot even when the typed reading is valid.
    if (sentenceRepair && !(sentenceRepair.key.length < length && hasTextContinuation(sentenceRepair.text)) && sentenceRepair.score > best.score - 2) addCorrection(sentenceRepair)
  }
  if (fuzzy && !english && !cuts.length && length >= 2 && length <= 20) {
    const alternatives = [...fuzzyReadings(code)].flatMap(key => lookup(key)?.slice(0, 2) || [])
    alternatives.sort((a, b) => rank(b, before) - rank(a, before))
    if (!best && !list.length && predictions.length) addPrediction(predictions[0])
    for (const word of alternatives.slice(0, 2)) {
      // Automatic repair may already show this reading; with fuzzy pinyin on, label it as such.
      const shown = list.find(item => item.text === word.text && item.kind === 'correction')
      if (shown) shown.kind = 'fuzzy'
      else push(word.text, word.code, raw.length, 'fuzzy')
    }
  }
  if (correct && !english && !cuts.length && !exact.length && length >= 4 && length <= 24) {
    const reduced = code.replace(/([a-z])\1/g, '$1')
    if (reduced.length === length - 1 && (best || !predictions.some(p => p.whole && p.key.length <= length + 2))) {
      const alternative = find(reduced)?.[0]
      if (alternative && alternative.weight > 7) push(alternative.text, reduced, raw.length, 'correction')
    }
  }
  if (typeof alias === 'string') push(alias)
  if (best && !exact.length) {
    for (const other of lattice[length].slice(1)) if (other.score >= best.score - 1.8) push(other.text)
  }
  if (best && mixed.length) mixed.slice(0, 3).forEach(addPrediction)
  if (best && learnedOnly) predictions.slice(0, 5).forEach(addPrediction)
  if (best) predictions.filter((p) => p.whole && p.text.startsWith(best.text) && p.text.length > best.text.length).slice(0, 2).forEach(addPrediction)
  const latinTerm = mixedTerms.get(code)
  if (latinTerm) push(latinTerm)
  if (!best && corrections.length && !(corrections[0].key.length < length && hasTextContinuation(corrections[0].text)) && (!predictions.length || corrections[0].score >= predictions[0].score - 0.4)) addCorrection(corrections[0])
  if (!best) predictions.slice(0, 2).forEach(addPrediction)
  for (const word of exact.slice(0, 6)) push(word.text)
  const repaired = new Set<string>()
  for (const item of corrections) {
    if (repaired.has(item.text)) continue
    addCorrection(item)
    repaired.add(item.text)
    if (repaired.size >= 3) break
  }
  if (best && !exact.length) for (const word of sorted.slice(0, 2)) push(word.text, word.code, offset(word.code.length))
  if (!best) predictions.slice(0, 5).forEach(addPrediction)
  if (!list.length || (!best && length > 2)) push(raw, code, raw.length, 'literal')
  for (const word of sorted) push(word.text, word.code, offset(word.code.length))
  predictions.filter((p) => !best || p.whole).forEach(addPrediction)
  if (best) mixed.forEach(addPrediction)
  if (!seen.has(raw)) list.splice(Math.min(8, list.length), 0, literal)
  if (!outer) return list
  let modifier: ReturnType<typeof modifierReading>
  const lead = list[0]
  if (!cuts.length && !knownEnglish && !exact.length && !shorthand.length && !alias && length >= 3 && code.includes('d')
      && !termSubjects.has(lead.text) && (!mixed.some(item => item.text === lead.text)
        || /^(wo|ni|ta)d/.test(code) || (code.startsWith('d') && /\p{Script=Han}$/u.test(before)))) {
    modifier = modifierReading(code, before, personal, correct, paths, lead)
    if (modifier) {
      const { full, prefix } = modifier
      const place = (item: Candidate, at: number) => {
        const index = list.findIndex(other => other.text === item.text)
        if (index >= 0) {
          at = Math.min(index, at)
          list.splice(index, 1)
        }
        list.splice(Math.min(at, list.length), 0, item)
      }
      // Do not displace a normal full reading or a coherent ongoing completion.
      // A prefix is selectable without consuming any of the following keys.
      if (full) {
        const prefer = preferModifier(code, before, prefix, full, lead)
        place(full, prefer ? 0 : 1)
      }
      if (prefix.used < length && (!best || !best.text.startsWith(prefix.text))) place(prefix, 2)
    }
  }
  // Offer the repaired spelling itself, so a partial repair can be finished by picking words as usual.
  const fix = modifier?.full?.kind === 'prediction' && list[0].kind !== 'correction' ? undefined
    : list.find(item => item.kind === 'correction' && item.used === raw.length)
  if (fix && !cuts.length && fix.code !== code && /^[a-z]+$/.test(fix.code)) {
    const spelled = spell(fix.code, fix.text.length)
    if (spelled) list.splice(Math.min(Math.max(list.indexOf(fix) + 1, 2), list.length), 0, { text: fix.code, label: spelled, code: fix.code, used: raw.length, kind: 'respell' })
  }
  // A plausible spelling need not have a whole Han entry (names, initials read
  // aloud, new terms). Keep the original word-backed option and at most two
  // spelling choices in total. Explicit separators preserve the chosen reading.
  const abbreviatedDe = modifier && code[modifier.prefix.used - 1] === 'd'
  if (correct && !abbreviatedDe && modifier?.full?.kind !== 'prediction' && !cuts.length && !knownEnglish && !exact.length && !best && !custom && !shorthand.length
      && !mixed.length && !hasNormalContinuation && !abbreviations[code] && !mathAliases[code]) {
    const shown = list.find(item => item.kind === 'respell')
    let remaining = shown ? 1 : 2
    const alternatives = respellings(code)
    for (const option of alternatives) {
      if (option.cost > alternatives[0].cost + .4) break
      if (option.code === shown?.code || seen.has(option.label)) continue
      if (modifier && !option.code.startsWith(modifier.prefix.code)) continue
      const at = shown && !lookup(shown.code) && alternatives.some(other => other.code === shown.code && other.cost > option.cost)
        ? list.indexOf(shown) : 3 + (shown ? 0 : 2 - remaining)
      list.splice(Math.min(list.length, at), 0, {
        text: option.label, label: option.label, code: option.code, used: raw.length, kind: 'respell',
      })
      if (!--remaining) break
    }
  }
  // A learned phrase that the input only begins goes second, after the reading of what was typed.
  for (const { word } of started.reverse()) {
    const at = list.findIndex(item => item.text === word.text)
    if (at >= 0 && at <= 1) continue
    const item: Candidate = at >= 0 ? list.splice(at, 1)[0] : { text: word.text, used: raw.length, code: word.code, kind: 'prediction' }
    list.splice(Math.min(1, list.length), 0, item)
  }
  const formula = formulaByCode.get(code)
  if (formula && !seen.has(formula.unicode)) {
    const label = (formula.unicode.includes('□') ? '模板 ' : '公式 ') + formula.name
    list.splice(1, 0, { text: formula.unicode, latex: formula.latex, code, label, used: raw.length, kind: 'template' })
  }
  return list
}
