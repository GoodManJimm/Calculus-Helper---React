/// 微分引擎：計算 dy/dx 並記錄逐步驟的解題過程。
/// 自 Flutter 版 lib/engine/derivative.dart 移植。
///
/// 支援的法則：常數、冪、常數倍、和差、積、商、鏈式、
/// 指數、對數、三角、反三角、雙曲、根號、絕對值。

import {
  BinOp,
  Expr,
  exprE,
  numExpr,
  sameStructure,
  varExpr,
} from './expression';
import { UnsupportedFeature } from './parser';
import { toDsl } from './printer';
import { Rational } from './rational';
import { simplify } from './simplify';
import { SolutionStep } from './solution';

interface STerm {
  sign: number;
  expr: Expr;
}

export class Differentiator {
  /// 隱函數模式下的因變數（例如對 x 微分時，y 是因變數）。
  steps: SolutionStep[] = [];

  constructor(
    /// 對哪個變數微分。
    public readonly v: string,
    public readonly dependent: Set<string> = new Set(),
    /// quiet 模式：不記錄步驟（供隱函數、積分等模組內部使用）。
    public readonly quiet = false,
  ) {}

  /// 微分 e，返回化簡後的结果，步驟記錄在 steps。
  differentiate(e: Expr): Expr {
    const raw = this.derive(e);
    const simplified = simplify(raw);
    if (!sameStructure(simplified, raw)) {
      this.add({
        title: '化簡',
        work: toDsl(raw) + ' = ' + toDsl(simplified),
        explanation: '合併同類項並整理結果。',
      });
    }
    return simplified;
  }

  private add(s: SolutionStep): void {
    if (!this.quiet) this.steps.push(s);
  }

  private get op(): string {
    return this.v === 'x' ? 'ddx' : this.v === 'y' ? 'ddy' : 'ddt';
  }

  private derive(e: Expr): Expr {
    switch (e.kind) {
      case 'num':
      case 'const':
        this.add({
          title: '常數法則',
          formula: this.op + '(c) = 0',
          work: this.op + '(' + toDsl(e) + ') = 0',
          explanation: '常數的導數是 0。',
        });
        return numExpr(0);
      case 'var': {
        if (e.name === this.v) return numExpr(1);
        if (this.dependent.has(e.name)) {
          const marker = this.v === 'x' ? 'dydx' : 'dxdy';
          this.add({
            title: '鏈式法則（隱函數）',
            formula: this.op + '(' + e.name + ') = ' + marker,
            work: this.op + '(' + e.name + ') = ' + marker,
            explanation:
              e.name + ' 是 ' + this.v + ' 的函數，對 ' + e.name +
              ' 微分時要乘上 ' + (this.v === 'x' ? 'dy/dx' : 'dx/dy') + '。',
          });
          return varExpr(marker);
        }
        this.add({
          title: '常數法則',
          work: this.op + '(' + e.name + ') = 0',
          explanation: '對 ' + this.v + ' 而言，其他字母視為常數，常數的導數是 0。',
        });
        return numExpr(0);
      }
      case 'neg':
        this.add({
          title: '常數倍法則',
          formula: this.op + '(-f) = -' + this.op + '(f)',
          work: this.op + '(' + toDsl(e) + ') = -' + this.op + '(' + toDsl(e.operand) + ')',
          explanation: '負號是常數 -1，可以保留在外面。',
        });
        return { kind: 'neg', operand: this.derive(e.operand) };
      case 'bin':
        return this.deriveBin(e.op, e.left, e.right);
      case 'fn':
        return this.deriveFn(e.name, e.arg);
    }
  }

  private deriveBin(op: BinOp, left: Expr, right: Expr): Expr {
    const e: Expr = { kind: 'bin', op, left, right };
    switch (op) {
      case '+':
      case '-': {
        const terms: STerm[] = [];
        this.collectTerms(e, 1, terms);
        if (terms.length >= 2) {
          const decomposed: string[] = [];
          for (const t of terms) {
            decomposed.push((t.sign < 0 ? '-' : '') + this.op + '(' + toDsl(t.expr) + ')');
          }
          this.add({
            title: '和差法則',
            formula: this.op + '(f ± g) = ' + this.op + '(f) ± ' + this.op + '(g)',
            work: this.op + '(' + toDsl(e) + ') = ' + decomposed.join(' '),
            explanation: '和（差）的導數等於各項導數的和（差），逐项微分。',
          });
        }
        const parts: Array<[number, Expr]> = [];
        for (const t of terms) {
          parts.push([t.sign, this.derive(t.expr)]);
        }
        return this.buildSum(parts);
      }
      case '*': {
        // 常數倍先提出來，步驟更乾淨
        if (left.kind === 'num' || right.kind === 'num') {
          const cNum = left.kind === 'num' ? left : (right.kind === 'num' ? right : null);
          const c = cNum!.value;
          const f = cNum === left ? right : left;
          this.add({
            title: '常數倍法則',
            formula: this.op + '(c*f) = c*' + this.op + '(f)',
            work: this.op + '(' + toDsl(e) + ') = ' +
                toDsl({ kind: 'num', value: c }) + '*' + this.op + '(' + toDsl(f) + ')',
            explanation: '常數係數 ' + toDsl({ kind: 'num', value: c }) + ' 保留，只对函數部分微分。',
          });
          return { kind: 'bin', op: '*', left: { kind: 'num', value: c }, right: this.derive(f) };
        }
        this.add({
          title: '積法則',
          formula: this.op + '(f*g) = ' + this.op + '(f)*g + f*' + this.op + '(g)',
          work: '設 f = ' + toDsl(left) + '，g = ' + toDsl(right),
          explanation: '兩個函數相乘，使用積法則：前導後 + 後導前。',
        });
        const du = this.derive(left);
        const dv = this.derive(right);
        const combo: Expr = {
          kind: 'bin',
          op: '+',
          left: { kind: 'bin', op: '*', left: du, right },
          right: { kind: 'bin', op: '*', left, right: dv },
        };
        this.add({
          title: '代入積法則',
          work: toDsl(du) + '*' + toDsl(right) + ' + ' + toDsl(left) + '*' + toDsl(dv),
          explanation: '把 f′ 和 g′ 代入積法則公式。',
        });
        return combo;
      }
      case '/': {
        this.add({
          title: '商法則',
          formula: this.op + '(f/g) = (' + this.op + '(f)*g - f*' + this.op + '(g))/g^{2}',
          work: '設 f = ' + toDsl(left) + '，g = ' + toDsl(right),
          explanation: '兩個函數相除，使用商法則：子導母減母導子，分母平方。',
        });
        const du = this.derive(left);
        const dv = this.derive(right);
        const num: Expr = {
          kind: 'bin',
          op: '-',
          left: { kind: 'bin', op: '*', left: du, right },
          right: { kind: 'bin', op: '*', left, right: dv },
        };
        const den: Expr = { kind: 'bin', op: '^', left: right, right: numExpr(2) };
        const combo: Expr = { kind: 'bin', op: '/', left: num, right: den };
        this.add({
          title: '代入商法則',
          work: '(' + toDsl(du) + '*' + toDsl(right) + ' - ' + toDsl(left) + '*' + toDsl(dv) +
              ')/(' + toDsl(right) + ')^{2}',
          explanation: '把 f′ 和 g′ 代入商法則公式。',
        });
        return combo;
      }
      case '^': {
        // e^{u}：指數函數的導數
        if (sameStructure(left, exprE)) {
          this.add({
            title: '指數函數的導數',
            formula: this.op + '(e^{u}) = e^{u}*' + this.op + '(u)',
            work: this.op + '(e^{' + toDsl(right) + '}) = e^{' + toDsl(right) + '}*' +
                this.op + '(' + toDsl(right) + ')',
            explanation: 'e^{u} 的導数是 e^{u} 乘上內層函數的導數（鏈式法則）。',
          });
          const du = this.derive(right);
          return { kind: 'bin', op: '*', left: { kind: 'bin', op: '^', left: exprE, right }, right: du };
        }
        // a^{u}（a 為正常數）：指數函數的導數
        if (
          left.kind === 'num' &&
          !left.value.isZero &&
          !left.value.isOne &&
          left.value.sign > 0
        ) {
          this.add({
            title: '指數函數的導數',
            formula: this.op + '(' + toDsl(left) + '^{u}) = ' + toDsl(left) + '^{u}*ln(' +
                toDsl(left) + ')*' + this.op + '(u)',
            work: this.op + '(' + toDsl(left) + '^{' + toDsl(right) + '}) = ' + toDsl(left) +
                '^{' + toDsl(right) + '}*ln(' + toDsl(left) + ')*' + this.op + '(' + toDsl(right) + ')',
            explanation: 'a^{u} 的導数是 a^{u}·ln(a) 乘上內層函數的導數（鏈式法則）。',
          });
          const du = this.derive(right);
          return {
            kind: 'bin',
            op: '*',
            left: {
              kind: 'bin',
              op: '*',
              left: { kind: 'bin', op: '^', left, right },
              right: { kind: 'fn', name: 'ln', arg: left },
            },
            right: du,
          };
        }
        if (right.kind === 'num') {
          const n = right.value;
          if (sameStructure(left, varExpr(this.v))) {
            if (n.isOne) return numExpr(1); // d/dx[x] = 1
            this.add({
              title: '冪法則',
              formula: this.op + '(' + this.v + '^{n}) = n*' + this.v + '^{n-1}',
              work: this.op + '(' + toDsl(left) + '^{' + toDsl(right) + '}) = ' +
                  toDsl({ kind: 'num', value: n }) + '*' + toDsl(left) + '^{' + toDsl({ kind: 'num', value: n.sub(Rational.int(1)) }) + '}',
              explanation: '冪法則：指數掉下來乘到前面，指數減 1。這裡 n = ' + toDsl(right) + '。',
            });
            return {
              kind: 'bin',
              op: '*',
              left: { kind: 'num', value: n },
              right: { kind: 'bin', op: '^', left, right: { kind: 'num', value: n.sub(Rational.int(1)) } },
            };
          }
          this.add({
            title: '冪法則（廣義）＋鏈式法則',
            formula: this.op + '(u^{n}) = n*u^{n-1}*' + this.op + '(u)',
            work: '設 u = ' + toDsl(left) + '，n = ' + toDsl(right) +
                '。' + this.op + '(u^{n}) = n*u^{n-1}*' + this.op + '(u)',
            explanation: '底數不是 ' + this.v + ' 本身，要用廣義冪法則並乘上內層函數的導數（鏈式法則）。',
          });
          const du = this.derive(left);
          return {
            kind: 'bin',
            op: '*',
            left: {
              kind: 'bin',
              op: '*',
              left: { kind: 'num', value: n },
              right: { kind: 'bin', op: '^', left, right: { kind: 'num', value: n.sub(Rational.int(1)) } },
            },
            right: du,
          };
        }
        throw new UnsupportedFeature(
          '變數次冪（例如 x^{x}）暫不支持。可以用對數微分法：先兩邊取 ln 再微分。');
      }
    }
    return e;
  }

  private collectTerms(e: Expr, sign: number, out: STerm[]): void {
    if (e.kind === 'bin' && (e.op === '+' || e.op === '-')) {
      const sRight = e.op === '+' ? sign : -sign;
      this.collectTerms(e.left, sign, out);
      this.collectTerms(e.right, sRight, out);
    } else {
      out.push({ sign, expr: e });
    }
  }

  private buildSum(parts: Array<[number, Expr]>): Expr {
    let result: Expr | null = null;
    for (const [sign, value] of parts) {
      const neg = sign < 0;
      if (result == null) {
        result = neg ? { kind: 'neg', operand: value } : value;
      } else {
        result = { kind: 'bin', op: neg ? '-' : '+', left: result, right: value };
      }
    }
    return result ?? numExpr(0);
  }

  private deriveFn(name: string, arg: Expr): Expr {
    const u = toDsl(arg);
    const du = this.derive(arg);
    const op = this.op;
    switch (name) {
      case 'sin':
        this.add({
          title: '正弦函數的導數',
          formula: op + '(sin(u)) = cos(u)*' + op + '(u)',
          work: op + '(sin(' + u + ')) = cos(' + u + ')*' + op + '(' + u + ')',
          explanation: 'sin 的導数是 cos，再乘上內層函數的導數（鏈式法則）。',
        });
        return { kind: 'bin', op: '*', left: { kind: 'fn', name: 'cos', arg }, right: du };
      case 'cos':
        this.add({
          title: '餘弦函數的導數',
          formula: op + '(cos(u)) = -sin(u)*' + op + '(u)',
          work: op + '(cos(' + u + ')) = -sin(' + u + ')*' + op + '(' + u + ')',
          explanation: 'cos 的導数是 -sin，再乘上內層函數的導數（鏈式法則）。',
        });
        return { kind: 'neg', operand: { kind: 'bin', op: '*', left: { kind: 'fn', name: 'sin', arg }, right: du } };
      case 'tan':
        this.add({
          title: '正切函數的導數',
          formula: op + '(tan(u)) = sec(u)^{2}*' + op + '(u)',
          work: op + '(tan(' + u + ')) = sec(' + u + ')^{2}*' + op + '(' + u + ')',
          explanation: 'tan 的導数是 sec²，再乘上內層函數的導數（鏈式法則）。',
        });
        return { kind: 'bin', op: '*', left: { kind: 'bin', op: '^', left: { kind: 'fn', name: 'sec', arg }, right: numExpr(2) }, right: du };
      case 'sec':
        this.add({
          title: '正割函數的導數',
          formula: op + '(sec(u)) = sec(u)*tan(u)*' + op + '(u)',
          work: op + '(sec(' + u + ')) = sec(' + u + ')*tan(' + u + ')*' + op + '(' + u + ')',
          explanation: 'sec 的導数是 sec·tan，再乘上內層函數的導數（鏈式法則）。',
        });
        return { kind: 'bin', op: '*', left: { kind: 'bin', op: '*', left: { kind: 'fn', name: 'sec', arg }, right: { kind: 'fn', name: 'tan', arg } }, right: du };
      case 'csc':
        this.add({
          title: '餘割函數的導數',
          formula: op + '(csc(u)) = -csc(u)*cot(u)*' + op + '(u)',
          work: op + '(csc(' + u + ')) = -csc(' + u + ')*cot(' + u + ')*' + op + '(' + u + ')',
          explanation: 'csc 的導数是 -csc·cot，再乘上內層函數的導數（鏈式法則）。',
        });
        return { kind: 'neg', operand: { kind: 'bin', op: '*', left: { kind: 'bin', op: '*', left: { kind: 'fn', name: 'csc', arg }, right: { kind: 'fn', name: 'cot', arg } }, right: du } };
      case 'cot':
        this.add({
          title: '餘切函數的導數',
          formula: op + '(cot(u)) = -csc(u)^{2}*' + op + '(u)',
          work: op + '(cot(' + u + ')) = -csc(' + u + ')^{2}*' + op + '(' + u + ')',
          explanation: 'cot 的導数是 -csc²，再乘上內層函數的導數（鏈式法則）。',
        });
        return { kind: 'neg', operand: { kind: 'bin', op: '*', left: { kind: 'bin', op: '^', left: { kind: 'fn', name: 'csc', arg }, right: numExpr(2) }, right: du } };
      case 'sinh':
        this.add({
          title: '雙曲正弦的導數',
          formula: op + '(sinh(u)) = cosh(u)*' + op + '(u)',
          work: op + '(sinh(' + u + ')) = cosh(' + u + ')*' + op + '(' + u + ')',
          explanation: 'sinh 的導数是 cosh，再乘上內層函數的導數。',
        });
        return { kind: 'bin', op: '*', left: { kind: 'fn', name: 'cosh', arg }, right: du };
      case 'cosh':
        this.add({
          title: '雙曲餘弦的導數',
          formula: op + '(cosh(u)) = sinh(u)*' + op + '(u)',
          work: op + '(cosh(' + u + ')) = sinh(' + u + ')*' + op + '(' + u + ')',
          explanation: 'cosh 的導数是 sinh，再乘上內層函數的導數。',
        });
        return { kind: 'bin', op: '*', left: { kind: 'fn', name: 'sinh', arg }, right: du };
      case 'tanh':
        this.add({
          title: '雙曲正切的導數',
          formula: op + '(tanh(u)) = ' + op + '(u)/cosh(u)^{2}',
          work: op + '(tanh(' + u + ')) = ' + op + '(' + u + ')/cosh(' + u + ')^{2}',
          explanation: 'tanh 的導数是 sech² = 1/cosh²，再乘上內層函數的導數。',
        });
        return { kind: 'bin', op: '/', left: du, right: { kind: 'bin', op: '^', left: { kind: 'fn', name: 'cosh', arg }, right: numExpr(2) } };
      case 'ln':
        this.add({
          title: '自然對數的導數',
          formula: op + '(ln(u)) = ' + op + '(u)/u',
          work: op + '(ln(' + u + ')) = ' + op + '(' + u + ')/(' + u + ')',
          explanation: 'ln 的導数是 1/u，再乘上內層函數的導數（鏈式法則）。',
        });
        return { kind: 'bin', op: '/', left: du, right: arg };
      case 'sqrt':
        this.add({
          title: '平方根的導數',
          formula: op + '(sqrt(u)) = ' + op + '(u)/(2*sqrt(u))',
          work: op + '(sqrt(' + u + ')) = ' + op + '(' + u + ')/(2*sqrt(' + u + '))',
          explanation: '√u 即 u^{1/2}，用冪法則得到 1/(2√u)，再乘上內層函數的導數。',
        });
        return { kind: 'bin', op: '/', left: du, right: { kind: 'bin', op: '*', left: numExpr(2), right: { kind: 'fn', name: 'sqrt', arg } } };
      case 'abs':
        this.add({
          title: '絕對值的導數',
          formula: op + '(|u|) = u/|u|  (u ≠ 0)',
          work: op + '(|' + u + '|) = ' + u + '/|' + u + '|',
          explanation: '絕對值的導数是 u/|u|（即符號函數，u ≠ 0 時成立）。',
        });
        return { kind: 'bin', op: '/', left: arg, right: { kind: 'fn', name: 'abs', arg } };
      case 'arcsin':
        this.add({
          title: '反正弦的導數',
          formula: op + '(arcsin(u)) = ' + op + '(u)/sqrt(1-u^{2})',
          work: op + '(arcsin(' + u + ')) = ' + op + '(' + u + ')/sqrt(1-(' + u + ')^{2})',
          explanation: 'arcsin 的導数是 1/√(1-u²)，再乘上內層函數的導數。',
        });
        return { kind: 'bin', op: '/', left: du, right: { kind: 'fn', name: 'sqrt', arg: { kind: 'bin', op: '-', left: numExpr(1), right: { kind: 'bin', op: '^', left: arg, right: numExpr(2) } } } };
      case 'arccos':
        this.add({
          title: '反餘弦的導數',
          formula: op + '(arccos(u)) = -' + op + '(u)/sqrt(1-u^{2})',
          work: op + '(arccos(' + u + ')) = -' + op + '(' + u + ')/sqrt(1-(' + u + ')^{2})',
          explanation: 'arccos 的導数是 -1/√(1-u²)，再乘上內層函數的導數。',
        });
        return { kind: 'neg', operand: { kind: 'bin', op: '/', left: du, right: { kind: 'fn', name: 'sqrt', arg: { kind: 'bin', op: '-', left: numExpr(1), right: { kind: 'bin', op: '^', left: arg, right: numExpr(2) } } } } };
      case 'arctan':
        this.add({
          title: '反正切的導數',
          formula: op + '(arctan(u)) = ' + op + '(u)/(1+u^{2})',
          work: op + '(arctan(' + u + ')) = ' + op + '(' + u + ')/(1+(' + u + ')^{2})',
          explanation: 'arctan 的導数是 1/(1+u²)，再乘上內層函數的導數。',
        });
        return { kind: 'bin', op: '/', left: du, right: { kind: 'bin', op: '+', left: numExpr(1), right: { kind: 'bin', op: '^', left: arg, right: numExpr(2) } } };
      default:
        throw new UnsupportedFeature('暂不支持函數 ' + name + ' 的微分');
    }
  }
}
