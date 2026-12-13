// Usage: node scripts/compile-pinyin.mjs path/to/pinyin_simp.dict.yaml
// Source and terms: public/licenses/sources.txt. The build uses the checked-in output.
import { readFileSync, writeFileSync } from 'node:fs'

const input = readFileSync(process.argv[2], 'utf8')
const rows = []
for (const line of input.split(/\r?\n/)) {
  const [text, pinyin, count] = line.split('\t')
  if (!pinyin || !/^\d+$/.test(count) || /^(n|m|ng|hm|hng)$/.test(pinyin)) continue
  const syllables = pinyin.split(' ')
  const code = syllables.join('')
  const initials = syllables.map((s) => s[0]).join('')
  const lengths = syllables.slice(0, -1).map((s) => s.length).join('')
  rows.push({ code, text, initials, lengths, count: Number(count) })
}
rows.sort((a, b) => a.code === b.code ? b.count - a.count : a.code < b.code ? -1 : 1)
const packed = rows.map(({ code, text, lengths, count }) =>
  `${code} ${text} ${count.toString(36)}${lengths ? ' ' + lengths : ''}`)
const hints = new Map()
function include(key, i) {
  if (!hints.has(key)) hints.set(key, [])
  hints.get(key).push(i)
}
for (const [i, { code, initials, text, count }] of rows.entries()) {
  if (code !== initials) include('i' + initials, i)
  if (text.length === 2 && count >= 250) include('b' + text[0], i)
  for (let n = 1; n < code.length; n++) include('p' + code.slice(0, n), i)
}
const index = []
for (const [key, matches] of hints) {
  // Sparse prefix ranges are cheaper to read straight from the sorted lexicon.
  const isPrefix = key[0] === 'p'
  if (isPrefix && matches.length <= 24) continue
  matches.sort((a, b) => rows[b].count - rows[a].count)
  const ids = matches.slice(0, isPrefix ? 14 : key[0] === 'b' ? 64 : 28).map((n) => n.toString(36))
  index.push(`${key} ${ids.join(' ')}`)
}
writeFileSync(new URL('../src/data/pinyin.txt', import.meta.url), packed.join('\n'))
writeFileSync(new URL('../src/data/hints.txt', import.meta.url), index.sort().join('\n'))