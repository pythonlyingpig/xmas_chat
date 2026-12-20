import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config';
import { bulletsOf, intOf, metaOf, parseMd } from './markdown';

/** 一個角色 = characters/ 底下的一個 .md 檔。 */
export interface Character {
  /** 檔名（不含 .md），當作 id。 */
  id: string;
  name: string;
  age: number | null;
  job: string;
  /** 個性描述（只給模型看，不顯示給玩家）。 */
  personality: string;
  /** 交友軟體自介（玩家看得到，也會放進人設）。 */
  intro: string;
  difficulty: number;
  color: string;
  emoji: string;
  avatarFile: string | null;
  startScore: number;
  /** 單次最多加／扣幾分（裁判給的分數會被夾在這個範圍）。 */
  maxUp: number;
  maxDown: number;
  /** 玩家還沒開口邀約之前，好感最多只能到這裡（0 = 不設限）。讓「一約就開條件」的角色一定演得到那段。 */
  capBeforeInvite: number;
  /** 她先傳的開場訊息（空 = 等玩家先開口）。 */
  openers: string[];
  /** 答應邀約時最後一定要說的那句（可空）。 */
  finalLine: string;
  /** 整份人設內文（去掉開場白那節），原樣放進提示詞。 */
  persona: string;
  /** 裁判用的幾節。 */
  likes: string;
  dislikes: string;
  onInvite: string;
  onAccept: string;
  onBlock: string;
  /** 她傳訊息用的語言：zh = 臺灣繁體中文（預設），en = 英文。 */
  language: CharacterLanguage;
  builtin: boolean;
}

export type CharacterLanguage = 'zh' | 'en';

function languageOf(value: string | undefined): CharacterLanguage {
  return /^(en|eng|english|英文|英語)$/i.test((value ?? '').trim()) ? 'en' : 'zh';
}

const BUILTIN_IDS = new Set(['01-Vivi', '02-沈霏', '03-Mia', '04-禾禾', '05-Hannah']);
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
export const MAX_CHARACTER_BYTES = 40_000;

/** 檔名只留安全字元（中英數、底線、連字號），避免路徑跳脫。 */
export function sanitizeId(name: string): string {
  const base = path.basename(name).replace(/\.md$/i, '');
  const clean = base.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return clean;
}

export function parseCharacter(id: string, text: string): Character {
  const { meta, body, sections } = parseMd(text);
  const sec = (...names: string[]) => {
    for (const n of names) {
      const v = sections.get(n);
      if (v) return v;
    }
    return '';
  };
  const name = metaOf(meta, '名字', '姓名', 'name') ?? id;
  const openerSection = sec('開場白', '開場');
  const openers = bulletsOf(openerSection).slice(0, 5);
  // 人設全文：拿掉開場白那節（那是程式直接送出的台詞，不用再給模型看一次）
  const personality = (metaOf(meta, '個性', 'personality') ?? '').slice(0, 300);
  const age = metaOf(meta, '年齡', 'age') ? intOf(metaOf(meta, '年齡', 'age'), 25, 18, 99) : null;
  const job = (metaOf(meta, '職業', 'job') ?? '').slice(0, 30);
  const head = [
    `名字：${name}`,
    age ? `年齡：${age}` : '',
    job ? `職業：${job}` : '',
    personality ? `個性：${personality}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const sectionsText = body
    .split(/\n(?=##\s)/)
    .filter((chunk) => !/^##\s*開場白?\s*$/m.test(chunk.split('\n')[0] ?? ''))
    .join('\n')
    .trim();
  const persona = `${head}\n\n${sectionsText}`.trim();
  const intro = (sec('自介', '自我介紹') || metaOf(meta, '簡介', '介紹', 'intro') || '').slice(0, 300);
  if (sectionsText.length < 20) throw new Error('人設內容太少：至少寫一段「## 人設」說明她是怎樣的人。');
  const onAccept = sec('答應時', '答應邀約時', '成功時');
  let avatarFile: string | null = null;
  for (const ext of IMAGE_EXTS) {
    if (fs.existsSync(path.join(config.charactersDir, id + ext))) {
      avatarFile = id + ext;
      break;
    }
  }
  return {
    id,
    name: name.slice(0, 20),
    age,
    job,
    personality,
    intro,
    difficulty: intOf(metaOf(meta, '難度', 'difficulty'), 3, 1, 5),
    color: /^#[0-9a-fA-F]{6}$/.test(metaOf(meta, '顏色', 'color') ?? '') ? metaOf(meta, '顏色', 'color')! : '#E8627C',
    emoji: (metaOf(meta, '表情符號', 'emoji') ?? '💬').slice(0, 8),
    avatarFile,
    startScore: intOf(metaOf(meta, '初始好感', '初始好感度', 'start'), 30, 1, 79),
    maxUp: intOf(metaOf(meta, '單次最大加分', 'maxup'), 10, 1, 40),
    maxDown: intOf(metaOf(meta, '單次最大扣分', 'maxdown'), 20, 1, 100),
    capBeforeInvite: intOf(metaOf(meta, '邀約前好感上限', 'capbeforeinvite'), 0, 0, 100),
    openers,
    finalLine: (metaOf(meta, '答應時最後一句', 'finalline') ?? '').slice(0, 120),
    persona,
    likes: sec('加分', '加分行為'),
    dislikes: sec('扣分', '扣分行為', '地雷'),
    onInvite: sec('被邀約時', '被約時'),
    onAccept,
    onBlock: sec('封鎖時', '封鎖前'),
    language: languageOf(metaOf(meta, '語言', 'language', 'lang')),
    builtin: BUILTIN_IDS.has(id),
  };
}

export interface LoadResult {
  characters: Character[];
  problems: string[];
}

/** 每次都重讀資料夾：觀眾丟新檔進來、重新整理網頁就看得到。 */
export function loadCharacters(): LoadResult {
  const characters: Character[] = [];
  const problems: string[] = [];
  let files: string[] = [];
  try {
    files = fs.readdirSync(config.charactersDir).filter((f) => /\.md$/i.test(f) && !/^(README|_)/i.test(f));
  } catch {
    return { characters, problems: [`找不到角色資料夾：${config.charactersDir}`] };
  }
  files.sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  for (const file of files) {
    const id = sanitizeId(file);
    if (!id || id + '.md' !== file) {
      problems.push(`${file}：檔名只能用中英文、數字、底線與連字號。`);
      continue;
    }
    try {
      const full = path.join(config.charactersDir, file);
      if (fs.statSync(full).size > MAX_CHARACTER_BYTES) throw new Error('檔案太大（上限約 40KB）。');
      characters.push(parseCharacter(id, fs.readFileSync(full, 'utf8')));
    } catch (err) {
      problems.push(`${file}：${(err as Error).message}`);
    }
  }
  return { characters, problems };
}

export function getCharacter(id: string): Character | null {
  return loadCharacters().characters.find((c) => c.id === id) ?? null;
}

/** 網頁上傳的 .md：先驗得過才寫進 characters/。回傳角色 id。 */
export function importCharacter(filename: string, text: string): string {
  const id = sanitizeId(filename);
  if (!id) throw new Error('檔名不能用：請用中英文或數字命名，例如「我的角色.md」。');
  if (Buffer.byteLength(text, 'utf8') > MAX_CHARACTER_BYTES) throw new Error('檔案太大（上限約 40KB）。');
  if (BUILTIN_IDS.has(id)) throw new Error('這個檔名是內建角色，請換一個檔名。');
  parseCharacter(id, text); // 驗不過會丟錯
  fs.mkdirSync(config.charactersDir, { recursive: true });
  fs.writeFileSync(path.join(config.charactersDir, `${id}.md`), text, 'utf8');
  return id;
}

/** 只能刪觀眾自己加的角色。 */
export function deleteCharacter(id: string): void {
  const clean = sanitizeId(id);
  if (!clean || clean !== id) throw new Error('角色不存在。');
  if (BUILTIN_IDS.has(id)) throw new Error('內建角色不能從網頁刪除。');
  const file = path.join(config.charactersDir, `${id}.md`);
  if (!fs.existsSync(file)) throw new Error('角色不存在。');
  fs.rmSync(file);
}
