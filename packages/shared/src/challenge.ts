/** 聊天挑戰器的資料形狀（伺服器與網頁共用）。 */

/** 她目前的表情／情緒，網頁用來換頭像旁的小表情。 */
export const EXPRESSIONS = ['開心', '大笑', '害羞', '普通', '冷淡', '不耐煩', '傻眼', '生氣'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

/** 一場挑戰的狀態。 */
export type SessionStatus = 'playing' | 'cleared' | 'blocked' | 'surrendered';

/** 角色卡（給選角畫面看的公開資訊，不含完整人設）。 */
export interface CharacterCard {
  id: string;
  name: string;
  /** 年齡（沒寫 = null）與職業，選角卡與聊天標題用。 */
  age: number | null;
  job: string;
  /** 她在交友軟體上的自介（一行一句）。 */
  intro: string;
  /** 1～5 顆星。 */
  difficulty: number;
  color: string;
  emoji: string;
  /** 頭像圖片網址（characters/ 裡同檔名的圖片），沒有就用 emoji。 */
  avatar: string | null;
  startScore: number;
  /** 內建角色（repo 附的）還是觀眾自己放進來的。 */
  builtin: boolean;
  /** 這個角色目前的挑戰狀態（還沒開始 = null）。 */
  status: SessionStatus | null;
  score: number | null;
  turns: number;
}

export interface ChatMessage {
  id: string;
  from: 'me' | 'her' | 'system';
  text: string;
  /** 毫秒時間戳。 */
  at: number;
  /** 我的訊息：這則造成的好感變化與原因（裁判給的）。 */
  delta?: number;
  reason?: string;
  /** 我的訊息：她已讀但沒回。 */
  ghosted?: boolean;
}

export interface SessionView {
  characterId: string;
  status: SessionStatus;
  score: number;
  /** 一路的好感度變化（含開場值），畫走勢用。 */
  history: number[];
  turns: number;
  expression: Expression;
  /** 她最新的內心 OS（網頁可選擇顯示）。 */
  inner: string;
  messages: ChatMessage[];
  /** 好感已達標、等玩家開口邀約。 */
  readyToInvite: boolean;
  /** 這個角色在玩家開口邀約前好感有上限，而且已經到頂——提示玩家該開口了。 */
  stuckUntilInvite: boolean;
  /** 結束後的賽後講評（還沒產生 = null）。 */
  review: string | null;
}

export interface ScenarioView {
  title: string;
  goal: string;
  /** 好感度達到這個數字、開口邀約就成功。 */
  winScore: number;
  intro: string;
}

export interface ChallengeOverview {
  scenario: ScenarioView;
  characters: CharacterCard[];
  /** LLM 連線設定好了沒（沒有就先帶去設定頁）。 */
  llmConfigured: boolean;
  /** 讀角色檔時遇到的問題（檔名＋原因），顯示給觀眾看。 */
  problems: string[];
}

/** 送出一句話之後伺服器回的結果。 */
export interface TurnResult {
  session: SessionView;
  /** 這一回合她新傳的訊息 id（網頁照順序一則一則顯示）。 */
  newMessageIds: string[];
  delta: number;
  reason: string;
}
