// Reproducible optional dictionary pack. Usage: node scripts/build-lexicon.mjs base.dict.yaml 41448.dict.yaml
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { packLexicon } from './pack-lexicon.mjs'

const root = new URL('../', import.meta.url)
const base = readFileSync(new URL('src/data/pinyin.txt', root), 'utf8').trim().split('\n')
const existing = new Set(base.map(l => l.split(' ').slice(0, 2).join(' ')))
const additions = new Map()
for (const file of process.argv.slice(2)) {
  const input = file.endsWith('.gz') ? gunzipSync(readFileSync(file)).toString('utf8') : readFileSync(file, 'utf8')
  for (const line of input.split(/\r?\n/)) {
    if (line.startsWith('#')) continue
    const [text, spelling, count] = line.split('\t')
    if (!text || !spelling || !/^[a-zv]+(?: [a-zv]+)*$/.test(spelling) || !/^[\p{Script=Han}]+$/u.test(text)) continue
    const parts = spelling.split(' ')
    const code = parts.join('')
    if (code.length > 64 || parts.length > 18) continue
    const id = code + ' ' + text
    if (existing.has(id)) continue
    const frequency = Math.max(2, Math.min(14000, Number(count) || 2))
    const lengths = parts.slice(0, -1).map(s => s.length).join('')
    const prior = additions.get(id)
    if (!prior || frequency > prior.frequency) additions.set(id, { code, text, frequency, lengths, initials: parts.map(s => s[0]).join('') })
  }
}
const rows = [...additions.values()].sort((a, b) => a.code === b.code ? b.frequency - a.frequency : a.code < b.code ? -1 : 1)
const hints = new Map()
function include(tag, n, limit) {
  let ids = hints.get(tag)
  if (!ids) { ids = []; hints.set(tag, ids) }
  ids.push(n)
  ids.sort((a,b) => rows[b].frequency - rows[a].frequency)
  if (ids.length > limit) ids.pop()
}
rows.forEach((r, i) => {
  if (r.initials !== r.code && r.initials.length <= 8) include('i' + r.initials, i, 16)
  for (let n = 1; n < Math.min(r.code.length, 7); n++) include('p' + r.code.slice(0, n), i, 8)
})
const packed = rows.map(r => `${r.code} ${r.text} ${r.frequency.toString(36)}${r.lengths ? ' ' + r.lengths : ''}`).join('\n')
// Keep compact top suggestions for display. Overflow rows are consulted only when
// more letters constrain a syllable, so a rare match isn't lost behind a hot initial.
function withOverflow(lines, source) {
  const used = new Set(lines.filter(line => line[0] === 'i').flatMap(line => line.split(' ').slice(1)))
  const overflow = new Map()
  source.forEach(({initials}, row) => {
    const id = row.toString(36)
    if (initials.length < 2 || used.has(id)) return
    if (!overflow.has(initials)) overflow.set(initials, [])
    overflow.get(initials).push(id)
  })
  return lines.concat([...overflow].map(([key, ids]) => `m${key} ${ids.join(' ')}`)).sort().join('\n')
}
const coreHints = new URL('src/data/hints.txt', root)
const original = readFileSync(coreHints, 'utf8').trim().split('\n').filter(line => !line.startsWith('m'))
writeFileSync(coreHints, withOverflow(original, base.map(line => {
  const [code, , , lengths = ''] = line.split(' ')
  let start = 0, initials = code[0]
  for (const n of lengths) initials += code[start += Number(n)]
  return { initials }
})))
const packedHints = withOverflow([...hints].map(([tag, ids]) => tag + ' ' + ids.map(i=>i.toString(36)).join(' ')), rows)
const data = { version: 1, id: 'rime-ice-2026', count: rows.length, dictionary: packed, hints: packedHints }
const json = Buffer.from(JSON.stringify(data))
const bytes = gzipSync(json, { level: 9 })
mkdirSync(new URL('public/dictionaries/', root), { recursive: true })
writeFileSync(new URL('public/dictionaries/extended.json.gz', root), bytes)
const binary = packLexicon(data)
const metadata = {
  id: data.id, count: rows.length, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
  packedBytes: binary.length, packedSha256: createHash('sha256').update(binary).digest('hex'),
  source: 'https://github.com/iDvel/rime-ice', license: 'GPL-3.0', built: new Date().toISOString().slice(0,10),
}
writeFileSync(new URL('src/data/extended-meta.json', root), JSON.stringify(metadata, null, 2))
console.log(JSON.stringify(metadata))
