/// 驗證所有範例題目的答案與步驟都能通過 KaTeX 渲染（不抛錯、不走 fallback）。
import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { CalculusSolver, UnsupportedFeature } from '../engine';
import { dslToLatex } from '../math/dslToLatex';

/// 注意：sin(x*y) = x 與 e^(x*y) + y^2 = 1 在 Flutter 原版也會拋出
/// UnsupportedFeature（dy/dx 出現在和差因子內，被視為非線性），
/// 這裡验证「要么可渲染、要么拋出預期的不支援錯誤」。

const ALL_INPUTS: Array<[() => ReturnType<typeof CalculusSolver.differentiate>, string]> = [
  [() => CalculusSolver.differentiate('x^2'), '微分 x^2'],
  [() => CalculusSolver.differentiate('3x^4 + 2x^2 - 5x + 7'), '微分多項式'],
  [() => CalculusSolver.differentiate('sin(x^2)'), '微分 sin(x^2)'],
  [() => CalculusSolver.differentiate('e^(2x)'), '微分 e^(2x)'],
  [() => CalculusSolver.differentiate('ln(x^2 + 1)'), '微分 ln(x^2+1)'],
  [() => CalculusSolver.differentiate('(x^2 + 1)/(x - 1)'), '微分商法則'],
  [() => CalculusSolver.differentiate('x*sin(x)'), '微積法則'],
  [() => CalculusSolver.differentiate('sqrt(x)'), '微分 sqrt'],
  [() => CalculusSolver.differentiate('x^2 + y^2 = 1'), '微分方程→隱函數'],
  [() => CalculusSolver.integrate('2x'), '積分 2x'],
  [() => CalculusSolver.integrate('3x^2 - 4x + 1'), '積分多項式'],
  [() => CalculusSolver.integrate('1/x'), '積分 1/x'],
  [() => CalculusSolver.integrate('e^(2x)'), '積分 e^(2x)'],
  [() => CalculusSolver.integrate('sin(3x)'), '積分 sin(3x)'],
  [() => CalculusSolver.integrate('2x*cos(x^2)'), '積分換元'],
  [() => CalculusSolver.integrate('x*e^x'), '積分分部'],
  [() => CalculusSolver.integrate('1/(1 + x^2)'), '積分 arctan'],
  [() => CalculusSolver.integrate('ln(x)'), '積分 ln'],
  [() => CalculusSolver.integrate('sec(x)^2'), '積分 sec²'],
  [() => CalculusSolver.integrate('2x', '0', '2'), '定積分 0..2'],
  [() => CalculusSolver.integrate('sin(x)', '0', 'pi'), '定積分 0..pi'],
  [() => CalculusSolver.limit('lim_{x->2} (x^2 - 4)/(x - 2)'), '極限因式分解'],
  [() => CalculusSolver.limit('lim_{x->0} sin(x)/x'), '極限洛必达'],
  [() => CalculusSolver.limit('lim_{x->3} (x^2 - 9)/(x - 3)'), '極限因式分解2'],
  [() => CalculusSolver.limit('lim_{x->0} (sqrt(x + 1) - 1)/x'), '極限洛必达2'],
  [() => CalculusSolver.implicit('x^2 + y^2 = 1'), '隱函數圆'],
  [() => CalculusSolver.implicit('x^3 + y^3 = 6xy'), '隱函數folium'],
  [() => CalculusSolver.implicit('x*y + y^2 = 4'), '隱函數xy'],
  [() => CalculusSolver.implicit('sin(x*y) = x'), '隱函數sin'],
  [() => CalculusSolver.implicit('e^(x*y) + y^2 = 1'), '隱函數e'],
];

describe('KaTeX 渲染路徑', () => {
  it('所有答案與步驟均可渲染', () => {
    let rendered = 0;
    for (const [compute, name] of ALL_INPUTS) {
      let sol;
      try {
        sol = compute();
      } catch (e) {
        // sin(x*y) = x 與 e^(x*y) + y^2 = 1：dy/dx 出現在和差因子內，
        // 與 Flutter 原版一致地拋出 UnsupportedFeature。
        if (e instanceof UnsupportedFeature && (name === '隱函數sin' || name === '隱函數e')) {
          continue;
        }
        throw e;
      }
      const dsls = [sol.answerDsl, ...sol.steps.map((s) => s.formula ?? ''), ...sol.steps.map((s) => s.work ?? '')];
      for (const dsl of dsls) {
        if (!dsl) continue;
        const html = katex.renderToString(dslToLatex(dsl), { throwOnError: true, displayMode: false, strict: 'ignore' });
        expect(html).toContain('katex');
        rendered++;
      }
    }
    expect(rendered).toBeGreaterThan(100);
  });
});
