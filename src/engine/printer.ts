/// 把表達式轉成「數學 DSL」字串，供 MathView 渲染。
/// 自 Flutter 版 lib/engine/printer.dart 移植。
///
/// DSL 語法：
/// - frac{a}{b}：分數
/// - sqrt{a}：平方根
/// - a^{b}：冪；a_{b}：下標
/// - sin(a)、ln(a) 等函數；|a|：絕對值
/// - ddx / ddy / ddt：d/dx、d/dy、d/dt（堆疊分數形式）
/// - dydx / dxdy：dy/dx、dx/dy
/// - int_{a}^{b}：定積分；lim_{x->a}：極限

import { BinOp, Expr } from './expression';
import { Rational } from './rational';

export function toDsl(e: Expr): string {
  return withPrec(e, 0);
}

function prec(e: Expr): number {
  switch (e.kind) {
    case 'num':
    case 'const':
    case 'var':
      return 100;
    case 'neg':
      return 60;
    case 'fn':
      return 100;
    case 'bin':
      switch (e.op) {
        case '+':
        case '-':
          return 10;
        case '*':
        case '/':
          return 20;
        case '^':
          return 30;
      }
  }
  return 0;
}

function withPrec(e: Expr, parent: number): string {
  const s = core(e);
  return prec(e) < parent ? '(' + s + ')' : s;
}

function core(e: Expr): string {
  switch (e.kind) {
    case 'num': {
      if (e.value.isInteger) return e.value.toString();
      const neg = e.value.isNegative;
      const abs = neg ? e.value.negate() : e.value;
      const parts = abs.toString().split('/');
      const frac = 'frac{' + parts[0] + '}{' + parts[1] + '}';
      return neg ? '-' + frac : frac;
    }
    case 'const':
      return e.name;
    case 'var':
      return e.name;
    case 'neg': {
      const s = core(e.operand);
      const wrap =
        (e.operand.kind === 'bin' && (e.operand.op === '+' || e.operand.op === '-')) ||
        e.operand.kind === 'neg';
      return wrap ? '-(' + s + ')' : '-' + s;
    }
    case 'fn':
      if (e.name === 'abs') return '|' + toDsl(e.arg) + '|';
      return e.name + '(' + toDsl(e.arg) + ')';
    case 'bin':
      return binDsl(e.op, e.left, e.right);
  }
}

function binDsl(op: BinOp, left: Expr, right: Expr): string {
  switch (op) {
    case '+':
      if (right.kind === 'neg') {
        return withPrec(left, 10) + ' - ' + withPrec(right.operand, 11);
      }
      if (right.kind === 'num' && right.value.isNegative) {
        return (
          withPrec(left, 10) +
          ' - ' +
          withPrec({ kind: 'num', value: right.value.negate() }, 11)
        );
      }
      return withPrec(left, 10) + ' + ' + withPrec(right, 11);
    case '-':
      if (right.kind === 'neg') {
        return withPrec(left, 10) + ' + ' + withPrec(right.operand, 11);
      }
      if (right.kind === 'num' && right.value.isNegative) {
        return (
          withPrec(left, 10) +
          ' + ' +
          withPrec({ kind: 'num', value: right.value.negate() }, 11)
        );
      }
      return withPrec(left, 10) + ' - ' + withPrec(right, 11);
    case '*': {
      const l = factor(left);
      const r = factor(right);
      // 數字乘代數量時省略星號：2x、2sin(x)、2(x+1)
      if (left.kind === 'num' && !(right.kind === 'num')) return l + r;
      return l + '*' + r;
    }
    case '/':
      return 'frac{' + toDsl(left) + '}{' + toDsl(right) + '}';
    case '^': {
      // 負整數次冪轉為分數形式：x^{-1} -> frac{1}{x}
      if (right.kind === 'num' && right.value.isNegative && right.value.isInteger) {
        // frac 的大括號已有分組效果，底數不需要額外括號
        const baseDsl = fracDenominator(left);
        const k = right.value.negate();
        const kDsl = k.isOne ? '' : '^{' + toDsl({ kind: 'num', value: k }) + '}';
        return 'frac{1}{' + baseDsl + kDsl + '}';
      }
      return base(left) + '^{' + toDsl(right) + '}';
    }
  }
}

/// 積的因子的渲染：負數因子的需要括號。
function factor(f: Expr): string {
  if (f.kind === 'neg') return '(' + toDsl(f) + ')';
  if (f.kind === 'num' && f.value.isNegative) return '(' + toDsl(f) + ')';
  return withPrec(f, 20);
}

/// frac 分母的底：負數、分數需要括號（大括號已有分組效果）。
function fracDenominator(f: Expr): string {
  if (f.kind === 'neg') return '(' + toDsl(f) + ')';
  if (f.kind === 'num' && f.value.isNegative) return '(' + toDsl(f) + ')';
  if (f.kind === 'bin' && f.op === '/') return '(' + toDsl(f) + ')';
  return withPrec(f, 0);
}

/// 冪的底的渲染：負數、分數、和差積冪需要括號。
/// （修正 Flutter 版的显示 bug：(x-1)^{2} 曾被印成 x - 1^{2}。）
function base(f: Expr): string {
  if (f.kind === 'neg') return '(' + toDsl(f) + ')';
  if (f.kind === 'num' && f.value.isNegative) return '(' + toDsl(f) + ')';
  return withPrec(f, 31);
}

/// 把表達式轉為純文字（供複製）。
export function toPlain(e: Expr): string {
  return plain(e, 0);
}

function plain(e: Expr, parent: number): string {
  const s = plainCore(e);
  return prec(e) < parent ? '(' + s + ')' : s;
}

function plainCore(e: Expr): string {
  switch (e.kind) {
    case 'num': {
      if (e.value.isInteger) return e.value.toString();
      const neg = e.value.isNegative;
      const abs = neg ? e.value.negate() : e.value;
      const parts = abs.toString().split('/');
      const f = '(' + parts[0] + ')/(' + parts[1] + ')';
      return neg ? '-' + f : f;
    }
    case 'const':
      return e.name === 'pi' ? 'π' : 'e';
    case 'var':
      return e.name;
    case 'neg': {
      const s = plainCore(e.operand);
      const wrap =
        (e.operand.kind === 'bin' && (e.operand.op === '+' || e.operand.op === '-')) ||
        e.operand.kind === 'neg';
      return wrap ? '-(' + s + ')' : '-' + s;
    }
    case 'fn':
      if (e.name === 'abs') return '|' + toPlain(e.arg) + '|';
      return e.name + '(' + toPlain(e.arg) + ')';
    case 'bin':
      return plainBin(e.op, e.left, e.right);
  }
}

function plainBin(op: BinOp, left: Expr, right: Expr): string {
  switch (op) {
    case '+':
      if (right.kind === 'neg') {
        return plain(left, 10) + ' - ' + plain(right.operand, 11);
      }
      if (right.kind === 'num' && right.value.isNegative) {
        return (
          plain(left, 10) +
          ' - ' +
          plain({ kind: 'num', value: right.value.negate() }, 11)
        );
      }
      return plain(left, 10) + ' + ' + plain(right, 11);
    case '-':
      if (right.kind === 'neg') {
        return plain(left, 10) + ' + ' + plain(right.operand, 11);
      }
      if (right.kind === 'num' && right.value.isNegative) {
        return (
          plain(left, 10) +
          ' + ' +
          plain({ kind: 'num', value: right.value.negate() }, 11)
        );
      }
      return plain(left, 10) + ' - ' + plain(right, 11);
    case '*':
      return plainFactor(left) + '*' + plainFactor(right);
    case '/':
      return '(' + toPlain(left) + ')/(' + toPlain(right) + ')';
    case '^': {
      if (right.kind === 'num' && right.value.isNegative && right.value.isInteger) {
        const basePlain = plainBase(left);
        const k = right.value.negate();
        if (k.isOne) return '1/' + basePlain;
        return '(1)/(' + basePlain + '^{' + k.toString() + '})';
      }
      return (
        plainBase(left) +
        '^' +
        (prec(right) < 30 ? '(' + toPlain(right) + ')' : toPlain(right))
      );
    }
  }
}

function plainFactor(f: Expr): string {
  if (f.kind === 'neg') return '(' + toPlain(f) + ')';
  if (f.kind === 'num' && f.value.isNegative) return '(' + toPlain(f) + ')';
  return plain(f, 20);
}

function plainBase(f: Expr): string {
  if (f.kind === 'neg') return '(' + toPlain(f) + ')';
  if (f.kind === 'num' && f.value.isNegative) return '(' + toPlain(f) + ')';
  return plain(f, 31);
}
