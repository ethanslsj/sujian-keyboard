import syllableList from './data/syllables.txt?raw'

const prefixes = new Set<string>()
for (const sound of syllableList.trim().split(/\s+/)) {
  for (let n = 1; n <= sound.length; n++) prefixes.add(sound.slice(0, n))
}

// Enumerate possible initial keys, not words. Stop as soon as no indexed key
// can start with this sequence. In particular, a run of vowels must not turn
// into a combinatorial search on the keyboard's UI thread.
export function mixedKeys(code: string, cuts: number[], exists: (key: string) => boolean) {
  const keys = new Set<string>()
  if (code.length < 3 || code.length > 64 || !/[aeiouv]|[zcs]h/.test(code)) return keys
  const visited = new Set<string>()
  const walk = (pos: number, tag: string) => {
    if (pos === code.length) {
      if (tag.length > 1 && tag.length < code.length) keys.add(tag)
      return
    }
    if (tag.length >= 18 || visited.size >= 240) return
    const next = tag + code[pos]
    const id = pos + next
    if (visited.has(id)) return
    visited.add(id)
    if (next.length >= 2 && !exists(next)) return
    let end = pos
    while (end < code.length && (end === pos || !cuts.includes(end)) && prefixes.has(code.slice(pos, end + 1))) end++
    for (; end > pos; end--) walk(end, next)
  }
  walk(0, '')
  return keys
}

// Match each syllable against a non-empty prefix. At ambiguous boundaries
// (e.g. xi/an vs xian) keep both possible positions until the next syllable.
export function matchesSyllables(code: string, cuts: number[], full: string, lengths: string) {
  if (code.length > full.length || code.length <= lengths.length) return false
  let positions = [0], offset = 0
  for (let i = 0; i <= lengths.length; i++) {
    const size = i < lengths.length ? Number(lengths[i]) : full.length - offset
    const next: number[] = []
    const remaining = lengths.length - i
    for (const pos of positions) {
      const limit = Math.min(size, code.length - pos - remaining)
      for (let n = 0; n < limit; n++) {
        if ((n && cuts.includes(pos + n)) || code[pos + n] !== full[offset + n]) break
        const end = pos + n + 1
        if (!remaining && end === code.length) return true
        if (remaining && code[end] === full[offset + size] && !next.includes(end)) next.push(end)
      }
    }
    if (!next.length) return false
    positions = next
    offset += size
  }
  return false
}
