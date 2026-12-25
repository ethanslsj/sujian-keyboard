import { getMathRows, type KeyDef } from './legacy/keyLayout'
import { LATEX_COMMANDS, PINYIN_DICT } from './legacy/pinyinDict'
import { toLatex } from './assistant'
import { bases, frame, scriptOf, scripts, splice, typeSymbol, type Frame, type Script } from './text'
import type { Candidate } from './ime'

const keys = new Map<string, KeyDef>()
for (const tab of ['core', 'calc', 'greek', 'logic', 'sci'] as const) {
  for (const row of getMathRows(tab, false)) for (const key of row) if (!keys.has(key.label)) keys.set(key.label, key)
}
const aliases: Record<string, string> = { 'a⁄b': 'a/b', '√': '√x', 'xₙ': 'xᵢ', '矩阵': '[2×2]', '向量': 'a⃗' }
const additional: Record<string, string> = { 'x³': '^{3}', 'x⁻¹': '^{-1}', '∛': '\\sqrt[3]{□}', '∜': '\\sqrt[4]{□}', 'cot': '\\cot(□)', 'lg': '\\lg(□)', '℃': '^{\\circ}\\mathrm{C}', '%': '\\%', '&': '\\&', '#': '\\#' }

type Formula = { name: string; codes: string[]; unicode: string; latex: string }

function formula(name: string, aliases: string, unicode: string, latex?: string): Formula {
  const codes = aliases.split(' ')
  const classic = PINYIN_DICT.get(codes[0])?.find(item => item.tag === 'formula')
  return { name, codes, unicode, latex: latex ?? classic?.text.slice(1, -1) ?? toLatex(unicode) }
}

function template(name: string, aliases: string, label: string) {
  const key = keys.get(label)!
  return formula(name, aliases, key.unicode!, key.latex!)
}

export const formulas = [
  formula('欧拉公式', 'oulagongshi oula olgs', 'eⁱᶿ = cos θ + i sin θ', String.raw`e^{i\theta} = \cos\theta + i\sin\theta`),
  formula('勾股定理', 'gougudingli gougu ggdl', 'a² + b² = c²'),
  formula('圆的面积', 'yuanmianji yuandemianji ymj', 'S = πr²', String.raw`S = \pi r^2`),
  formula('圆的周长', 'yuanzhouchang yuandezhouchang yzc', 'C = 2πr', String.raw`C = 2\pi r`),
  formula('完全平方', 'wanquanpingfang wqpf', '(a + b)² = a² + 2ab + b²', '(a+b)^2 = a^2 + 2ab + b^2'),
  formula('求根公式', 'qiugen qiugengongshi qggs', 'x = (−b ± √(b² − 4ac))⁄(2a)'),
  formula('质能方程', 'zhineng zhinengfangcheng znfc emc', 'E = mc²'),
  formula('牛顿第二定律', 'niudundier niudundierdinglv nddedl', 'F = ma'),
  formula('动能定理', 'dongnengdingli dndl', 'W = ΔEₖ', String.raw`W = \Delta E_k`),
  formula('欧姆定律', 'oumudinglv omdl', 'U = IR', 'U = IR'),
  formula('三角恒等式', 'sanjiaohengdengshi sjhds', 'sin²θ + cos²θ = 1', String.raw`\sin^2\theta + \cos^2\theta = 1`),
  formula('对数换底', 'duishuhuandi dshd', 'logₐb = ln b ⁄ ln a', String.raw`\log_a b = \frac{\ln b}{\ln a}`),
  formula('高斯积分', 'gaosijifen gsjf', '∫[−∞→∞] e⁻ˣ² dx = √π'),
  formula('正态分布', 'zhengtaifenbu ztfb', 'f(x) = exp(−(x−μ)²/(2σ²))/(σ√(2π))'),
  formula('泰勒展开', 'taile tailezhankai tailegongshi tlzk tlgs', 'f(x) = ∑[n=0→∞] f⁽ⁿ⁾(a)(x−a)ⁿ/n!'),
  formula('薛定谔方程', 'xuedinge xuedingefangcheng xdefc', 'iℏ ∂Ψ/∂t = ĤΨ'),
  template('分式', 'fenshi fenshu frac', 'a/b'),
  template('根号', 'genhao pingfanggen sqrt', '√x'),
  template('定积分', 'dingjifen djf', '∫ₐᵇ'),
  template('积分', 'jifen budingjifen bdjf', '∫'),
  template('求和', 'qiuhe sum', '∑'),
  template('连乘', 'liancheng chengji prod', '∏'),
  template('极限', 'jixian lim', 'lim'),
  template('导数', 'daoshu qiudao', 'd/dx'),
  template('偏导数', 'piandaoshu piandao pds', '∂/∂x'),
  template('矩阵', 'juzhen matrix', '[2×2]'),
  template('向量', 'xiangliang vec', 'a⃗'),
  template('绝对值', 'jueduizhi jdz abs', '|x|'),
]

export const formulaByCode = new Map(formulas.flatMap(item => item.codes.map(code => [code, item] as const)))

export function searchFormulas(query: string) {
  const term = query.toLowerCase().trim()
  if (!term) return formulas
  const exact = formulaByCode.get(term)
  const matches = formulas.filter(item => item !== exact && (item.name.includes(term) || item.codes.some(code => code.includes(term))))
  return exact ? [exact, ...matches] : matches
}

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

export type ScriptRun = { mode: Script; start: number; grouped: boolean }

function scriptMarker(mode: Script) {
  return mode === 'sub' ? '_{' : '^{'
}

export function beginScript(doc: Frame, mode: Script, latex: boolean) {
  const selected = doc.text.slice(doc.start, doc.end)
  if (!latex && selected && selected !== '□') {
    const glyphs = [...selected].map(key => scriptOf(key, mode))
    const text = glyphs.every(Boolean) ? glyphs.join('') : scriptMarker(mode) + selected + '}'
    return { doc: splice(doc, text), run: null }
  }
  if (latex) doc = templateFrame(doc, scriptMarker(mode) + '□}', true)
  return { doc, run: { mode, start: doc.start, grouped: latex } }
}

export function writeScript(doc: Frame, run: ScriptRun, key: string, latex: boolean) {
  const { start, mode } = run
  if (run.grouped) {
    const value = latex ? toLatex(key) : key
    const separator = latex && /^[a-zA-Z]/.test(value) && /\\[a-zA-Z]+$/.test(doc.text.slice(start, doc.start))
    return { doc: splice(doc, separator ? ' ' + value : value), run }
  }
  const glyph = scriptOf(key, mode)
  if (glyph) return { doc: splice(doc, glyph), run }
  const prior = [...doc.text.slice(start, doc.start)].map(char => bases[mode][scripts[mode].indexOf(char)] ?? char).join('')
  const group = scriptMarker(mode) + prior + key + '}'
  const next = splice(doc, group, start)
  return { doc: frame(next.text, next.start - 1), run: { mode, start: start + 2, grouped: true } }
}

export function endScript(doc: Frame, run: ScriptRun | null) {
  if (!run?.grouped || doc.text[doc.end] !== '}') return doc
  if (doc.start === run.start) return splice(doc, '', run.start - 2, doc.end + 1)
  return frame(doc.text, doc.end + 1)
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
