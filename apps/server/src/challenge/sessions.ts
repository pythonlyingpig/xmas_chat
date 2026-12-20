import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ChatMessage, Expression, SessionStatus, SessionView } from '@dsim/shared';
import { config } from '../config';
import type { Character } from './characters';

/** 一個角色一份進行中的對話，存成 data/sessions/<角色>.json（重新整理網頁會接續）。 */
export interface Session {
  characterId: string;
  status: SessionStatus;
  score: number;
  history: number[];
  turns: number;
  expression: Expression;
  inner: string;
  messages: ChatMessage[];
  /** 玩家是否已經開口邀約過。 */
  invited: boolean;
  /** 好感已碰到「邀約前上限」而玩家還沒開口約。 */
  stuck?: boolean;
  review: string | null;
  startedAt: number;
}

const fileOf = (id: string) => path.join(config.sessionsDir, `${id}.json`);

export function newMessage(from: ChatMessage['from'], text: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  return { id: randomUUID(), from, text, at: Date.now(), ...extra };
}

export function loadSession(id: string): Session | null {
  try {
    return JSON.parse(fs.readFileSync(fileOf(id), 'utf8')) as Session;
  } catch {
    return null;
  }
}

export function saveSession(s: Session): void {
  fs.mkdirSync(config.sessionsDir, { recursive: true });
  const tmp = `${fileOf(s.characterId)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, fileOf(s.characterId));
}

export function deleteSession(id: string): void {
  fs.rmSync(fileOf(id), { force: true });
}

export function startSession(c: Character): Session {
  const now = Date.now();
  const s: Session = {
    characterId: c.id,
    status: 'playing',
    score: c.startScore,
    history: [c.startScore],
    turns: 0,
    expression: '普通',
    inner: '',
    messages: [
      newMessage('system', `你和 ${c.name} 成為好友了，打聲招呼吧`, { at: now }),
      ...c.openers.map((text, i) => newMessage('her', text, { at: now + 1 + i })),
    ],
    invited: false,
    review: null,
    startedAt: now,
  };
  saveSession(s);
  return s;
}

export function toView(s: Session, winScore: number): SessionView {
  return {
    characterId: s.characterId,
    status: s.status,
    score: s.score,
    history: s.history,
    turns: s.turns,
    expression: s.expression,
    inner: s.inner,
    messages: s.messages,
    readyToInvite: s.status === 'playing' && s.score >= winScore,
    stuckUntilInvite: s.status === 'playing' && s.stuck === true && !s.invited,
    review: s.review,
  };
}
