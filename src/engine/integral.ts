/// 積分引擎：計算不定積分／定積分，並記錄逐步驟的解題過程。
/// 自 Flutter 版 lib/engine/integral.dart 移植。
///
/// 支援：直接積分表、和差線性性質、換元法（u-substitution）、
/// 分部積分（integration by parts）、定積分計算。

import {
  Expr,
  exprE,
  numExpr,
  sameStructure,
  varExpr,
  variables,
} from './expression';
import { Differentiator } from './derivative';
import { evaluateNumeric, substituteVar, tryExactValue } from './evaluate';
import { UnsupportedFeature } from './parser';
import { toDsl, toPlain } from './printer';
import { Rational } from './rational';
import { simplify } from './simplify';
import { Solution, SolutionStep } from './solution';

interface ITerm {
  sign: number;
  expr: Expr;
}

interface Atom {
  base: Expr;
  exp: Rational;
}

interface Factors {
  coef: Rational;
  atoms: Atom[];
}

interface RuleHit {
  anti: Expr;
  title: string;
  formula?: string | null;
  explanation: string;
}

export class Integrator {
  steps: SolutionStep[] = [];

  /// 求 e 對 v 的不定積分（不含 +C），結果已化簡。
  antiderivative(e: Expr, v: string): Expr {
    const norm = simplify(e);
    return simplify(this.integrate(norm, v));
  }

  /// 建立不定積分的完整解答。
  solveIndefinite(e: Expr, v: string): Solution {
    const norm = simplify(e);
    const anti = simplify(this.integrate(norm, v));
    const q = 'int (' + toDsl(norm) + ') d' + v;
    const a = q + ' = ' + toDsl(anti) + ' + C';
    return {
      questionDsl: q,
      answerDsl: a,
      answerPlain: '∫(' + toPlain(norm) + ')d' + v + ' = ' + toPlain(anti) + ' + C',
      steps: this.steps,
      note: 'C 為積分常數。',
    };
  }

  /// 建立定積分的完整解答。
  solveDefinite(e: Expr, v: string, lower: Expr, upper: Expr): Solution {
    const norm = simplify(e);
    const anti = simplify(this.integrate(norm, v));
    const subU = simplify(substituteVar(anti, v, upper));
    const subL = simplify(substituteVar(anti, v, lower));

    this.steps.push({
      title: '微積分基本定理',
      formula: 'int_{a}^{b}f(x)dx = F(b) - F(a)',
      work: 'F(x) = ' + toDsl(anti) + '.  F(' + toDsl(upper) + ') - F(' + toDsl(lower) +
          ') = ' + toDsl(subU) + ' - ' + toDsl(subL),
      explanation: '先求出不定積分 F(x)，再代入上、下限相減。',
    });

    const eu = tryExactValue(subU);
    const el = tryExactValue(subL);
    let answerExpr: Expr;
    let note: string | null = null;
    if (eu != null && eu.kind === 'num' && el != null && el.kind === 'num') {
      const val = eu.value.sub(el.value);
      this.steps.push({
        title: '計算結果',
        work: toDsl(subU) + ' - ' + toDsl(subL) + ' = ' + toDsl({ kind: 'num', value: val }),
        explanation: '代入上、下限計算，得到精確值。',
      });
      answerExpr = { kind: 'num', value: val };
      if (!val.isInteger) note = '精確值為 ' + val.toString() + '。';
    } else {
      answerExpr = { kind: 'bin', op: '-', left: subU, right: subL };
      const nu = evaluateNumeric(subU);
      const nl = evaluateNumeric(subL);
      if (nu != null && nl != null) {
        note = '精確值為 ' + toDsl(answerExpr) + ' ≈ ' + (nu - nl).toFixed(4) + '。';
      } else {
        note = '此積分無法自動化成簡潔的數字。';
      }
    }

    const q = 'int_{' + toDsl(lower) + '}^{' + toDsl(upper) + '} (' + toDsl(norm) + ') d' + v;
    return {
      questionDsl: q,
      answerDsl: q + ' = ' + toDsl(answerExpr),
      answerPlain: '∫ from ' + toPlain(lower) + ' to ' + toPlain(upper) + ' of (' +
          toPlain(norm) + ') d' + v + ' = ' + toPlain(answerExpr),
      steps: this.steps,
      note,
    };
  }

  // ================= 核心遞迴 =================

  private integrate(e: Expr, v: string): Expr {
    // 1) 和差法則（線性性質）
    const terms: ITerm[] = [];
    this.collectTerms(e, 1, terms);
    if (terms.length >= 2) {
      const workParts: string[] = [];
      for (let i = 0; i < terms.length; i++) {
        const t = terms[i];
        const prefix = i === 0
          ? (t.sign < 0 ? '-' : '')
          : (t.sign < 0 ? ' - ' : ' + ');
        workParts.push(prefix + 'int (' + toDsl(t.expr) + ') d' + v);
      }
      this.steps.push({
        title: '和差法則（線性性質）',
        formula: 'int(f ± g)dx = int(f)dx ± int(g)dx',
        work: 'int (' + toDsl(e) + ') d' + v + ' = ' + workParts.join(''),
        explanation: '和（差）的積分等於各自積分的和（差），可以逐項積分。',
      });
      const parts: Array<[number, Expr]> = [];
      for (const t of terms) {
        parts.push([t.sign, this.integrate(t.expr, v)]);
      }
      return this.buildSignedSum(parts);
    }

    // 2) 換元法
    const us = this.tryUSub(e, v);
    if (us != null) return us;

    // 3) 常數倍法則
    if (e.kind === 'bin' && e.op === '*' && (e.left.kind === 'num' || e.right.kind === 'num')) {
      const cNum = e.left.kind === 'num' ? (e.left as Expr & { kind: 'num' }) : (e.right as Expr & { kind: 'num' });
      const c = cNum.value;
      const f = cNum === e.left ? e.right : e.left;
      if (!c.isOne) {
        this.steps.push({
          title: '常數倍法則',
          formula: 'int(c*f)dx = c*int(f)dx',
          work: 'int (' + toDsl(e) + ') d' + v + ' = ' + toDsl({ kind: 'num', value: c }) +
              ' * int (' + toDsl(f) + ') d' + v,
          explanation: '常數係數 ' + toDsl({ kind: 'num', value: c }) + ' 可以拿到積分號外面。',
        });
      }
      const anti = this.integrate(f, v);
      return c.isOne ? anti : { kind: 'bin', op: '*', left: { kind: 'num', value: c }, right: anti };
    }

    // 4) 直接積分表
    const hit = this.directRule(e, v);
    if (hit != null) {
      this.steps.push({
        title: hit.title,
        formula: hit.formula,
        work: 'int (' + toDsl(e) + ') d' + v + ' = ' + toDsl(hit.anti),
        explanation: hit.explanation,
      });
      return hit.anti;
    }

    // 5) 分部積分
    const bp = this.tryByParts(e, v);
    if (bp != null) return bp;

    throw new UnsupportedFeature(
        '找不到 (' + toPlain(e) + ') 的初等原函數。本計算機支援基本積分表、換元法與分部積分；'
        + '更複雜的積分（例如含 e^{x^{2}}、sin(x^{2}) 等）超出範圍。');
  }

  private collectTerms(e: Expr, sign: number, out: ITerm[]): void {
    if (e.kind === 'bin' && (e.op === '+' || e.op === '-')) {
      const sRight = e.op === '+' ? sign : -sign;
      this.collectTerms(e.left, sign, out);
      this.collectTerms(e.right, sRight, out);
    } else {
      out.push({ sign, expr: e });
    }
  }

  private buildSignedSum(parts: Array<[number, Expr]>): Expr {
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

  // ================= 換元法 =================

  private tryUSub(e: Expr, v: string): Expr | null {
    // 收集所有含 v 的子表達式作為候選的 u
    const candidates: Expr[] = [];
    const collect = (x: Expr): void => {
      for (const child of this.childrenOf(x)) {
        if (variablesOf(child).has(v)) {
          candidates.push(child);
          collect(child);
        }
      }
    };
    collect(e);

    for (const g of candidates) {
      if (sameStructure(g, varExpr(v))) continue; // u = x 本身沒有意義
      const gp = new Differentiator(v, new Set(), true).differentiate(g);
      const fac = this.factorize(e);
      if (fac == null) continue;

      for (let j = -1; j < fac.atoms.length; j++) {
        // B = 係數 × 第 j 個原子（j = -1 表示不選原子）
        let b: Expr;
        if (j === -1) {
          b = { kind: 'num', value: fac.coef };
        } else {
          const a = fac.atoms[j];
          const basePow: Expr = a.exp.isOne ? a.base : { kind: 'bin', op: '^', left: a.base, right: { kind: 'num', value: a.exp } };
          b = fac.coef.isOne ? basePow : { kind: 'bin', op: '*', left: { kind: 'num', value: fac.coef }, right: basePow };
        }
        const ratio = simplify({ kind: 'bin', op: '/', left: b, right: gp });
        if (ratio.kind === 'num' && !ratio.value.isZero) {
          const c = ratio.value;
          // A = 其余原子的積
          let aExpr: Expr | null = null;
          for (let k = 0; k < fac.atoms.length; k++) {
            if (k === j) continue;
            const a = fac.atoms[k];
            const basePow: Expr = a.exp.isOne ? a.base : { kind: 'bin', op: '^', left: a.base, right: { kind: 'num', value: a.exp } };
            aExpr = aExpr == null ? basePow : { kind: 'bin', op: '*', left: aExpr, right: basePow };
          }
          // 檢查 A 是否只含 u（即為 g 的函數）
          const aU = this.replaceSub(aExpr ?? numExpr(1), g, varExpr('u'));
          if (variablesOf(aU).has(v)) continue;

          // 對 u 積分，再代回
          const fU = this.integrate(aU, 'u');
          const fG = this.replaceSub(fU, varExpr('u'), g);
          const result = c.isOne ? fG : simplify({ kind: 'bin', op: '*', left: { kind: 'num', value: c }, right: fG });

          this.steps.push({
            title: '換元法（u-substitution）',
            formula: 'int f(g(x))*ddx(g(x))dx = int f(u)du',
            work: '設 u = ' + toDsl(g) + '，則 du = ' + toDsl(gp) + ' dx。'
                + '原式 = ' + (c.isOne ? '' : toDsl({ kind: 'num', value: c }) + ' * ') + 'int (' + toDsl(aU) + ') du',
            explanation: '被積函數中包含 ' + toDsl(g) + ' 及其導數（相差一個常數倍），'
                + '因此設 u = ' + toDsl(g) + ' 把積分簡化為對 u 的積分。',
          });
          this.steps.push({
            title: '代回變數',
            work: toDsl(fU) + ' = ' + toDsl(fG) + '   （u = ' + toDsl(g) + '）',
            explanation: '把 u 換回 ' + toDsl(g) + '，得到對 ' + v + ' 的原函數。',
          });
          return simplify(result);
        }
      }
    }
    return null;
  }

  private childrenOf(e: Expr): Expr[] {
    switch (e.kind) {
      case 'num':
      case 'const':
      case 'var':
        return [];
      case 'neg':
        return [e.operand];
      case 'fn':
        return [e.arg];
      case 'bin':
        return [e.left, e.right];
    }
  }

  /// 把 e 中與 target 結構相同的子樹替換為 replacement。
  private replaceSub(e: Expr, target: Expr, replacement: Expr): Expr {
    if (sameStructure(e, target)) return replacement;
    switch (e.kind) {
      case 'num':
      case 'const':
      case 'var':
        return e;
      case 'neg':
        return { kind: 'neg', operand: this.replaceSub(e.operand, target, replacement) };
      case 'fn':
        return { kind: 'fn', name: e.name, arg: this.replaceSub(e.arg, target, replacement) };
      case 'bin':
        return {
          kind: 'bin',
          op: e.op,
          left: this.replaceSub(e.left, target, replacement),
          right: this.replaceSub(e.right, target, replacement),
        };
    }
  }

  // ================= 因式分解（供換元/分部使用） =================

  private factorize(e: Expr): Factors | null {
    let coef = Rational.int(1);
    const atoms: Atom[] = [];

    const walk = (x: Expr): boolean => {
      if (x.kind === 'num') {
        coef = coef.mul(x.value);
        return true;
      }
      if (x.kind === 'var' || x.kind === 'const' || x.kind === 'fn') {
        this.addAtom(atoms, x, Rational.int(1));
        return true;
      }
      if (x.kind === 'bin' && x.op === '^') {
        if (x.right.kind === 'num') {
          this.addAtom(atoms, x.left, (x.right as { kind: 'num'; value: Rational }).value);
        } else {
          // 變數次冪（如 e^{2x}）整個視為一個原子
          this.addAtom(atoms, x, Rational.int(1));
        }
        return true;
      }
      if (x.kind === 'bin' && x.op === '*') return walk(x.left) && walk(x.right);
      if (x.kind === 'bin' && x.op === '/') {
        if (!walk(x.left)) return false;
        const df = this.factorize(x.right);
        if (df == null || df.coef.isZero) return false;
        coef = coef.div(df.coef);
        for (const a of df.atoms) {
          this.addAtom(atoms, a.base, a.exp.negate());
        }
        return true;
      }
      if (x.kind === 'neg') {
        coef = coef.negate();
        return walk(x.operand);
      }
      return false; // 含和差的表達式無法分解為積
    };

    if (!walk(e)) return null;
    return { coef, atoms };
  }

  private addAtom(atoms: Atom[], base: Expr, exp: Rational): void {
    for (const a of atoms) {
      if (sameStructure(a.base, base)) {
        const idx = atoms.indexOf(a);
        atoms[idx] = { base: a.base, exp: a.exp.add(exp) };
        return;
      }
    }
    atoms.push({ base, exp });
  }

  // ================= 直接積分表 =================

  private directRule(e: Expr, v: string): RuleHit | null {
    const vv = varExpr(v);

    // 常數
    if (e.kind === 'num' || e.kind === 'const') {
      return {
        anti: { kind: 'bin', op: '*', left: e, right: vv },
        title: '常數的積分',
        formula: 'int(c)dx = c*x + C',
        explanation: '常數 ' + toDsl(e) + ' 的積分是 ' + toDsl(e) + '·' + v + '。',
      };
    }

    // 冪法則
    if (sameStructure(e, vv)) {
      return {
        anti: { kind: 'bin', op: '/', left: { kind: 'bin', op: '^', left: vv, right: numExpr(2) }, right: numExpr(2) },
        title: '冪法則（積分）',
        formula: 'int(x^{n})dx = x^{n+1}/(n+1) + C   (n ≠ -1)',
        explanation: '这里 n = 1：指數加 1，再除以新指數。',
      };
    }
    if (e.kind === 'bin' && e.op === '^' && sameStructure(e.left, vv) && e.right.kind === 'num') {
      const n = (e.right as { kind: 'num'; value: Rational }).value;
      if (!n.equals(Rational.int(-1))) {
        const n1 = n.add(Rational.int(1));
        return {
          anti: { kind: 'bin', op: '/', left: { kind: 'bin', op: '^', left: vv, right: { kind: 'num', value: n1 } }, right: { kind: 'num', value: n1 } },
          title: '冪法則（積分）',
          formula: 'int(x^{n})dx = x^{n+1}/(n+1) + C   (n ≠ -1)',
          explanation: '这里 n = ' + toDsl(e.right) + '：指數加 1 變成 ' + toDsl({ kind: 'num', value: n1 }) +
              '，再除以 ' + toDsl({ kind: 'num', value: n1 }) + '。注意 n ≠ -1（n = -1 時用 1/x 的公式）。',
        };
      }
    }

    // 倒數形式：1/x、1/√(1-x²)、1/(1+x²)
    const rec = this.reciprocalBase(e);
    if (rec != null) {
      if (sameStructure(rec, vv)) {
        return {
          anti: { kind: 'fn', name: 'ln', arg: { kind: 'fn', name: 'abs', arg: vv } },
          title: '倒數的積分',
          formula: 'int(1/x)dx = ln|x| + C',
          explanation: '1/x 是 x^{-1}，冪法則不適用（n = -1），直接用此公式。',
        };
      }
      const oneMinusV2 = simplify({ kind: 'bin', op: '-', left: numExpr(1), right: { kind: 'bin', op: '^', left: vv, right: numExpr(2) } });
      if (sameStructure(rec, oneMinusV2)) {
        return {
          anti: { kind: 'fn', name: 'arcsin', arg: vv },
          title: '反正弦型的積分',
          formula: 'int(1/sqrt(1-x^{2}))dx = arcsin(x) + C',
          explanation: '這是 arcsin 的導數形式。',
        };
      }
      const onePlusV2 = simplify({ kind: 'bin', op: '+', left: numExpr(1), right: { kind: 'bin', op: '^', left: vv, right: numExpr(2) } });
      if (sameStructure(rec, onePlusV2)) {
        return {
          anti: { kind: 'fn', name: 'arctan', arg: vv },
          title: '反正切型的積分',
          formula: 'int(1/(1+x^{2}))dx = arctan(x) + C',
          explanation: '這是 arctan 的導數形式。',
        };
      }
    }

    // 三角函數（引數必須正好是 v）
    if (e.kind === 'fn' && sameStructure(e.arg, vv)) {
      switch (e.name) {
        case 'sin':
          return {
            anti: { kind: 'neg', operand: { kind: 'fn', name: 'cos', arg: vv } },
            title: '正弦的積分',
            formula: 'int(sin(x))dx = -cos(x) + C',
            explanation: 'cos 的導數是 -sin，所以 sin 的積分是 -cos。',
          };
        case 'cos':
          return {
            anti: { kind: 'fn', name: 'sin', arg: vv },
            title: '餘弦的積分',
            formula: 'int(cos(x))dx = sin(x) + C',
            explanation: 'sin 的導數是 cos，所以 cos 的積分是 sin。',
          };
        case 'tan':
          return {
            anti: { kind: 'neg', operand: { kind: 'fn', name: 'ln', arg: { kind: 'fn', name: 'abs', arg: { kind: 'fn', name: 'cos', arg: vv } } } },
            title: '正切的積分',
            formula: 'int(tan(x))dx = -ln|cos(x)| + C',
            explanation: 'tan = sin/cos，用換元法可得此結果。',
          };
        case 'sec':
          return {
            anti: { kind: 'fn', name: 'ln', arg: { kind: 'fn', name: 'abs', arg: { kind: 'bin', op: '+', left: { kind: 'fn', name: 'sec', arg: vv }, right: { kind: 'fn', name: 'tan', arg: vv } } } },
            title: '正割的積分',
            formula: 'int(sec(x))dx = ln|sec(x) + tan(x)| + C',
            explanation: '這是 sec 的標準積分公式。',
          };
        case 'csc':
          return {
            anti: { kind: 'neg', operand: { kind: 'fn', name: 'ln', arg: { kind: 'fn', name: 'abs', arg: { kind: 'bin', op: '+', left: { kind: 'fn', name: 'csc', arg: vv }, right: { kind: 'fn', name: 'cot', arg: vv } } } } },
            title: '餘割的積分',
            formula: 'int(csc(x))dx = -ln|csc(x) + cot(x)| + C',
            explanation: '這是 csc 的標準積分公式。',
          };
        case 'cot':
          return {
            anti: { kind: 'fn', name: 'ln', arg: { kind: 'fn', name: 'abs', arg: { kind: 'fn', name: 'sin', arg: vv } } },
            title: '餘切的積分',
            formula: 'int(cot(x))dx = ln|sin(x)| + C',
            explanation: 'cot = cos/sin，用換元法可得此結果。',
          };
        case 'sinh':
          return {
            anti: { kind: 'fn', name: 'cosh', arg: vv },
            title: '雙曲正弦的積分',
            formula: 'int(sinh(x))dx = cosh(x) + C',
            explanation: 'cosh 的導數是 sinh。',
          };
        case 'cosh':
          return {
            anti: { kind: 'fn', name: 'sinh', arg: vv },
            title: '雙曲餘弦的積分',
            formula: 'int(cosh(x))dx = sinh(x) + C',
            explanation: 'sinh 的導數是 cosh。',
          };
        case 'tanh':
          return {
            anti: { kind: 'fn', name: 'ln', arg: { kind: 'fn', name: 'cosh', arg: vv } },
            title: '雙曲正切的積分',
            formula: 'int(tanh(x))dx = ln(cosh(x)) + C',
            explanation: 'tanh = sinh/cosh，cosh 的導數是 sinh，用換元法可得此結果。',
          };
        default:
          break;
      }
    }

    // sec²、csc²
    if (e.kind === 'bin' && e.op === '^' && e.right.kind === 'num' &&
        (e.right as { kind: 'num'; value: Rational }).value.equals(Rational.int(2)) && e.left.kind === 'fn') {
      const f = e.left as { kind: 'fn'; name: string; arg: Expr };
      if (sameStructure(f.arg, vv)) {
        if (f.name === 'sec') {
          return {
            anti: { kind: 'fn', name: 'tan', arg: vv },
            title: 'sec² 的積分',
            formula: 'int(sec(x)^{2})dx = tan(x) + C',
            explanation: 'tan 的導數是 sec²。',
          };
        }
        if (f.name === 'csc') {
          return {
            anti: { kind: 'neg', operand: { kind: 'fn', name: 'cot', arg: vv } },
            title: 'csc² 的積分',
            formula: 'int(csc(x)^{2})dx = -cot(x) + C',
            explanation: 'cot 的導數是 -csc²。',
          };
        }
      }
    }

    // sec·tan、csc·cot 的積
    const fac = this.factorize(e);
    if (fac != null && fac.coef.isOne && fac.atoms.length === 2) {
      const a0 = fac.atoms[0].base;
      const a1 = fac.atoms[1].base;
      const isFn = (x: Expr, name: string): boolean =>
        x.kind === 'fn' && x.name === name && sameStructure(x.arg, vv);
      if ((isFn(a0, 'sec') && isFn(a1, 'tan')) || (isFn(a0, 'tan') && isFn(a1, 'sec'))) {
        return {
          anti: { kind: 'fn', name: 'sec', arg: vv },
          title: 'sec·tan 的積分',
          formula: 'int(sec(x)*tan(x))dx = sec(x) + C',
          explanation: 'sec 的導數是 sec·tan。',
        };
      }
      if ((isFn(a0, 'csc') && isFn(a1, 'cot')) || (isFn(a0, 'cot') && isFn(a1, 'csc'))) {
        return {
          anti: { kind: 'neg', operand: { kind: 'fn', name: 'csc', arg: vv } },
          title: 'csc·cot 的積分',
          formula: 'int(csc(x)*cot(x))dx = -csc(x) + C',
          explanation: 'csc 的導數是 -csc·cot。',
        };
      }
    }

    // e^v、a^v
    if (e.kind === 'bin' && e.op === '^' && sameStructure(e.right, vv)) {
      if (sameStructure(e.left, exprE)) {
        return {
          anti: e,
          title: '自然指數的積分',
          formula: 'int(e^{x})dx = e^{x} + C',
          explanation: 'e^{x} 的導數還是 e^{x}，所以積分也是它自己。',
        };
      }
      if (e.left.kind === 'num') {
        const a = (e.left as { kind: 'num'; value: Rational }).value;
        if (!a.isZero && !a.isOne && a.sign > 0) {
          return {
            anti: { kind: 'bin', op: '/', left: e, right: { kind: 'fn', name: 'ln', arg: e.left } },
            title: '指數函數的積分',
            formula: 'int(a^{x})dx = a^{x}/ln(a) + C',
            explanation: 'a^{x} 的導數是 a^{x}·ln(a)，所以積分要除以 ln(a)。',
          };
        }
      }
    }

    return null;
  }

  /// 如果 e 是 1/b 的形式（分數或 -1 次冪），返回 b；否則返回 null。
  private reciprocalBase(e: Expr): Expr | null {
    if (e.kind === 'bin' && e.op === '/' && e.left.kind === 'num' && (e.left as { kind: 'num'; value: Rational }).value.isOne) {
      return e.right;
    }
    if (e.kind === 'bin' && e.op === '^' && e.right.kind === 'num' &&
        (e.right as { kind: 'num'; value: Rational }).value.equals(Rational.int(-1))) {
      return e.left;
    }
    return null;
  }

  // ================= 分部積分 =================

  private tryByParts(e: Expr, v: string): Expr | null {
    const fac = this.factorize(e);
    if (fac == null) return null;

    // 模式 A：u = 對數／反三角函數，dv = 其余部分
    // 模式 B：u = 多項式（cx^{n}），dv = e^{x}／a^{x}／sin／cos
    let uExpr: Expr | null = null;
    let dvExpr: Expr | null = null;

    // 收集 v 的冪部分
    const vPowExps: Rational[] = [];
    const others: Atom[] = [];
    let hasV = false;
    for (const a of fac.atoms) {
      if (sameStructure(a.base, varExpr(v))) {
        hasV = true;
        vPowExps.push(a.exp);
      } else {
        others.push(a);
      }
    }

    // 模式 A：others 中恰有一個對數／反三角函數（引數為 v）
    if (others.length === 1) {
      const o = others[0].base;
      if (o.kind === 'fn' && new Set(['ln', 'arcsin', 'arccos', 'arctan']).has(o.name) &&
          sameStructure(o.arg, varExpr(v))) {
        uExpr = o;
        // dv = 係數 × 其余部分（这里没有别的原子，dv = coef）
        dvExpr = fac.coef.isOne ? numExpr(1) : { kind: 'num', value: fac.coef };
      }
    }

    // 模式 B：u = coef * v^{Σexp}（Σexp ≥ 1），dv = 單一的 e^{v}/a^{v}/sin/cos
    if (uExpr == null && hasV && others.length === 1) {
      let totalExp = Rational.int(0);
      for (const b of vPowExps) totalExp = totalExp.add(b);
      if (!totalExp.isZero) {
        const t = others[0].base;
        const tExp = others[0].exp;
        if (tExp.isOne) {
          const isSimpleDv = t.kind === 'bin' && t.op === '^' && sameStructure(t.right, varExpr(v)) &&
              (sameStructure(t.left, exprE) || (t.left.kind === 'num' && !((t.left as { kind: 'num'; value: Rational }).value.isOne)));
          const isTrigDv = t.kind === 'fn' &&
              new Set(['sin', 'cos']).has(t.name) &&
              sameStructure(t.arg, varExpr(v));
          if (isSimpleDv || isTrigDv) {
            uExpr = (fac.coef.isOne && totalExp.isOne)
              ? varExpr(v)
              : (totalExp.isOne
                  ? { kind: 'bin', op: '*', left: { kind: 'num', value: fac.coef }, right: varExpr(v) }
                  : simplify({ kind: 'bin', op: '*', left: { kind: 'num', value: fac.coef }, right: { kind: 'bin', op: '^', left: varExpr(v), right: { kind: 'num', value: totalExp } } }));
            dvExpr = t;
          }
        }
      }
    }

    if (uExpr == null || dvExpr == null) return null;

    // 檢查 dv 可積（直接積分表）
    const dvHit = this.directRule(dvExpr, v);
    if (dvHit == null) return null;

    const du = new Differentiator(v, new Set(), true).differentiate(uExpr);
    const vInt = dvHit.anti;
    const inner = simplify({ kind: 'bin', op: '*', left: vInt, right: du });
    const innerAnti = this.integrate(inner, v);
    const result = simplify({ kind: 'bin', op: '-', left: { kind: 'bin', op: '*', left: uExpr, right: vInt }, right: innerAnti });

    this.steps.push({
      title: '分部積分（integration by parts）',
      formula: 'int(u dv) = u*v - int(v du)',
      work: '設 u = ' + toDsl(uExpr) + '，dv = ' + toDsl(dvExpr) + ' d' + v +
          '。則 du = ' + toDsl(du) + ' d' + v + '，v = ' + toDsl(vInt) +
          '。原式 = ' + toDsl(uExpr) + '*' + toDsl(vInt) + ' - int (' + toDsl(inner) + ') d' + v,
      explanation: '兩個不同類型的函數相乘（多項式 × 指數／三角，或對數／反三角 × 其他），'
          + '使用分部積分公式，把積分轉化為較簡單的形式。',
    });
    return result;
  }
}

function variablesOf(e: Expr): Set<string> {
  return variables(e);
}
