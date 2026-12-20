import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config';
import { intOf, metaOf, parseMd } from './markdown';

/** 情境（scenario.md）：這場挑戰的目標與門檻。 */
export interface Scenario {
  title: string;
  goal: string;
  winScore: number;
  intro: string;
  /** 給模型看的情境說明全文。 */
  body: string;
}

const DEFAULT_SCENARIO: Scenario = {
  title: '耶誕聊天挑戰',
  goal: '約她一起去新北耶誕城',
  winScore: 80,
  intro: '好感度歸零＝封鎖出局，破 80 再開口邀約＝成功約出。',
  body: '現在是十二月，你們剛在交友軟體配對、加了通訊軟體好友，還沒見過面。',
};

export function loadScenario(): Scenario {
  try {
    const { meta, body } = parseMd(fs.readFileSync(config.scenarioPath, 'utf8'));
    return {
      title: metaOf(meta, '標題', 'title') ?? DEFAULT_SCENARIO.title,
      goal: metaOf(meta, '目標', 'goal') ?? DEFAULT_SCENARIO.goal,
      winScore: intOf(metaOf(meta, '成功門檻', 'win'), 80, 10, 100),
      intro: metaOf(meta, '簡介', 'intro') ?? DEFAULT_SCENARIO.intro,
      body: body || DEFAULT_SCENARIO.body,
    };
  } catch {
    return DEFAULT_SCENARIO;
  }
}

/**
 * Skill = skills/<名稱>/ 底下整理好的、不分角色的真實聊天資料：
 *   SKILL.md     怎麼像真的台灣女生傳訊息（每次回覆都會帶）
 *   replies.md   各種情境下她們實際怎麼回（每次回覆都會帶）
 *   scoring.md   男生的訊息怎麼加分／扣分的通用標準（裁判每次都會帶）
 * 角色自己的東西（人設、口頭禪、地雷）一律寫在 characters/ 的角色檔，不放這裡。
 */
export interface SkillPack {
  core: string;
  replies: string;
  scoring: string;
}

const SKILL_NAME = process.env.SKILL_NAME ?? 'tw-girl-chat';

function readBody(file: string): string {
  try {
    return parseMd(fs.readFileSync(file, 'utf8')).body;
  } catch {
    return '';
  }
}

export function loadSkill(): SkillPack {
  const dir = path.join(config.skillsDir, SKILL_NAME);
  return {
    core: readBody(path.join(dir, 'SKILL.md')),
    replies: readBody(path.join(dir, 'replies.md')),
    scoring: readBody(path.join(dir, 'scoring.md')),
  };
}
