/// 數學表達式的抽象 syntax tree（AST）。
/// 自 Flutter 版 lib/engine/expression.dart 移植。

import { Rational } from './rational';

export type BinOp = '+' | '-' | '*' | '/' | '^';

export type Expr =
  | { kind: 'num'; value: Rational }
  | { kind: 'const'; name: string }
  | { kind: 'var'; name: string }
  | { kind: 'neg'; operand: Expr }
  | { kind: 'fn'; name: string; arg: Expr }
  | { kind: 'bin'; op: BinOp; left: Expr; right: Expr };

/// 收集表達式內的所有變數名稱。
export function variables(e: Expr): Set<string> {
  switch (e.kind) {
    case 'num':
    case 'const':
      return new Set();
    case 'var':
      return new Set([e.name]);
    case 'neg':
      return variables(e.operand);
    case 'fn':
      return variables(e.arg);
    case 'bin': {
      const s = new Set<string>();
      for (const v of variables(e.left)) s.add(v);
      for (const v of variables(e.right)) s.add(v);
      return s;
    }
  }
}

/// 結構相等（不做數學化簡）。
export function sameStructure(a: Expr, b: Expr): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'num':
      return (b as Expr & { kind: 'num' }).value.equals(a.value);
    case 'const':
      return (b as { kind: 'const'; name: string }).name === a.name;
    case 'var':
      return (b as { kind: 'var'; name: string }).name === a.name;
    case 'neg':
      return sameStructure(a.operand, (b as { kind: 'neg'; operand: Expr }).operand);
    case 'fn': {
      const bb = b as { kind: 'fn'; name: string; arg: Expr };
      return a.name === bb.name && sameStructure(a.arg, bb.arg);
    }
    case 'bin': {
      const bb = b as { kind: 'bin'; op: BinOp; left: Expr; right: Expr };
      return (
        a.op === bb.op &&
        sameStructure(a.left, bb.left) &&
        sameStructure(a.right, bb.right)
      );
    }
  }
}

/// 結構鍵，可用於分組同類項。
export function structureKey(e: Expr): string {
  switch (e.kind) {
    case 'num':
      return 'num(' + e.value.toString() + ')';
    case 'const':
      return 'const(' + e.name + ')';
    case 'var':
      return 'var(' + e.name + ')';
    case 'neg':
      return 'neg(' + structureKey(e.operand) + ')';
    case 'fn':
      return 'fn(' + e.name + ',' + structureKey(e.arg) + ')';
    case 'bin':
      return 'bin(' + e.op + ',' + structureKey(e.left) + ',' + structureKey(e.right) + ')';
  }
}

// ---- 便捷構造函數 ----

export const numExpr = (v: number): Expr => ({ kind: 'num', value: Rational.int(v) });
export const numRational = (v: Rational): Expr => ({ kind: 'num', value: v });
export const exprPi: Expr = { kind: 'const', name: 'pi' };
export const exprE: Expr = { kind: 'const', name: 'e' };
export const varExpr = (name: string): Expr => ({ kind: 'var', name });
export const binExpr = (op: BinOp, l: Expr, r: Expr): Expr => ({ kind: 'bin', op, left: l, right: r });
export const fnExpr = (name: string, arg: Expr): Expr => ({ kind: 'fn', name, arg });

/// 表達式是否只含數字與常數（可用於極限的直接代入判斷）。
export const isNumericOnly = (e: Expr): boolean => variables(e).size === 0;
