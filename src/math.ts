import { getMathRows, type KeyDef } from './legacy/keyLayout'
import { LATEX_COMMANDS } from './legacy/pinyinDict'
import { isInsideDollarMath } from './legacy/mathEngine'
import { frame, splice, type Frame } from './text'
import type { Candidate } from './ime'

const keys = new Map<string, KeyDef>()
for (const tab of ['core', 'calc', 'greek', 'logic', 'sci'] as const) {
  for (const row of getMathRows(tab, false)) for (const key of row) if (!keys.has(key.label)) keys.set(key.label, key)
}
const aliases: Record<string, string> = { 'a⁄b': 'a/b', '√': '√x', 'xₙ': 'xᵢ', '矩阵': '[2×2]', '向量': 'a⃗' }

export function mathValue(key: string, latex: boolean): string | undefined {
  const item = keys.get(aliases[key] || key)
  if (latex) return item?.latex
  if (['a⁄b', '∫ₐᵇ', '∑', '∏', 'lim', '矩阵', '向量'].includes(key)) return item?.unicode
  return undefined
}

export function templateFrame(doc: Frame, value: string, latex = false): Frame {
  const selection = doc.text.slice(doc.start, doc.end)
  if (selection && value.includes('□')) value = value.replace('□', selection)
  if (latex && !isInsideDollarMath(doc.text, doc.start)) value = '$' + value + '$'
  const next = splice(doc, value)
  const slot = value.indexOf('□')
  return slot < 0 ? next : frame(next.text, doc.start + slot, doc.start + slot + 1)
}

export function commandChoices(raw: string): Candidate[] {
  const code = raw.slice(1)
  return LATEX_COMMANDS.filter(c => c.cmd.toLowerCase().startsWith(code.toLowerCase())).slice(0, 24).map(c => ({
    text: c.insert, label: c.preview + ' ' + c.desc, code: c.cmd, used: raw.length, kind: 'template',
  }))
}

export function nextSlot(doc: Frame, backwards = false) {
  const spots = [...doc.text.matchAll(/□/g)].map(m => m.index!)
  const next = backwards ? spots.filter(i => i < doc.start).pop() ?? spots.at(-1) : spots.find(i => i >= doc.end && i !== doc.start) ?? spots[0]
  return next === undefined ? doc : frame(doc.text, next, next + 1)
}
