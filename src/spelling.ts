import english from './data/english.txt?raw'

const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const coordinates = rows.flatMap((row, i) => [...row].map((letter, j) => ({ letter, y: i, x: j + [0, 0.5, 1.5][i] })))
export const neighbors: Record<string, string[]> = {}
for (const { x, y, letter } of coordinates) {
  neighbors[letter] = coordinates.filter((p) => letter !== p.letter && Math.hypot(p.x - x, p.y - y) < 1.17).map((p) => p.letter)
}

export const horizontal = (a: string, b: string) => rows.some(row => row.includes(a) && row.includes(b))

// Smaller costs correspond to more likely slips on a staggered QWERTY keyboard.
function eachEdit(raw: string, extra: string, suggest: (word: string, cost: number) => void) {
  for (let i = 0; i < raw.length; i++) {
    const left = raw.slice(0, i)
    const right = raw.slice(i + 1)
    if (right) suggest(left + right[0] + raw[i] + right.slice(1), 0.85)
    for (const c of neighbors[raw[i]] ?? []) suggest(left + c + right, 1)
    suggest(left + right, left.endsWith(raw[i]) ? 0.6 : 1.9)
    suggest(left + raw[i] + raw[i] + right, 1.4)
    for (const c of extra) suggest(left + c + raw[i] + right, 1.7)
  }
}

/**
 * Spelling repairs for one pinyin segment, with costs: the slips people make with
 * pinyin rather than with English (zh→z, ing→in, a dropped vowel or final g).
 */
export function pinyinRepairs(raw: string) {
  const edits = new Map<string, number>()
  const add = (word: string, cost: number) => {
    if (word !== raw && word.length && cost < (edits.get(word) ?? Infinity)) edits.set(word, cost)
  }
  for (let i = 0; i < raw.length; i++) {
    const left = raw.slice(0, i), c = raw[i], right = raw.slice(i + 1)
    const next = raw[i + 1]
    // Flat and retroflex initials, front and back nasal finals, n and l.
    if ('zcs'.includes(c)) add(next === 'h' ? left + c + raw.slice(i + 2) : left + c + 'h' + right, 0.8)
    if (c === 'n' && (!next || !'aeiouvg'.includes(next)) && 'aei'.includes(raw[i - 1] ?? '')) add(left + 'ng' + right, 0.8)
    if (c === 'n' && next === 'g' && !'aeiouv'.includes(raw[i + 2] ?? '')) add(left + 'n' + raw.slice(i + 2), 0.8)
    if ((c === 'n' || c === 'l') && 'aeiouv'.includes(next ?? '')) add(left + (c === 'n' ? 'l' : 'n') + right, 1.1)
    // A dropped vowel or final (jinti → jintian, miguanxi → meiguanxi).
    for (const letter of 'iuoaeng') add(left + letter + c + right, 1.2)
    // An extra key, a neighboring key or two swapped keys.
    // A repeated last letter may be the start of the next syllable (nihaoo → 你好哦).
    add(left + right, left.endsWith(c) && right ? 0.6 : 1.3)
    for (const near of neighbors[c] ?? []) add(left + near + right, 1)
    if (next && next !== c) add(left + next + c + raw.slice(i + 2), 0.9)
  }
  for (const letter of 'iuoaeng') add(raw + letter, 1.2)
  return edits
}

export function variations(raw: string, extra: string) {
  const edits = new Map<string, number>()
  eachEdit(raw, extra, (word, cost) => {
    if (word !== raw && cost < (edits.get(word) ?? Infinity)) edits.set(word, cost)
  })
  return edits
}

const common = `hello world thanks thank good morning afternoon evening night today tomorrow time day work home meeting note notes keyboard math mathematics physics equation circle theory formula square root text input science learn learning chinese english computer phone message please sorry welcome friend love happy typing keyboard number calculate project code data open send file question test example email help message how are you doing what when will would where why want really nice see need yes no correct quick brown fox jumps over lazy dog`.split(' ')
const englishWords = new Map([...new Set([...common, ...english.split(' ')])].map((w, i) => [w, i]))
const prefixes = new Map<string, string[]>()
for (const word of englishWords.keys()) {
  const head = word.slice(0, 2)
  if (!prefixes.has(head)) prefixes.set(head, [])
  prefixes.get(head)!.push(word)
}

const safeFixes: Record<string, string> = {
  teh: 'the', adn: 'and', thw: 'the', taht: 'that', waht: 'what', whta: 'what', tihs: 'this',
  thsi: 'this', wiht: 'with', hte: 'the', helo: 'hello', helllo: 'hello', hellp: 'hello',
  wrold: 'world', worls: 'world', worlf: 'world', wolrd: 'world', wrld: 'world',
  thansk: 'thanks', thnaks: 'thanks', recieve: 'receive', becuase: 'because', freind: 'friend',
  keybaord: 'keyboard', keyboarf: 'keyboard', keybord: 'keyboard', godo: 'good',
  yuo: 'you', yuor: 'your', plsase: 'please', tomorow: 'tomorrow', hwo: 'how',
}
const nextWords: Record<string, string[]> = {
  hello: ['world', 'there'], thank: ['you'], good: ['morning', 'afternoon', 'evening', 'night'],
  how: ['are', 'is'], see: ['you'], i: ['am', 'will', 'love', 'want'], my: ['name'], you: ['are'],
}

export const isEnglish = (s: string) => s.length > 2 && englishWords.has(s)

export function suggestEnglish(typed: string, before: string, personal: string[]) {
  const lower = typed.toLowerCase()
  const following = nextWords[before.slice(-48).toLowerCase().match(/[a-z]+\s+$/)?.[0].trim() || '']
  const next = Array.isArray(following) ? following : []
  const upper = typed[0] !== lower[0]
  const capitalize = (s: string) => upper ? s.charAt(0).toUpperCase() + s.slice(1) : s
  // A learned name can share a lowercase spelling with a dictionary word.
  const options = new Map<string, string>()
  const add = (word: string) => {
    if (word !== lower && !options.has(word)) options.set(word, capitalize(word))
  }
  let familiar = false
  for (const s of personal) {
    const key = s.toLowerCase()
    if (key === lower) familiar = true
    if (options.size < 6 && key.startsWith(lower) && !options.has(key)) {
      const display = s === key ? capitalize(s) : s
      if (display !== typed) options.set(key, display)
    }
  }
  const known = englishWords.has(lower) || familiar
  const fix = typeof safeFixes[lower] === 'string' && !familiar && /^[A-Za-z][a-z]+$/.test(typed) ? capitalize(safeFixes[lower]) : ''
  for (const s of next) if (s.startsWith(lower)) add(s)
  const continuations = prefixes.get(lower.slice(0, 2)) || []
  // Give common completions such as 'morning' for 'morn' priority over edits.
  // Keep room for corrections when a typo also starts a rarer word.
  const matches: string[] = []
  for (const word of continuations) {
    if (word !== lower && word.startsWith(lower)) matches.push(word)
    if (matches.length === 6) break
  }
  if (!known && lower.length > 2 && options.size < 6) {
    for (const word of matches.slice(0, 2)) {
      if (englishWords.get(word)! < common.length || word.length === lower.length + 1) add(word)
    }
    // Only retain dictionary hits, avoiding a Map full of rejected permutations.
    const alternatives = new Map<string, number>()
    eachEdit(lower, 'abcdefghijklmnopqrstuvwxyz', (word, cost) => {
      const rank = englishWords.get(word)
      if (rank === undefined || word.length < 3) return
      const score = cost + Math.log(rank + 1) / 9 - (next.includes(word) ? 1.5 : 0)
      if (score < (alternatives.get(word) ?? Infinity)) alternatives.set(word, score)
    })
    for (const [word] of [...alternatives].sort((a, b) => a[1] - b[1]).slice(0, 3)) add(word)
  }
  for (const word of matches) add(word)
  if (fix) options.delete(fix.toLowerCase())
  const values = [...options.values()]
  if (fix) values.unshift(fix)
  return { options: values.slice(0, 6), fix }
}
