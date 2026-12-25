// Typo-correction benchmark, by typo class. Run from repo root: node tests/correction-bench.mjs
// Deterministic: all typos come from a seeded PRNG keyed on (class, spelling, variant index).
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createServer } from 'vite'

const vite = await createServer({
  root: process.cwd(), configFile: false, logLevel: 'silent', appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
const { candidates, installExtension } = await vite.ssrLoadModule('/src/ime.ts')
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

// ---------- corpus ----------
const bench = read('./benchmark.mjs')
const block = name => bench.match(new RegExp(`${name}: \`([^\`]*)\``))[1].trim().split('\n')
const corpus = []
const seenTargets = new Set()
const addTarget = (group, code, text, syllables) => {
  if (seenTargets.has(text)) return
  seenTargets.add(text)
  corpus.push({ group, code, text, syllables })
}

const syllableSet = new Set(read('../src/data/syllables.txt').trim().split(/\s+/))
// Fewest-syllable segmentation (falls back to null for non-pinyin such as "python").
function segment(code) {
  const best = [[]]
  for (let i = 0; i < code.length; i++) {
    if (!best[i]) continue
    for (let j = i + 1; j <= Math.min(code.length, i + 6); j++) {
      const s = code.slice(i, j)
      if (syllableSet.has(s) && (!best[j] || best[j].length > best[i].length + 1)) best[j] = [...best[i], s]
    }
  }
  return best[code.length] || null
}

for (const group of ['sentence', 'science']) {
  for (const line of block(group)) {
    const at = line.indexOf(' ')
    const code = line.slice(0, at), text = line.slice(at + 1)
    addTarget('phrase', code, text, segment(code))
  }
}

// Common words: top-weighted 2-4 character entries of the core dictionary, sampled with a stride.
const rows = []
for (const line of read('../src/data/pinyin.txt').split('\n')) {
  const [code, text, weight, lengths] = line.trim().split(' ')
  if (!code || !/^[a-z]+$/.test(code) || !/^[\u4e00-\u9fff]{2,4}$/.test(text || '')) continue
  rows.push({ code, text, weight: parseInt(weight, 36), lengths })
}
rows.sort((a, b) => b.weight - a.weight)
const pool = rows.slice(0, 2400)
for (let i = 0, n = 0; i < pool.length && n < 80; i += 29) {
  const { code, text, lengths } = pool[i]
  let syllables = null
  if (lengths && lengths.length === text.length - 1) {
    syllables = []
    let at = 0
    for (const d of lengths) { syllables.push(code.slice(at, at + Number(d))); at += Number(d) }
    syllables.push(code.slice(at))
  } else syllables = segment(code)
  if (seenTargets.has(text)) continue
  addTarget('word', code, text, syllables)
  n++
}

// Science terms: stride sample across subjects.
const science = read('../src/data/science.txt').trim().split('\n').map(l => l.trim().split(' '))
  .filter(([, spelling, text]) => spelling && /^[\u4e00-\u9fff]{2,}$/.test(text))
for (let i = 0, n = 0; i < science.length && n < 60; i += 23) {
  const [, spelling, text] = science[i]
  if (seenTargets.has(text)) continue
  addTarget('science', spelling.replace(/'/g, ''), text, spelling.split("'"))
  n++
}

// ---------- seeded typo generators ----------
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) } return h >>> 0 }
function rng(seed) {
  let a = hash(seed)
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const keyRows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const coords = keyRows.flatMap((row, y) => [...row].map((letter, j) => ({ letter, y, x: j + [0, 0.5, 1.5][y] })))
const neighbors = {}
for (const { letter, x, y } of coords) neighbors[letter] = coords.filter(p => p.letter !== letter && Math.hypot(p.x - x, p.y - y) < 1.17).map(p => p.letter)
const pick = (r, list) => list[Math.floor(r() * list.length)]

const letterEdits = {
  substitute: (c, r) => { const i = Math.floor(r() * c.length); return c.slice(0, i) + pick(r, neighbors[c[i]]) + c.slice(i + 1) },
  omit: (c, r) => { const i = Math.floor(r() * c.length); return c.slice(0, i) + c.slice(i + 1) },
  insert: (c, r) => { const i = Math.floor(r() * c.length); const k = pick(r, neighbors[c[i]]); return r() < 0.5 ? c.slice(0, i) + k + c.slice(i) : c.slice(0, i + 1) + k + c.slice(i + 1) },
  transpose: (c, r) => { const i = Math.floor(r() * (c.length - 1)); return c.slice(0, i) + c[i + 1] + c[i] + c.slice(i + 2) },
  double: (c, r) => { const i = Math.floor(r() * c.length); return c.slice(0, i + 1) + c[i] + c.slice(i + 1) },
}
// Syllable-level rewrites: each returns the list of possible typo spellings.
const bpmf = /^[bpmf]/
const syllableRules = {
  'zh/ch/sh→z/c/s': s => /^[zcs]h/.test(s) ? [s[0] + s.slice(2)] : [],
  'ng↔n': s => {
    if (/(ing|eng|ang)$/.test(s)) return [s.slice(0, -1)]
    if (/(in|en|an)$/.test(s) && syllableSet.has(s + 'g')) return [s + 'g']
    return []
  },
  vowel: s => {
    const out = []
    if (/ui$/.test(s)) out.push(s.replace(/ui$/, 'uei'))
    if (/iu$/.test(s)) out.push(s.replace(/iu$/, 'iou'))
    if (/un$/.test(s)) out.push(s.replace(/un$/, 'uen'))
    if (/ian$/.test(s)) out.push(s.replace(/ian$/, 'ia'))
    if (/uo$/.test(s) && !bpmf.test(s)) out.push(s.replace(/uo$/, 'o'))
    return out
  },
}
const PER_CLASS = 2
function typosFor(item, cls) {
  const { code, syllables } = item
  const out = new Set()
  if (letterEdits[cls]) {
    if (code.length < 3) return []
    for (let n = 0; out.size < PER_CLASS && n < 12; n++) {
      const t = letterEdits[cls](code, rng(`${cls}:${code}:${n}`))
      if (t !== code && t.length) out.add(t)
    }
  } else if (syllableRules[cls]) {
    if (!syllables) return []
    const sites = []
    syllables.forEach((s, i) => syllableRules[cls](s).forEach(v => sites.push([i, v])))
    const r = rng(`${cls}:${code}`)
    while (sites.length && out.size < PER_CLASS) {
      const [i, v] = sites.splice(Math.floor(r() * sites.length), 1)[0]
      const t = [...syllables.slice(0, i), v, ...syllables.slice(i + 1)].join('')
      if (t !== code) out.add(t)
    }
  } else if (cls === 'two typos') {
    if (code.length < 12) return []
    const kinds = Object.keys(letterEdits)
    for (let n = 0; out.size < PER_CLASS && n < 12; n++) {
      const r = rng(`two:${code}:${n}`)
      // Apply one edit in each half so the two slips are well separated.
      const mid = Math.floor(code.length / 2)
      const a = letterEdits[pick(r, kinds)](code.slice(0, mid), r)
      const b = letterEdits[pick(r, kinds)](code.slice(mid), r)
      const t = a + b
      if (t !== code) out.add(t)
    }
  }
  return [...out]
}
const classes = ['substitute', 'omit', 'insert', 'transpose', 'double', 'zh/ch/sh→z/c/s', 'ng↔n', 'vowel', 'two typos']

// ---------- run ----------
const show = list => list.slice(0, 3).map(c => c.kind === 'correction' ? `${c.text}*` : c.kind ? `${c.text}(${c.kind[0]})` : c.text).join(' / ')
function run(mode, verbose) {
  const clean = []
  const skipped = []
  const harmful = []
  for (const item of corpus) {
    const list = candidates(item.code, '', [], true).filter(c => c.kind !== 'respell')
    if (list[0]?.text !== item.text) { skipped.push([item.code, item.text, show(list)]); continue }
    clean.push(item)
  }
  // Harmful corrections: clean inputs (full spelling and each typing prefix ≥4 letters) whose #1 is a correction.
  let prefixCalls = 0
  const harmfulPrefixes = []
  for (const item of corpus) {
    const list = candidates(item.code, '', [], true).filter(c => c.kind !== 'respell')
    if (list[0]?.kind === 'correction') harmful.push([item.code, item.text, show(list)])
    for (let n = 4; n < item.code.length; n++) {
      const p = item.code.slice(0, n)
      prefixCalls++
      const top = candidates(p, '', [], true)[0]
      if (top?.kind === 'correction') harmfulPrefixes.push([p, item.text, top.text])
    }
  }
  const table = []
  const failures = {}
  for (const cls of classes) {
    const stat = { class: cls, n: 0, top1: 0, top3: 0, miss10: 0, times: [] }
    const fails = []
    for (const item of clean) {
      for (const typo of typosFor(item, cls)) {
        const t0 = performance.now()
        const list = candidates(typo, '', [], true)
        stat.times.push(performance.now() - t0)
        const index = list.findIndex(c => c.text === item.text)
        stat.n++
        if (index === 0) stat.top1++
        if (index >= 0 && index < 3) stat.top3++
        if (index < 0 || index >= 10) stat.miss10++
        if (index !== 0) fails.push([typo, item.text, index < 0 ? '-' : index + 1, show(list)])
      }
    }
    stat.times.sort((a, b) => a - b)
    const pct = x => stat.n ? (100 * x / stat.n).toFixed(1) + '%' : '-'
    table.push({ class: cls, n: stat.n, top1: pct(stat.top1), top3: pct(stat.top3), 'miss@10': pct(stat.miss10),
      p95ms: stat.n ? +stat.times[Math.floor(stat.n * 0.95)].toFixed(2) : 0, maxms: stat.n ? +stat.times.at(-1).toFixed(1) : 0 })
    // Five representative failures, spread evenly over the failure list.
    const step = Math.max(1, Math.floor(fails.length / 5))
    failures[cls] = { total: fails.length, sample: fails.filter((_, i) => i % step === 0).slice(0, 5) }
  }
  console.log(`\n===== ${mode}: corpus ${corpus.length}, clean #1 ${clean.length}, skipped ${skipped.length} =====`)
  console.table(table)
  if (verbose) {
    console.log('skipped (clean spelling not #1):', skipped.slice(0, 8).map(s => s.join(' → ')).join(' | '))
    console.log('\nFailures (typo, target, rank of target, top3; * = correction, (p)=prediction, (l)=literal):')
    for (const [cls, { total, sample }] of Object.entries(failures)) {
      console.log(`  [${cls}] ${total} failures`)
      for (const f of sample) console.log(`    ${f[0]} → ${f[1]} (rank ${f[2]})  got: ${f[3]}`)
    }
  }
  console.log(`harmful corrections on clean full spellings: ${harmful.length}/${corpus.length}`)
  for (const h of harmful.slice(0, 10)) console.log(`    ${h[0]} → ${h[1]}  got: ${h[2]}`)
  console.log(`harmful corrections on clean typing prefixes (len≥4): ${harmfulPrefixes.length}/${prefixCalls}`)
  for (const h of harmfulPrefixes.slice(0, process.env.ALL ? 999 : verbose ? 10 : 5)) console.log(`    ${h[0]} (of ${h[1]}) → ${h[2]}*`)
}

const started = performance.now()
try {
  run('core', true)
  const pack = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionaries/extended.json.gz', import.meta.url))))
  installExtension(pack.dictionary, pack.hints)
  run('extended', true)
} finally {
  console.log(`\ntotal ${((performance.now() - started) / 1000).toFixed(1)}s`)
  await vite.close()
}
