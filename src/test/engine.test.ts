/// 引擎測試：自 Flutter 版 test/engine_test.dart 移植，驗證行為一致。
import { describe, expect, it } from 'vitest';

import { Differentiator } from '../engine/derivative';
import { evaluateNumeric } from '../engine/evaluate';
import { variables } from '../engine/expression';
import { Integrator } from '../engine/integral';
import { parseExpression, ParseException } from '../engine/parser';
import { toDsl, toPlain } from '../engine/printer';
import { simplify } from '../engine/simplify';
import { CalculusSolver } from '../engine/solver';

const p = (s: string) => parseExpression(s);

describe('解析器', () => {
  it('基本表達式', () => {
    expect(variables(p('2x+1'))).toEqual(new Set(['x']));
    expect(variables(p('x^2'))).toEqual(new Set(['x']));
    expect(variables(p('sin(x)'))).toEqual(new Set(['x']));
    expect(variables(p('2x(x+1)'))).toEqual(new Set(['x']));
    expect(variables(p('x^2 + y^2 = 1'.split('=')[0]))).toEqual(new Set(['x', 'y']));
  });

  it('非法輸入会抛异常', () => {
    expect(() => p('x^')).toThrow(ParseException);
    expect(() => p('')).toThrow(ParseException);
    expect(() => p('sin(')).toThrow(ParseException);
  });

  it('分數化簡為精確數', () => {
    const e = simplify(p('3/4'));
    expect(e.kind).toBe('num');
    if (e.kind === 'num') expect(e.value.toString()).toBe('3/4');
  });

  it('隐式乘法', () => {
    // 2x(x+1) = 2*x*(x+1)
    const e = p('2x(x+1)');
    expect(e.kind).toBe('bin');
  });
});

describe('微分', () => {
  it('冪法則結構', () => {
    const sol = CalculusSolver.differentiate('x^2');
    expect(sol.answerDsl).toBe('dydx = 2x');
    expect(sol.steps.length).toBeGreaterThan(0);
  });

  it('多項式', () => {
    const sol = CalculusSolver.differentiate('3x^4 + 2x^2 - 5x + 7');
    expect(sol.answerDsl).toBe('dydx = 12x^{3} + 4x - 5');
  });

  it('與數值微分一致', () => {
    const cases = [
      'x^3 + 2x',
      'sin(x^2)',
      'e^(2x)',
      'ln(x^2 + 1)',
      '(x^2 + 1)/(x - 1)',
      'x*sin(x)',
      'sqrt(x)',
      '3x^4 + 2x^2 - 5x + 7',
      'e^x',
      '2^(x)',
    ];
    for (const src of cases) {
      const f = p(src);
      const d = new Differentiator('x');
      const dfExpr = d.differentiate(f);
      for (const x0 of [0.7, 1.3, 2.1]) {
        const h = 1e-5;
        const numeric = (evaluateNumeric(f, { x: x0 + h })! -
                evaluateNumeric(f, { x: x0 - h })!) /
            (2 * h);
        const symbolic = evaluateNumeric(dfExpr, { x: x0 })!;
        expect(Math.abs(symbolic - numeric)).toBeLessThan(1e-4);
      }
    }
  });

  it('隱函數微分：圆', () => {
    const sol = CalculusSolver.implicit('x^2 + y^2 = 1');
    expect(sol.answerDsl).toBe('dydx = -frac{x}{y}');
  });

  it('隱函數微分：folium', () => {
    const sol = CalculusSolver.implicit('x^3 + y^3 = 6xy');
    expect(sol.answerDsl.startsWith('dydx =')).toBe(true);
    expect(sol.steps.length).toBeGreaterThanOrEqual(3);
  });

  it('隱函數微分：dx/dy', () => {
    const sol = CalculusSolver.implicit('x^2 + y^2 = 1', true);
    expect(sol.answerDsl).toBe('dxdy = -frac{y}{x}');
  });

  it('微分方程会自动走隐函数', () => {
    const sol = CalculusSolver.differentiate('x^2 + y^2 = 1');
    expect(sol.answerDsl).toBe('dydx = -frac{x}{y}');
  });
});

describe('積分', () => {
  it('冪法則', () => {
    const sol = CalculusSolver.integrate('2x');
    expect(sol.answerDsl).toBe('int (2x) dx = x^{2} + C');
  });

  it('多項式', () => {
    const sol = CalculusSolver.integrate('3x^2 - 4x + 1');
    expect(sol.answerDsl).toBe('int (3x^{2} - 4x + 1) dx = x^{3} - 2x^{2} + x + C');
  });

  it('1/x', () => {
    const sol = CalculusSolver.integrate('1/x');
    expect(sol.answerDsl).toBe('int (frac{1}{x}) dx = ln(|x|) + C');
  });

  it('e^(2x) 換元', () => {
    const sol = CalculusSolver.integrate('e^(2x)');
    expect(sol.answerDsl).toBe('int (e^{2x}) dx = frac{1}{2}e^{2x} + C');
  });

  it('sin(3x) 換元', () => {
    const sol = CalculusSolver.integrate('sin(3x)');
    expect(sol.answerDsl).toBe('int (sin(3x)) dx = -frac{1}{3}cos(3x) + C');
  });

  it('2x*cos(x^2) 換元', () => {
    const sol = CalculusSolver.integrate('2x*cos(x^2)');
    expect(sol.answerDsl).toBe('int (2x*cos(x^{2})) dx = sin(x^{2}) + C');
  });

  it('x*e^x 分部積分', () => {
    const sol = CalculusSolver.integrate('x*e^x');
    expect(sol.answerDsl).toBe('int (x*e^{x}) dx = x*e^{x} - e^{x} + C');
  });

  it('ln(x) 分部積分', () => {
    const sol = CalculusSolver.integrate('ln(x)');
    expect(sol.answerDsl).toBe('int (ln(x)) dx = x*ln(x) - x + C');
  });

  it('arctan 型', () => {
    const sol = CalculusSolver.integrate('1/(1 + x^2)');
    expect(sol.answerDsl).toBe('int (frac{1}{x^{2} + 1}) dx = arctan(x) + C');
  });

  it('与数值积分一致（Simpson）', () => {
    const cases = [
      '2x',
      '3x^2 - 4x + 1',
      'e^(2x)',
      'sin(3x)',
      'x*e^x',
      '2x*cos(x^2)',
      '1/(1 + x^2)',
      'ln(x)',
      '1/x',
      'sec(x)^2',
    ];
    for (const src of cases) {
      const integ = new Integrator();
      const anti = integ.antiderivative(p(src), 'x');
      const a = 0.3, b = 1.4; // 避开 sec² 的极点 (π/2)
      const n = 1000;
      const h = (b - a) / n;
      let sum = evaluateNumeric(p(src), { x: a })! +
          evaluateNumeric(p(src), { x: b })!;
      for (let i = 1; i < n; i++) {
        const xx = a + i * h;
        sum += (i % 2 === 0 ? 2 : 4) * evaluateNumeric(p(src), { x: xx })!;
      }
      const simpson = sum * h / 3;
      const exact = evaluateNumeric(anti, { x: b })! -
          evaluateNumeric(anti, { x: a })!;
      expect(Math.abs(exact - simpson)).toBeLessThan(1e-4);
    }
  });

  it('定積分：2x 从 0 到 2', () => {
    const sol = CalculusSolver.integrate('2x', '0', '2');
    expect(sol.answerDsl).toBe('int_{0}^{2} (2x) dx = 4');
  });

  it('定積分：sin(x) 从 0 到 pi', () => {
    const sol = CalculusSolver.integrate('sin(x)', '0', 'pi');
    expect(sol.answerDsl).toBe('int_{0}^{pi} (sin(x)) dx = 2');
  });

  it('定積分：1/x 从 1 到 e', () => {
    const sol = CalculusSolver.integrate('1/x', '1', 'e');
    expect(sol.answerDsl).toBe('int_{1}^{e} (frac{1}{x}) dx = 1');
  });
});

describe('極限', () => {
  it('因式分解約分', () => {
    const sol = CalculusSolver.limit('lim_{x->2} (x^2 - 4)/(x - 2)');
    expect(sol.answerDsl).toBe('4');
  });

  it('洛必达：sin(x)/x', () => {
    const sol = CalculusSolver.limit('lim_{x->0} sin(x)/x');
    expect(sol.answerDsl).toBe('1');
  });

  it('洛必达：(sqrt(x+1)-1)/x', () => {
    const sol = CalculusSolver.limit('lim_{x->0} (sqrt(x + 1) - 1)/x');
    expect(sol.answerDsl).toBe('frac{1}{2}');
  });

  it('直接代入', () => {
    const sol = CalculusSolver.limit('lim_{x->1} (x^2 + 3x)');
    expect(sol.answerDsl).toBe('4');
  });

  it('配合極限点欄位', () => {
    const sol = CalculusSolver.limit('(x^2 - 9)/(x - 3)', '3');
    expect(sol.answerDsl).toBe('6');
  });
});

describe('打印機', () => {
  it('負次冪转分數', () => {
    const e = p('1/x');
    expect(toDsl(simplify(e))).toBe('frac{1}{x}');
  });

  it('純文字輸出', () => {
    const e = p('x^2 + 3x');
    expect(toPlain(e)).toBe('x^2 + 3*x');
  });
});
