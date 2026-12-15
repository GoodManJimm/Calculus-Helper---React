/// 解析數學表達式字串為 AST。
/// 自 Flutter 版 lib/engine/parser.dart 移植。
///
/// 支援：+ - * / ^、括號、絕對值 |x|、隱式乘法（2x、2(x+1)、(x+1)(x-1)）、
/// 常數 pi 與 e、常用函數（sin、cos、tan、ln、log、sqrt、exp 等）。

import {
  BinOp,
  Expr,
  exprE,
  fnExpr,
  numExpr,
} from './expression';
import { Rational } from './rational';

/// 解析失敗時拋出。
export class ParseException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseException';
  }
}

/// 不支援的運算類型。
export class UnsupportedFeature extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedFeature';
  }
}

const _knownFunctions = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot',
  'sinh', 'cosh', 'tanh',
  'arcsin', 'arccos', 'arctan', 'asin', 'acos', 'atan',
  'ln', 'log', 'exp', 'sqrt', 'abs',
]);

const _funcAliases: Record<string, string> = {
  asin: 'arcsin',
  acos: 'arccos',
  atan: 'arctan',
  cosec: 'csc',
  sh: 'sinh',
  ch: 'cosh',
  th: 'tanh',
};

type TokKind = 'number' | 'ident' | 'op' | 'lparen' | 'rparen' | 'pipe';

interface Tok {
  kind: TokKind;
  text: string;
  pos: number;
}

export function parseExpression(src: string): Expr {
  const toks = tokenize(src);
  if (toks.length === 0) throw new ParseException('表達式是空的');
  const p = new Parser(toks);
  const e = p.parseExpr();
  if (!p.atEnd) {
    throw new ParseException('位置 ' + (p.i + 1).toString() + ' 附近有多餘的字符："' + p.peekText + '"');
  }
  return e;
}

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }
    if (isDigit(c) || (c === '.' && i + 1 < src.length && isDigit(src[i + 1]))) {
      const start = i;
      while (i < src.length && (isDigit(src[i]) || src[i] === '.')) {
        i++;
      }
      toks.push({ kind: 'number', text: src.substring(start, i), pos: start });
      continue;
    }
    if (isLetter(c)) {
      const start = i;
      while (i < src.length && isLetter(src[i])) {
        i++;
      }
      const word = src.substring(start, i);
      if (_knownFunctions.has(word) || word === 'pi' || word === 'e') {
        toks.push({ kind: 'ident', text: word, pos: start });
      } else {
        // 未知的多字母詞：拆成單字母（例如 xy = x*y）
        for (let j = 0; j < word.length; j++) {
          toks.push({ kind: 'ident', text: word[j], pos: start + j });
        }
      }
      continue;
    }
    switch (c) {
      case '+':
      case '-':
      case '*':
      case '/':
      case '^':
        toks.push({ kind: 'op', text: c, pos: i });
        i++;
        continue;
      case '(':
      case '[':
        toks.push({ kind: 'lparen', text: '(', pos: i });
        i++;
        continue;
      case ')':
      case ']':
        toks.push({ kind: 'rparen', text: ')', pos: i });
        i++;
        continue;
      case '|':
        toks.push({ kind: 'pipe', text: '|', pos: i });
        i++;
        continue;
      default:
        throw new ParseException('無法識別的字符 "' + c + '"（位置 ' + (i + 1).toString() + '）');
    }
  }
  return toks;
}

function isDigit(c: string): boolean {
  const u = c.charCodeAt(0);
  return u >= 48 && u <= 57;
}

function isLetter(c: string): boolean {
  const u = c.charCodeAt(0);
  return (u >= 97 && u <= 122) || (u >= 65 && u <= 90);
}

class Parser {
  i = 0;
  constructor(private readonly t: Tok[]) {}

  get atEnd(): boolean {
    return this.i >= this.t.length;
  }

  get peekText(): string {
    return this.atEnd ? '' : this.t[this.i].text;
  }

  get peek(): Tok | null {
    return this.atEnd ? null : this.t[this.i];
  }

  private isOp(op: string): boolean {
    const t = this.peek;
    return t != null && t.kind === 'op' && t.text === op;
  }

  private startsFactor(): boolean {
    const t = this.peek;
    if (t == null) return false;
    return (
      t.kind === 'number' ||
      t.kind === 'ident' ||
      t.kind === 'lparen' ||
      t.kind === 'pipe'
    );
  }

  parseExpr(): Expr {
    let left = this.parseTerm();
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.peek!.text as BinOp;
      this.i++;
      const right = this.parseTerm();
      left = { kind: 'bin', op, left, right };
    }
    return left;
  }

  parseTerm(): Expr {
    let left = this.parseSigned();
    while (true) {
      if (this.isOp('*') || this.isOp('/')) {
        const op = this.peek!.text as BinOp;
        this.i++;
        const right = this.parseSigned();
        left = { kind: 'bin', op, left, right };
      } else if (this.startsFactor()) {
        // 隱式乘法：2x、2(x+1)、(x+1)(x-1)、x sin(x)
        const right = this.parseSigned();
        left = { kind: 'bin', op: '*', left, right };
      } else {
        break;
      }
    }
    return left;
  }

  parseSigned(): Expr {
    if (this.isOp('-')) {
      this.i++;
      const o = this.parseSigned();
      if (o.kind === 'num') return { kind: 'num', value: o.value.negate() };
      return { kind: 'neg', operand: o };
    }
    if (this.isOp('+')) {
      this.i++;
      return this.parseSigned();
    }
    return this.parsePower();
  }

  parsePower(): Expr {
    const atom = this.parseAtom();
    if (this.isOp('^')) {
      this.i++;
      const exp = this.parseSigned();
      return { kind: 'bin', op: '^', left: atom, right: exp };
    }
    return atom;
  }

  parseAtom(): Expr {
    const t = this.peek;
    if (t == null) {
      throw new ParseException('表達式在位置 ' + (this.i + 1).toString() + ' 意外結束');
    }
    switch (t.kind) {
      case 'number': {
        this.i++;
        try {
          return { kind: 'num', value: Rational.parse(t.text) };
        } catch {
          throw new ParseException('非法數字 "' + t.text + '"');
        }
      }
      case 'ident': {
        this.i++;
        const word = t.text;
        if (_knownFunctions.has(word) || word in _funcAliases) {
          const fname = _funcAliases[word] ?? word;
          if (fname === 'exp') {
            // exp(u) 等價於 e^u
            const arg = this.parseFunctionArg();
            return { kind: 'bin', op: '^', left: exprE, right: arg };
          }
          if (fname === 'log') {
            // log 視為以 10 為底的對數：log(u) = ln(u)/ln(10)
            const arg = this.parseFunctionArg();
            return {
              kind: 'bin',
              op: '/',
              left: fnExpr('ln', arg),
              right: fnExpr('ln', numExpr(10)),
            };
          }
          return fnExpr(fname, this.parseFunctionArg());
        }
        if (word === 'pi') return { kind: 'const', name: 'pi' };
        if (word === 'e') return { kind: 'const', name: 'e' };
        if (word.length === 1) return { kind: 'var', name: word.toLowerCase() };
        throw new ParseException('Unknown identifier "' + word + '"');
      }
      case 'lparen': {
        this.i++;
        const inner = this.parseExpr();
        if (this.peek == null || this.peek.kind !== 'rparen') {
          throw new ParseException('缺少右括號 ")"');
        }
        this.i++;
        return inner;
      }
      case 'pipe': {
        this.i++;
        const inner = this.parseExpr();
        if (this.peek == null || this.peek.kind !== 'pipe') {
          throw new ParseException('缺少對應的 "|"（絕對值）');
        }
        this.i++;
        return fnExpr('abs', inner);
      }
      case 'op':
        throw new ParseException('意外的運算符 "' + t.text + '"');
      case 'rparen':
        throw new ParseException('意外的 ")"');
    }
  }

  /// 解析函數的引數：有括號時解析括號內表達式；
  /// 無括號時解析一個「冪」層次的表達式（例如 sin x^2 = sin(x^2)）。
  private parseFunctionArg(): Expr {
    const t = this.peek;
    if (t != null && t.kind === 'lparen') {
      this.i++;
      const inner = this.parseExpr();
      const after = this.peek;
      if (after == null || after.kind !== 'rparen') {
        throw new ParseException('缺少右括號 ")"');
      }
      this.i++;
      return inner;
    }
    return this.parsePower();
  }
}
