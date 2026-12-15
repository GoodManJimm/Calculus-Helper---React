/// 數學 DSL 渲染器：把引擎輸出的 DSL 字串（frac{a}{b}、x^{2}、ddx(...) 等）
/// 轉成 LaTeX 後以 KaTeX 渲染。中英混排的步驟文字會自動分段：
/// 中文以普通文字渲染，數學片段以 KaTeX 渲染。

import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { dslToLatex } from './dslToLatex';

interface Segment {
  text: string;
  isMath: boolean;
}

function isCjk(ch: string): boolean {
  const u = ch.codePointAt(0)!;
  return (
    (u >= 0x2e80 && u <= 0x9fff) || // CJK 部首、康熙、統合漢字（含 、。 等）
    (u >= 0xf900 && u <= 0xfaff) || // CJK 相容漢字
    (u >= 0xff00 && u <= 0xffef) // 全形標點
  );
}

function splitSegments(dsl: string): Segment[] {
  const segs: Segment[] = [];
  let cur = '';
  let curIsMath: boolean | null = null;
  for (const ch of dsl) {
    const m = !isCjk(ch);
    if (curIsMath == null) curIsMath = m;
    if (m !== curIsMath) {
      if (cur.length > 0) segs.push({ text: cur, isMath: curIsMath });
      cur = ch;
      curIsMath = m;
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 && curIsMath != null) segs.push({ text: cur, isMath: curIsMath });
  return segs;
}

function MathSegment({ src }: { src: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(dslToLatex(src), {
        throwOnError: true,
        displayMode: false,
        strict: 'ignore',
      });
    } catch {
      return null;
    }
  }, [src]);
  if (html == null) {
    return <code className="math-fallback">{src}</code>;
  }
  return <span className="katex-seg" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function MathView({
  dsl,
  size = 18,
  color,
}: {
  dsl: string;
  size?: number;
  color?: string;
}) {
  const segments = useMemo(() => splitSegments(dsl), [dsl]);
  return (
    <div className="math-view" style={{ fontSize: size, color }}>
      {segments.map((seg, i) =>
        seg.isMath ? (
          <MathSegment key={i} src={seg.text} />
        ) : (
          <span key={i} className="math-text-seg">
            {seg.text}
          </span>
        ),
      )}
    </div>
  );
}
