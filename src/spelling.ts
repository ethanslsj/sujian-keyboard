import english from './data/english.txt?raw'

const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const coordinates = rows.flatMap((row, i) => [...row].map((letter, j) => ({ letter, y: i, x: j + [0, 0.5, 1.5][i] })))
const neighbors: Record<string, string[]> = {}
for (const { x, y, letter } of coordinates) {
  neighbors[letter] = coordinates.filter((p) => letter !== p.letter && Math.hypot(p.x - x, p.y - y) < 1.17).map((p) => p.letter)
}

// Smaller costs correspond to more likely slips on a staggered QWERTY keyboard.
export function variations(raw: string, extra: string) {
  const edits = new Map<string, number>()
  const suggest = (s: string, cost: number) => {
    if (s !== raw && cost < (edits.get(s) ?? Infinity)) edits.set(s, cost)
  }
  for (let i = 0; i < raw.length; i++) {
    const left = raw.slice(0, i)
    const right = raw.slice(i + 1)
    if (right) suggest(left + right[0] + raw[i] + right.slice(1), 0.85)
    for (const c of neighbors[raw[i]] ?? []) suggest(left + c + right, 1)
    suggest(left + right, left.endsWith(raw[i]) ? 0.6 : 1.9)
    suggest(left + raw[i] + raw[i] + right, 1.4)
    for (const c of extra) suggest(left + c + raw[i] + right, 1.7)
  }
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
  const following = nextWords[before.toLowerCase().match(/[a-z]+\s+$/)?.[0].trim() || '']
  const next = Array.isArray(following) ? following : []
  const upper = typed[0] !== lower[0]
  const capitalize = (s: string) => upper ? s.charAt(0).toUpperCase() + s.slice(1) : s
  const known = englishWords.has(lower) || personal.some((w) => w.toLowerCase() === lower)
  const fix = typeof safeFixes[lower] === 'string' && !personal.includes(typed) ? capitalize(safeFixes[lower]) : ''
  const options = new Set<string>()
  if (fix) options.add(fix)
  for (const s of [...personal, ...next]) if (s.toLowerCase().startsWith(lower) && s !== typed) options.add(s)
  if (!known && lower.length > 2) {
    const alternatives: [string, number][] = []
    for (const [word, cost] of variations(lower, 'aeiou')) {
      const rank = englishWords.get(word)
      if (rank === undefined || word.length < 3) continue
      alternatives.push([word, cost + Math.log(rank + 1) / 9 - (next.includes(word) ? 1.5 : 0)])
    }
    for (const [word] of alternatives.sort((a, b) => a[1] - b[1]).slice(0, 3)) options.add(capitalize(word))
  }
  for (const word of prefixes.get(lower.slice(0, 2)) || []) {
    if (word.startsWith(lower) && word !== lower) options.add(capitalize(word))
    if (options.size >= 6) break
  }
  return { options: [...options].filter((s) => s !== typed), fix }
}