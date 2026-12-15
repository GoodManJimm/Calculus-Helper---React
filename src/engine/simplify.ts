/// 表達式化簡：把計算結果整理成乾淨、標準的形式。
/// 自 Flutter 版 lib/engine/simplify.dart 移植。
///
/// 策略：
/// 1. 遞迴化簡子表達式。
/// 2. 數字運算合併（兩個 Num 的 +-*/^ 直接算出精確值）。
/// 3. 和的展開與同類項合併（3x + 2x = 5x）。
/// 4. 積的展開與同底數冪合併（x * x^2 = x^3、2*3*x = 6x）。
/// 5. 常見恆等式（x*0=0、x^1=x、x-x=0、1/x = x^-1 等）。

import {
  BinOp,
  Expr,
  numExpr,
  numRational,
  sameStructure,
  structureKey,
} from './expression';
import { Rational } from './rational';

interface Term {
  sign: number;
  expr: Expr;
}

interface CoefBody {
  coef: Rational;
  body: Expr | null; // null 表示純數字
}

interface Mono {
  coef: Rational;
  exps: Map<string, Rational>;
  reps: Map<string, Expr>;
}

class Simplifier {
  /// 主入口：化簡表達式。會重複執行直到穩定（最多 maxPasses 次）。
  run(e: Expr, maxPasses = 6): Expr {
    let cur = e;
    for (let i = 0; i < maxPasses; i++) {
      const next = this.once(cur);
      if (sameStructure(next, cur)) return next;
      cur = next;
    }
    return cur;
  }

  private once(e: Expr): Expr {
    switch (e.kind) {
      case 'num':
      case 'const':
      case 'var':
        return e;
      case 'neg': {
        const o = this.once(e.operand);
        if (o.kind === 'num') return { kind: 'num', value: o.value.negate() };
        if (o.kind === 'neg') return o.operand; // -(-x) = x
        return { kind: 'neg', operand: o };
      }
      case 'fn': {
        const a = this.once(e.arg);
        // sqrt(完全平方數) 精確開方
        if (e.name === 'sqrt' && a.kind === 'num' && a.value.isInteger && a.value.sign >= 0) {
          const root = perfectSqrt(a.value);
          if (root != null) return { kind: 'num', value: root };
        }
        // ln(1) = 0
        if (e.name === 'ln' && a.kind === 'num' && a.value.isOne) return numExpr(0);
        return { kind: 'fn', name: e.name, arg: a };
      }
      case 'bin': {
        const l = this.once(e.left);
        const r = this.once(e.right);
        return this.reduceBin(e.op, l, r);
      }
    }
  }

  private reduceBin(op: BinOp, l: Expr, r: Expr): Expr {
    // 兩個數字 -> 精確計算
    if (l.kind === 'num' && r.kind === 'num') {
      const v = this.arith(op, l.value, r.value);
      if (v != null) return { kind: 'num', value: v };
    }
    switch (op) {
      case '+':
        if (l.kind === 'num' && l.value.isZero) return r; // 0 + x = x
        if (r.kind === 'num' && r.value.isZero) return l; // x + 0 = x
        if (r.kind === 'neg') return { kind: 'bin', op: '-', left: l, right: r.operand }; // x + (-y) = x - y
        if (l.kind === 'neg' && sameStructure(l.operand, r)) return numExpr(0); // -x + x = 0
        return this.sum({ kind: 'bin', op: '+', left: l, right: r });
      case '-':
        if (r.kind === 'num' && r.value.isZero) return l; // x - 0 = x
        if (l.kind === 'num' && l.value.isZero) return { kind: 'neg', operand: r }; // 0 - x = -x
        if (l.kind === 'neg' && sameStructure(l.operand, r)) return numExpr(0);
        if (r.kind === 'neg') return this.sum({ kind: 'bin', op: '+', left: l, right: r.operand }); // x - (-y) = x + y
        return this.sum({ kind: 'bin', op: '-', left: l, right: r });
      case '*':
        if (l.kind === 'num' && l.value.isZero) return numExpr(0);
        if (r.kind === 'num' && r.value.isZero) return numExpr(0);
        if (l.kind === 'num' && l.value.isOne) return r;
        if (r.kind === 'num' && r.value.isOne) return l;
        if (l.kind === 'num' && l.value.equals(Rational.int(-1))) return { kind: 'neg', operand: r };
        if (r.kind === 'num' && r.value.equals(Rational.int(-1))) return { kind: 'neg', operand: l };
        // a * (p/q) -> (a*p)/q（q 為數字時），方便之後約分
        const numSide = l.kind === 'num' ? l : null;
        const divSide = l.kind === 'num' ? r : l;
        if (
          numSide != null &&
          divSide.kind === 'bin' &&
          divSide.op === '/' &&
          divSide.right.kind === 'num'
        ) {
          return {
            kind: 'bin',
            op: '/',
            left: { kind: 'bin', op: '*', left: numSide, right: divSide.left },
            right: divSide.right,
          };
        }
        return this.product({ kind: 'bin', op: '*', left: l, right: r });
      case '/':
        if (l.kind === 'num' && l.value.isZero) return numExpr(0); // 0 / x = 0
        if (sameStructure(l, r)) return numExpr(1); // x / x = 1
        if (r.kind === 'num' && r.value.isOne) return l; // x / 1 = x
        if (l.kind === 'num' && l.value.isOne) {
          // 1 / x -> x^(-1)，方便後續冪運算合併
          return { kind: 'bin', op: '^', left: r, right: numRational(Rational.int(-1)) };
        }
        // 單項式約分：例如 (2x^2)/(x) -> 2x
        const cancelled = this.cancelMonomials(l, r);
        if (cancelled != null) return cancelled;
        return { kind: 'bin', op: '/', left: l, right: r };
      case '^':
        if (r.kind === 'num') {
          const n = r.value;
          if (n.isZero) return numExpr(1); // x^0 = 1
          if (n.isOne) return l; // x^1 = x
          // (x^a)^b = x^(ab)
          if (l.kind === 'bin' && l.op === '^' && l.right.kind === 'num') {
            const inner = (l.right as { kind: 'num'; value: Rational }).value;
            const merged = inner.mul(n);
            return { kind: 'bin', op: '^', left: l.left, right: { kind: 'num', value: merged } };
          }
          // x^(-1) 保持；其他負整數次冪也保持（列印時會轉成分數）
        }
        return { kind: 'bin', op: '^', left: l, right: r };
    }
  }

  private arith(op: BinOp, a: Rational, b: Rational): Rational | null {
    switch (op) {
      case '+':
        return a.add(b);
      case '-':
        return a.sub(b);
      case '*':
        return a.mul(b);
      case '/':
        if (b.isZero) return null;
        return a.div(b);
      case '^': {
        if (!b.isInteger) return null;
        const k = b.toDouble();
        if (Math.abs(k) > 64) return null;
        return a.pow(Math.trunc(k));
      }
    }
  }

  // ---- 和差：展開、合併同類項、穩定排序 ----

  /// 把一個表達式拆成帶符號的項。
  private collectSumTerms(e: Expr, sign: number, out: Term[]): void {
    if (e.kind === 'bin' && (e.op === '+' || e.op === '-')) {
      // 左邊保留符號；右邊在減法時變號
      const sRight = e.op === '+' ? sign : -sign;
      this.collectSumTerms(e.left, sign, out);
      this.collectSumTerms(e.right, sRight, out);
    } else {
      out.push({ sign, expr: e });
    }
  }

  /// 從項中分離「數字係數」與「主體」：3x -> (3, x)；5 -> (5, null)
  private coefBody(t: Expr): CoefBody {
    let e = t;
    let sign = 1;
    if (e.kind === 'neg') {
      sign = -1;
      e = e.operand;
    }
    if (e.kind === 'num') {
      return { coef: e.value.mul(Rational.int(sign)), body: null };
    }
    if (e.kind === 'bin' && e.op === '*') {
      // 因數中可能有多個數字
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
      if (rest.length === 0) return { coef, body: null };
      let body = rest[0];
      for (let i = 1; i < rest.length; i++) {
        body = { kind: 'bin', op: '*', left: body, right: rest[i] };
      }
      return { coef, body };
    }
    return { coef: Rational.int(sign), body: e };
  }

  private sum(e: Expr): Expr {
    const terms: Term[] = [];
    this.collectSumTerms(e, 1, terms);

    // 按「主體結構鍵」分組合併
    const groups = new Map<string, Rational>();
    const order: string[] = [];
    const reps = new Map<string, Expr>();
    for (const t of terms) {
      const cb = this.coefBody(t.expr);
      const body = cb.body;
      const key = body == null ? '#num' : structureKey(body);
      if (!groups.has(key)) {
        groups.set(key, Rational.int(0));
        order.push(key);
        if (body != null) reps.set(key, body);
      }
      groups.set(key, groups.get(key)!.add(cb.coef.mul(Rational.int(t.sign))));
    }

    // 組裝：去除為零的組；常數項排最后
    const parts: Array<[string, Rational]> = [];
    for (const key of order) {
      const coef = groups.get(key)!;
      if (!coef.isZero) parts.push([key, coef]);
    }
    if (parts.length === 0) return numExpr(0);
    parts.sort((a, b) => {
      const an = a[0] === '#num' ? 1 : 0;
      const bn = b[0] === '#num' ? 1 : 0;
      if (an !== bn) return an - bn;
      const ad = degreeOf(reps.get(a[0]) ?? null);
      const bd = degreeOf(reps.get(b[0]) ?? null);
      if (ad !== bd) return bd - ad; // 冪次由大到小
      return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    });

    let result: Expr | null = null;
    for (const [key, coef] of parts) {
      const isNum = key === '#num';
      const neg = coef.isNegative;
      const mag = neg ? coef.negate() : coef;
      let piece: Expr;
      if (isNum) {
        piece = { kind: 'num', value: mag };
      } else {
        const rep = reps.get(key)!;
        piece = mag.isOne ? rep : { kind: 'bin', op: '*', left: { kind: 'num', value: mag }, right: rep };
      }
      if (result == null) {
        result = neg ? { kind: 'neg', operand: piece } : piece;
      } else {
        result = { kind: 'bin', op: neg ? '-' : '+', left: result, right: piece };
      }
    }
    return result ?? numExpr(0);
  }

  // ---- 積：係數合併、同底數冪合併、穩定排序 ----

  private product(e: Expr): Expr {
    const factors: Expr[] = [];
    const collect = (x: Expr): void => {
      if (x.kind === 'bin' && x.op === '*') {
        collect(x.left);
        collect(x.right);
      } else if (x.kind === 'neg') {
        // -x 視為係數 -1 * x
        factors.push({ kind: 'num', value: Rational.int(-1) });
        collect(x.operand);
      } else {
        factors.push(x);
      }
    };
    collect(e);

    // 分離數字係數
    let coef = Rational.int(1);
    const rest: Expr[] = [];
    for (const f of factors) {
      if (f.kind === 'num') {
        coef = coef.mul(f.value);
      } else {
        rest.push(f);
      }
    }
    if (coef.isZero) return numExpr(0);

    // 互為倒数的因子約掉：x * (1/x) = 1
    const removed = new Array<boolean>(rest.length).fill(false);
    for (let i = 0; i < rest.length; i++) {
      if (removed[i]) continue;
      for (let j = i + 1; j < rest.length; j++) {
        if (removed[j]) continue;
        const bi = recipBase(rest[i]);
        const bj = recipBase(rest[j]);
        if (bi != null && bj != null && sameStructure(bi, bj)) {
          removed[i] = true;
          removed[j] = true;
          break;
        }
      }
    }
    const kept: Expr[] = [];
    for (let i = 0; i < rest.length; i++) {
      if (!removed[i]) kept.push(rest[i]);
    }

    // 同底數因子的冪合併
    const powExp = new Map<string, Rational>();
    const powOrder: string[] = [];
    const powRep = new Map<string, Expr>();
    const addFactor = (base: Expr, exp: Rational): void => {
      const key = structureKey(base);
      if (!powExp.has(key)) {
        powExp.set(key, Rational.int(0));
        powOrder.push(key);
        powRep.set(key, base);
      }
      powExp.set(key, powExp.get(key)!.add(exp));
    };

    for (const f of kept) {
      if (f.kind === 'bin' && f.op === '^' && f.right.kind === 'num') {
        addFactor(f.left, (f.right as { kind: 'num'; value: Rational }).value);
      } else {
        addFactor(f, Rational.int(1));
      }
    }

    const resultFactors: Expr[] = [];
    for (const key of powOrder) {
      const p = powExp.get(key)!;
      if (p.isZero) continue;
      const base = powRep.get(key)!;
      resultFactors.push(p.isOne ? base : { kind: 'bin', op: '^', left: base, right: { kind: 'num', value: p } });
    }
    if (resultFactors.length === 0) return { kind: 'num', value: coef };
    resultFactors.sort((a, b) => {
      const r = sortRank(a) - sortRank(b);
      return r !== 0 ? r : cmpStr(structureKey(a), structureKey(b));
    });

    const negCoef = coef.isNegative;
    const mag = negCoef ? coef.negate() : coef;
    let result: Expr = mag.isOne
      ? resultFactors[0]
      : { kind: 'bin', op: '*', left: { kind: 'num', value: mag }, right: resultFactors[0] };
    for (let i = 1; i < resultFactors.length; i++) {
      result = { kind: 'bin', op: '*', left: result, right: resultFactors[i] };
    }
    if (negCoef) result = { kind: 'neg', operand: result };
    return result;
  }

  // ---- 單項式約分 ----

  /// 把 e 解析為「係數 × 各因子的冪」；若 e 不是這種單項式形式則返回 null。
  private asMonomial(e: Expr): Mono | null {
    let coef = Rational.int(1);
    const exps = new Map<string, Rational>();
    const reps = new Map<string, Expr>();

    const walk = (x: Expr): boolean => {
      if (x.kind === 'num') {
        coef = coef.mul(x.value);
        return true;
      }
      if (x.kind === 'var' || x.kind === 'const' || x.kind === 'fn') {
        this.addExps(exps, reps, x, Rational.int(1));
        return true;
      }
      if (x.kind === 'bin' && x.op === '^' && x.right.kind === 'num') {
        const base = x.left;
        if (base.kind === 'var' || base.kind === 'const' || base.kind === 'fn') {
          this.addExps(exps, reps, base, (x.right as { kind: 'num'; value: Rational }).value);
          return true;
        }
        return false;
      }
      if (x.kind === 'bin' && x.op === '*') return walk(x.left) && walk(x.right);
      if (x.kind === 'neg') {
        coef = coef.negate();
        return walk(x.operand);
      }
      return false;
    };

    if (!walk(e)) return null;
    return { coef, exps, reps };
  }

  private addExps(
    exps: Map<string, Rational>,
    reps: Map<string, Expr>,
    base: Expr,
    exp: Rational,
  ): void {
    const key = structureKey(base);
    if (!exps.has(key)) {
      exps.set(key, Rational.int(0));
      reps.set(key, base);
    }
    exps.set(key, exps.get(key)!.add(exp));
  }

  /// 單項式約分：(2x^2)/(x) -> 2x；(x^3 x)/(x^2) -> x^2
  private cancelMonomials(l: Expr, r: Expr): Expr | null {
    const lm = this.asMonomial(l);
    const rm = this.asMonomial(r);
    if (lm == null || rm == null) return null;
    // 至少一變數部分才有意義（純數字已在上面處理）
    if (lm.exps.size === 0 && rm.exps.size === 0) return null;

    const outExps = new Map<string, Rational>();
    const outReps = new Map<string, Expr>();
    const keys = new Set<string>([...lm.exps.keys(), ...rm.exps.keys()]);
    for (const k of keys) {
      const a = lm.exps.get(k) ?? Rational.int(0);
      const b = rm.exps.get(k) ?? Rational.int(0);
      const c = a.sub(b);
      if (!c.isZero) {
        outExps.set(k, c);
        outReps.set(k, lm.reps.get(k) ?? rm.reps.get(k)!);
      }
    }
    const coef = lm.coef.div(rm.coef);
    if (outExps.size === 0) return { kind: 'num', value: coef };
    const negCoef = coef.isNegative;
    const mag = negCoef ? coef.negate() : coef;

    // 正次冪放分子、負次冪放分母
    const posFactors: Expr[] = [];
    const negFactors: Expr[] = [];
    for (const [k, p] of outExps) {
      const base = outReps.get(k)!;
      if (p.sign > 0) {
        posFactors.push(p.isOne ? base : { kind: 'bin', op: '^', left: base, right: { kind: 'num', value: p } });
      } else {
        const q = p.negate();
        negFactors.push(q.isOne ? base : { kind: 'bin', op: '^', left: base, right: { kind: 'num', value: q } });
      }
    }
    posFactors.sort((a, b) => {
      const r = sortRank(a) - sortRank(b);
      return r !== 0 ? r : cmpStr(structureKey(a), structureKey(b));
    });
    negFactors.sort((a, b) => {
      const r = sortRank(a) - sortRank(b);
      return r !== 0 ? r : cmpStr(structureKey(a), structureKey(b));
    });

    let num: Expr;
    if (posFactors.length === 0) {
      num = mag.isOne ? numExpr(1) : { kind: 'num', value: mag };
    } else {
      num = mag.isOne
        ? posFactors[0]
        : { kind: 'bin', op: '*', left: { kind: 'num', value: mag }, right: posFactors[0] };
      for (let i = 1; i < posFactors.length; i++) {
        num = { kind: 'bin', op: '*', left: num, right: posFactors[i] };
      }
    }
    let result: Expr;
    if (negFactors.length === 0) {
      result = num;
    } else {
      let den = negFactors[0];
      for (let i = 1; i < negFactors.length; i++) {
        den = { kind: 'bin', op: '*', left: den, right: negFactors[i] };
      }
      result = { kind: 'bin', op: '/', left: num, right: den };
    }
    if (negCoef) result = { kind: 'neg', operand: result };
    return result;
  }
}

/// 整數的完全平方根；若不是完全平方數返回 null。
export function perfectSqrt(r: Rational): Rational | null {
  if (!r.isInteger || r.sign < 0) return null;
  // BigInt 整數開根（牛頓法），避免浮點誤差
  let n = r.n;
  if (n === 0n) return Rational.int(0);
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  if (x * x === n) return Rational.int(Number(x));
  return null;
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/// 主體的「冪次」（供排序：由大到小）。
function degreeOf(body: Expr | null): number {
  if (body == null) return -1;
  if (body.kind === 'var') return 1;
  if (body.kind === 'bin' && body.op === '^' && body.right.kind === 'num') {
    const n = (body.right as { kind: 'num'; value: Rational }).value;
    if (n.isInteger) {
      const k = Math.trunc(n.toDouble());
      if (Math.abs(k) <= 1000) return k;
    }
  }
  if (body.kind === 'bin' && body.op === '*') {
    // 乘積體的冪次 = 各因子的最大冪次
    let mx = 0;
    const scan = (x: Expr): void => {
      if (x.kind === 'bin' && x.op === '*') {
        scan(x.left);
        scan(x.right);
      } else {
        const d = degreeOf(x);
        if (d > mx) mx = d;
      }
    };
    scan(body);
    return mx;
  }
  return 0;
}

/// 排序 rank：變數最先、常數符號次之、函數、冪在後。
function sortRank(e: Expr): number {
  if (e.kind === 'var') return 0;
  if (e.kind === 'const') return 1;
  if (e.kind === 'fn') return 2;
  if (e.kind === 'bin' && e.op === '^') return 3;
  return 4;
}

/// 如果 f 是 1/b 或 b^{-1} 的形式，返回 b；否則返回 null。
function recipBase(f: Expr): Expr | null {
  if (f.kind === 'bin' && f.op === '/' && f.left.kind === 'num' && (f.left as { kind: 'num'; value: Rational }).value.isOne) {
    return f.right;
  }
  if (
    f.kind === 'bin' &&
    f.op === '^' &&
    f.right.kind === 'num' &&
    (f.right as { kind: 'num'; value: Rational }).value.equals(Rational.int(-1))
  ) {
    return f.left;
  }
  return null;
}

/// 便利入口
export const simplify = (e: Expr): Expr => new Simplifier().run(e);
