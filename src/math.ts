import { getMathRows, type KeyDef } from './legacy/keyLayout'
import { LATEX_COMMANDS } from './legacy/pinyinDict'
import { toLatex } from './assistant'
import { frame, splice, typeSymbol, type Frame } from './text'
import type { Candidate } from './ime'

const keys = new Map<string, KeyDef>()
for (const tab of ['core', 'calc', 'greek', 'logic', 'sci'] as const) {
  for (const row of getMathRows(tab, false)) for (const key of row) if (!keys.has(key.label)) keys.set(key.label, key)
}
const aliases: Record<string, string> = { 'a⁄b': 'a/b', '√': '√x', 'xₙ': 'xᵢ', '矩阵': '[2×2]', '向量': 'a⃗' }
const additional: Record<string, string> = { 'x³': '^{3}', 'x⁻¹': '^{-1}', '∛': '\\sqrt[3]{□}', '∜': '\\sqrt[4]{□}', 'cot': '\\cot(□)', 'lg': '\\lg(□)', '℃': '^{\\circ}\\mathrm{C}', '%': '\\%', '&': '\\&', '#': '\\#' }

export function mathValue(key: string, latex: boolean): string | undefined {
  const item = keys.get(aliases[key] || key)
  if (latex) return additional[key] ?? item?.latex ?? toLatex(key)
  if (['a⁄b', '∫ₐᵇ', '∑', '∏', 'lim', '矩阵', '向量'].includes(key)) return item?.unicode
  return undefined
}

// Consume escaped characters in pairs so that \\$ opens math but \$ stays literal.
// Inside an inline formula the first dollar closes it, even next to another opener.
function mathRange({ text, start, end }: Frame) {
  const tokens = /\\[\s\S]|\$/g
  let opening = -1, width = 0
  for (let token; (token = tokens.exec(text));) {
    if (token[0] !== '$') continue
    const i = token.index
    if (opening < 0) {
      if (i >= start) return
      opening = i
      width = text[i + 1] === '$' ? 2 : 1
    } else {
      if (width === 2 && text[i + 1] !== '$') continue
      if (start >= opening + width && end <= i) return { opening, close: i, width, adjacent: false }
      if (start === end && start === i + width) return { opening, close: i, width, adjacent: true }
      opening = -1
    }
    if (width === 2) tokens.lastIndex++
  }
}

export function exitFormula(doc: Frame) {
  const range = mathRange(doc)
  return !range || range.adjacent ? doc : frame(doc.text, range.close + range.width)
}

export function trimEmptyFormula(doc: Frame) {
  const { start, end, text } = doc
  if (start !== end || text[start] !== '$' || text[start - 1] !== '$') return doc
  const range = mathRange(doc)
  if (range && range.close === range.opening + range.width) return splice(doc, '', range.opening, range.close + range.width)
  // The just-emptied inline pair looks like a display math opener.
  return !range && text[start - 2] !== '\\' && text[start - 2] !== '$' && text[start + 1] !== '$' ? splice(doc, '', start - 1, start + 1) : doc
}

export function templateFrame(doc: Frame, value: string, latex = false): Frame {
  const range = latex ? mathRange(doc) : undefined
  if (range?.adjacent) doc = frame(doc.text, range.close)
  let selection = doc.text.slice(doc.start, doc.end)
  if (latex && !range && /^\$([^$]+)\$$/.test(selection)) selection = selection.slice(1, -1)

  if (latex && /^[\^_]\{/.test(value)) {
    const base = selection && selection !== '□' ? (selection.length > 1 ? `{${selection}}` : selection)
      : range && /[\w)}\]]$/.test(doc.text.slice(0, doc.start)) ? '' : 'x'
    value = base + value
  } else if (selection && value.includes('□')) value = value.replace('□', () => selection)

  if (range) {
    if (/^[a-zA-Z]/.test(value) && /\\[a-zA-Z]+$/.test(doc.text.slice(0, doc.start))) value = ' ' + value
    if (/\\[a-zA-Z]+$/.test(value) && /[a-zA-Z]/.test(doc.text[doc.end] || '')) value += ' '
  } else if (latex) {
    const wrapped = splice(doc, '$' + selection + '$')
    doc = frame(wrapped.text, doc.start + 1, doc.start + 1 + selection.length)
  }
  if (latex && /^[()[\]{}⟨⟩（）]$/.test(value)) return typeSymbol(doc, value)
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
