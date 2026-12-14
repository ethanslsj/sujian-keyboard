import { candidates, isKnownEnglishInput, type Candidate } from './ime'
import type { PersonalWord } from './preferences'

export type TouchEvidence = { key: string; p: number }[]
export function touchEvidence(x: number, y: number, keys: { key: string; x: number; y: number; width: number; height: number }[]): TouchEvidence {
  const scores = keys.map(k => ({ key: k.key, p: Math.exp(-.5 * (((x-k.x)/(k.width*.62))**2 + ((y-k.y)/(k.height*.54))**2)) }))
  const total = scores.reduce((n,k) => n+k.p, 0)
  return scores.sort((a,b) => b.p-a.p).slice(0, 3).map(k => ({ key: k.key, p: k.p / (total || 1) }))
}

export function decodeTouch(raw: string, before: string, words: PersonalWord[], correct: boolean, touch?: TouchEvidence | null, fuzzy = false): Candidate[] {
  const base = candidates(raw, before, words, correct, fuzzy)
  if (!correct || !touch?.length || raw.length < 3 || !['literal', 'correction'].includes(base[0]?.kind || '')) return base
  if (raw.includes("'") || (base[0]?.kind === 'literal' && isKnownEnglishInput(raw))) return base
  const last = raw.at(-1)!
  const earlierCorrection = base[0]?.kind === 'correction' && base[0].code.endsWith(last)
  const pressed = touch.find(t => t.key === last)?.p || 1
  for (const point of touch) {
    if (point.key === last || point.p < pressed * .6) continue
    const replacement = raw.slice(0,-1) + point.key
    const match = candidates(replacement, before, words, false)[0]
    if (!match || match.kind || match.used !== replacement.length) continue
    const adjusted = { ...match, used: raw.length, kind: 'correction' as const }
    if (earlierCorrection) {
      return [base[0], adjusted, ...base.slice(1).filter(c => c.text !== adjusted.text && c.text !== base[0].text)]
    }
    return [adjusted, ...base.filter(c => c.text !== match.text)]
  }
  return base
}
