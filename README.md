# 微積分幫手（React 版）

Flutter 版 [calculus_helper](../calculus_helper) 的 React 重實作：輸入微積分題目，顯示**精確答案、KaTeX 排版公式與逐步解題步驟**。

計算引擎與 Flutter 版共用同一套演算法，並使用 **BigInt 精確有理數運算**，分數結果不會有浮點誤差（例如 1/3 不會變成 0.33333333）。

<p align="center">
  <img src="docs/screenshots/react-home.png" alt="微分頁面主畫面" width="720">
</p>

## 功能

### 📈 微分

- **冪法則、積法則、商法則、鏈式法則**一應俱全
- 支援三角函數、指數函數、對數函數、反三角函數、雙曲函數、根號與絕對值
- 可切換對 x、y 或 t 微分
- 輸入方程（如 x^2 + y^2 = 1）時，自動轉為**隱函數微分**處理

例子：輸入 `sin(x^2)` → 答案 `dy/dx = 2x·cos(x²)`，附 3 步鏈式法則推導。

<p align="center">
  <img src="docs/screenshots/react-derivative.png" alt="微分示例：sin(x^2) 的鏈式法則推導" width="640">
</p>

### ∫ 積分

- **不定積分**：基本積分表、和差線性性質、換元法、分部積分
- **定積分**：填上／下限即計算（微積分基本計算定理），上下限可以是運算式（如 `0`、`sqrt(pi/2)`）

例子：輸入 `2x*cos(x^2)`（下限 0、上限 `sqrt(pi/2)`）→ 精確值 sin(π/2) − sin(0) = 1，附 4 步換元法推導。

<p align="center">
  <img src="docs/screenshots/react-integral.png" alt="積分示例：換元法與定積分計算" width="640">
</p>

### 🎯 極限

- **直接代入**：非未定式直接求值
- **因式分解約分**：以綜合除法找出公因式並約去（0/0 型）
- **洛必達法則**：對未定式分子分母分別微分

例子：輸入 `lim_{x->2} (x^2 - 4)/(x - 2)` → 答案 4，附因式分解、約分、代入三步驟。

<p align="center">
  <img src="docs/screenshots/react-limit.png" alt="極限示例：因式分解約分" width="640">
</p>

### 🌀 隱函數微分

- 兩邊對 x 微分（y 視為 x 的函數）、移項、解出 **dy/dx**
- 可切換求 **dx/dy**

例子：輸入 `x^3 + y^3 = 6xy`（帕斯卡蝸牛線）→ 兩邊微分、移項、解出 dy/dx，共 3 步。

<p align="center">
  <img src="docs/screenshots/react-implicit.png" alt="隱函數示例：x^3 + y^3 = 6xy" width="640">
</p>

### 其他特色

- 每題都附：**所用公式、代入過程、中文解釋**，一鍵複製答案
- 內建**使用說明**（右上角 help 圖示），彙整輸入格式與各頁功能
- KaTeX 排版：分數、冪、根號、積分號、極限符號等數學符號精美呈現；步驟中的中英混排文字自動分段渲染

<p align="center">
  <img src="docs/screenshots/react-help.png" alt="使用說明面板" width="720">
</p>

## 快速開始

```bash
npm install        # 安裝依賴
npm run dev        # 開發模式：http://localhost:5173
npm run build      # 生產建置（輸出到 dist/）
npm run preview    # 預覽生產建置
npm test           # 執行 41 個測試（引擎 + DSL 轉換 + KaTeX 渲染 + UI 冒煙）
```

## 專案結構

```
src/
  engine/           # 計算引擎（自 Flutter lib/engine/ 逐檔移植）
    rational.ts       精確有理數（BigInt）
    expression.ts     表達式 AST
    parser.ts         表達式解析器（隱式乘法、|x|、pi/e、函數別名）
    derivative.ts     微分引擎（含解題步驟）
    simplify.ts       表達式化簡（同類項合併、約分、冪合併）
    integral.ts       積分引擎（積分表、換元、分部）
    limit.ts          極限（因式分解、洛必達）
    implicit.ts       隱函數微分
    evaluate.ts       數值求值與特殊角精確值
    printer.ts        DSL / 純文字輸出
    solver.ts         總入口（輸入正規化、分發）
  math/
    dslToLatex.ts     DSL → LaTeX 轉換器
    MathView.tsx      KaTeX 渲染元件（中英混排自動分段）
  components/
    SolverPage.tsx    通用題目頁面（四個分頁的設定也在此）
    SolutionCard.tsx  解答卡片與步驟卡片（含複製答案）
    HelpSheet.tsx     使用說明
    Icon.tsx          內嵌 SVG 圖示
  App.tsx             主應用（Material 3 風格分頁介面）
  test/               測試
docs/screenshots/     # 本文件使用的截圖
```

## 與 Flutter 版的差異

1. **數學渲染**：Flutter 版使用自製 DSL 渲染器（math_view.dart）；React 版改用 KaTeX，排版更精美。DSL → LaTeX 由 dslToLatex.ts 轉換，步驟中的中英混排文字會自動分段渲染。
2. **修正兩個顯示 bug**（Flutter 原版存在）：
   - (x-1)^{2} 曾被印成 x - 1^{2}（冪的底未加括號），現已修正。
   - 純文字輸出中負次冪（如 x^-2）曾被印成字面量 ^{k}（未代入 k 的值），現已修正。
3. **一致的已知限制**（與原版相同）：
   - sin(x*y) = x、e^(x*y) + y^2 = 1 這類 dy/dx 出現在和差因子內的方程，會顯示「不是線性」的不支援訊息（原版行為相同）。
   - 暫不支持 x^x 等變數次冪、無窮遠的極限、超出基本方法的複雜積分。

## 測試

```bash
npm test
```

共 41 個測試：包含自 Flutter 版 test/engine_test.dart 移植的 31 個引擎測試（期望值完全相同），以及 DSL 轉換、KaTeX 渲染、UI 冒煙測試。

## 授權

[MIT](LICENSE) © Jimmy
