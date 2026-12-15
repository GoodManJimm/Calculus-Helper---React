/// 解答模型。自 Flutter 版 lib/engine/solution.dart 移植。

/// 解題步驟。
export interface SolutionStep {
  /// 法則名稱（例如「冪法則」）。
  title: string;

  /// 一般公式（數學 DSL 字串，供 MathView 渲染），可為 null。
  formula?: string | null;

  /// 本題的具體應用（DSL 字串），可為 null。
  work?: string | null;

  /// 文字解釋。
  explanation: string;
}

/// 完整解答：題目、答案、步驟與附註。
export interface Solution {
  /// 題目（DSL 字串）。
  questionDsl: string;

  /// 答案（DSL 字串）。
  answerDsl: string;

  /// 答案（純文字，供複製）。
  answerPlain: string;

  /// 解題步驟。
  steps: SolutionStep[];

  /// 附註（例如積分常數 C、定義域等），可為 null。
  note?: string | null;
}
