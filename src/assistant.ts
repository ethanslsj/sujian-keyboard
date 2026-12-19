import { bases, mathLine, scriptOf, scripts } from './text'

const fractions: Record<string, string> = { '½': '1⁄2', '⅓': '1⁄3', '¼': '1⁄4', '⅔': '2⁄3', '¾': '3⁄4' }

const latex: Record<string, string> = {
  'π': '\\pi', 'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma', 'δ': '\\delta', 'ε': '\\epsilon',
  'θ': '\\theta', 'λ': '\\lambda', 'μ': '\\mu', 'σ': '\\sigma', 'φ': '\\varphi', 'ω': '\\omega',
  'Δ': '\\Delta', 'Ω': '\\Omega', 'Σ': '\\Sigma', 'ρ': '\\rho', 'ψ': '\\psi', 'ξ': '\\xi', 'η': '\\eta',
  'ζ': '\\zeta', 'ι': '\\iota', 'κ': '\\kappa', 'τ': '\\tau', 'χ': '\\chi', 'ν': '\\nu', 'υ': '\\upsilon',
  'Γ': '\\Gamma', 'Θ': '\\Theta', 'Λ': '\\Lambda', 'Ξ': '\\Xi', 'Π': '\\Pi', 'Υ': '\\Upsilon',
  'Φ': '\\Phi', 'Ψ': '\\Psi', '∭': '\\iiint', '⊆': '\\subseteq', '≅': '\\cong', '∓': '\\mp', '⊕': '\\oplus', '⊗': '\\otimes',
  '∞': '\\infty', '×': '\\times', '÷': '\\div', '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∬': '\\iint',
  '∮': '\\oint', '∂': '\\partial', '∇': '\\nabla', '±': '\\pm', '≈': '\\approx', '≠': '\\ne', '≡': '\\equiv',
  '≤': '\\leq', '≥': '\\geq', '∈': '\\in', '∉': '\\notin', '∩': '\\cap', '∪': '\\cup', '⊂': '\\subset',
  '∅': '\\emptyset', '∠': '\\angle', '⊥': '\\perp', '∥': '\\parallel', '△': '\\triangle', '∴': '\\therefore',
  '⇒': '\\Rightarrow', '⇔': '\\Leftrightarrow', '∀': '\\forall', '∃': '\\exists', '°': '^{\\circ}', '·': '\\cdot',
  '−': '-', '⁄': '/', '′': "'", '∝': '\\propto', '∵': '\\because', '√': '\\sqrt', '∛': '\\sqrt[3]', '∜': '\\sqrt[4]',
}

function expandScripts(s: string, convert: (op: string, value: string) => string) {
  for (const kind of ['sup', 'sub'] as const) {
    const group = new RegExp(`[${scripts[kind]}]+`, 'g')
    s = s.replace(group, (run) => convert(kind === 'sup' ? '^' : '_', [...run].map((c) => bases[kind][scripts[kind].indexOf(c)]).join('')))
  }
  return s
}

export function toLatex(text: string) {
  return text.split('\n').map((line) => {
    if (!mathLine(line) && /[\u3400-\u9fff]/.test(line) && !/[=²√πθ∫]/.test(line)) return line
    const converted = expandScripts(line, (op, value) => `${op}{${value}}`)
      .replace(/[½⅓¼⅔¾]/g, (c) => fractions[c])
      .replace(/(√|∛|∜)\(([^()]*)\)/g, '$1{$2}')
      .replace(/\(([^()]+)\)⁄\(([^()]+)\)/g, '\\frac{$1}{$2}')
      .replace(/([\w.]+)⁄([\w.]+)/g, '\\frac{$1}{$2}')
      .replace(/(?<!\\)\b(sin|cos|tan|log|ln|lim|exp|cot|sec|arcsin|arccos|arctan)\b/g, '\\$1')
    return Array.from(converted, (c, index) => {
      const replacement = latex[c] || c
      return replacement.length > 1 && replacement.startsWith('\\') && /[a-z]/i.test(converted[index + 1] || '') ? replacement + ' ' : replacement
    }).join('')
  }).join('\n')
}

export function typeset(text: string) {
  return text.split('\n').map((line) => {
    let s = line.trim().replace(/[ \t]+/g, ' ')
      .replace(/sqrt\(/gi, '√(').replace(/\bpi\b/gi, 'π')
      .replace(/(?:>=|=>|<=|!=|\+\/\-)/g, (token) => ({ '>=': '≥', '=>': '⇒', '<=': '≤', '!=': '≠', '+/-': '±' })[token] || token)
      .replace(/([a-zA-Z0-9)])([\^_])(?:\{([a-zA-Z0-9+-]+)\}|(-?\d+|[a-z]))/g,
        (all, base, marker, group, next) => {
          const part = [...(group || next)].map((c) => scriptOf(c, marker === '^' ? 'sup' : 'sub'))
          return part.every(Boolean) ? base + part.join('') : all
        })
    if (/[\u3400-\u9fff]/.test(s)) {
      s = s.replace(/([\u3400-\u9fff])[,]/g, '$1，').replace(/([\u3400-\u9fff])!/g, '$1！')
        .replace(/([\u3400-\u9fff])\?/g, '$1？').replace(/([\u3400-\u9fff])\.(?!\d)/g, '$1。')
        .replace(/([\u3400-\u9fff])([a-zA-Z0-9])/g, '$1 $2').replace(/([a-zA-Z0-9])([\u3400-\u9fff])/g, '$1 $2')
        .replace(/([，。！？、；：]) +/g, '$1').replace(/ +([，。！？、；：])/g, '$1')
    }
    if (mathLine(s) || /\d[*\/]\d/.test(s)) {
      s = s.replace(/\*/g, '×').replace(/(\d)\/(\d)/g, '$1÷$2')
        .replace(/\s*([=+×÷±≈≠≤≥])\s*/g, ' $1 ').replace(/([\d\w)])\s*[-−]\s*/g, '$1 − ').trim()
    }
    return s
  }).join('\n')
}

export function simplify(s: string) {
  const phrases = [
    ['在我个人看来', '我认为'], ['我个人认为', '我认为'], ['个人觉得', '觉得'], ['我想说的是', ''], ['众所周知，', ''],
    ['基本上来说', '基本上'], ['在这个时候', '此时'], ['在目前这个阶段', '目前'], ['目前为止', '目前'], ['非常非常', '非常'],
    ['比较而言', '相比之下'], ['总的来说', '总之'], ['如果可以的话，', ''], ['能不能麻烦你', '请你'], ['有关于', '关于'],
    ['在不久的将来', '不久后'], ['有必要去', '需要'], ['对于这个问题', '对此'], ['完全没有任何', '没有'],
    ['进行学习', '学习'], ['进行研究', '研究'], ['进行讨论', '讨论'], ['进行分析', '分析'], ['进行计算', '计算'],
    ['进行测试', '测试'], ['进行输入', '输入'], ['进行复习', '复习'], ['重新再', '重新'], ['因为由于', '由于'],
  ]
  return phrases.reduce((text, [long, short]) => text.split(long).join(short), s).replace(/([，。！？])\1+/g, '$1').trim()
}

const functions: Record<string, (a: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, lg: Math.log10,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, exp: Math.exp, abs: Math.abs,
  '√': Math.sqrt, '∛': Math.cbrt, '∜': (x) => x ** .25, sqrt: Math.sqrt,
}

// A small expression grammar avoids evaluating arbitrary clipboard text as JavaScript.
export function calculate(value: string) {
  const raw = value.trim().replace(/=$/, '').trim()
  if (!raw || raw.length > 500) return ''
  const text = expandScripts(raw, (op, s) => `${op}(${s})`).replace(/[½⅓¼⅔¾]/g, (c) => `(${fractions[c]})`)
    .replace(/[×·]/g, '*').replace(/[÷⁄]/g, '/').replace(/−/g, '-')
    .replace(/（/g, '(').replace(/）/g, ')').replace(/\s/g, '').replace(/(?<![a-z])pi(?![a-z])/gi, 'π')
  const tokens = text.match(/\d*\.\d+|\d+\.?\d*|[a-z]+|./gi) || []
  let i = 0
  const peek = () => tokens[i] || ''
  const take = () => tokens[i++]
  function primary(): number {
    const token = take()
    if (!token) throw new Error()
    const fn = token.toLowerCase()
    let n: number
    if (token === '(') {
      n = add()
      if (take() !== ')') throw new Error()
    } else if (token === 'π' || token === 'e') n = token === 'π' ? Math.PI : Math.E
    else if (Object.prototype.hasOwnProperty.call(functions, fn)) n = functions[fn](primary())
    else if (/^[.\d]/.test(token)) n = Number(token)
    else throw new Error()
    if (peek() === '°') { take(); n = n * Math.PI / 180 }
    if (peek() === '%') { take(); n /= 100 }
    if (peek() === '!') {
      take()
      if (n < 0 || n > 170 || !Number.isInteger(n)) throw new Error()
      for (let k = n - 1; k > 1; k--) n *= k
      if (!n) n = 1
    }
    return n
  }
  function power(): number {
    if (peek() === '-' || peek() === '+') return (take() === '-' ? -1 : 1) * power()
    const n = primary()
    if (peek() !== '^') return n
    take()
    return n ** power()
  }
  function multiply(): number {
    let n = power()
    while (true) {
      if (peek() === '*') { take(); n *= power() }
      else if (peek() === '/') { take(); n /= power() }
      else if (/^[a-zπ(√∛∜]/i.test(peek())) n *= power()
      else return n
    }
  }
  function add(): number {
    let n = multiply()
    while (peek() === '+' || peek() === '-') n += (take() === '+' ? 1 : -1) * multiply()
    return n
  }
  try {
    const result = add()
    return i === tokens.length && Number.isFinite(result) ? String(Number(result.toPrecision(12))) : ''
  } catch { return '' }
}