/**
 * 角色／情境／skill 檔共用的極簡 Markdown 解析：
 *   ---
 *   名字: 小安
 *   喜歡: [貓, 咖啡]
 *   ---
 *   ## 人設
 *   ……
 * 檔頭只支援「鍵: 值」與 [a, b] 清單（觀眾用記事本就能寫，不需要懂 YAML）。
 */
export interface ParsedMd {
  meta: Record<string, string>;
  /** 檔頭之後的全文。 */
  body: string;
  /** 以「## 標題」切開的各節（標題去掉空白當 key）。 */
  sections: Map<string, string>;
}

const stripQuotes = (v: string) => v.replace(/^["'「『]|["'」』]$/g, '').trim();

export function parseMd(text: string): ParsedMd {
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const meta: Record<string, string> = {};
  let body = src;
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (m) {
    body = src.slice(m[0].length);
    for (const line of m[1]!.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      // 全形冒號也收（中文輸入法很容易打成全形）
      const idx = t.search(/[:：]/);
      if (idx <= 0) continue;
      meta[t.slice(0, idx).trim().toLowerCase()] = stripQuotes(t.slice(idx + 1).trim());
    }
  }
  const sections = new Map<string, string>();
  let current: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (current !== null) sections.set(current, buf.join('\n').trim());
  };
  for (const line of body.split('\n')) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      flush();
      current = h[1]!.replace(/\s+/g, '');
      buf = [];
    } else if (current !== null) {
      buf.push(line);
    }
  }
  flush();
  return { meta, body: body.trim(), sections };
}

/** 從檔頭取值：可以給多個別名（中文鍵、英文鍵都收）。 */
export function metaOf(meta: Record<string, string>, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = meta[k.toLowerCase()];
    if (v !== undefined && v !== '') return v;
  }
  return undefined;
}

/** 「[a, b]」或「a、b」→ ['a','b']。 */
export function listOf(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .replace(/^\[|\]$/g, '')
    .split(/[,，、]/)
    .map((s) => stripQuotes(s.trim()))
    .filter(Boolean);
}

/** 一節裡的「- 項目」清單 → 字串陣列（沒有清單符號就整段當一項）。 */
export function bulletsOf(section: string | undefined): string[] {
  if (!section) return [];
  const items = section
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[-*・]\s*/.test(l))
    .map((l) => l.replace(/^[-*・]\s*/, '').trim())
    .filter(Boolean);
  return items;
}

export function intOf(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
