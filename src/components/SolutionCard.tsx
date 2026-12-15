/// 解答卡片：答案、附註與逐步解題步驟。
/// 對應 Flutter 版 main.dart 的 SolutionCard / StepCard。

import { useState } from 'react';
import type { Solution, SolutionStep } from '../engine';
import { MathView } from '../math/MathView';

export function SolutionCard({ solution }: { solution: Solution }) {
  const [toast, setToast] = useState<string | null>(null);

  const copyAnswer = async (): Promise<void> => {
    const text = solution.answerPlain;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // 非安全環境（如 http）時的備援方案
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
    setToast('答案已複製');
    window.setTimeout(() => setToast(null), 2000);
  };

  return (
    <div className="solution-card">
      <div className="answer-header">
        <span className="answer-title">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7zm2.85 8.9l-.85.6V16h-4v-2.1l-.85-.6C7.8 12.16 7 10.63 7 9c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.63-.8 3.16-2.15 4.9z" />
          </svg>
          答案
        </span>
        <button className="btn-text small" onClick={copyAnswer}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
          </svg>
          複製答案
        </button>
      </div>
      <div className="answer-math">
        <MathView dsl={solution.answerDsl} size={22} />
      </div>
      {solution.note != null && <div className="answer-note">{solution.note}</div>}
      <hr className="divider" />
      <div className="steps-title">解題步驟（共 {solution.steps.length} 步）</div>
      {solution.steps.map((step, i) => (
        <StepCard key={i} index={i + 1} step={step} />
      ))}
      {toast != null && <div className="toast">{toast}</div>}
    </div>
  );
}

function StepCard({ index, step }: { index: number; step: SolutionStep }) {
  return (
    <div className="step-card">
      <div className="step-header">
        <span className="step-avatar">{index}</span>
        <span className="step-title">{step.title}</span>
      </div>
      {step.formula != null && (
        <div className="step-formula">
          <MathView dsl={step.formula} size={15} color="var(--text-variant)" />
        </div>
      )}
      {step.work != null && (
        <div className="step-work">
          <MathView dsl={step.work} size={17} />
        </div>
      )}
      <div className="step-explanation">{step.explanation}</div>
    </div>
  );
}
