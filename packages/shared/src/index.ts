/**
 * @dsim/shared — 伺服器與網頁共用的型別與設定結構。
 * LLM 設定結構沿用 Heartmorrow；challenge.ts 是聊天挑戰器自己的資料形狀。
 */
export * from './schemas/settings';
export * from './challenge';

/** 所有會改資料的請求都要帶這個標頭（本機 app 的跨站請求防護）。 */
export const APP_REQUEST_HEADER = 'x-heartmorrow';

/** 結構化 LLM 呼叫的結果。 */
export type StructuredResult<T> =
  | { ok: true; data: T; attempts: number; requestedMode?: import('./schemas/settings').StructuredOutputMode; finalMode?: import('./schemas/settings').StructuredOutputMode }
  | { ok: false; error: string; attempts: number; lastRaw?: string; requestedMode?: import('./schemas/settings').StructuredOutputMode; finalMode?: import('./schemas/settings').StructuredOutputMode };
