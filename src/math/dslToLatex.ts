/// 把引擎輸出的數學 DSL 字串轉為 KaTeX 可用的 LaTeX。
///
/// DSL 語法（與 Flutter 版 math_view.dart 相同）：
/// - frac{a}{b}、sqrt{a}、a^{b}、a_{b}
/// - sin(a)、ln(a) 等函數；|a|：絕對值
/// - ddx / ddy / ddt / dydx / dxdy：導數記號
/// - int_{a}^{b}：定積分；lim_{x→a}：極限

const FUNC_NAMES = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh', 'tanh',
  'arcsin', 'arccos', 'arctan', 'ln', 'log', 'exp', 'abs',
]);

const OP_FRACS: Record<string, [string, string]> = {
  ddx: ['d', 'dx'],
  ddy: ['d', 'dy'],
  ddt: ['d', 'dt'],
  dydx: ['dy', 'dx'],
  dxdy: ['dx', 'dy'],
};

/// 單字符 -> LaTeX 的對應（KaTeX 不 recognises 的 Unicode 數學符號）。
const CHAR_MAP: Record<string, string> = {
  '*': '\\cdot ',
  '→': ' \\to ',
  '≠': '\\neq ',
  '±': ' \\pm ',
  '·': '\\cdot ',
  '≈': '\\approx ',
  '∞': '\\infty ',
  'π': '\\pi ',
  '√': '\\sqrt',
  '∫': '\\int ',
  '−': '-',
  '－': '-',
  '–': '-',
  '—': '-',
};

function isDigit(c: string): boolean {
  const u = c.charCodeAt(0);
  return u >= 48 && u <= 57;
}

function isLetter(c: string): boolean {
  const u = c.charCodeAt(0);
  return (u >= 97 && u <= 122) || (u >= 65 && u <= 90);
}

class DslToLatex {
  private i = 0;

  constructor(private readonly s: string) {}

  convert(): string {
    return this.parseSequence(undefined);
  }

  private parseSequence(until: string | undefined): string {
    const out: string[] = [];
    let pendingSpace = false;
    while (this.i < this.s.length) {
      while (this.i < this.s.length && this.s[this.i] === ' ') {
        this.i++;
        pendingSpace = true;
      }
      if (this.i >= this.s.length) break;
      if (until != null && this.s[this.i] === until) break;
      if (pendingSpace && out.length > 0) out.push(' ');
      pendingSpace = false;
      out.push(this.parseAtomWithPostfix());
    }
    return out.join('');
  }

  private parseAtomWithPostfix(): string {
    let cur = this.parseAtom();
    while (true) {
      // 只在真的接后继 postfix 时才吃掉空白，否则留给上层保留间距
      let j = this.i;
      while (j < this.s.length && this.s[j] === ' ') j++;
      const isSup =
        j < this.s.length &&
        this.s[j] === '^' &&
        j + 1 < this.s.length &&
        this.s[j + 1] === '{';
      const isSub =
        j < this.s.length &&
        this.s[j] === '_' &&
        j + 1 < this.s.length &&
        this.s[j + 1] === '{';
      if (!isSup && !isSub) break;
      this.i = j + 2;
      const inner = this.parseSequence('}');
      if (this.i < this.s.length && this.s[this.i] === '}') this.i++;
      cur += (isSup ? '^{' : '_{') + inner + '}';
    }
    return cur;
  }

  private parseAtom(): string {
    this.skipSpaces();
    if (this.i >= this.s.length) return '';
    const c = this.s[this.i];

    // 數字
    if (isDigit(c) || (c === '.' && this.i + 1 < this.s.length && isDigit(this.s[this.i + 1]))) {
      const start = this.i;
      while (this.i < this.s.length && (isDigit(this.s[this.i]) || this.s[this.i] === '.')) {
        this.i++;
      }
      return this.s.substring(start, this.i);
    }

    // 字母開頭：識別字
    if (isLetter(c)) {
      const start = this.i;
      while (this.i < this.s.length && isLetter(this.s[this.i])) {
        this.i++;
      }
      const word = this.s.substring(start, this.i);
      switch (word) {
        case 'frac': {
          const num = this.parseBraced();
          const den = this.parseBraced();
          return '\\frac{' + num + '}{' + den + '}';
        }
        case 'sqrt':
          return '\\sqrt{' + this.parseBraced() + '}';
        case 'int':
          return this.parseIntegral();
        case 'lim':
          return this.parseLim();
        case 'pi':
          return '\\pi ';
        case 'ddx':
        case 'ddy':
        case 'ddt':
        case 'dydx':
        case 'dxdy': {
          const pair = OP_FRACS[word];
          return '\\frac{' + pair[0] + '}{' + pair[1] + '}';
        }
      }
      // 函數：後面緊跟 '('（只在真接 '(' 時才吃空白）
      {
        let j = this.i;
        while (j < this.s.length && this.s[j] === ' ') j++;
        if (j < this.s.length && this.s[j] === '(' && FUNC_NAMES.has(word)) {
          this.i = j + 1;
          if (word === 'abs') {
            const arg = this.parseSequence(')');
            if (this.i < this.s.length && this.s[this.i] === ')') this.i++;
            return '\\left|' + arg + '\\right|';
          }
          const arg = this.parseSequence(')');
          if (this.i < this.s.length && this.s[this.i] === ')') this.i++;
          return '\\' + word + '(' + arg + ')';
        }
      }
      // 積分尾巴的 dx / dy
      if (word === 'dx') return '\\,dx';
      if (word === 'dy') return '\\,dy';
      return word;
    }

    // 括號
    if (c === '(') {
      this.i++;
      const child = this.parseSequence(')');
      if (this.i < this.s.length && this.s[this.i] === ')') this.i++;
      return '\\left(' + child + '\\right)';
    }
    if (c === '|') {
      this.i++;
      const child = this.parseSequence('|');
      if (this.i < this.s.length && this.s[this.i] === '|') this.i++;
      return '\\left|' + child + '\\right|';
    }

    // 單一字符（運算符、箭頭、中文標點等）
    this.i++;
    return CHAR_MAP[c] ?? c;
  }

  private parseBraced(): string {
    this.skipSpaces();
    if (this.i < this.s.length && this.s[this.i] === '{') {
      this.i++;
      const inner = this.parseSequence('}');
      if (this.i < this.s.length && this.s[this.i] === '}') this.i++;
      return inner;
    }
    // 没有大括号：取单个原子
    return this.parseAtom();
  }

  private parseIntegral(): string {
    let lower = '';
    let upper = '';
    let hasLower = false;
    let hasUpper = false;
    while (true) {
      let j = this.i;
      while (j < this.s.length && this.s[j] === ' ') j++;
      const isLower =
        j < this.s.length &&
        this.s[j] === '_' &&
        j + 1 < this.s.length &&
        this.s[j + 1] === '{';
      const isUpper =
        j < this.s.length &&
        this.s[j] === '^' &&
        j + 1 < this.s.length &&
        this.s[j + 1] === '{';
      if (!isLower && !isUpper) break;
      this.i = j + 2;
      if (isLower) {
        lower = this.parseSequence('}');
        if (this.i < this.s.length && this.s[this.i] === '}') this.i++;
        hasLower = true;
      } else {
        upper = this.parseSequence('}');
        if (this.i < this.s.length && this.s[this.i] === '}') this.i++;
        hasUpper = true;
      }
    }
    let out = '\\int ';
    if (hasLower) out += '_{' + lower + '}';
    if (hasUpper) out += '^{' + upper + '}';
    return out;
  }

  private parseLim(): string {
    this.skipSpaces();
    if (
      this.i < this.s.length &&
      this.s[this.i] === '_' &&
      this.i + 1 < this.s.length &&
      this.s[this.i + 1] === '{'
    ) {
      this.i += 2;
      const sub = this.parseSequence('}');
      if (this.i < this.s.length && this.s[this.i] === '}') this.i++;
      return '\\lim_{' + sub.split('→').join(' \\to ') + '}';
    }
    return '\lim ';
  }

  private skipSpaces(): void {
    while (this.i < this.s.length && this.s[this.i] === ' ') {
      this.i++;
    }
  }
}

export function dslToLatex(dsl: string): string {
  return new DslToLatex(dsl).convert();
}
