export type KeyboardMode = 'zh' | 'en' | 'num' | 'sym' | 'math';
export type MathTab = 'core' | 'calc' | 'greek' | 'logic' | 'sci';
export type MathFormat = 'latex' | 'unicode';
export type ScriptMode = 'normal' | 'sup' | 'sub';

export interface KeyDef {
  id: string;
  label: string;
  /** Value inserted in normal mode (defaults to label) */
  value?: string;
  /** Subtle top-right hint for swipe-down input */
  hint?: string;
  /** Value emitted when swiping down */
  swipeDown?: string;
  /** Long-press popup options */
  alts?: string[];
  /** Relative flex weight (default 1) */
  weight?: number;
  /** Visual role */
  kind?: 'char' | 'fn' | 'math-var' | 'math-tpl' | 'math-op' | 'accent';
  /** Special action identifier */
  action?:
    | 'shift'
    | 'backspace'
    | 'space'
    | 'enter'
    | 'to-num'
    | 'to-sym'
    | 'to-alpha'
    | 'toggle-lang'
    | 'toggle-math'
    | 'toggle-greek-case'
    | 'toggle-sup'
    | 'toggle-sub'
    | 'next-slot'
    | 'pair';
  /** Math-specific LaTeX output (with optional □ slot placeholders) */
  latex?: string;
  /** Math-specific Unicode output (with optional □ slot placeholders) */
  unicode?: string;
  /** For paired brackets, closing char */
  pairClose?: string;
  /** Optional display glyph rendered with math italic font */
  mathItalic?: boolean;
  /** Optional tiny subtitle below/corner */
  subLabel?: string;
}

// ---------------------------------------------------------------------------
// QWERTY rows (used for both zh & en — pixel-identical for muscle memory)
// ---------------------------------------------------------------------------
export const QWERTY_ROWS: KeyDef[][] = [
  [
    { id: 'q', label: 'q', hint: '1', swipeDown: '1', alts: ['1', 'θ', '¹'] },
    { id: 'w', label: 'w', hint: '2', swipeDown: '2', alts: ['2', 'ω', 'Ω', '²'] },
    { id: 'e', label: 'e', hint: '3', swipeDown: '3', alts: ['3', 'ε', '∈', '∃', '€', '³'] },
    { id: 'r', label: 'r', hint: '4', swipeDown: '4', alts: ['4', 'ρ', 'ℝ', '√'] },
    { id: 't', label: 't', hint: '5', swipeDown: '5', alts: ['5', 'τ', 'θ', '⊤'] },
    { id: 'y', label: 'y', hint: '6', swipeDown: '6', alts: ['6', 'ψ', '¥'] },
    { id: 'u', label: 'u', hint: '7', swipeDown: '7', alts: ['7', 'μ', '∪', 'υ'] },
    { id: 'i', label: 'i', hint: '8', swipeDown: '8', alts: ['8', '∞', '∫', '∈'] },
    { id: 'o', label: 'o', hint: '9', swipeDown: '9', alts: ['9', '°', 'Ω', '∅', '∘'] },
    { id: 'p', label: 'p', hint: '0', swipeDown: '0', alts: ['0', 'π', '∏', '∂', '%'] },
  ],
  [
    { id: 'a', label: 'a', hint: '@', swipeDown: '@', alts: ['α', '∀', '≈', '@', 'Å'] },
    { id: 's', label: 's', hint: '#', swipeDown: '#', alts: ['σ', '∑', '⊂', '§', '$'] },
    { id: 'd', label: 'd', hint: '°', swipeDown: '°', alts: ['δ', 'Δ', '∂', '°', '÷'] },
    { id: 'f', label: 'f', hint: '/', swipeDown: '/', alts: ['φ', 'Φ', 'ƒ', '/'] },
    { id: 'g', label: 'g', hint: '(', swipeDown: '(', alts: ['γ', 'Γ', '≥'] },
    { id: 'h', label: 'h', hint: ')', swipeDown: ')', alts: ['η', 'ℏ', '↔'] },
    { id: 'j', label: 'j', hint: '-', swipeDown: '-', alts: ['−', '–', '—'] },
    { id: 'k', label: 'k', hint: '+', swipeDown: '+', alts: ['κ', '±', '+'] },
    { id: 'l', label: 'l', hint: '=', swipeDown: '=', alts: ['λ', 'Λ', '≤', '≠', '≈'] },
  ],
  [
    { id: 'shift', label: '⇧', action: 'shift', kind: 'fn', weight: 1.45 },
    { id: 'z', label: 'z', hint: '、', swipeDown: '、', alts: ['ζ', 'ℤ'] },
    { id: 'x', label: 'x', hint: '×', swipeDown: '×', alts: ['×', 'ξ', 'χ', '²', '³'] },
    { id: 'c', label: 'c', hint: '：', swipeDown: '：', alts: ['ℂ', 'χ', '⊂', '℃'] },
    { id: 'v', label: 'v', hint: '；', swipeDown: '；', alts: ['∨', '∇', '√'] },
    { id: 'b', label: 'b', hint: '！', swipeDown: '！', alts: ['β', '∵', '⊥'] },
    { id: 'n', label: 'n', hint: '？', swipeDown: '？', alts: ['ν', 'ℕ', '∇', '¬', '≠'] },
    { id: 'm', label: 'm', hint: '，', swipeDown: '，', alts: ['μ', '∓', '↦'] },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn', weight: 1.45 },
  ],
];

// Normalized 2D coordinates (x in [0, 10], y in [0, 3]) of QWERTY letters
export interface KeyCoord {
  key: string;
  x: number;
  y: number;
}

export const QWERTY_COORDS: Record<string, KeyCoord> = (() => {
  const map: Record<string, KeyCoord> = {};
  const r0 = 'qwertyuiop';
  for (let i = 0; i < r0.length; i++) map[r0[i]] = { key: r0[i], x: i + 0.5, y: 0.5 };
  const r1 = 'asdfghjkl';
  for (let i = 0; i < r1.length; i++) map[r1[i]] = { key: r1[i], x: i + 1.0, y: 1.5 };
  const r2 = 'zxcvbnm';
  for (let i = 0; i < r2.length; i++) map[r2[i]] = { key: r2[i], x: i + 2.0, y: 2.5 };
  return map;
})();

export const QWERTY_LETTERS = Object.keys(QWERTY_COORDS);

export function keyDistance(a: string, b: string): number {
  const ca = QWERTY_COORDS[a.toLowerCase()];
  const cb = QWERTY_COORDS[b.toLowerCase()];
  if (!ca || !cb) return a === b ? 0 : 99;
  const dx = ca.x - cb.x;
  const dy = (ca.y - cb.y) * 1.15; // vertical slips slightly less common than horizontal
  return Math.hypot(dx, dy);
}

// Precomputed close neighbors (distance <= 1.35)
export const KEY_NEIGHBORS: Record<string, string[]> = (() => {
  const out: Record<string, string[]> = {};
  for (const k of QWERTY_LETTERS) {
    out[k] = QWERTY_LETTERS.filter((o) => o !== k && keyDistance(k, o) <= 1.35);
  }
  return out;
})();

// ---------------------------------------------------------------------------
// 123 & #+ symbol layouts
// ---------------------------------------------------------------------------
export const NUM_ROWS_ZH: KeyDef[][] = [
  [
    { id: 'n1', label: '1', alts: ['¹', '₁', '½', '⅓', '¼'] },
    { id: 'n2', label: '2', alts: ['²', '₂', '⅔'] },
    { id: 'n3', label: '3', alts: ['³', '₃', '¾'] },
    { id: 'n4', label: '4', alts: ['⁴', '₄'] },
    { id: 'n5', label: '5', alts: ['⁵', '₅'] },
    { id: 'n6', label: '6', alts: ['⁶', '₆'] },
    { id: 'n7', label: '7', alts: ['⁷', '₇'] },
    { id: 'n8', label: '8', alts: ['⁸', '₈'] },
    { id: 'n9', label: '9', alts: ['⁹', '₉'] },
    { id: 'n0', label: '0', alts: ['⁰', '₀', '°', '∅'] },
  ],
  [
    { id: 's-dash', label: '-', alts: ['−', '–', '—', '_'] },
    { id: 's-slash', label: '/', alts: ['÷', '\\', '⁄'] },
    { id: 's-colon', label: '：', alts: [':'] },
    { id: 's-semi', label: '；', alts: [';'] },
    { id: 's-lp', label: '（', alts: ['(', '[', '{'] },
    { id: 's-rp', label: '）', alts: [')', ']', '}'] },
    { id: 's-yen', label: '¥', alts: ['$', '€', '£'] },
    { id: 's-at', label: '@' },
    { id: 's-lq', label: '“', alts: ['"', '「', '『'] },
    { id: 's-rq', label: '”', alts: ['"', '」', '』'] },
  ],
  [
    { id: 'to-sym', label: '#+=', action: 'to-sym', kind: 'fn', weight: 1.45 },
    { id: 's-dot', label: '。', alts: ['.', '…', '·'] },
    { id: 's-comma', label: '，', alts: [','] },
    { id: 's-dun', label: '、', alts: ['\\'] },
    { id: 's-q', label: '？', alts: ['?'] },
    { id: 's-e', label: '！', alts: ['!'] },
    { id: 's-plus', label: '+', alts: ['±'] },
    { id: 's-eq', label: '=', alts: ['≠', '≈', '≡', '≤', '≥'] },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn', weight: 1.45 },
  ],
];

export const NUM_ROWS_EN: KeyDef[][] = [
  NUM_ROWS_ZH[0],
  [
    { id: 'e-dash', label: '-', alts: ['−', '–', '—', '_'] },
    { id: 'e-slash', label: '/', alts: ['÷', '\\'] },
    { id: 'e-colon', label: ':' },
    { id: 'e-semi', label: ';' },
    { id: 'e-lp', label: '(', alts: ['[', '{', '<'] },
    { id: 'e-rp', label: ')', alts: [']', '}', '>'] },
    { id: 'e-usd', label: '$', alts: ['¥', '€', '£'] },
    { id: 'e-amp', label: '&', alts: ['§'] },
    { id: 'e-at', label: '@' },
    { id: 'e-qt', label: '"', alts: ["'", '`'] },
  ],
  [
    { id: 'to-sym', label: '#+=', action: 'to-sym', kind: 'fn', weight: 1.45 },
    { id: 'e-dot', label: '.', alts: ['…'] },
    { id: 'e-comma', label: ',' },
    { id: 'e-q', label: '?' },
    { id: 'e-e', label: '!' },
    { id: 'e-ap', label: "'" },
    { id: 'e-plus', label: '+', alts: ['±'] },
    { id: 'e-eq', label: '=', alts: ['≠', '≈', '≡', '≤', '≥'] },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn', weight: 1.45 },
  ],
];

export const SYM_ROWS: KeyDef[][] = [
  [
    { id: 'y1', label: '[' },
    { id: 'y2', label: ']' },
    { id: 'y3', label: '{' },
    { id: 'y4', label: '}' },
    { id: 'y5', label: '#' },
    { id: 'y6', label: '%', alts: ['‰'] },
    { id: 'y7', label: '^' },
    { id: 'y8', label: '*', alts: ['×', '·'] },
    { id: 'y9', label: '+', alts: ['±'] },
    { id: 'y0', label: '=', alts: ['≠', '≈', '≡'] },
  ],
  [
    { id: 'y11', label: '_' },
    { id: 'y12', label: '\\' },
    { id: 'y13', label: '|' },
    { id: 'y14', label: '~', alts: ['≈', '∼'] },
    { id: 'y15', label: '<', alts: ['≤', '⟨'] },
    { id: 'y16', label: '>', alts: ['≥', '⟩'] },
    { id: 'y17', label: '$' },
    { id: 'y18', label: '`' },
    { id: 'y19', label: '·' },
    { id: 'y20', label: '…' },
  ],
  [
    { id: 'to-num', label: '123', action: 'to-num', kind: 'fn', weight: 1.45 },
    { id: 'y21', label: '《' },
    { id: 'y22', label: '》' },
    { id: 'y23', label: '「' },
    { id: 'y24', label: '」' },
    { id: 'y25', label: '—' },
    { id: 'y26', label: '°' },
    { id: 'y27', label: '§' },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn', weight: 1.45 },
  ],
];

// ---------------------------------------------------------------------------
// ∑ STEM / Math Keyboard (5 focused tabs, always 4 compact rows inside same
// fixed-height key area as QWERTY's 3 taller rows!)
// ---------------------------------------------------------------------------
export const MATH_TABS: { id: MathTab; label: string }[] = [
  { id: 'core', label: '常用' },
  { id: 'calc', label: '微积分' },
  { id: 'greek', label: '希腊' },
  { id: 'logic', label: '逻辑' },
  { id: 'sci', label: '理化' },
];

export const MATH_CORE_ROWS: KeyDef[][] = [
  [
    { id: 'm-sq', label: 'x²', latex: '^{2}', unicode: '²', kind: 'math-tpl' },
    { id: 'm-sup', label: 'xⁿ', latex: '^{□}', unicode: 'ⁿ', action: 'toggle-sup', kind: 'math-tpl' },
    { id: 'm-sub', label: 'xᵢ', latex: '_{□}', unicode: 'ᵢ', action: 'toggle-sub', kind: 'math-tpl' },
    { id: 'm-frac', label: 'a/b', latex: '\\frac{□}{□}', unicode: '(□)/(□)', kind: 'math-tpl' },
    { id: 'm-sqrt', label: '√x', latex: '\\sqrt{□}', unicode: '√(□)', kind: 'math-tpl' },
    { id: 'm-nrt', label: 'ⁿ√', latex: '\\sqrt[□]{□}', unicode: 'ⁿ√(□)', kind: 'math-tpl' },
    { id: 'm-abs', label: '|x|', latex: '|□|', unicode: '|□|', kind: 'math-tpl' },
    { id: 'm-par', label: '( )', value: '(', pairClose: ')', action: 'pair', kind: 'math-tpl' },
    { id: 'm-brk', label: '[ ]', value: '[', pairClose: ']', action: 'pair', kind: 'math-tpl' },
    { id: 'm-pi', label: 'π', latex: '\\pi', unicode: 'π', kind: 'math-var' },
  ],
  [
    { id: 'mv-x', label: 'x', value: 'x', kind: 'math-var', mathItalic: true },
    { id: 'mv-y', label: 'y', value: 'y', kind: 'math-var', mathItalic: true },
    { id: 'mv-z', label: 'z', value: 'z', kind: 'math-var', mathItalic: true },
    { id: 'md-7', label: '7', value: '7' },
    { id: 'md-8', label: '8', value: '8' },
    { id: 'md-9', label: '9', value: '9' },
    { id: 'mo-div', label: '÷', latex: ' \\div ', unicode: ' ÷ ', kind: 'math-op' },
    { id: 'mo-mul', label: '×', latex: ' \\times ', unicode: ' × ', kind: 'math-op' },
    { id: 'mo-eq', label: '=', latex: ' = ', unicode: ' = ', kind: 'math-op', alts: ['≠', '≈', '≡', '≔'] },
    { id: 'mo-neq', label: '≠', latex: ' \\neq ', unicode: ' ≠ ', kind: 'math-op' },
  ],
  [
    { id: 'mv-a', label: 'a', value: 'a', kind: 'math-var', mathItalic: true },
    { id: 'mv-b', label: 'b', value: 'b', kind: 'math-var', mathItalic: true },
    { id: 'mv-n', label: 'n', value: 'n', kind: 'math-var', mathItalic: true },
    { id: 'md-4', label: '4', value: '4' },
    { id: 'md-5', label: '5', value: '5' },
    { id: 'md-6', label: '6', value: '6' },
    { id: 'mo-sub', label: '−', latex: ' - ', unicode: ' − ', kind: 'math-op' },
    { id: 'mo-add', label: '+', latex: ' + ', unicode: ' + ', kind: 'math-op' },
    { id: 'mo-apx', label: '≈', latex: ' \\approx ', unicode: ' ≈ ', kind: 'math-op' },
    { id: 'mo-le', label: '≤', latex: ' \\leq ', unicode: ' ≤ ', kind: 'math-op', alts: ['<', '≪'] },
  ],
  [
    { id: 'mv-e', label: 'e', value: 'e', kind: 'math-var', mathItalic: true },
    { id: 'mv-i', label: 'i', value: 'i', kind: 'math-var', mathItalic: true },
    { id: 'md-0', label: '0', value: '0' },
    { id: 'md-1', label: '1', value: '1' },
    { id: 'md-2', label: '2', value: '2' },
    { id: 'md-3', label: '3', value: '3' },
    { id: 'md-dot', label: '.', value: '.' },
    { id: 'mo-pm', label: '±', latex: ' \\pm ', unicode: ' ± ', kind: 'math-op', alts: ['∓'] },
    { id: 'mo-ge', label: '≥', latex: ' \\geq ', unicode: ' ≥ ', kind: 'math-op', alts: ['>', '≫'] },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn' },
  ],
];

export const MATH_CALC_ROWS: KeyDef[][] = [
  [
    { id: 'mc-int', label: '∫', latex: '\\int □\\,dx', unicode: '∫ □ dx', kind: 'math-tpl' },
    { id: 'mc-dint', label: '∫ₐᵇ', latex: '\\int_{□}^{□} □\\,dx', unicode: '∫[□→□] □ dx', kind: 'math-tpl' },
    { id: 'mc-iint', label: '∬', latex: '\\iint ', unicode: '∬', kind: 'math-op' },
    { id: 'mc-oint', label: '∮', latex: '\\oint ', unicode: '∮', kind: 'math-op' },
    { id: 'mc-sum', label: '∑', latex: '\\sum_{□}^{□} □', unicode: '∑[□→□] □', kind: 'math-tpl' },
    { id: 'mc-prod', label: '∏', latex: '\\prod_{□}^{□} □', unicode: '∏[□→□] □', kind: 'math-tpl' },
    { id: 'mc-lim', label: 'lim', latex: '\\lim_{□ \\to □} □', unicode: 'lim(□→□) □', kind: 'math-tpl' },
    { id: 'mc-part', label: '∂', latex: '\\partial ', unicode: '∂', kind: 'math-op' },
    { id: 'mc-nab', label: '∇', latex: '\\nabla ', unicode: '∇', kind: 'math-op' },
    { id: 'mc-inf', label: '∞', latex: '\\infty', unicode: '∞', kind: 'math-var' },
  ],
  [
    { id: 'mc-ddx', label: 'd/dx', latex: '\\frac{d}{dx}□', unicode: 'd/dx(□)', kind: 'math-tpl' },
    { id: 'mc-pdx', label: '∂/∂x', latex: '\\frac{\\partial}{\\partial x}□', unicode: '∂/∂x(□)', kind: 'math-tpl' },
    { id: 'mc-dx', label: 'dx', latex: '\\,dx', unicode: 'dx', kind: 'math-var' },
    { id: 'mc-dy', label: 'dy', latex: '\\,dy', unicode: 'dy', kind: 'math-var' },
    { id: 'mc-dt', label: 'dt', latex: '\\,dt', unicode: 'dt', kind: 'math-var' },
    { id: 'mc-to', label: '→', latex: ' \\to ', unicode: ' → ', kind: 'math-op' },
    { id: 'mc-mto', label: '↦', latex: ' \\mapsto ', unicode: ' ↦ ', kind: 'math-op' },
    { id: 'mc-p1', label: '′', latex: "'", unicode: '′', kind: 'math-op' },
    { id: 'mc-p2', label: '″', latex: "''", unicode: '″', kind: 'math-op' },
    { id: 'mc-fac', label: '!', value: '!', kind: 'math-op' },
  ],
  [
    { id: 'mf-sin', label: 'sin', latex: '\\sin(□)', unicode: 'sin(□)' },
    { id: 'mf-cos', label: 'cos', latex: '\\cos(□)', unicode: 'cos(□)' },
    { id: 'mf-tan', label: 'tan', latex: '\\tan(□)', unicode: 'tan(□)' },
    { id: 'mf-ln', label: 'ln', latex: '\\ln(□)', unicode: 'ln(□)' },
    { id: 'mf-log', label: 'log', latex: '\\log_{□}(□)', unicode: 'log(□)' },
    { id: 'mf-exp', label: 'eˣ', latex: 'e^{□}', unicode: 'e^(□)' },
    { id: 'mf-asin', label: 'sin⁻¹', latex: '\\arcsin(□)', unicode: 'arcsin(□)' },
    { id: 'mf-acos', label: 'cos⁻¹', latex: '\\arccos(□)', unicode: 'arccos(□)' },
    { id: 'mf-atan', label: 'tan⁻¹', latex: '\\arctan(□)', unicode: 'arctan(□)' },
    { id: 'mf-fx', label: 'f(x)', latex: 'f(x)', unicode: 'f(x)', mathItalic: true },
  ],
  [
    { id: 'ml-vec', label: 'a⃗', latex: '\\vec{□}', unicode: '□⃗', kind: 'math-tpl' },
    { id: 'ml-hat', label: 'â', latex: '\\hat{□}', unicode: '□̂', kind: 'math-tpl' },
    { id: 'ml-bar', label: 'x̄', latex: '\\bar{□}', unicode: '□̄', kind: 'math-tpl' },
    { id: 'ml-norm', label: '‖x‖', latex: '\\|□\\|', unicode: '‖□‖', kind: 'math-tpl' },
    { id: 'ml-ip', label: '⟨·,·⟩', latex: '\\langle □, □ \\rangle', unicode: '⟨□, □⟩', kind: 'math-tpl' },
    { id: 'ml-det', label: 'det', latex: '\\det(□)', unicode: 'det(□)' },
    { id: 'ml-tr', label: 'tr', latex: '\\operatorname{tr}(□)', unicode: 'tr(□)' },
    { id: 'ml-T', label: 'Aᵀ', latex: '^{T}', unicode: 'ᵀ' },
    { id: 'ml-mat', label: '[2×2]', latex: '\\begin{pmatrix} □ & □ \\\\ □ & □ \\end{pmatrix}', unicode: '[□, □; □, □]', kind: 'math-tpl' },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn' },
  ],
];

export const GREEK_LOWER_ROWS: KeyDef[][] = [
  [
    { id: 'g-a', label: 'α', latex: '\\alpha', unicode: 'α' },
    { id: 'g-b', label: 'β', latex: '\\beta', unicode: 'β' },
    { id: 'g-g', label: 'γ', latex: '\\gamma', unicode: 'γ' },
    { id: 'g-d', label: 'δ', latex: '\\delta', unicode: 'δ' },
    { id: 'g-e', label: 'ε', latex: '\\varepsilon', unicode: 'ε' },
    { id: 'g-z', label: 'ζ', latex: '\\zeta', unicode: 'ζ' },
    { id: 'g-h', label: 'η', latex: '\\eta', unicode: 'η' },
    { id: 'g-th', label: 'θ', latex: '\\theta', unicode: 'θ' },
  ],
  [
    { id: 'g-i', label: 'ι', latex: '\\iota', unicode: 'ι' },
    { id: 'g-k', label: 'κ', latex: '\\kappa', unicode: 'κ' },
    { id: 'g-l', label: 'λ', latex: '\\lambda', unicode: 'λ' },
    { id: 'g-m', label: 'μ', latex: '\\mu', unicode: 'μ' },
    { id: 'g-n', label: 'ν', latex: '\\nu', unicode: 'ν' },
    { id: 'g-x', label: 'ξ', latex: '\\xi', unicode: 'ξ' },
    { id: 'g-o', label: 'ο', latex: 'o', unicode: 'ο' },
    { id: 'g-p', label: 'π', latex: '\\pi', unicode: 'π' },
  ],
  [
    { id: 'g-r', label: 'ρ', latex: '\\rho', unicode: 'ρ' },
    { id: 'g-s', label: 'σ', latex: '\\sigma', unicode: 'σ' },
    { id: 'g-t', label: 'τ', latex: '\\tau', unicode: 'τ' },
    { id: 'g-u', label: 'υ', latex: '\\upsilon', unicode: 'υ' },
    { id: 'g-ph', label: 'φ', latex: '\\varphi', unicode: 'φ' },
    { id: 'g-ch', label: 'χ', latex: '\\chi', unicode: 'χ' },
    { id: 'g-ps', label: 'ψ', latex: '\\psi', unicode: 'ψ' },
    { id: 'g-w', label: 'ω', latex: '\\omega', unicode: 'ω' },
  ],
  [
    { id: 'g-case', label: 'α/Α', action: 'toggle-greek-case', kind: 'fn', weight: 1.5 },
    { id: 'g-ve', label: 'ϵ', latex: '\\epsilon', unicode: 'ϵ' },
    { id: 'g-vp', label: 'ϕ', latex: '\\phi', unicode: 'ϕ' },
    { id: 'g-vt', label: 'ϑ', latex: '\\vartheta', unicode: 'ϑ' },
    { id: 'g-vs', label: 'ς', latex: '\\varsigma', unicode: 'ς' },
    { id: 'g-vr', label: 'ϱ', latex: '\\varrho', unicode: 'ϱ' },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn', weight: 1.5 },
  ],
];

export const GREEK_UPPER_ROWS: KeyDef[][] = [
  [
    { id: 'G-g', label: 'Γ', latex: '\\Gamma', unicode: 'Γ' },
    { id: 'G-d', label: 'Δ', latex: '\\Delta', unicode: 'Δ' },
    { id: 'G-th', label: 'Θ', latex: '\\Theta', unicode: 'Θ' },
    { id: 'G-l', label: 'Λ', latex: '\\Lambda', unicode: 'Λ' },
    { id: 'G-x', label: 'Ξ', latex: '\\Xi', unicode: 'Ξ' },
    { id: 'G-p', label: 'Π', latex: '\\Pi', unicode: 'Π' },
  ],
  [
    { id: 'G-s', label: 'Σ', latex: '\\Sigma', unicode: 'Σ' },
    { id: 'G-u', label: 'Υ', latex: '\\Upsilon', unicode: 'Υ' },
    { id: 'G-ph', label: 'Φ', latex: '\\Phi', unicode: 'Φ' },
    { id: 'G-ps', label: 'Ψ', latex: '\\Psi', unicode: 'Ψ' },
    { id: 'G-w', label: 'Ω', latex: '\\Omega', unicode: 'Ω' },
    { id: 'G-nab', label: '∇', latex: '\\nabla', unicode: '∇' },
  ],
  [
    { id: 'G-N', label: 'ℕ', latex: '\\mathbb{N}', unicode: 'ℕ' },
    { id: 'G-Z', label: 'ℤ', latex: '\\mathbb{Z}', unicode: 'ℤ' },
    { id: 'G-Q', label: 'ℚ', latex: '\\mathbb{Q}', unicode: 'ℚ' },
    { id: 'G-R', label: 'ℝ', latex: '\\mathbb{R}', unicode: 'ℝ' },
    { id: 'G-C', label: 'ℂ', latex: '\\mathbb{C}', unicode: 'ℂ' },
    { id: 'G-P', label: 'ℙ', latex: '\\mathbb{P}', unicode: 'ℙ' },
  ],
  [
    { id: 'g-case', label: 'Α/α', action: 'toggle-greek-case', kind: 'fn', weight: 1.5 },
    { id: 'G-al', label: 'ℵ', latex: '\\aleph', unicode: 'ℵ' },
    { id: 'G-re', label: 'ℜ', latex: '\\operatorname{Re}', unicode: 'ℜ' },
    { id: 'G-im', label: 'ℑ', latex: '\\operatorname{Im}', unicode: 'ℑ' },
    { id: 'G-ell', label: 'ℓ', latex: '\\ell', unicode: 'ℓ' },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn', weight: 1.5 },
  ],
];

export const MATH_LOGIC_ROWS: KeyDef[][] = [
  [
    { id: 'l-in', label: '∈', latex: ' \\in ', unicode: ' ∈ ' },
    { id: 'l-nin', label: '∉', latex: ' \\notin ', unicode: ' ∉ ' },
    { id: 'l-sub', label: '⊂', latex: ' \\subset ', unicode: ' ⊂ ' },
    { id: 'l-sube', label: '⊆', latex: ' \\subseteq ', unicode: ' ⊆ ' },
    { id: 'l-sup', label: '⊃', latex: ' \\supset ', unicode: ' ⊃ ' },
    { id: 'l-supe', label: '⊇', latex: ' \\supseteq ', unicode: ' ⊇ ' },
    { id: 'l-cup', label: '∪', latex: ' \\cup ', unicode: ' ∪ ' },
    { id: 'l-cap', label: '∩', latex: ' \\cap ', unicode: ' ∩ ' },
    { id: 'l-sm', label: '∖', latex: ' \\setminus ', unicode: ' ∖ ' },
    { id: 'l-emp', label: '∅', latex: '\\emptyset', unicode: '∅' },
  ],
  [
    { id: 'l-fa', label: '∀', latex: '\\forall ', unicode: '∀' },
    { id: 'l-ex', label: '∃', latex: '\\exists ', unicode: '∃' },
    { id: 'l-nex', label: '∄', latex: '\\nexists ', unicode: '∄' },
    { id: 'l-not', label: '¬', latex: '\\neg ', unicode: '¬' },
    { id: 'l-and', label: '∧', latex: ' \\land ', unicode: ' ∧ ' },
    { id: 'l-or', label: '∨', latex: ' \\lor ', unicode: ' ∨ ' },
    { id: 'l-imp', label: '⇒', latex: ' \\Rightarrow ', unicode: ' ⇒ ' },
    { id: 'l-iff', label: '⇔', latex: ' \\Leftrightarrow ', unicode: ' ⇔ ' },
    { id: 'l-vd', label: '⊢', latex: ' \\vdash ', unicode: ' ⊢ ' },
    { id: 'l-Vd', label: '⊨', latex: ' \\models ', unicode: ' ⊨ ' },
  ],
  [
    { id: 'l-N', label: 'ℕ', latex: '\\mathbb{N}', unicode: 'ℕ' },
    { id: 'l-Z', label: 'ℤ', latex: '\\mathbb{Z}', unicode: 'ℤ' },
    { id: 'l-Q', label: 'ℚ', latex: '\\mathbb{Q}', unicode: 'ℚ' },
    { id: 'l-R', label: 'ℝ', latex: '\\mathbb{R}', unicode: 'ℝ' },
    { id: 'l-C', label: 'ℂ', latex: '\\mathbb{C}', unicode: 'ℂ' },
    { id: 'l-eqv', label: '≡', latex: ' \\equiv ', unicode: ' ≡ ' },
    { id: 'l-prp', label: '∝', latex: ' \\propto ', unicode: ' ∝ ' },
    { id: 'l-perp', label: '⊥', latex: ' \\perp ', unicode: ' ⊥ ' },
    { id: 'l-par', label: '∥', latex: ' \\parallel ', unicode: ' ∥ ' },
    { id: 'l-ang', label: '∠', latex: '\\angle ', unicode: '∠' },
  ],
  [
    { id: 'l-tri', label: '△', latex: '\\triangle ', unicode: '△' },
    { id: 'l-cng', label: '≅', latex: ' \\cong ', unicode: ' ≅ ' },
    { id: 'l-sim', label: '∼', latex: ' \\sim ', unicode: ' ∼ ' },
    { id: 'l-tf', label: '∴', latex: '\\therefore ', unicode: '∴' },
    { id: 'l-bc', label: '∵', latex: '\\because ', unicode: '∵' },
    { id: 'l-circ', label: '∘', latex: ' \\circ ', unicode: ' ∘ ' },
    { id: 'l-ot', label: '⊗', latex: ' \\otimes ', unicode: ' ⊗ ' },
    { id: 'l-op', label: '⊕', latex: ' \\oplus ', unicode: ' ⊕ ' },
    { id: 'l-cd', label: '·', latex: ' \\cdot ', unicode: ' · ' },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn' },
  ],
];

export const MATH_SCI_ROWS: KeyDef[][] = [
  [
    { id: 'sc-hb', label: 'ℏ', latex: '\\hbar', unicode: 'ℏ' },
    { id: 'sc-c', label: 'c', latex: 'c', unicode: 'c', mathItalic: true },
    { id: 'sc-G', label: 'G', latex: 'G', unicode: 'G', mathItalic: true },
    { id: 'sc-kB', label: 'k_B', latex: 'k_B', unicode: 'k_B' },
    { id: 'sc-NA', label: 'N_A', latex: 'N_A', unicode: 'N_A' },
    { id: 'sc-e0', label: 'ε₀', latex: '\\varepsilon_0', unicode: 'ε₀' },
    { id: 'sc-m0', label: 'μ₀', latex: '\\mu_0', unicode: 'μ₀' },
    { id: 'sc-eV', label: 'eV', latex: '\\,\\text{eV}', unicode: 'eV' },
    { id: 'sc-A', label: 'Å', latex: '\\text{Å}', unicode: 'Å' },
    { id: 'sc-deg', label: '°C', latex: '^\\circ\\text{C}', unicode: '°C' },
  ],
  [
    { id: 'su-ms', label: 'm/s', latex: '\\,\\text{m/s}', unicode: 'm/s' },
    { id: 'su-ms2', label: 'm/s²', latex: '\\,\\text{m/s}^2', unicode: 'm/s²' },
    { id: 'su-kg', label: 'kg', latex: '\\,\\text{kg}', unicode: 'kg' },
    { id: 'su-N', label: 'N', latex: '\\,\\text{N}', unicode: 'N' },
    { id: 'su-J', label: 'J', latex: '\\,\\text{J}', unicode: 'J' },
    { id: 'su-W', label: 'W', latex: '\\,\\text{W}', unicode: 'W' },
    { id: 'su-Pa', label: 'Pa', latex: '\\,\\text{Pa}', unicode: 'Pa' },
    { id: 'su-Hz', label: 'Hz', latex: '\\,\\text{Hz}', unicode: 'Hz' },
    { id: 'su-Om', label: 'Ω', latex: '\\,\\Omega', unicode: 'Ω' },
    { id: 'su-V', label: 'V', latex: '\\,\\text{V}', unicode: 'V' },
  ],
  [
    { id: 'ch-eq', label: '⇌', latex: ' \\rightleftharpoons ', unicode: ' ⇌ ' },
    { id: 'ch-ar', label: '⟶', latex: ' \\longrightarrow ', unicode: ' ⟶ ' },
    { id: 'ch-up', label: '↑', latex: '\\uparrow', unicode: '↑' },
    { id: 'ch-dn', label: '↓', latex: '\\downarrow', unicode: '↓' },
    { id: 'ch-dl', label: 'Δ', latex: '\\Delta ', unicode: 'Δ' },
    { id: 'ch-h2o', label: 'H₂O', latex: '\\text{H}_2\\text{O}', unicode: 'H₂O' },
    { id: 'ch-co2', label: 'CO₂', latex: '\\text{CO}_2', unicode: 'CO₂' },
    { id: 'ch-o2', label: 'O₂', latex: '\\text{O}_2', unicode: 'O₂' },
    { id: 'ch-hp', label: 'H⁺', latex: '\\text{H}^+', unicode: 'H⁺' },
    { id: 'ch-oh', label: 'OH⁻', latex: '\\text{OH}^-', unicode: 'OH⁻' },
  ],
  [
    { id: 'sb-0', label: '₀', latex: '_0', unicode: '₀' },
    { id: 'sb-1', label: '₁', latex: '_1', unicode: '₁' },
    { id: 'sb-2', label: '₂', latex: '_2', unicode: '₂' },
    { id: 'sb-3', label: '₃', latex: '_3', unicode: '₃' },
    { id: 'sb-4', label: '₄', latex: '_4', unicode: '₄' },
    { id: 'sp-p', label: '⁺', latex: '^+', unicode: '⁺' },
    { id: 'sp-m', label: '⁻', latex: '^-', unicode: '⁻' },
    { id: 'sp-2p', label: '²⁺', latex: '^{2+}', unicode: '²⁺' },
    { id: 'sp-2m', label: '²⁻', latex: '^{2-}', unicode: '²⁻' },
    { id: 'backspace', label: '⌫', action: 'backspace', kind: 'fn' },
  ],
];

export function getMathRows(tab: MathTab, greekUpper: boolean): KeyDef[][] {
  switch (tab) {
    case 'core':
      return MATH_CORE_ROWS;
    case 'calc':
      return MATH_CALC_ROWS;
    case 'greek':
      return greekUpper ? GREEK_UPPER_ROWS : GREEK_LOWER_ROWS;
    case 'logic':
      return MATH_LOGIC_ROWS;
    case 'sci':
      return MATH_SCI_ROWS;
  }
}
