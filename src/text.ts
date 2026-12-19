/// <reference lib="es2022.intl" />

export interface Frame {
  text: string
  start: number
  end: number
  py: string
}

export const frame = (text: string, start = text.length, end = start, py = ''): Frame => ({ text, start, end, py })

export function splice(doc: Frame, insert: string, from = doc.start, to = doc.end) {
  return frame(doc.text.slice(0, from) + insert + doc.text.slice(to), from + insert.length)
}

const segments = typeof Intl.Segmenter !== 'undefined' ? {
  word: new Intl.Segmenter('zh', { granularity: 'word' }),
  letter: new Intl.Segmenter('zh', { granularity: 'grapheme' }),
} : null

export function offsetBy(text: string, at: number, delta: number, word = false) {
  const forward = delta > 0
  const fragment = forward ? text.slice(at, at + 256) : text.slice(Math.max(at - 256, 0), at)
  if (!fragment || !delta) return at
  const segmenter = word ? segments?.word : segments?.letter
  const parts = segmenter ? Array.from(segmenter.segment(fragment), (s) => s.segment) : Array.from(fragment)
  if (!forward) parts.reverse()
  let count = Math.abs(delta)
  if (word && !parts[0].trim()) count++
  const length = parts.slice(0, count).join('').length
  return at + (forward ? length : -length)
}

export const scripts = {
  sup: '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᵅᵝᵞᵟᶿᵠᵡ',
  sub: '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓᵦᵧᵨᵩᵪ',
}
export const bases = {
  sup: '0123456789+-=()abcdefghijklmnoprstuvwxyzαβγδθφχ',
  sub: '0123456789+-=()aehijklmnoprstuvxβγρφχ',
}
export type Script = keyof typeof scripts
export function scriptOf(key: string, mode: Script) {
  const i = bases[mode].indexOf(key.replace('−', '-').toLowerCase())
  return key.length === 1 ? scripts[mode][i] : undefined
}

const pairings: Record<string, string> = { '(': ')', '[': ']', '{': '}', '（': '）', '【': '】', '《': '》', '“': '”', '「': '」', '‘': '’', '⟨': '⟩' }
const closingPairs = new Set(Object.values(pairings))
const functions = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'ln', 'log', 'lg', 'exp', 'lim', '√', '∛', '∜', 'abs', 'max', 'min'])

export function typeSymbol(doc: Frame, key: string) {
  const { text, start, end } = doc
  const selection = text.slice(start, end)
  if (key === 'x²' || key === 'x³' || key === 'x⁻¹') {
    const base = selection || (/[A-Za-z0-9α-ωπ\)\]]$/.test(text.slice(0, start)) ? '' : 'x')
    return splice(doc, (base.length > 1 ? `(${base})` : base) + key.slice(1))
  }
  if (key === 'a⁄b') {
    const top = selection || text.slice(0, start)
    if (/[\wα-ω)²³]$/.test(top) && !/[+\-×÷−]/.test(selection)) return splice(doc, selection + '⁄')
    const result = splice(doc, `(${selection})⁄()`)
    return frame(result.text, selection ? result.start - 1 : start + 1)
  }
  const close = functions.has(key) ? ')' : typeof pairings[key] === 'string' ? pairings[key] : ''
  if (close) {
    const open = functions.has(key) ? key + '(' : key
    const result = splice(doc, open + selection + close)
    const slot = selection.indexOf('□')
    if (slot >= 0) return frame(result.text, start + open.length + slot, start + open.length + slot + 1)
    return frame(result.text, selection ? result.start : result.start - 1)
  }
  if (start === end && text[start] === key && closingPairs.has(key)) return frame(text, start + 1)
  return splice(doc, key)
}

export function deleteAt(doc: Frame, word = false, forward = false) {
  if (doc.start !== doc.end) return splice(doc, '')
  const { text, start } = doc
  if (!word && !forward && text[start] && pairings[text[start - 1]] === text[start]) return splice(doc, '', start - 1, start + 1)
  const offset = offsetBy(text, start, forward ? 1 : -1, word)
  return splice(doc, '', Math.min(start, offset), Math.max(start, offset))
}

export function mathLine(s: string) {
  if (/[\u3400-\u9fff]|https?:\/\/|[a-zA-Z]{7,}/.test(s)) return false
  return /[=+×÷−∑∫√π∞⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ₀₁₂₃₄₅₆₇₈₉α-ω≤≥≠∂≈⁄½⅓¼⅔¾]|\b(sin|cos|tan|log|ln|lim)\(/.test(s)
}

export async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const control = document.createElement('textarea')
    control.readOnly = true
    control.style.cssText = 'position:fixed;opacity:0;pointer-events:none;left:0;top:0'
    control.value = value
    const active = document.activeElement as HTMLElement | null
    const selection = window.getSelection()
    const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null
    const parent = active?.closest('dialog') || document.querySelector('dialog[open]') || document.body
    parent.appendChild(control)
    try {
      control.focus({ preventScroll: true })
      control.select()
      control.setSelectionRange(0, value.length)
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      control.remove()
      active?.focus({ preventScroll: true })
      if (range && selection) {
        selection.removeAllRanges()
        selection.addRange(range)
      }
    }
  }
}
