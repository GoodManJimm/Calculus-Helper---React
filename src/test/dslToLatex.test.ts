import { describe, expect, it } from 'vitest';
import { dslToLatex } from '../math/dslToLatex';
import { CalculusSolver } from '../engine/solver';

describe('dslToLatex', () => {
  it('基本形式', () => {
    expect(dslToLatex('dydx = 2x')).toBe('\\frac{dy}{dx} = 2x');
    expect(dslToLatex('frac{1}{2}e^{2x}')).toBe('\\frac{1}{2}e^{2x}');
    expect(dslToLatex('ln(|x|)')).toBe('\\ln(\\left|x\\right|)');
    expect(dslToLatex('ddx(x^{2})')).toBe('\\frac{d}{dx}\\left(x^{2}\\right)');
    expect(dslToLatex('lim_{x→2} (x^{2} - 4)')).toBe('\\lim_{x \\to 2} \\left(x^{2} - 4\\right)');
    expect(dslToLatex('int_{0}^{2} (2x) dx = 4')).toBe('\\int _{0}^{2} \\left(2x\\right) \\,dx = 4');
    expect(dslToLatex('sin(x)*cos(x)')).toBe('\\sin(x)\\cdot \\cos(x)');
    expect(dslToLatex('sqrt{x^{2} + 1}')).toBe('\\sqrt{x^{2} + 1}');
    expect(dslToLatex('pi')).toBe('\\pi ');
  });

  it('引擎实际输出皆可转换', () => {
    const dsls = [
      CalculusSolver.differentiate('x^2').answerDsl,
      CalculusSolver.differentiate('sin(x^2)').answerDsl,
      CalculusSolver.differentiate('e^(2x)').answerDsl,
      CalculusSolver.differentiate('(x^2 + 1)/(x - 1)').answerDsl,
      CalculusSolver.integrate('2x').answerDsl,
      CalculusSolver.integrate('e^(2x)').answerDsl,
      CalculusSolver.integrate('x*e^x').answerDsl,
      CalculusSolver.integrate('1/x').answerDsl,
      CalculusSolver.integrate('2x', '0', '2').answerDsl,
      CalculusSolver.limit('lim_{x->2} (x^2 - 4)/(x - 2)').answerDsl,
      CalculusSolver.limit('lim_{x->0} sin(x)/x').answerDsl,
      CalculusSolver.implicit('x^2 + y^2 = 1').answerDsl,
      ...CalculusSolver.differentiate('(x^2 + 1)/(x - 1)').steps.map((s) => s.work ?? ''),
      ...CalculusSolver.integrate('x*e^x').steps.map((s) => s.formula ?? '') ,
      ...CalculusSolver.implicit('x^2 + y^2 = 1').steps.map((s) => s.work ?? ''),
    ];
    for (const dsl of dsls) {
      if (!dsl) continue;
      // 只验证纯数学片段不含无法渲染的残留（不做逐字比对）
      const latex = dslToLatex(dsl);
      expect(latex.length).toBeGreaterThan(0);
      expect(latex).not.toContain('undefined');
    }
  });
});
