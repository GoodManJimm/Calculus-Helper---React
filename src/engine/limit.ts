/// 極限計算機：支援直接代入、因式分解約分、洛必达法则。
/// 自 Flutter 版 lib/engine/limit.dart 移植。

import { Expr, numExpr, sameStructure, varExpr } from './expression';
import { Differentiator } from './derivative';
import { substituteVar, tryExactValue } from './evaluate';
import { UnsupportedFeature } from './parser';
import { toDsl, toPlain } from './printer';
import { Rational } from './rational';
import { simplify } from './simplify';
import { Solution, SolutionStep } from './solution';

interface LTerm {
  sign: number;
  expr: Expr;
}

export class LimitSolver {
  steps: SolutionStep[] = [];
  private depth = 0;

  solve(f: Expr, v: string, at: Expr): Solution {
    const q = 'lim_{' + v + '→' + toDsl(at) + '} (' + toDsl(f) + ')';

    // 先做結構性代入（不化簡），以便偵測 0/0 未定式
    const sub = substituteVar(f, v, at);

    // 檢查是否為 0/0
    if (sub.kind === 'bin' && sub.op === '/' && this.isZero(sub.left) && this.isZero(sub.right)) {
      return this.solveIndeterminate(f, v, at, q);
    }

    // 其他情况：尝试精确求值（含特殊角等）；化簡後再試一次
    const exact = tryExactValue(simplify(tryExactValue(sub) ?? sub)) ??
        simplify(tryExactValue(sub) ?? sub)!;
    this.steps.push({
      title: '直接代入',
      work: '把 ' + v + ' = ' + toDsl(at) + ' 代入：' + toDsl(exact),
      explanation: '函數在 ' + v + ' = ' + toDsl(at) + ' 附近有定義且連續，直接代入即可。',
    });
    return {
      questionDsl: q,
      answerDsl: toDsl(exact),
      answerPlain: 'lim (' + toPlain(f) + ') as ' + v + '→' + toPlain(at) + ' = ' + toPlain(exact),
      steps: this.steps,
    };
  }

  private isZero(e: Expr): boolean {
    const z = tryExactValue(e);
    return z != null && z.kind === 'num' && z.value.isZero;
  }

  private solveIndeterminate(f: Expr, v: string, at: Expr, q: string): Solution {
    if (this.depth >= 4) {
      throw new UnsupportedFeature('極限反復出現 0/0 未定式，超出自動處理範圍。');
    }
    this.depth++;

    // 尝试因式分解约分（要求 f 为分式且分子分母都是多项式）
    if (f.kind === 'bin' && f.op === '/') {
      const p = tryAsPolynomial(f.left, v);
      const qq = tryAsPolynomial(f.right, v);
      if (p != null && qq != null) {
        const atR = this.asRational(at);
        if (atR != null) {
          const pVal = evalPoly(p, atR);
          const qVal = evalPoly(qq, atR);
          if (pVal != null && qVal != null && pVal.isZero && qVal.isZero) {
            const p1 = synthesizeDivide(p, atR);
            const q1 = synthesizeDivide(qq, atR);
            if (p1 != null && q1 != null) {
              const f2 = simplify({ kind: 'bin', op: '/', left: polyToExpr(p1, v), right: polyToExpr(q1, v) });
              this.steps.push({
                title: '因式分解',
                work: toDsl(f.left) + ' = (' + v + ' - ' + toDsl(at) + ')*(' + toDsl(polyToExpr(p1, v)) +
                    '),  ' + toDsl(f.right) + ' = (' + v + ' - ' + toDsl(at) + ')*(' + toDsl(polyToExpr(q1, v)) + ')',
                explanation: '分子分母在 ' + v + ' = ' + toDsl(at) + ' 都等於 0，'
                    + '所以 (' + v + ' - ' + toDsl(at) + ') 是它們的公因式。用综合除法分解。',
              });
              this.steps.push({
                title: '約去公因式',
                work: 'frac{(' + v + ' - ' + toDsl(at) + ')·(' + toDsl(polyToExpr(p1, v)) + ')}{(' + v + ' - ' +
                    toDsl(at) + ')·(' + toDsl(polyToExpr(q1, v)) + ')} = frac{' + toDsl(polyToExpr(p1, v)) + '}{' +
                    toDsl(polyToExpr(q1, v)) + '}',
                explanation: '約去公因式 (' + v + ' - ' + toDsl(at) + ') 後，函數在該點等價於新分式。',
              });
              return this.solve(f2, v, at);
            }
          }
        }
      }
    }

    // 洛必达法则
    if (f.kind === 'bin' && f.op === '/') {
      const fp = new Differentiator(v, new Set(), true).differentiate(f.left);
      const gp = new Differentiator(v, new Set(), true).differentiate(f.right);
      this.steps.push({
        title: "洛必达法则（L'Hospital）",
        formula: 'lim_{x→a} frac{f}{g} = lim_{x→a} frac{ddx(f)}{ddx(g)}',
        work: '分子分母別微分：ddx(' + toDsl(f.left) + ') = ' + toDsl(fp) +
            '，ddx(' + toDsl(f.right) + ') = ' + toDsl(gp),
        explanation: '這是 0/0 未定式，且分子分母都可微分，使用洛必达法则：'
            + '極限等於導數之比的極限（如果存在）。',
      });
      return this.solve(simplify({ kind: 'bin', op: '/', left: fp, right: gp }), v, at);
    }

    throw new UnsupportedFeature(
        '這是 0/0 未定式，但無法用因式分解或洛必达法则自動處理。');
  }

  private asRational(e: Expr): Rational | null {
    const z = tryExactValue(e);
    if (z != null && z.kind === 'num') return z.value;
    return null;
  }
}

/// 把多项式表达式的系数按次数降序排列：[c_n, ..., c_1, c_0]。
/// 若 e 不是 v 的多项式则返回 null。
export function tryAsPolynomial(e: Expr, v: string): Rational[] | null {
  const terms: LTerm[] = [];
  collectTerms(e, 1, terms);
  const coeffs = new Map<number, Rational>();
  for (const t of terms) {
    const extracted = termAsPoly(t.expr, v);
    if (extracted == null) return null;
    for (const [key, value] of extracted) {
      coeffs.set(key, (coeffs.get(key) ?? Rational.int(0)).add(value.mul(Rational.int(t.sign))));
    }
  }
  if (coeffs.size === 0) return [Rational.int(0)];
  let maxDeg = -Infinity;
  for (const k of coeffs.keys()) if (k > maxDeg) maxDeg = k;
  const result: Rational[] = [];
  for (let d = maxDeg; d >= 0; d--) {
    result.push(coeffs.get(d) ?? Rational.int(0));
  }
  return result;
}

function collectTerms(e: Expr, sign: number, out: LTerm[]): void {
  if (e.kind === 'bin' && (e.op === '+' || e.op === '-')) {
    const sRight = e.op === '+' ? sign : -sign;
    collectTerms(e.left, sign, out);
    collectTerms(e.right, sRight, out);
  } else {
    out.push({ sign, expr: e });
  }
}

/// 把单项提取为 {次数: 系数}；失败返回 null。
function termAsPoly(t: Expr, v: string): Map<number, Rational> | null {
  let e = t;
  let sign = 1;
  if (e.kind === 'neg') {
    sign = -1;
    e = e.operand;
  }
  if (e.kind === 'num') {
    const m = new Map<number, Rational>();
    m.set(0, e.value.mul(Rational.int(sign)));
    return m;
  }
  // 分离数字系数
  let coef = Rational.int(sign);
  const rest: Expr[] = [];
  const scan = (x: Expr): void => {
    if (x.kind === 'bin' && x.op === '*') {
      scan(x.left);
      scan(x.right);
    } else if (x.kind === 'num') {
      coef = coef.mul(x.value);
    } else {
      rest.push(x);
    }
  };
  scan(e);
  if (rest.length === 0) {
    const m = new Map<number, Rational>();
    m.set(0, coef);
    return m;
  }
  if (rest.length > 1) return null;
  const body = rest[0];
  if (sameStructure(body, varExpr(v))) {
    const m = new Map<number, Rational>();
    m.set(1, coef);
    return m;
  }
  if (body.kind === 'bin' && body.op === '^' && sameStructure(body.left, varExpr(v)) && body.right.kind === 'num') {
    const n = (body.right as { kind: 'num'; value: Rational }).value;
    if (n.isInteger && n.sign >= 0) {
      const m = new Map<number, Rational>();
      m.set(Math.trunc(n.toDouble()), coef);
      return m;
    }
    return null;
  }
  return null;
}

/// 综合除法：用 (x - a) 除多项式（系数降序）。整除时返回商的系数。
export function synthesizeDivide(coeffsDesc: Rational[], a: Rational): Rational[] | null {
  if (coeffsDesc.length <= 1) return null; // 常数多项式不能被一次式整除（除非余0）
  const n = coeffsDesc.length - 1; // 次数
  const quotient: Rational[] = [];
  let b = coeffsDesc[0];
  quotient.push(b);
  for (let i = 1; i <= n; i++) {
    b = coeffsDesc[i].add(a.mul(b));
    if (i < n) quotient.push(b);
  }
  // b 此时为余数
  if (!b.isZero) return null;
  return quotient;
}

export function evalPoly(coeffsDesc: Rational[], at: Rational): Rational {
  // Horner 法
  let result = Rational.int(0);
  for (const c of coeffsDesc) {
    result = result.mul(at).add(c);
  }
  return result;
}

/// 把降序系数转回表达式。
export function polyToExpr(coeffsDesc: Rational[], v: string): Expr {
  const n = coeffsDesc.length - 1;
  let result: Expr | null = null;
  for (let i = 0; i < coeffsDesc.length; i++) {
    const c = coeffsDesc[i];
    if (c.isZero) continue;
    const deg = n - i;
    const neg = c.isNegative;
    const mag = neg ? c.negate() : c;
    let piece: Expr;
    if (deg === 0) {
      piece = { kind: 'num', value: mag };
    } else if (deg === 1) {
      piece = mag.isOne ? varExpr(v) : { kind: 'bin', op: '*', left: { kind: 'num', value: mag }, right: varExpr(v) };
    } else {
      const pw: Expr = { kind: 'bin', op: '^', left: varExpr(v), right: { kind: 'num', value: Rational.int(deg) } };
      piece = mag.isOne ? pw : { kind: 'bin', op: '*', left: { kind: 'num', value: mag }, right: pw };
    }
    if (result == null) {
      result = neg ? { kind: 'neg', operand: piece } : piece;
    } else {
      result = { kind: 'bin', op: neg ? '-' : '+', left: result, right: piece };
    }
  }
  return result ?? numExpr(0);
}
