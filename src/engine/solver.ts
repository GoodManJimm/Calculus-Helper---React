/// 微積分計算機總入口：解析用户輸入、分發到各引擎、組裝解答。
/// 自 Flutter 版 lib/engine/solver.dart 移植。

import { Expr, variables } from './expression';
import { parseExpression, ParseException } from './parser';
import { toDsl, toPlain } from './printer';
import { Solution } from './solution';
import { Differentiator } from './derivative';
import { Integrator } from './integral';
import { implicitDifferentiate } from './implicit';
import { LimitSolver } from './limit';

/// 微積分計算機總入口：解析用户輸入、分發到各引擎、組裝解答。
export class CalculusSolver {
  /// 微分：求 dy/dx（或对所選變數的導數）。
  /// 输入可以是表達式（x^2 + 3x）或方程（x^2 + y^2 = 1，自動転為隱函數微分）。
  static differentiate(raw: string, variable = 'x'): Solution {
    let s = CalculusSolver.normalize(raw);
    s = CalculusSolver.stripPrefixes(s);
    if (s.includes('=')) {
      const idx = s.indexOf('=');
      const lhs = s.substring(0, idx).trim();
      const rhs = s.substring(idx + 1).trim();
      if (lhs.length === 0 || rhs.length === 0) {
        throw new ParseException('方程不完整，請輸入如 x^2 + y^2 = 1 的方程');
      }
      if (lhs === variable || (variable === 'x' && lhs === 'y')) {
        // y = f(x)：直接微分右边
        const f = parseExpression(rhs);
        return CalculusSolver.explicitSolution(f, variable,
            lhs + ' 是函数本身，直接对其右边微分。');
      }
      // 隐函数方程
      return implicitDifferentiate(
          parseExpression(lhs), parseExpression(rhs), false);
    }
    s = CalculusSolver.stripTrailingDifferential(s);
    if (s.length === 0) throw new ParseException('請輸入要微分的表達式');
    const f = parseExpression(s);
    return CalculusSolver.explicitSolution(f, variable);
  }

  private static explicitSolution(f: Expr, variable: string, note?: string): Solution {
    const diff = new Differentiator(variable);
    const result = diff.differentiate(f);
    const op = variable === 'x' ? 'ddx' : (variable === 'y' ? 'ddy' : 'ddt');
    const q = op + '(' + toDsl(f) + ')';
    const a = variable === 'x'
        ? 'dydx = ' + toDsl(result)
        : q + ' = ' + toDsl(result);
    const noteParts: string[] = [];
    if (note != null) noteParts.push(note);
    const others = [...variables(f)].filter((x) => x !== variable);
    if (others.length > 0) {
      noteParts.push('注意：對 ' + variable + ' 微分時，其他字母（' + others.join('、') + '）視為常數。');
    }
    return {
      questionDsl: q,
      answerDsl: a,
      answerPlain: (variable === 'x' ? 'dy/dx = ' : 'd/d' + variable + '(') +
          toPlain(result) +
          (variable === 'x' ? '' : ')'),
      steps: diff.steps,
      note: noteParts.length === 0 ? null : noteParts.join(' '),
    };
  }

  /// 積分：求不定積分或定積分。
  static integrate(raw: string, lower?: string, upper?: string): Solution {
    let s = CalculusSolver.normalize(raw);
    s = CalculusSolver.stripPrefixes(s);
    s = CalculusSolver.stripTrailingDifferential(s);
    if (s.length === 0) throw new ParseException('請輸入要積分的表達式');
    const f = parseExpression(s);
    const integ = new Integrator();
    if (lower != null && lower.trim().length > 0 &&
        upper != null && upper.trim().length > 0) {
      const lo = parseExpression(lower.trim());
      const hi = parseExpression(upper.trim());
      return integ.solveDefinite(f, 'x', lo, hi);
    }
    return integ.solveIndefinite(f, 'x');
  }

  /// 極限：解析 lim_{x->a} f(x) 或配合輸入框的極限点。
  static limit(raw: string, point?: string): Solution {
    let s = CalculusSolver.normalize(raw);
    let varName: string | null = null;
    let pointStr: string | null = null;
    let exprStr: string;

    if (s.startsWith('lim')) {
      s = s.substring(3).trim();
      if (s.startsWith('_')) s = s.substring(1).trim();
      if (s.startsWith('{')) {
        const end = s.indexOf('}');
        if (end < 0) throw new ParseException('極限格式不完整，請輸入如 lim_{x->2} (x^2-4)/(x-2)');
        const inner = s.substring(1, end);
        const arrow = CalculusSolver.findArrow(inner);
        if (arrow < 0) throw new ParseException('極限格式不完整，請輸入如 lim_{x->2} (x^2-4)/(x-2)');
        varName = inner.substring(0, arrow).trim();
        pointStr = inner.substring(arrow + 2).trim();
        exprStr = s.substring(end + 1).trim();
      } else {
        // 形如 lim x->2 (x^2-4)/(x-2)
        const arrow = CalculusSolver.findArrow(s);
        if (arrow < 0) {
          throw new ParseException('請指明極限点，例如 lim_{x->2} (x^2-4)/(x-2)');
        }
        const before = s.substring(0, arrow).trim();
        if (before.length !== 1) {
          throw new ParseException('極限格式不完整，請輸入如 lim_{x->2} (x^2-4)/(x-2)');
        }
        varName = before;
        const after = s.substring(arrow + 2).trim();
        const sp = after.indexOf(' ');
        if (sp < 0) {
          pointStr = after;
          exprStr = '';
        } else {
          pointStr = after.substring(0, sp);
          exprStr = after.substring(sp + 1).trim();
        }
      }
      if (exprStr.length === 0) throw new ParseException('請輸入極限的表達式部分');
    } else {
      exprStr = s;
      varName = point != null && point.trim().length > 0 ? 'x' : null;
      pointStr = point ?? null;
      if (varName == null) {
        throw new ParseException('請輸入完整的極限，例如 lim_{x->2} (x^2-4)/(x-2)');
      }
    }

    if (pointStr == null || pointStr.trim().length === 0) {
      throw new ParseException('請指明極限点，例如 x -> 2');
    }
    if (pointStr.includes('inf')) {
      throw new ParseException('暂不支持無穷遠的極限（如 x -> inf）。');
    }
    const f = parseExpression(exprStr);
    const at = parseExpression(pointStr.trim());
    const ls = new LimitSolver();
    return ls.solve(f, varName!, at);
  }

  private static findArrow(s: string): number {
    for (const a of ['->', '=>', '→']) {
      const i = s.indexOf(a);
      if (i >= 0) return i;
    }
    return -1;
  }

  /// 隱函數微分：輸入方程，求 dy/dx 或 dx/dy。
  static implicit(raw: string, dxOverDy = false): Solution {
    let s = CalculusSolver.normalize(raw);
    s = CalculusSolver.stripPrefixes(s);
    if (!s.includes('=')) {
      throw new ParseException('請輸入完整的方程，例如 x^2 + y^2 = 1');
    }
    const idx = s.indexOf('=');
    const lhs = s.substring(0, idx).trim();
    const rhs = s.substring(idx + 1).trim();
    if (lhs.length === 0 || rhs.length === 0) {
      throw new ParseException('方程不完整，請輸入如 x^2 + y^2 = 1 的方程');
    }
    return implicitDifferentiate(
        parseExpression(lhs), parseExpression(rhs), dxOverDy);
  }

  // ================= 輸入规范化 =================

  /// 把 Unicode 数学符号転為 ASCII、去掉多餘空白、転小寫。
  static normalize(raw: string): string {
    let s = raw;
    const replacements: Record<string, string> = {
      '−': '-', '–': '-', '—': '-',
      '·': '*', '×': '*', '∗': '*',
      '÷': '/',
      'π': 'pi', '√': 'sqrt', '∫': 'int',
      '²': '^2', '³': '^3',
      '＝': '=', '（': '(', '）': ')', '［': '(', '］': ')',
      '→': '->',
      '　': ' ',
      '，': ' ', '、': ' ',
    };
    for (const [k, v] of Object.entries(replacements)) {
      s = s.split(k).join(v);
    }
    s = s.toLowerCase();
    // 压缩连续空白
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  /// 去掉常見的導數／積分前綴。
  static stripPrefixes(s: string): string {
    const prefixes = [
      'dy/dx of', 'd/dx of', 'd/dy of', 'dx/dy of', 'dydx of', 'dxdy of',
      'dy/dx', 'd/dx', 'd/dy', 'dx/dy', 'dydx', 'dxdy',
      'derivative of', 'differentiate', 'diff of', 'diff',
      'integral of', 'integrate', 'int ',
      '求導', '微分', '導數', '積分', '极限', '極限',
    ];
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of prefixes) {
        if (s.startsWith(p)) {
          s = s.substring(p.length).trim();
          changed = true;
          break;
        }
      }
    }
    return s;
  }

  /// 去掉結尾的 dx / dy（積分記號的尾巴）。
  static stripTrailingDifferential(s: string): string {
    if (s.length === 0) return s;
    if (s.endsWith(' dx') || s.endsWith(' dy')) {
      return s.substring(0, s.length - 3).trim();
    }
    if ((s.endsWith('dx') || s.endsWith('dy')) && s.length > 2) {
      const before = s[s.length - 3];
      if (before === ' ' || before === ')' || before === '^' || before === '*') {
        return s.substring(0, s.length - 2).trim();
      }
    }
    return s;
  }
}
