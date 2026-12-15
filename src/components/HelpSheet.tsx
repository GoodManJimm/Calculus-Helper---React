/// 使用說明（對應 Flutter 版 main.dart 的 HelpSheet）。

const HELP_SECTIONS: Array<{ title: string; items: string[] }> = [
  {
    title: '輸入格式',
    items: [
      '乘號可寫 * 或直接相連：2x、3*(x+1)',
      '冪用 ^：x^2、e^(2x)、x^(1/2)',
      '函數要加括號：sin(x)、ln(x^2+1)、sqrt(x)、e^(2x)',
      '常數：pi（圆周率）、e（自然常數）',
      '絕對值用竖线：|x|',
      '分式直接寫：(x^2+1)/(x-1)',
      'log(x) 是以 10 為底的對數，ln(x) 是自然對數',
    ],
  },
  {
    title: '微分',
    items: [
      '輸入表達式即求對 x 的導數，可切換對 y 或 t 微分',
      '輸入方程（如 x^2 + y^2 = 1）會自動做隱函數微分',
      '支援：冪法則、積法則、商法則、鏈式法則、三角、指數、對數等',
    ],
  },
  {
    title: '積分',
    items: [
      '不定積分會附上積分常數 C',
      '填上、下限即計算定積分（微積分基本定理）',
      '支援基本積分表、換元法、分部積分',
    ],
  },
  {
    title: '極限',
    items: [
      '格式：lim_{x->2} (x^2-4)/(x-2)',
      '也可只輸入表達式，在「極限点」欄填入趨近的值',
      '支援直接代入、因式分解約分、洛必达法则',
    ],
  },
  {
    title: '隱函數',
    items: [
      '輸入含 x 和 y 的方程，選擇要求 dy/dx 或 dx/dy',
      '两边同时微分，含 y 的项会乘上 dy/dx（鏈式法則）',
    ],
  },
  {
    title: '目前的限制',
    items: [
      '暫不支持：x^x 等變數次冪、無穷遠的極限、超出基本方法的複雜積分',
      '結果会尽量化簡，但複雜表達式可能保留未完全展開的形式',
    ],
  },
];

export function HelpSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="help-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="help-handle" />
        <div className="help-head">
          <h2>使用說明</h2>
          <button className="icon-btn dark" onClick={onClose} aria-label="關閉">
            ×
          </button>
        </div>
        <div className="help-body">
          {HELP_SECTIONS.map((sec) => (
            <div className="help-section" key={sec.title}>
              <div className="help-section-title">{sec.title}</div>
              {sec.items.map((it) => (
                <div className="help-item" key={it}>
                  • {it}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
