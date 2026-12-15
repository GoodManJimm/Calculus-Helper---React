/// 通用題目頁面：輸入框、範例、選項、計算按鈕與解答卡片。
/// 對應 Flutter 版 main.dart 的 SolverPage。

import { useState } from 'react';
import { CalculusSolver, ParseException, UnsupportedFeature } from '../engine';
import type { Solution } from '../engine';
import { SolutionCard } from './SolutionCard';

export interface PageConfig {
  key: string;
  labelText: string;
  hintText: string;
  examples: string[];
  selectorLabel?: string;
  selectorOptions?: string[];
  fieldLabels?: string[];
  fieldHints?: string[];
  compute: (input: string, fields: string[], selectorIndex: number) => Solution;
}

export function SolverPage({ config }: { config: PageConfig }) {
  const [input, setInput] = useState('');
  const [fields, setFields] = useState<string[]>(() =>
    (config.fieldLabels ?? []).map(() => ''),
  );
  const [selectorIndex, setSelectorIndex] = useState(0);
  const [solution, setSolution] = useState<Solution | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runCompute = (text: string, fieldsArr: string[], selIdx: number): void => {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      setError('請先輸入題目');
      setSolution(null);
      return;
    }
    try {
      setSolution(config.compute(trimmed, fieldsArr, selIdx));
      setError(null);
    } catch (e) {
      setSolution(null);
      if (e instanceof ParseException || e instanceof UnsupportedFeature) {
        setError(e.message);
      } else {
        setError('發生意外錯誤：' + String(e));
      }
    }
  };

  const compute = (): void => runCompute(input, fields, selectorIndex);

  const clear = (): void => {
    setInput('');
    setFields((config.fieldLabels ?? []).map(() => ''));
    setSolution(null);
    setError(null);
  };

  const useExample = (ex: string): void => {
    setInput(ex);
    runCompute(ex, fields, selectorIndex);
  };

  const setField = (idx: number, value: string): void => {
    setFields((prev) => prev.map((v, i) => (i === idx ? value : v)));
  };

  return (
    <div className="solver-page">
      <div className="text-field">
        <label htmlFor={config.key + '-input'}>{config.labelText}</label>
        <div className="input-wrap">
          <input
            id={config.key + '-input'}
            value={input}
            placeholder={config.hintText}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') compute();
            }}
          />
          {input.length > 0 && (
            <button
              className="icon-btn"
              title="清除"
              aria-label="清除輸入"
              onClick={() => setInput('')}
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="chip-wrap">
        {config.examples.map((ex) => (
          <button key={ex} className="chip" onClick={() => useExample(ex)}>
            {ex}
          </button>
        ))}
      </div>

      {config.selectorLabel != null && (
        <div className="selector-block">
          <div className="selector-label">{config.selectorLabel}</div>
          <div className="chip-wrap">
            {config.selectorOptions!.map((opt, i) => (
              <button
                key={opt}
                className={'chip choice' + (selectorIndex === i ? ' selected' : '')}
                onClick={() => setSelectorIndex(i)}
              >
                {selectorIndex === i && (
                  <span className="chip-check">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                    </svg>
                  </span>
                )}
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {config.fieldLabels != null && (
        <div className="field-row">
          {config.fieldLabels.map((label, i) => (
            <div className="text-field" key={label}>
              <label htmlFor={config.key + '-field-' + i}>{label}</label>
              <input
                id={config.key + '-field-' + i}
                value={fields[i] ?? ''}
                placeholder={config.fieldHints?.[i]}
                onChange={(e) => setField(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') compute();
                }}
              />
            </div>
          ))}
        </div>
      )}

      <div className="btn-row">
        <button className="btn-filled" onClick={compute}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
          計算
        </button>
        <button className="btn-text" onClick={clear}>
          清除
        </button>
      </div>

      {error != null && (
        <div className="error-box" role="alert">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="error-icon">
            <path d="M11 15h2v2h-2v2zm0-8h2v6h-2V7zm.99-5C6.47 2 2 6.48 2 12s4.47 10 10 10 10-4.48 10-10S17.52 2 12.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z" />
          </svg>
          <span>{error}</span>
        </div>
      )}

      {solution != null && <SolutionCard solution={solution} />}
    </div>
  );
}

// 供 App 使用：各分頁的計算函數接線（對應 main.dart 各页面）。
export const PAGE_CONFIGS: PageConfig[] = [
  {
    key: 'diff',
    labelText: '微分題目',
    hintText: '例如：x^2 + 3x、sin(x^2)、e^(2x)、(x^2+1)/(x-1)',
    examples: [
      'x^2',
      '3x^4 + 2x^2 - 5x + 7',
      'sin(x^2)',
      'e^(2x)',
      'ln(x^2 + 1)',
      '(x^2 + 1)/(x - 1)',
      'x*sin(x)',
      'sqrt(x)',
      'x^2 + y^2 = 1',
    ],
    selectorLabel: '對哪個變數微分',
    selectorOptions: ['x', 'y', 't'],
    compute: (input, _fields, selectorIndex) =>
      CalculusSolver.differentiate(input, ['x', 'y', 't'][selectorIndex]),
  },
  {
    key: 'integ',
    labelText: '積分題目',
    hintText: '例如：2x、3x^2 - 4x + 1、e^(2x)、2x*cos(x^2)',
    examples: [
      '2x',
      '3x^2 - 4x + 1',
      '1/x',
      'e^(2x)',
      'sin(3x)',
      '2x*cos(x^2)',
      'x*e^x',
      '1/(1 + x^2)',
      'ln(x)',
      'sec(x)^2',
    ],
    fieldLabels: ['下限（選填）', '上限（選填）'],
    fieldHints: ['例如：0', '例如：1 或 pi'],
    compute: (input, fields) => CalculusSolver.integrate(input, fields[0], fields[1]),
  },
  {
    key: 'limit',
    labelText: '極限題目',
    hintText: '例如：lim_{x->2} (x^2 - 4)/(x - 2)',
    examples: [
      'lim_{x->2} (x^2 - 4)/(x - 2)',
      'lim_{x->0} sin(x)/x',
      'lim_{x->3} (x^2 - 9)/(x - 3)',
      'lim_{x->0} (sqrt(x + 1) - 1)/x',
    ],
    fieldLabels: ['極限点（若題目未含 lim）'],
    fieldHints: ['例如：2'],
    compute: (input, fields) => CalculusSolver.limit(input, fields[0]),
  },
  {
    key: 'implicit',
    labelText: '隱函數方程',
    hintText: '例如：x^2 + y^2 = 1、x^3 + y^3 = 6xy',
    examples: [
      'x^2 + y^2 = 1',
      'x^3 + y^3 = 6xy',
      'x*y + y^2 = 4',
      'sin(x*y) = x',
      'e^(x*y) + y^2 = 1',
    ],
    selectorLabel: '求哪个导数',
    selectorOptions: ['dy/dx', 'dx/dy'],
    compute: (input, _fields, selectorIndex) =>
      CalculusSolver.implicit(input, selectorIndex === 1),
  },
];
