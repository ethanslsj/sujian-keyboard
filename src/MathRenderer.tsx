import React from 'react';

type MNode =
  | { t: 'row'; items: MNode[] }
  | { t: 'char'; ch: string; italic?: boolean }
  | { t: 'op'; text: string; space?: boolean }
  | { t: 'text'; text: string }
  | { t: 'slot' }
  | { t: 'space'; w: string }
  | { t: 'frac'; num: MNode; den: MNode }
  | { t: 'sqrt'; index?: MNode; body: MNode }
  | { t: 'script'; base: MNode; sup?: MNode; sub?: MNode; bigOp?: boolean }
  | { t: 'accent'; kind: 'vec' | 'hat' | 'bar'; body: MNode }
  | { t: 'matrix'; kind: 'p' | 'b'; rows: MNode[][] }
  | { t: 'big'; sym: string; isLim?: boolean };

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', varrho: 'ϱ',
  sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ',
  chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  infty: '∞', partial: '∂', nabla: '∇', hbar: 'ℏ', ell: 'ℓ', aleph: 'ℵ',
  emptyset: '∅', varnothing: '∅', angle: '∠', triangle: '△',
  therefore: '∴', because: '∵', forall: '∀', exists: '∃', nexists: '∄', neg: '¬',
  circ: '°', prime: '′', langle: '⟨', rangle: '⟩', uparrow: '↑', downarrow: '↓',
  ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
};

const BIN_OPS: Record<string, string> = {
  pm: '±', mp: '∓', times: '×', div: '÷', cdot: '·',
  neq: '≠', ne: '≠', approx: '≈', equiv: '≡', leq: '≤', le: '≤', geq: '≥', ge: '≥',
  ll: '≪', gg: '≫', propto: '∝', sim: '∼', cong: '≅', perp: '⊥', parallel: '∥',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  cup: '∪', cap: '∩', setminus: '∖', land: '∧', lor: '∨',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔',
  to: '→', rightarrow: '→', leftarrow: '←', mapsto: '↦',
  longrightarrow: '⟶', rightleftharpoons: '⇌',
  vdash: '⊢', models: '⊨', otimes: '⊗', oplus: '⊕', odot: '⊙',
};

const BIG_OPS: Record<string, string> = {
  int: '∫', iint: '∬', iiint: '∭', oint: '∮', sum: '∑', prod: '∏',
};

const FN_NAMES = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'ln', 'log', 'exp', 'det', 'dim', 'ker', 'max', 'min', 'sup', 'inf', 'gcd', 'mod',
]);

const BB_MAP: Record<string, string> = {
  N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ', P: 'ℙ', H: 'ℍ',
};

class LatexParser {
  private s: string;
  private i = 0;

  constructor(src: string) {
    this.s = src;
  }

  parse(): MNode {
    return { t: 'row', items: this.parseUntil(null) };
  }

  private skipSpaces() {
    while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++;
  }

  private parseUntil(stop: string | null): MNode[] {
    const items: MNode[] = [];
    while (this.i < this.s.length) {
      const ch = this.s[this.i];
      if (stop && ch === stop) {
        this.i++;
        break;
      }
      if (ch === '}' || ch === '&') break;
      if (this.s.startsWith('\\end{', this.i) || this.s.startsWith('\\\\', this.i)) break;
      if (/\s/.test(ch)) {
        this.i++;
        continue;
      }
      const atom = this.parseAtom();
      if (!atom) continue;
      // Attach trailing _ and ^
      const withScripts = this.attachScripts(atom);
      items.push(withScripts);
    }
    return items;
  }

  private attachScripts(base: MNode): MNode {
    let sup: MNode | undefined;
    let sub: MNode | undefined;
    while (this.i < this.s.length) {
      this.skipSpaces();
      const ch = this.s[this.i];
      if (ch === '^' && !sup) {
        this.i++;
        sup = this.parseGroupOrAtom();
      } else if (ch === '_' && !sub) {
        this.i++;
        sub = this.parseGroupOrAtom();
      } else {
        break;
      }
    }
    if (!sup && !sub) return base;
    return { t: 'script', base, sup, sub, bigOp: base.t === 'big' };
  }

  private parseGroupOrAtom(): MNode {
    this.skipSpaces();
    if (this.s[this.i] === '{') {
      this.i++;
      return { t: 'row', items: this.parseUntil('}') };
    }
    return this.parseAtom() ?? { t: 'slot' };
  }

  private parseRawBrace(): string {
    this.skipSpaces();
    if (this.s[this.i] !== '{') return this.s[this.i++] ?? '';
    this.i++;
    let depth = 1;
    const start = this.i;
    while (this.i < this.s.length && depth > 0) {
      if (this.s[this.i] === '{') depth++;
      else if (this.s[this.i] === '}') depth--;
      this.i++;
    }
    return this.s.slice(start, depth === 0 ? this.i - 1 : this.i);
  }

  private parseAtom(): MNode | null {
    const ch = this.s[this.i];
    if (!ch) return null;

    if (ch === '{') {
      this.i++;
      return { t: 'row', items: this.parseUntil('}') };
    }

    if (ch === '□') {
      this.i++;
      return { t: 'slot' };
    }

    if (ch === '\\') {
      this.i++;
      const next = this.s[this.i];
      if (!next) return null;
      // Single-char escapes
      if (next === ',') { this.i++; return { t: 'space', w: '0.16em' }; }
      if (next === ';') { this.i++; return { t: 'space', w: '0.28em' }; }
      if (next === ' ') { this.i++; return { t: 'space', w: '0.28em' }; }
      if (next === '!') { this.i++; return { t: 'space', w: '-0.08em' }; }
      if (next === '|') { this.i++; return { t: 'char', ch: '‖' }; }
      if (next === '{' || next === '}') { this.i++; return { t: 'char', ch: next }; }

      // Command name
      const start = this.i;
      while (this.i < this.s.length && /[a-zA-Z]/.test(this.s[this.i])) this.i++;
      const cmd = this.s.slice(start, this.i);
      if (!cmd) {
        this.i++;
        return { t: 'char', ch: next };
      }

      if (cmd === 'left' || cmd === 'right') {
        this.skipSpaces();
        const d = this.s[this.i];
        if (d === '.') { this.i++; return null; }
        return this.parseAtom();
      }
      if (cmd === 'quad') return { t: 'space', w: '0.7em' };
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = this.parseGroupOrAtom();
        const den = this.parseGroupOrAtom();
        return { t: 'frac', num, den };
      }
      if (cmd === 'sqrt') {
        this.skipSpaces();
        let index: MNode | undefined;
        if (this.s[this.i] === '[') {
          this.i++;
          index = { t: 'row', items: this.parseUntil(']') };
        }
        const body = this.parseGroupOrAtom();
        return { t: 'sqrt', index, body };
      }
      if (cmd === 'vec' || cmd === 'hat' || cmd === 'bar' || cmd === 'overline') {
        const body = this.parseGroupOrAtom();
        return { t: 'accent', kind: cmd === 'overline' ? 'bar' : cmd, body };
      }
      if (cmd === 'text' || cmd === 'mathrm' || cmd === 'operatorname') {
        return { t: 'text', text: this.parseRawBrace() };
      }
      if (cmd === 'mathbb') {
        const raw = this.parseRawBrace().trim();
        return { t: 'char', ch: BB_MAP[raw] ?? raw };
      }
      if (cmd === 'begin') {
        const env = this.parseRawBrace().trim();
        if (env === 'pmatrix' || env === 'bmatrix' || env === 'matrix') {
          const rows: MNode[][] = [];
          let curRow: MNode[] = [];
          while (this.i < this.s.length) {
            this.skipSpaces();
            if (this.s.startsWith('\\end{', this.i)) {
              this.i += 4;
              this.parseRawBrace();
              break;
            }
            curRow.push({ t: 'row', items: this.parseUntil(null) });
            this.skipSpaces();
            if (this.s[this.i] === '&') {
              this.i++;
            } else if (this.s.startsWith('\\\\', this.i)) {
              this.i += 2;
              rows.push(curRow);
              curRow = [];
            } else if (this.s.startsWith('\\end{', this.i)) {
              // handled next loop
            } else {
              break;
            }
          }
          if (curRow.length > 0) rows.push(curRow);
          return { t: 'matrix', kind: env === 'bmatrix' ? 'b' : 'p', rows };
        }
      }
      if (cmd === 'lim') {
        return { t: 'big', sym: 'lim', isLim: true };
      }
      if (BIG_OPS[cmd]) {
        return { t: 'big', sym: BIG_OPS[cmd] };
      }
      if (FN_NAMES.has(cmd)) {
        return { t: 'op', text: cmd, space: false };
      }
      if (BIN_OPS[cmd]) {
        return { t: 'op', text: BIN_OPS[cmd], space: true };
      }
      if (SYMBOLS[cmd]) {
        const isLowerGreek = cmd[0] === cmd[0].toLowerCase() && /[α-ωϵϑϱςϕ]/.test(SYMBOLS[cmd]);
        return { t: 'char', ch: SYMBOLS[cmd], italic: isLowerGreek };
      }
      return { t: 'text', text: `\\${cmd}` };
    }

    this.i++;
    if ('=+-<>'.includes(ch)) {
      const glyph = ch === '-' ? '−' : ch;
      return { t: 'op', text: glyph, space: true };
    }
    if ('≠≈≡≤≥±×÷·∈∉⊂⊆⊃⊇∪∩⇒⇔→↦∧∨∝⊥∥⇌⟶'.includes(ch)) {
      return { t: 'op', text: ch, space: true };
    }
    if ('∫∬∮∑∏'.includes(ch)) {
      return { t: 'big', sym: ch };
    }
    if (/[a-zA-Z]/.test(ch)) {
      return { t: 'char', ch, italic: true };
    }
    return { t: 'char', ch };
  }
}

function renderNode(node: MNode, key: number | string, compact: boolean): React.ReactNode {
  switch (node.t) {
    case 'row':
      if (node.items.length === 0) return <span key={key} className="math-slot" />;
      return (
        <span key={key} className="inline-flex items-center flex-wrap">
          {node.items.map((it, idx) => renderNode(it, idx, compact))}
        </span>
      );
    case 'char':
      return (
        <span key={key} className={node.italic ? 'math-var' : 'math-op'}>
          {node.ch}
        </span>
      );
    case 'op':
      return (
        <span
          key={key}
          className="math-op"
          style={{ margin: node.space ? '0 0.22em' : '0 0.08em 0 0' }}
        >
          {node.text}
        </span>
      );
    case 'text':
      return (
        <span key={key} className="math-op" style={{ fontSize: '0.92em' }}>
          {node.text}
        </span>
      );
    case 'slot':
      return <span key={key} className="math-slot" aria-label="待填项" />;
    case 'space':
      return <span key={key} style={{ display: 'inline-block', width: node.w }} />;
    case 'frac':
      return (
        <span
          key={key}
          className="inline-flex flex-col items-center justify-center align-middle mx-[0.14em]"
          style={{ fontSize: compact ? '0.8em' : '0.86em', lineHeight: 1.15 }}
        >
          <span className="px-[0.2em] pb-[0.06em]">{renderNode(node.num, 'n', true)}</span>
          <span className="w-full border-t border-current" />
          <span className="px-[0.2em] pt-[0.06em]">{renderNode(node.den, 'd', true)}</span>
        </span>
      );
    case 'sqrt':
      return (
        <span key={key} className="inline-flex items-stretch align-middle mx-[0.06em]">
          {node.index && (
            <span
              className="self-start mr-[-0.28em] mt-[-0.1em]"
              style={{ fontSize: '0.58em', lineHeight: 1 }}
            >
              {renderNode(node.index, 'i', true)}
            </span>
          )}
          <svg
            viewBox="0 0 12 24"
            className="w-[0.55em] h-auto shrink-0 self-stretch"
            preserveAspectRatio="none"
            aria-hidden
          >
            <path
              d="M1 14 L3.5 12.5 L6.5 22 L11 1.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="border-t border-current pl-[0.1em] pr-[0.14em] pt-[0.04em] inline-flex items-center">
            {renderNode(node.body, 'b', compact)}
          </span>
        </span>
      );
    case 'big':
      return (
        <span
          key={key}
          className="math-op inline-flex items-center justify-center"
          style={{
            fontSize: node.isLim ? '0.96em' : compact ? '1.25em' : '1.5em',
            lineHeight: 1,
            marginRight: '0.06em',
          }}
        >
          {node.sym}
        </span>
      );
    case 'script': {
      if (node.bigOp && !compact) {
        const isInt = node.base.t === 'big' && '∫∬∭∮'.includes(node.base.sym);
        if (!isInt) {
          return (
            <span
              key={key}
              className="inline-flex flex-col items-center justify-center align-middle mx-[0.1em]"
              style={{ lineHeight: 1 }}
            >
              {node.sup && (
                <span style={{ fontSize: '0.62em', marginBottom: '0.08em' }}>
                  {renderNode(node.sup, 'u', true)}
                </span>
              )}
              {renderNode(node.base, 'b', compact)}
              {node.sub && (
                <span style={{ fontSize: '0.62em', marginTop: '0.08em' }}>
                  {renderNode(node.sub, 'd', true)}
                </span>
              )}
            </span>
          );
        }
      }
      return (
        <span key={key} className="inline-flex items-center align-baseline">
          {renderNode(node.base, 'b', compact)}
          <span
            className="inline-flex flex-col justify-between ml-[0.04em]"
            style={{
              fontSize: '0.64em',
              lineHeight: 1.05,
              verticalAlign: 'middle',
              gap: '0.15em',
            }}
          >
            <span style={{ transform: node.sub ? 'translateY(-0.22em)' : 'translateY(-0.48em)' }}>
              {node.sup ? renderNode(node.sup, 'u', true) : '\u200B'}
            </span>
            {node.sub && (
              <span style={{ transform: node.sup ? 'translateY(0.18em)' : 'translateY(0.32em)' }}>
                {renderNode(node.sub, 'd', true)}
              </span>
            )}
          </span>
        </span>
      );
    }
    case 'accent': {
      const mark = node.kind === 'vec' ? '→' : node.kind === 'hat' ? 'ˆ' : '¯';
      return (
        <span
          key={key}
          className="inline-flex flex-col items-center align-baseline"
          style={{ lineHeight: 0.9 }}
        >
          <span
            className="math-op select-none"
            style={{
              fontSize: node.kind === 'vec' ? '0.58em' : '0.75em',
              marginBottom: node.kind === 'vec' ? '-0.25em' : '-0.42em',
              transform: node.kind === 'bar' ? 'scaleX(1.3)' : undefined,
            }}
          >
            {mark}
          </span>
          {renderNode(node.body, 'b', compact)}
        </span>
      );
    }
    case 'matrix': {
      const cols = Math.max(1, ...node.rows.map((r) => r.length));
      const borderClass =
        node.kind === 'b'
          ? 'border-l-[1.5px] border-r-[1.5px] rounded-none'
          : 'border-l-[1.5px] border-r-[1.5px] rounded-[6px]';
      return (
        <span
          key={key}
          className={`inline-grid items-center justify-items-center align-middle px-[0.28em] py-[0.12em] mx-[0.12em] border-current ${borderClass}`}
          style={{
            gridTemplateColumns: `repeat(${cols}, auto)`,
            columnGap: '0.5em',
            rowGap: '0.18em',
            fontSize: '0.88em',
          }}
        >
          {node.rows.flatMap((row, ri) =>
            Array.from({ length: cols }, (_, ci) => (
              <span key={`${ri}-${ci}`}>
                {row[ci] ? renderNode(row[ci], `${ri}-${ci}`, true) : ''}
              </span>
            ))
          )}
        </span>
      );
    }
  }
}

interface MathRendererProps {
  expr: string;
  compact?: boolean;
  className?: string;
}

export const MathRenderer: React.FC<MathRendererProps> = React.memo(
  ({ expr, compact = false, className = '' }) => {
    const cleaned = expr.trim().replace(/^\$+|\$+$/g, '');
    if (!cleaned) return null;
    const ast = new LatexParser(cleaned).parse();
    return (
      <span className={`math-font inline-flex items-center ${className}`} style={{ lineHeight: 1.35 }}>
        {renderNode(ast, 'root', compact)}
      </span>
    );
  }
);

MathRenderer.displayName = 'MathRenderer';

/**
 * Renders mixed prose + inline $...$ math segments cleanly (for chat bubbles & note preview).
 */
export const RichMathText: React.FC<{ text: string; className?: string }> = React.memo(
  ({ text, className = '' }) => {
    const parts = text.split(/(\$[^$\n]+\$)/g);
    return (
      <span className={className}>
        {parts.map((part, i) => {
          if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
            return (
              <MathRenderer
                key={i}
                expr={part.slice(1, -1)}
                compact
                className="mx-[0.1em] align-middle"
              />
            );
          }
          return <React.Fragment key={i}>{part}</React.Fragment>;
        })}
      </span>
    );
  }
);

RichMathText.displayName = 'RichMathText';
