/// 數值求值與特殊值精確求值。自 Flutter 版 lib/engine/evaluate.dart 移植。

import {
  BinOp,
  Expr,
  exprE,
  exprPi,
  numExpr,
  numRational,
  sameStructure,
} from './expression';
import { Rational } from './rational';
import { simplify } from './simplify';

/// 把表達式中的變數 name 替換為 replacement。
export function substituteVar(e: Expr, name: string, replacement: Expr): Expr {
  switch (e.kind) {
    case 'num':
    case 'const':
      return e;
    case 'var':
      return e.name === name ? replacement : e;
    case 'neg':
      return { kind: 'neg', operand: substituteVar(e.operand, name, replacement) };
    case 'fn':
      return { kind: 'fn', name: e.name, arg: substituteVar(e.arg, name, replacement) };
    case 'bin':
      return {
        kind: 'bin',
        op: e.op,
        left: substituteVar(e.left, name, replacement),
        right: substituteVar(e.right, name, replacement),
      };
  }
}

/// 數值求值（用於測試與小數近似）。失敗時返回 null。
export function evaluateNumeric(e: Expr, env: Record<string, number> = {}): number | null {
  switch (e.kind) {
    case 'num':
      return e.value.toDouble();
    case 'const':
      return e.name === 'pi' ? Math.PI : Math.E;
    case 'var': {
      const v = env[e.name];
      return v === undefined ? null : v;
    }
    case 'neg': {
      const v = evaluateNumeric(e.operand, env);
      return v == null ? null : -v;
    }
    case 'fn': {
      const v = evaluateNumeric(e.arg, env);
      if (v == null) return null;
      switch (e.name) {
        case 'sin':
          return Math.sin(v);
        case 'cos':
          return Math.cos(v);
        case 'tan':
          return Math.tan(v);
        case 'sec':
          return 1 / Math.cos(v);
        case 'csc':
          return 1 / Math.sin(v);
        case 'cot':
          return Math.cos(v) / Math.sin(v);
        case 'sinh':
          return (Math.exp(v) - Math.exp(-v)) / 2;
        case 'cosh':
          return (Math.exp(v) + Math.exp(-v)) / 2;
        case 'tanh':
          return (Math.exp(v) - Math.exp(-v)) / (Math.exp(v) + Math.exp(-v));
        case 'arcsin':
          return v < -1 || v > 1 ? null : Math.asin(v);
        case 'arccos':
          return v < -1 || v > 1 ? null : Math.acos(v);
        case 'arctan':
          return Math.atan(v);
        case 'ln':
          return v <= 0 ? null : Math.log(v);
        case 'log':
          return v <= 0 ? null : Math.log(v) / Math.log(10);
        case 'sqrt':
          return v < 0 ? null : Math.sqrt(v);
        case 'abs':
          return Math.abs(v);
        default:
          return null;
      }
    }
    case 'bin': {
      const a = evaluateNumeric(e.left, env);
      const b = evaluateNumeric(e.right, env);
      if (a == null || b == null) return null;
      switch (e.op) {
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        case '/':
          return b === 0 ? null : a / b;
        case '^': {
          if (a < 0 && b !== Math.round(b)) return null;
          const r = Math.pow(a, b);
          return Number.isFinite(r) ? r : null;
        }
      }
      return null;
    }
  }
}

/// 尝试「精确求值」：代入常见特殊值（如 sin(π/2)=1、e^0=1、√4=2）。
/// 若表達式仍含變數或無法精確計算，返回 null。
export function tryExactValue(e: Expr): Expr | null {
  switch (e.kind) {
    case 'num':
    case 'const':
      return e;
    case 'var':
      return null;
    case 'neg': {
      const o = tryExactValue(e.operand);
      if (o == null) return null;
      if (o.kind === 'num') return { kind: 'num', value: o.value.negate() };
      return { kind: 'neg', operand: o };
    }
    case 'fn': {
      const o = tryExactValue(e.arg);
      if (o == null) return null;
      switch (e.name) {
        case 'sin':
        case 'cos':
        case 'tan':
          return specialTrig(e.name, o); // 可能為 null（非特殊角）
        case 'sqrt': {
          if (o.kind === 'num' && o.value.isInteger && o.value.sign >= 0) {
            const r = perfectRoot(o.value);
            if (r != null) return { kind: 'num', value: r };
          }
          return { kind: 'fn', name: 'sqrt', arg: o };
        }
        case 'ln':
          if (o.kind === 'num' && o.value.isOne) return numExpr(0);
          if (sameStructure(o, exprE)) return numExpr(1);
          return { kind: 'fn', name: 'ln', arg: o };
        case 'abs':
          if (o.kind === 'num' && o.value.sign >= 0) return o;
          if (sameStructure(o, exprE)) return o; // e > 0
          return { kind: 'fn', name: 'abs', arg: o };
        default:
          return { kind: 'fn', name: e.name, arg: o };
      }
    }
    case 'bin': {
      const l = tryExactValue(e.left);
      const r = tryExactValue(e.right);
      if (l == null || r == null) return null;
      if (l.kind === 'num' && r.kind === 'num') {
        switch (e.op) {
          case '+':
            return { kind: 'num', value: l.value.add(r.value) };
          case '-':
            return { kind: 'num', value: l.value.sub(r.value) };
          case '*':
            return { kind: 'num', value: l.value.mul(r.value) };
          case '/':
            if (r.value.isZero) return null;
            return { kind: 'num', value: l.value.div(r.value) };
          case '^': {
            if (r.value.isZero) return numExpr(1);
            if (r.value.isInteger) {
              const k = r.value.toDouble();
              if (Math.abs(k) <= 64) return { kind: 'num', value: l.value.pow(Math.trunc(k)) };
            }
            if (sameStructure(l, exprE) && r.value.isOne) return exprE;
            return { kind: 'bin', op: e.op, left: l, right: r };
          }
        }
      }
      return { kind: 'bin', op: e.op, left: l, right: r };
    }
  }
}

/// e^0 = 1 的特例已在上面處理；这里处理 sin/cos/tan 的特殊角。
function specialTrig(name: string, angle: Expr): Expr | null {
  // 角度必須是 π 的有理數倍（或 0）
  const q = piMultiple(angle);
  if (q == null) return { kind: 'fn', name, arg: angle };
  // 標準化到 [0, 2)
  let qq = q;
  const two = Rational.int(2);
  while (qq.compareTo(two) >= 0) {
    qq = qq.sub(two);
  }
  while (qq.isNegative) {
    qq = qq.add(two);
  }
  const table = trigTable(name);
  if (table == null) return { kind: 'fn', name, arg: angle };
  const hit = table.get(qq.toString());
  if (hit === undefined) return null; // 未定義（如 tan(π/2)）
  return simplify(hit); // 规范化（Neg(1) -> -1 等）
}

/// 計算 angle 是否為 q·π，返回 q。
function piMultiple(angle: Expr): Rational | null {
  if (sameStructure(angle, exprPi)) return Rational.int(1);
  if (angle.kind === 'num') {
    if (angle.value.isZero) return Rational.int(0);
    return null;
  }
  if (angle.kind === 'neg') {
    const m = piMultiple(angle.operand);
    return m == null ? null : m.negate();
  }
  if (angle.kind === 'bin' && angle.op === '*') {
    if (sameStructure(angle.right, exprPi) && angle.left.kind === 'num') {
      return (angle.left as { kind: 'num'; value: Rational }).value;
    }
    if (sameStructure(angle.left, exprPi) && angle.right.kind === 'num') {
      return (angle.right as { kind: 'num'; value: Rational }).value;
    }
  }
  return null;
}

/// 特殊角的 sin/cos/tan 值表（key 為 π 的倍數，如 "1/6"）。
function trigTable(name: string): Map<string, Expr> | null {
  const sqrt2: Expr = { kind: 'fn', name: 'sqrt', arg: numExpr(2) };
  const sqrt3: Expr = { kind: 'fn', name: 'sqrt', arg: numExpr(3) };
  const s2_2: Expr = { kind: 'bin', op: '/', left: sqrt2, right: numExpr(2) }; // √2/2
  const s3_2: Expr = { kind: 'bin', op: '/', left: sqrt3, right: numExpr(2) }; // √3/2
  const s3_3: Expr = { kind: 'bin', op: '/', left: sqrt3, right: numExpr(3) }; // √3/3
  const one = numExpr(1);
  const zero = numExpr(0);
  const half = numRational(Rational.bigInt(1n, 2n));
  const neg = (x: Expr): Expr => ({ kind: 'neg', operand: x });
  switch (name) {
    case 'sin':
      return new Map([
        ['0', zero],
        ['1/6', half],
        ['1/4', s2_2],
        ['1/3', s3_2],
        ['1/2', one],
        ['2/3', s3_2],
        ['3/4', s2_2],
        ['5/6', half],
        ['1', zero],
        ['7/6', neg(half)],
        ['5/4', neg(s2_2)],
        ['4/3', neg(s3_2)],
        ['3/2', neg(one)],
        ['5/3', neg(s3_2)],
        ['7/4', neg(s2_2)],
        ['11/6', neg(half)],
      ]);
    case 'cos':
      return new Map([
        ['0', one],
        ['1/6', s3_2],
        ['1/4', s2_2],
        ['1/3', half],
        ['1/2', zero],
        ['2/3', neg(half)],
        ['3/4', neg(s2_2)],
        ['5/6', neg(s3_2)],
        ['1', neg(one)],
        ['7/6', neg(s3_2)],
        ['5/4', neg(s2_2)],
        ['4/3', neg(half)],
        ['3/2', zero],
        ['5/3', half],
        ['7/4', s2_2],
        ['11/6', s3_2],
      ]);
    case 'tan':
      return new Map([
        ['0', zero],
        ['1/6', s3_3],
        ['1/4', one],
        ['1/3', sqrt3],
        ['2/3', neg(sqrt3)],
        ['3/4', neg(one)],
        ['5/6', neg(s3_3)],
        ['1', zero],
        ['7/6', s3_3],
        ['5/4', one],
        ['4/3', sqrt3],
        ['5/3', neg(sqrt3)],
        ['7/4', neg(one)],
        ['11/6', neg(s3_3)],
        // 1/2 與 3/2 未定義（返回 null）
      ]);
    default:
      return null;
  }
}

/// 整數的完全平方根；若不是完全平方數返回 null。
function perfectRoot(r: Rational): Rational | null {
  // r 必須是正整數
  if (!r.isInteger) return null;
  const n = r.toDouble();
  if (n < 0) return null;
  const s = Math.round(n);
  if (s * s === n) return Rational.int(s);
  return null;
}
