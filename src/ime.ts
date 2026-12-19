import science from './data/science.txt?raw'
import { mixedKeys, matchesSyllables } from './mixed'
import dictionary from './data/pinyin.txt?raw'
import hints from './data/hints.txt?raw'
import { abbreviations, mathAliases, mixedTerms, pairs, supplement } from './data/vocabulary'
import { isEnglish, variations } from './spelling'
import { codeFor, type PersonalWord } from './preferences'
import { PINYIN_DICT, ZH_NEXT_WORDS } from './legacy/pinyinDict'
import { SortedRows } from './lexicon'
import type { readPacked } from './packed'

export interface Candidate {
  text: string
  code: string
  used: number
  kind?: 'literal' | 'correction' | 'prediction' | 'template' | 'fuzzy'
  label?: string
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
const commonPairs = new Map<string, Set<string>>(pairs.map(([key, words]) => [key, new Set(words.split(' '))]))
const baseWeight = Math.log(95_200_000)
let extraRows = new SortedRows('')
let extraHints = new SortedRows('')
let packed: ReturnType<typeof readPacked> | undefined
const extraCache = new Map<number, Word>()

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
  const key = tag + ' '
  const index = extraHints.find(key)
  if (!extraHints.starts(index, key)) return []
  if (packed) return Array.from(packed.ids(index), extraDecode)
  return extraHints.row(index).split(' ').slice(1).map(n => extraDecode(parseInt(n, 36)))
}

export function predictNext(before: string): string[] {
  const result = new Set<string>()
  for (let n = Math.min(6, before.length); n > 0; n--) {
    const list = ZH_NEXT_WORDS[before.slice(-n)]
    if (Array.isArray(list)) for (const item of list) result.add(item)
    const pair = commonPairs.get(before.slice(-n))
    if (pair) for (const item of pair) result.add(item)
    if (result.size >= 6) break
  }
  if (result.size < 4 && /[\u3400-\u9fff]$/.test(before)) {
    for (const word of lookupHints('b' + before.slice(-1))) {
      if (word.text.length === 2 && word.weight > 7.4) result.add(word.text.slice(1))
      if (result.size >= 6) break
    }
  }
  return [...result].slice(0, 6)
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
  return { subject, spelling, text }
})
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
  const tag = key + ' '
  const core = full.get(key)
  let i = entries.find(tag)
  let j = extraRows.find(tag)
  const extended = extraRows.starts(j, tag)
  if (!core && !extended && !entries.starts(i, tag)) {
    boundedSet(missing, key, true, 12000)
    return undefined
  }
  const result = core ? core.slice() : []
  while (entries.starts(i, tag)) result.push(decode(i++))
  if (extended) {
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
  if (!before) return 0
  const last = before.slice(-1)
  if (/^(?:十[一二]?|[一二两三四五六七八九])点半?$/.test(text) && /(?:早上|上午|明早|下午|晚上|中午|今晚|明天|今天|凌晨)$/.test(before)) return 5.8
  if (last === '点' && /^(见|半|开会|出发|左右|钟|到|开始|上课|多)$/.test(text)) return 3.7
  const pair = (before.length >= 4 && commonPairs.get(before.slice(-4))?.has(text)) || (before.length >= 3 && commonPairs.get(before.slice(-3))?.has(text))
    || commonPairs.get(before.slice(-2))?.has(text) ? 3.2 : commonPairs.get(last)?.has(text) ? 1.9 : 0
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
            const weight = rank(word, before.slice(-2) + path.text)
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

export function isKnownEnglishInput(raw: string) {
  if (raw.includes("'")) return false
  const code = raw.toLowerCase()
  return (code.length > 3 && isEnglish(code)) || mixedTerms.has(code) || code === 'abc'
}

export function candidates(raw: string, before: string, personal: PersonalWord[], correct: boolean, fuzzy = false): Candidate[] {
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
  let maxWordLength = 24, prefixCount = 0
  let custom = ''
  for (const { text, code: spelling, uses, manual } of personal) {
    const key = spelling.includes("'") ? codeFor(spelling) : spelling
    const exact = key === code
    if (manual && exact && !custom) custom = text
    const prefix = !exact && key.startsWith(code)
    if (prefix && ++prefixCount > 16) continue
    if (!prefix && !exact && (key.length < 2 || !code.includes(key))) continue
    // A preferred character in isolation must not turn 世界 into 是接 inside a sentence.
    const strength = Math.min(1.5, Math.log(uses))
    const weight = exact ? (manual ? 23 : 19) + strength
      : prefix ? (manual ? 12 : 10) + strength
      : text.length === 1 ? 8.5 + strength : (manual ? 12 : 10.4) + strength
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
    const left = before.slice(-4) + path.text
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
          if (i === 0) continue
          break
        }
        const beam = lattice[j] ??= []
        for (const prior of lattice[i]) {
          const score = prior.score + rank(word, before.slice(-4) + prior.text) - baseWeight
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
  const corrections: Array<Path & { key: string }> = []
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

  const addPrediction = (item: typeof predictions[number]) => push(item.text, item.key, raw.length, 'prediction')
  const addCorrection = (item: typeof corrections[number]) => push(item.text, item.key, raw.length, 'correction')
  if (custom) push(custom)
  const alias = mathAliases[code]
  if (!exact.length && typeof alias === 'string') push(alias)
  if (english) push(raw, code, raw.length, 'literal')
  if (!best && typeof abbreviations[code] === 'string') {
    const top = predictions.find((p) => p.text === abbreviations[code])
    if (top) addPrediction(top)
    else push(abbreviations[code])
  }
  if (!best && mixed.length && mixed[0] === predictions[0] && mixed[0].text.length >= 3 && length >= 5 && mixed[0].score > (corrections[0]?.score ?? -Infinity) + 1) addPrediction(mixed[0])
  if (best && !exact.length && corrections[0] && corrections[0].score > best.score + (weakEnglishTail ? 3 : 4)) addCorrection(corrections[0])
  if (!best && predictions[0]?.whole && predictions[0].key.startsWith(code) && predictions[0].key.length <= length + 2 && code.endsWith(code.slice(-1).repeat(2))) addPrediction(predictions[0])
  if (best) {
    const likely = predictions.find((p) => p.whole && p.key.length === length + 1)
    if (!exact.length && likely && likely.score > best.score + 1) addPrediction(likely)
    push(best.text)
  }
  if (fuzzy && !english && !cuts.length && length >= 2 && length <= 20) {
    const alternatives = [...fuzzyReadings(code)].flatMap(key => lookup(key)?.slice(0, 2) || [])
    alternatives.sort((a, b) => rank(b, before) - rank(a, before))
    if (!best && !list.length && predictions.length) addPrediction(predictions[0])
    for (const word of alternatives.slice(0, 2)) push(word.text, word.code, raw.length, 'fuzzy')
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
  if (!best && corrections.length && (!predictions.length || corrections[0].score >= predictions[0].score - 0.4)) addCorrection(corrections[0])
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
  return list
}
