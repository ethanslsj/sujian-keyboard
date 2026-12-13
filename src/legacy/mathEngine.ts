// ---------------------------------------------------------------------------
// Unicode Superscript & Subscript Maps
// ---------------------------------------------------------------------------
const SUP_MAP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  'a': 'ᵃ', 'b': 'ᵇ', 'c': 'ᶜ', 'd': 'ᵈ', 'e': 'ᵉ', 'f': 'ᶠ', 'g': 'ᵍ', 'h': 'ʰ', 'i': 'ⁱ', 'j': 'ʲ',
  'k': 'ᵏ', 'l': 'ˡ', 'm': 'ᵐ', 'n': 'ⁿ', 'o': 'ᵒ', 'p': 'ᵖ', 'r': 'ʳ', 's': 'ˢ', 't': 'ᵗ', 'u': 'ᵘ',
  'v': 'ᵛ', 'w': 'ʷ', 'x': 'ˣ', 'y': 'ʸ', 'z': 'ᶻ', 'T': 'ᵀ',
};

const SUB_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
  'a': 'ₐ', 'e': 'ₑ', 'h': 'ₕ', 'i': 'ᵢ', 'j': 'ⱼ', 'k': 'ₖ', 'l': 'ₗ', 'm': 'ₘ', 'n': 'ₙ', 'o': 'ₒ',
  'p': 'ₚ', 'r': 'ᵣ', 's': 'ₛ', 't': 'ₜ', 'u': 'ᵤ', 'v': 'ᵥ', 'x': 'ₓ',
};

export function toSuperscript(str: string): string {
  return Array.from(str)
    .map((ch) => SUP_MAP[ch] ?? ch)
    .join('');
}

export function toSubscript(str: string): string {
  return Array.from(str)
    .map((ch) => SUB_MAP[ch] ?? ch)
    .join('');
}

// ---------------------------------------------------------------------------
// Math Slot (□) & Dollar-Delimiter Helpers
// ---------------------------------------------------------------------------
export const SLOT_CHAR = '□';

export function isInsideDollarMath(text: string, cursor: number): boolean {
  let count = 0;
  for (let i = 0; i < cursor && i < text.length; i++) {
    if (text[i] === '$' && (i === 0 || text[i - 1] !== '\\')) {
      count++;
    }
  }
  return count % 2 === 1;
}

export function findNextSlot(text: string, from: number): number {
  const idx = text.indexOf(SLOT_CHAR, from);
  if (idx !== -1) return idx;
  return text.indexOf(SLOT_CHAR, 0);
}

export function findPrevSlot(text: string, from: number): number {
  const idx = text.lastIndexOf(SLOT_CHAR, Math.max(0, from - 1));
  if (idx !== -1) return idx;
  return text.lastIndexOf(SLOT_CHAR);
}

export function countSlots(text: string): number {
  let c = 0;
  for (let i = 0; i < text.length; i++) if (text[i] === SLOT_CHAR) c++;
  return c;
}

/**
 * Extract the active LaTeX/math formula around the cursor for live preview.
 */
export function extractActiveFormula(
  text: string,
  cursor: number
): { expr: string; start: number; end: number; wrapped: boolean } | null {
  // 1. Check if cursor is inside $...$
  const dollarPositions: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '$' && (i === 0 || text[i - 1] !== '\\')) {
      dollarPositions.push(i);
    }
  }
  for (let i = 0; i + 1 < dollarPositions.length; i += 2) {
    const s = dollarPositions[i];
    const e = dollarPositions[i + 1];
    if (cursor >= s && cursor <= e + 1) {
      const inner = text.slice(s + 1, e).trim();
      if (inner) return { expr: inner, start: s, end: e + 1, wrapped: true };
    }
  }

  // 2. Otherwise check current line for bare LaTeX commands
  const lineStart = text.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
  const lineEndIdx = text.indexOf('\n', cursor);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  const line = text.slice(lineStart, lineEnd);

  if (/\\(frac|sqrt|int|sum|prod|lim|alpha|beta|gamma|delta|theta|lambda|pi|sigma|omega|infty|partial|nabla|vec|hat|bar|begin|mathbb|leq|geq|neq|approx|pm|times|cdot|in|forall|exists|Rightarrow|Leftrightarrow|hbar)/.test(line)) {
    // Strip leading Chinese prose if separated by ：or :
    const colonIdx = Math.max(line.lastIndexOf('：'), line.lastIndexOf(': '));
    const candidate = (colonIdx >= 0 ? line.slice(colonIdx + 1) : line).trim();
    if (candidate) {
      return { expr: candidate, start: lineStart, end: lineEnd, wrapped: false };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Safe Recursive-Descent Math Evaluator (zero eval)
// ---------------------------------------------------------------------------
function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n) || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

class ExprParser {
  private s: string;
  private i = 0;

  constructor(input: string) {
    this.s = input
      .replace(/\s+/g, '')
      .replace(/×/g, '*')
      .replace(/·/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/²/g, '^2')
      .replace(/³/g, '^3')
      .replace(/√\(/g, 'sqrt(')
      .replace(/√(\d+(\.\d+)?)/g, 'sqrt($1)')
      .replace(/π/g, 'pi')
      .replace(/（/g, '(')
      .replace(/）/g, ')');
  }

  parse(): number {
    const v = this.parseAdd();
    if (this.i !== this.s.length) throw new Error('unexpected token');
    return v;
  }

  private peek(): string {
    return this.s[this.i] ?? '';
  }

  private parseAdd(): number {
    let v = this.parseMul();
    while (this.peek() === '+' || this.peek() === '-') {
      const op = this.s[this.i++];
      const r = this.parseMul();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }

  private parseMul(): number {
    let v = this.parsePow();
    while (true) {
      const ch = this.peek();
      if (ch === '*' || ch === '/') {
        this.i++;
        const r = this.parsePow();
        v = ch === '*' ? v * r : v / r;
      } else if (ch === '(' || (/[a-zA-Z]/.test(ch) && this.i > 0 && /[\d)]/.test(this.s[this.i - 1]))) {
        // Implicit multiplication: 2(3), 2pi, (2)(3)
        const r = this.parsePow();
        v = v * r;
      } else {
        break;
      }
    }
    return v;
  }

  private parsePow(): number {
    let v = this.parseUnary();
    if (this.peek() === '^') {
      this.i++;
      const r = this.parsePow(); // right-associative
      v = Math.pow(v, r);
    }
    return v;
  }

  private parseUnary(): number {
    if (this.peek() === '+') {
      this.i++;
      return this.parseUnary();
    }
    if (this.peek() === '-') {
      this.i++;
      return -this.parseUnary();
    }
    return this.parsePostfix();
  }

  private parsePostfix(): number {
    let v = this.parsePrimary();
    while (this.peek() === '!' || this.peek() === '%') {
      const op = this.s[this.i++];
      if (op === '!') v = factorial(v);
      else v = v / 100;
    }
    return v;
  }

  private parsePrimary(): number {
    const ch = this.peek();
    if (ch === '(') {
      this.i++;
      const v = this.parseAdd();
      if (this.peek() !== ')') throw new Error('missing )');
      this.i++;
      return v;
    }
    if (/[\d.]/.test(ch)) {
      const start = this.i;
      while (/[\d.]/.test(this.peek())) this.i++;
      const num = Number(this.s.slice(start, this.i));
      if (Number.isNaN(num)) throw new Error('bad number');
      return num;
    }
    if (/[a-zA-Z]/.test(ch)) {
      const start = this.i;
      while (/[a-zA-Z]/.test(this.peek())) this.i++;
      const id = this.s.slice(start, this.i).toLowerCase();
      if (id === 'pi') return Math.PI;
      if (id === 'e') return Math.E;
      if (this.peek() !== '(') throw new Error('expected (');
      this.i++;
      const arg = this.parseAdd();
      if (this.peek() !== ')') throw new Error('missing )');
      this.i++;
      switch (id) {
        case 'sin': return Math.sin(arg);
        case 'cos': return Math.cos(arg);
        case 'tan': return Math.tan(arg);
        case 'asin': case 'arcsin': return Math.asin(arg);
        case 'acos': case 'arccos': return Math.acos(arg);
        case 'atan': case 'arctan': return Math.atan(arg);
        case 'ln': return Math.log(arg);
        case 'log': return Math.log10(arg);
        case 'sqrt': return Math.sqrt(arg);
        case 'abs': return Math.abs(arg);
        case 'exp': return Math.exp(arg);
        default: throw new Error('unknown fn');
      }
    }
    throw new Error('unexpected');
  }
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n) < 1e-12) return '0';
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  const rounded = Number(n.toPrecision(8));
  return String(rounded);
}

export function evaluateExpression(expr: string): string | null {
  try {
    const cleaned = expr.trim().replace(/^=|=$/g, '').trim();
    if (!cleaned || cleaned.length > 80) return null;
    // Must contain an operator or function (don't evaluate bare "42" or "2026")
    if (!/[+\-*/^×÷−!%²³√]|(sin|cos|tan|ln|log|sqrt|abs|exp)\s*\(/i.test(cleaned)) {
      return null;
    }
    const val = new ExprParser(cleaned).parse();
    if (!Number.isFinite(val)) return null;
    return formatNumber(val);
  } catch {
    return null;
  }
}

export function tryEvaluateTrailingExpr(textBefore: string): { expr: string; result: string } | null {
  const line = textBefore.slice(textBefore.lastIndexOf('\n') + 1);
  // Don't suggest if already ends with "= number"
  if (/=\s*[-−]?\d/.test(line.slice(-12))) return null;
  const m = line.match(/([0-9a-zA-Zπ.()（）+\-−*×·/÷^!%²³√\s]{3,})$/);
  if (!m) return null;
  const expr = m[1].trim();
  if (!expr) return null;
  const res = evaluateExpression(expr);
  if (res === null) return null;
  return { expr, result: res };
}

// ---------------------------------------------------------------------------
// Bidirectional Unicode <-> LaTeX Converter (local, deterministic)
// ---------------------------------------------------------------------------
const UNI_TO_TEX: [RegExp, string][] = [
  [/α/g, '\\alpha'], [/β/g, '\\beta'], [/γ/g, '\\gamma'], [/δ/g, '\\delta'],
  [/ε/g, '\\varepsilon'], [/ϵ/g, '\\epsilon'], [/ζ/g, '\\zeta'], [/η/g, '\\eta'],
  [/θ/g, '\\theta'], [/ι/g, '\\iota'], [/κ/g, '\\kappa'], [/λ/g, '\\lambda'],
  [/μ/g, '\\mu'], [/ν/g, '\\nu'], [/ξ/g, '\\xi'], [/π/g, '\\pi'],
  [/ρ/g, '\\rho'], [/σ/g, '\\sigma'], [/τ/g, '\\tau'], [/υ/g, '\\upsilon'],
  [/φ/g, '\\varphi'], [/ϕ/g, '\\phi'], [/χ/g, '\\chi'], [/ψ/g, '\\psi'], [/ω/g, '\\omega'],
  [/Γ/g, '\\Gamma'], [/Δ/g, '\\Delta'], [/Θ/g, '\\Theta'], [/Λ/g, '\\Lambda'],
  [/Ξ/g, '\\Xi'], [/Π/g, '\\Pi'], [/Σ/g, '\\Sigma'], [/Φ/g, '\\Phi'], [/Ψ/g, '\\Psi'], [/Ω/g, '\\Omega'],
  [/∞/g, '\\infty'], [/∂/g, '\\partial'], [/∇/g, '\\nabla'], [/ℏ/g, '\\hbar'],
  [/∫/g, '\\int'], [/∬/g, '\\iint'], [/∮/g, '\\oint'], [/∑/g, '\\sum'], [/∏/g, '\\prod'],
  [/≠/g, '\\neq'], [/≈/g, '\\approx'], [/≡/g, '\\equiv'], [/≤/g, '\\leq'], [/≥/g, '\\geq'],
  [/±/g, '\\pm'], [/∓/g, '\\mp'], [/×/g, '\\times'], [/÷/g, '\\div'], [/·/g, '\\cdot'],
  [/−/g, '-'], [/∈/g, '\\in'], [/∉/g, '\\notin'], [/⊂/g, '\\subset'], [/⊆/g, '\\subseteq'],
  [/⊃/g, '\\supset'], [/⊇/g, '\\supseteq'], [/∪/g, '\\cup'], [/∩/g, '\\cap'], [/∅/g, '\\emptyset'],
  [/∀/g, '\\forall'], [/∃/g, '\\exists'], [/¬/g, '\\neg'], [/∧/g, '\\land'], [/∨/g, '\\lor'],
  [/⇒/g, '\\Rightarrow'], [/⇔/g, '\\Leftrightarrow'], [/→/g, '\\to'], [/↦/g, '\\mapsto'],
  [/⇌/g, '\\rightleftharpoons'], [/⟶/g, '\\longrightarrow'],
  [/ℕ/g, '\\mathbb{N}'], [/ℤ/g, '\\mathbb{Z}'], [/ℚ/g, '\\mathbb{Q}'],
  [/ℝ/g, '\\mathbb{R}'], [/ℂ/g, '\\mathbb{C}'], [/ℙ/g, '\\mathbb{P}'],
  [/⊥/g, '\\perp'], [/∥/g, '\\parallel'], [/∠/g, '\\angle'], [/∝/g, '\\propto'],
  [/∴/g, '\\therefore'], [/∵/g, '\\because'], [/∘/g, '\\circ'], [/⊗/g, '\\otimes'], [/⊕/g, '\\oplus'],
  [/√\(([^)]+)\)/g, '\\sqrt{$1}'],
  [/√([0-9a-zA-Zπ]+)/g, '\\sqrt{$1}'],
  [/⁰/g, '^0'], [/¹/g, '^1'], [/²/g, '^2'], [/³/g, '^3'], [/⁴/g, '^4'],
  [/⁵/g, '^5'], [/⁶/g, '^6'], [/⁷/g, '^7'], [/⁸/g, '^8'], [/⁹/g, '^9'], [/ⁿ/g, '^n'],
  [/₀/g, '_0'], [/₁/g, '_1'], [/₂/g, '_2'], [/₃/g, '_3'], [/₄/g, '_4'],
  [/₅/g, '_5'], [/₆/g, '_6'], [/₇/g, '_7'], [/₈/g, '_8'], [/₉/g, '_9'], [/ᵢ/g, '_i'], [/ₙ/g, '_n'],
];

const TEX_TO_UNI: [RegExp, string][] = [
  [/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)'],
  [/\\sqrt\{([^{}]+)\}/g, '√($1)'],
  [/\\mathbb\{N\}/g, 'ℕ'], [/\\mathbb\{Z\}/g, 'ℤ'], [/\\mathbb\{Q\}/g, 'ℚ'],
  [/\\mathbb\{R\}/g, 'ℝ'], [/\\mathbb\{C\}/g, 'ℂ'], [/\\mathbb\{P\}/g, 'ℙ'],
  [/\\alpha\b/g, 'α'], [/\\beta\b/g, 'β'], [/\\gamma\b/g, 'γ'], [/\\delta\b/g, 'δ'],
  [/\\varepsilon\b/g, 'ε'], [/\\epsilon\b/g, 'ϵ'], [/\\zeta\b/g, 'ζ'], [/\\eta\b/g, 'η'],
  [/\\theta\b/g, 'θ'], [/\\lambda\b/g, 'λ'], [/\\mu\b/g, 'μ'], [/\\nu\b/g, 'ν'],
  [/\\xi\b/g, 'ξ'], [/\\pi\b/g, 'π'], [/\\rho\b/g, 'ρ'], [/\\sigma\b/g, 'σ'],
  [/\\tau\b/g, 'τ'], [/\\varphi\b/g, 'φ'], [/\\phi\b/g, 'ϕ'], [/\\chi\b/g, 'χ'],
  [/\\psi\b/g, 'ψ'], [/\\omega\b/g, 'ω'],
  [/\\Gamma\b/g, 'Γ'], [/\\Delta\b/g, 'Δ'], [/\\Theta\b/g, 'Θ'], [/\\Lambda\b/g, 'Λ'],
  [/\\Pi\b/g, 'Π'], [/\\Sigma\b/g, 'Σ'], [/\\Phi\b/g, 'Φ'], [/\\Psi\b/g, 'Ψ'], [/\\Omega\b/g, 'Ω'],
  [/\\infty\b/g, '∞'], [/\\partial\b/g, '∂'], [/\\nabla\b/g, '∇'], [/\\hbar\b/g, 'ℏ'],
  [/\\iint\b/g, '∬'], [/\\oint\b/g, '∮'], [/\\int\b/g, '∫'], [/\\sum\b/g, '∑'], [/\\prod\b/g, '∏'],
  [/\\neq\b/g, '≠'], [/\\approx\b/g, '≈'], [/\\equiv\b/g, '≡'], [/\\leq\b/g, '≤'], [/\\geq\b/g, '≥'],
  [/\\pm\b/g, '±'], [/\\mp\b/g, '∓'], [/\\times\b/g, '×'], [/\\div\b/g, '÷'], [/\\cdot\b/g, '·'],
  [/\\notin\b/g, '∉'], [/\\in\b/g, '∈'], [/\\subseteq\b/g, '⊆'], [/\\subset\b/g, '⊂'],
  [/\\supseteq\b/g, '⊇'], [/\\supset\b/g, '⊃'], [/\\cup\b/g, '∪'], [/\\cap\b/g, '∩'], [/\\emptyset\b/g, '∅'],
  [/\\forall\b/g, '∀'], [/\\exists\b/g, '∃'], [/\\neg\b/g, '¬'], [/\\land\b/g, '∧'], [/\\lor\b/g, '∨'],
  [/\\Leftrightarrow\b/g, '⇔'], [/\\Rightarrow\b/g, '⇒'], [/\\longrightarrow\b/g, '⟶'],
  [/\\rightleftharpoons\b/g, '⇌'], [/\\mapsto\b/g, '↦'], [/\\to\b/g, '→'],
  [/\\perp\b/g, '⊥'], [/\\parallel\b/g, '∥'], [/\\angle\b/g, '∠'], [/\\propto\b/g, '∝'],
  [/\\therefore\b/g, '∴'], [/\\because\b/g, '∵'], [/\\circ\b/g, '∘'], [/\\otimes\b/g, '⊗'], [/\\oplus\b/g, '⊕'],
  [/\\,/g, ' '], [/\\;/g, ' '], [/\\!/g, ''],
  [/\^\{?2\}?/g, '²'], [/\^\{?3\}?/g, '³'], [/\^\{?0\}?/g, '⁰'], [/\^\{?1\}?/g, '¹'],
  [/_\{?0\}?/g, '₀'], [/_\{?1\}?/g, '₁'], [/_\{?2\}?/g, '₂'], [/_\{?3\}?/g, '₃'],
  [/\\(sin|cos|tan|ln|log|exp|lim|det|arcsin|arccos|arctan)\b/g, '$1'],
  [/\\text\{([^{}]+)\}/g, '$1'],
  [/\\operatorname\{([^{}]+)\}/g, '$1'],
  [/\$/g, ''],
];

export function unicodeToLatex(input: string): string {
  let out = input;
  for (const [re, rep] of UNI_TO_TEX) {
    if (/^\\[a-zA-Z]+$/.test(rep)) {
      out = out.replace(re, (_m, offset, full) => {
        const nextCh = full[offset + _m.length];
        return nextCh && /[a-zA-Z]/.test(nextCh) ? `${rep} ` : rep;
      });
    } else {
      out = out.replace(re, rep);
    }
  }
  return out;
}

export function latexToUnicode(input: string): string {
  let out = input;
  for (const [re, rep] of TEX_TO_UNI) out = out.replace(re, rep);
  return out.replace(/\s{2,}/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Local Standby Assistant Helpers (100% offline, deterministic, transparent)
// ---------------------------------------------------------------------------
export function normalizeTypography(text: string): string {
  // Preserve $...$ math segments untouched
  const parts = text.split(/(\$[^$]+\$)/g);
  return parts
    .map((part) => {
      if (part.startsWith('$') && part.endsWith('$')) return part;
      let s = part;
      // Pangu spacing: add subtle space between CJK and ASCII letters/numbers
      s = s.replace(/([\u4e00-\u9fa5])([A-Za-z0-9])/g, '$1 $2');
      s = s.replace(/([A-Za-z0-9])([\u4e00-\u9fa5])/g, '$1 $2');
      // Convert half-width punctuation adjacent to CJK to full-width
      s = s.replace(/([\u4e00-\u9fa5]),/g, '$1，');
      s = s.replace(/,([\u4e00-\u9fa5])/g, '，$1');
      s = s.replace(/([\u4e00-\u9fa5])\.(?!\d)/g, '$1。');
      s = s.replace(/([\u4e00-\u9fa5])\?/g, '$1？');
      s = s.replace(/\?([\u4e00-\u9fa5])/g, '？$1');
      s = s.replace(/([\u4e00-\u9fa5])!/g, '$1！');
      s = s.replace(/!([\u4e00-\u9fa5])/g, '！$1');
      s = s.replace(/([\u4e00-\u9fa5]):/g, '$1：');
      s = s.replace(/:([\u4e00-\u9fa5])/g, '：$1');
      // Collapse repeated spaces
      s = s.replace(/ {2,}/g, ' ');
      return s;
    })
    .join('');
}

export function polishText(text: string): string {
  let s = normalizeTypography(text.trim());
  // Gentle removal of redundant Chinese/English filler words
  const fillers: [RegExp, string][] = [
    [/其实说实话/g, ''],
    [/然后的话/g, '然后'],
    [/的话，/g, '，'],
    [/就是说/g, ''],
    [/非常的/g, '非常'],
    [/有点儿/g, '略微'],
    [/，，+/g, '，'],
    [/。。+/g, '。'],
    [/\bvery very\b/gi, 'very'],
    [/\bin order to\b/gi, 'to'],
    [/\bdue to the fact that\b/gi, 'because'],
    [/\b(basically|actually),?\s+/gi, ''],
  ];
  for (const [re, rep] of fillers) s = s.replace(re, rep);
  return s.trim();
}

const LOCAL_GLOSSARY: [RegExp, string][] = [
  [/高斯积分/g, 'Gaussian integral'],
  [/欧拉公式/g, "Euler's formula"],
  [/泰勒展开/g, 'Taylor expansion'],
  [/傅里叶变换/g, 'Fourier transform'],
  [/高等数学/g, 'calculus'],
  [/微积分/g, 'calculus'],
  [/线性代数/g, 'linear algebra'],
  [/概率论/g, 'probability theory'],
  [/微分方程/g, 'differential equation'],
  [/偏导数/g, 'partial derivative'],
  [/导数/g, 'derivative'],
  [/积分/g, 'integral'],
  [/梯度下降/g, 'gradient descent'],
  [/正态分布/g, 'normal distribution'],
  [/特征值/g, 'eigenvalue'],
  [/矩阵/g, 'matrix'],
  [/向量/g, 'vector'],
  [/函数/g, 'function'],
  [/方程/g, 'equation'],
  [/公式/g, 'formula'],
  [/定理/g, 'theorem'],
  [/证明/g, 'proof'],
  [/假设/g, 'assume'],
  [/因此/g, 'therefore'],
  [/今天天气真好/g, 'The weather is really nice today'],
  [/下午三点开会/g, 'meeting at 3 PM'],
  [/好的没问题/g, 'Sure, no problem'],
  [/没问题/g, 'no problem'],
  [/谢谢你/g, 'thank you'],
  [/谢谢/g, 'thanks'],
  [/你好/g, 'hello'],
  [/本地处理/g, 'on-device processing'],
  [/隐私是底线/g, 'privacy is the bottom line'],
  [/手机键盘/g, 'mobile keyboard'],
  [/Gaussian integral/gi, '高斯积分'],
  [/linear algebra/gi, '线性代数'],
  [/gradient descent/gi, '梯度下降'],
  [/differential equation/gi, '微分方程'],
  [/normal distribution/gi, '正态分布'],
  [/machine learning/gi, '机器学习'],
  [/deep learning/gi, '深度学习'],
  [/neural network/gi, '神经网络'],
  [/hello world/gi, '你好，世界'],
  [/thank you/gi, '谢谢你'],
  [/no problem/gi, '没问题'],
];

export function localTranslate(text: string): { result: string; partial: boolean } {
  let out = text;
  let hits = 0;
  for (const [re, rep] of LOCAL_GLOSSARY) {
    const next = out.replace(re, rep);
    if (next !== out) {
      out = next;
      hits++;
    }
  }
  return { result: out, partial: hits === 0 || out === text };
}
