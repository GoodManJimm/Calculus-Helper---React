/// 隱函數微分：給定一方程（如 x^{2} + y^{2} = 1），求 dy/dx 或 dx/dy。
/// 自 Flutter 版 lib/engine/implicit.dart 移植。
///
/// 做法：兩邊同時對自變數微分（因變數視為函數，用鏈式法則乘上 dy/dx），
/// 然后把含 dy/dx 的項移到一邊，提出公因子並解出。

import { Expr, numExpr, sameStructure, varExpr, variables } from './expression';
import { Differentiator } from './derivative';
import { ParseException, UnsupportedFeature } from './parser';
import { toDsl, toPlain } from './printer';
import { Rational } from './rational';
import { simplify } from './simplify';
import { Solution, SolutionStep } from './solution';

export function implicitDifferentiate(lhs: Expr, rhs: Expr, dxOverDy: boolean): Solution {
  const v = dxOverDy ? 'y' : 'x'; // 自變數
  const dep = dxOverDy ? 'x' : 'y'; // 因變數
  const marker = dxOverDy ? 'dxdy' : 'dydx';
  const mPlain = dxOverDy ? 'dx/dy' : 'dy/dx';
  const opTok = v === 'x' ? 'ddx' : 'ddy';

  const d = new Differentiator(v, new Set([dep]), true);
  const dl = d.differentiate(lhs);
  const dr = d.differentiate(rhs);
  const e = simplify({ kind: 'bin', op: '-', left: dl, right: dr });

  // 把 e 拆成各项，分离出含 marker 的项
  const terms: PTerm[] = [];
  collectTerms(e, 1, terms);

  let aCoef: Expr | null = null;
  const restTerms: PTerm[] = [];
  for (const t of terms) {
    const extracted = extractLinear(t.expr, varExpr(marker));
    if (extracted == null) {
      // 不含 marker 的项
      restTerms.push(t);
      continue;
    }
    if (extracted.isNonLinear) {
      throw new UnsupportedFeature(
          '方程對 ' + mPlain + ' 不是線性的（出現了 ' + mPlain + ' 的二次或函數形式），暫不支持。');
    }
    const piece = t.sign < 0 ? { kind: 'neg' as const, operand: extracted.coef } : extracted.coef;
    aCoef = aCoef == null ? piece : simplify({ kind: 'bin', op: '+', left: aCoef, right: piece });
  }

  if (aCoef == null) {
    throw new ParseException('方程化簡後沒有出現 ' + mPlain + '。請確認方程同時含有 ' + dep + ' 和 ' + v + '。');
  }

  // B = 不含 marker 的项之和
  let bExpr: Expr | null = null;
  for (const t of restTerms) {
    const piece = t.sign < 0 ? { kind: 'neg' as const, operand: t.expr } : t.expr;
    bExpr = bExpr == null ? piece : { kind: 'bin', op: '+', left: bExpr, right: piece };
  }
  const bSum = bExpr ?? numExpr(0);

  const bNeg: Expr = { kind: 'neg', operand: bSum };
  const m = simplify({ kind: 'bin', op: '/', left: bNeg, right: aCoef });

  const steps: SolutionStep[] = [
    {
      title: '兩邊對 ' + v + ' 微分',
      formula: opTok + '(' + lhsDsl(lhs) + ') = ' + opTok + '(' + lhsDsl(rhs) + ')',
      work: toDsl(dl) + ' = ' + toDsl(dr),
      explanation: '注意 ' + dep + ' 是 ' + v + ' 的函數：每當對含 ' + dep +
          ' 的項微分時，依鏈式法則要乘上 ' + mPlain + '。',
    },
    {
      title: '移項',
      work: toDsl(e) + ' = 0   →   ' + marker + '*(' + toDsl(aCoef) + ') = ' + toDsl(bNeg),
      explanation: '把含 ' + mPlain + ' 的項移到等號一邊，不含的移到另一邊。',
    },
    {
      title: '解出 ' + mPlain,
      work: marker + ' = ' + toDsl(m),
      explanation: '兩邊同除以 ' + mPlain + ' 的系数 ' + toDsl(aCoef) + '。',
    },
  ];

  const q = lhsDsl(lhs) + ' = ' + lhsDsl(rhs);
  const a = marker + ' = ' + toDsl(m);
  return {
    questionDsl: q + '   （求 ' + mPlain + '）',
    answerDsl: a,
    answerPlain: mPlain + ' = ' + toPlain(m),
    steps,
    note: dxOverDy ? '这里把 x 视为 y 的函数。' : '这里把 y 视为 x 的函数。',
  };
}

function lhsDsl(e: Expr): string {
  return toDsl(e);
}

interface PTerm {
  sign: number;
  expr: Expr;
}

interface LinearExtract {
  coef: Expr; // marker 的系数（表达式）
  isNonLinear: boolean;
}

function collectTerms(e: Expr, sign: number, out: PTerm[]): void {
  if (e.kind === 'bin' && (e.op === '+' || e.op === '-')) {
    const sRight = e.op === '+' ? sign : -sign;
    collectTerms(e.left, sign, out);
    collectTerms(e.right, sRight, out);
  } else {
    out.push({ sign, expr: e });
  }
}

/// 嘗試把 term 寫成 coef * marker 的形式（marker 以一次冪出現）。
/// 返回 null 表示不含 marker；isNonLinear = true 表示 marker 出現超過一次冪。
function extractLinear(term: Expr, marker: Expr): LinearExtract | null {
  if (sameStructure(term, marker)) return { coef: numExpr(1), isNonLinear: false };
  // 检查 marker 是否以因子形式出现
  const factors: Expr[] = [];
  const collectFactors = (x: Expr): void => {
    if (x.kind === 'bin' && x.op === '*') {
      collectFactors(x.left);
      collectFactors(x.right);
    } else if (x.kind === 'neg') {
      // -marker 视为系数 -1
      factors.push({ kind: 'num', value: Rational.int(-1) });
      collectFactors(x.operand);
    } else {
      factors.push(x);
    }
  };
  collectFactors(term);
  const markerName = marker.kind === 'var' ? marker.name : '';
  const coefFactors: Expr[] = [];
  let markerCount = 0;
  for (const f of factors) {
    if (sameStructure(f, marker)) {
      markerCount++;
      continue;
    }
    if (f.kind === 'bin' && f.op === '^' && sameStructure(f.left, marker)) {
      // marker^{n}
      markerCount++;
      if (f.right.kind === 'num' && !(f.right as { kind: 'num'; value: Rational }).value.equals(Rational.int(1))) {
        return { coef: numExpr(0), isNonLinear: true };
      }
      continue;
    }
    if (markerName !== '' && variablesOf(f).has(markerName)) {
      // marker 出现在函数内部或更高次幂
      return { coef: numExpr(0), isNonLinear: true };
    }
    coefFactors.push(f);
  }
  if (markerCount === 0) return null;
  if (markerCount > 1) return { coef: numExpr(0), isNonLinear: true };
  let coef: Expr = numExpr(1);
  for (const f of coefFactors) {
    coef = { kind: 'bin', op: '*', left: coef, right: f };
  }
  return { coef: simplify(coef), isNonLinear: false };
}

function variablesOf(e: Expr): Set<string> {
  return variables(e);
}
