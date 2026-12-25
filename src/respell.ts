import syllableList from './data/syllables.txt?raw'
import { neighbors, horizontal } from './spelling'

export const syllables = new Set(syllableList.trim().split(/\s+/))
const prefixes = new Set<string>()
const omissions = new Map<string, Set<string>>()
for (const sound of syllables) {
  for (let i = 0; i < sound.length; i++) {
    if (i) prefixes.add(sound.slice(0, i))
    if (sound.length < 2) continue
    const fragment = sound.slice(0, i) + sound.slice(i + 1)
    if (!omissions.has(fragment)) omissions.set(fragment, new Set())
    omissions.get(fragment)!.add(sound)
  }
}

/** Do not offer speculative edits for complete pinyin or an unfinished final syllable. */
function stillTyping(code: string) {
  const valid = new Uint8Array(code.length + 1)
  valid[0] = 1
  for (let i = 0; i < code.length; i++) {
    if (!valid[i]) continue
    if (prefixes.has(code.slice(i))) return true
    for (let j = i + 1; j <= Math.min(i + 6, code.length); j++) {
      if (syllables.has(code.slice(i, j))) valid[j] = 1
    }
  }
  return !!valid[code.length]
}

// Only edit one syllable at a time. A horizontal slip is slightly likelier
// than one across rows; repeated taps and swaps have stronger evidence.
function edits(raw: string, add: (sound: string, cost: number) => void) {
  for (const sound of omissions.get(raw) ?? []) add(sound, 1.32)
  for (let i = 0; i < raw.length; i++) {
    const left = raw.slice(0, i), right = raw.slice(i + 1)
    if (i && raw[i - 1] === raw[i] && syllables.has(left + right)) add(left + right, .55)
    if (right && right[0] !== raw[i]) {
      const swapped = left + right[0] + raw[i] + right.slice(1)
      if (syllables.has(swapped)) add(swapped, .82)
    }
    for (const key of neighbors[raw[i]]) {
      const sound = left + key + right
      if (syllables.has(sound)) add(sound, horizontal(raw[i], key) ? 1 : 1.13)
    }
  }
}

interface Reading { code: string; label: string; cost: number }

/** Search the syllable inventory, not Han words. At each offset retain at most
 * three distinct readings per edit count. Never enumerate pairs of whole-string edits. */
export function respellings(code: string): Reading[] {
  if (code.length < 4 || code.length > 48 || !/^[a-z]+$/.test(code) || stillTyping(code)) return []
  const limit = code.length >= 8 ? 2 : 1
  const paths: Reading[][][] = [[[{ code: '', label: '', cost: 0 }]]]
  for (let i = 0; i < code.length; i++) {
    const source = paths[i]
    if (!source) continue
    for (let j = i + 1; j <= Math.min(code.length, i + 7); j++) {
      const raw = code.slice(i, j)
      const extend = (sound: string, edit: number, end = j) => {
        // Avoid splitting a familiar syllable into several isolated vowels.
        const penalty = sound.length === 1 ? .9 : /^[aeo]/.test(sound) ? .38 : .12
        for (let n = 0; n <= limit - Number(!!edit); n++) {
          if (!source[n]) continue
          const target = (paths[end] ??= [])[n + Number(!!edit)] ??= []
          for (const prior of source[n]) {
            const cost = prior.cost + edit + penalty
            if (target.length === 3 && target[2].cost <= cost) break
            const key = prior.code + sound.replace("'", '')
            const same = target.findIndex(item => item.code === key)
            if (same >= 0 && target[same].cost <= cost) continue
            if (same >= 0) target.splice(same, 1)
            target.push({ code: key, label: prior.label ? prior.label + "'" + sound : sound, cost })
            target.sort((a, b) => a.cost - b.cost)
            if (target.length > 3) target.pop()
          }
        }
      }
      if (syllables.has(raw)) extend(raw, 0)
      if (!source[0] && (limit === 1 || !source[1])) continue
      edits(raw, extend)
      // A swap can straddle a boundary, e.g. ni|hao typed as nh|iao.
      if (j === code.length || code[j - 1] === code[j]) continue
      const first = raw.slice(0, -1) + code[j]
      if (!syllables.has(first)) continue
      for (let end = j + 1; end <= Math.min(code.length, j + 6); end++) {
        const second = code[j - 1] + code.slice(j + 1, end)
        if (syllables.has(second)) extend(first + "'" + second, .94, end)
      }
    }
  }
  const end = paths[code.length]
  return end?.[1] ?? end?.[2] ?? []
}
