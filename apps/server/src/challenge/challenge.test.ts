import { describe, expect, it } from 'vitest';
import { parseMd, listOf, bulletsOf } from './markdown';
import { parseCharacter, sanitizeId } from './characters';
import { toTw } from '../lib/zh-tw';

const SAMPLE = `---
名字: 小晴
職業：測試員
初始好感: 35
單次最大扣分: 100
喜歡: [貓, 咖啡]
答應時最後一句: 那就禮拜六見囉
---

## 人設
她是一個很普通的上班族，喜歡貓，講話直接，對裝熟的人沒耐心。

## 加分
- 自嘲

## 開場白
- 嗨
- 你好啊
`;

describe('角色 .md 解析', () => {
  it('讀檔頭（半形與全形冒號都收）與各節', () => {
    const md = parseMd(SAMPLE);
    expect(md.meta['名字']).toBe('小晴');
    expect(md.meta['職業']).toBe('測試員');
    expect(listOf(md.meta['喜歡'])).toEqual(['貓', '咖啡']);
    expect(bulletsOf(md.sections.get('開場白'))).toEqual(['嗨', '你好啊']);
  });

  it('轉成角色：數值夾在範圍內，開場白不放進人設', () => {
    const c = parseCharacter('test', SAMPLE);
    expect(c.name).toBe('小晴');
    expect(c.startScore).toBe(35);
    expect(c.maxDown).toBe(100);
    expect(c.openers).toEqual(['嗨', '你好啊']);
    expect(c.finalLine).toBe('那就禮拜六見囉');
    expect(c.persona).toContain('喜歡貓');
    expect(c.persona).not.toContain('你好啊');
    expect(c.likes).toContain('自嘲');
  });

  it('語言：預設中文，檔頭寫 en 才是英文角色', () => {
    expect(parseCharacter('test', SAMPLE).language).toBe('zh');
    expect(parseCharacter('test', SAMPLE.replace('名字: 小晴', '名字: 小晴\n語言: EN')).language).toBe('en');
    expect(parseCharacter('test', SAMPLE.replace('名字: 小晴', '名字: 小晴\nlanguage: 英文')).language).toBe('en');
  });

  it('人設太少會被拒絕', () => {
    expect(() => parseCharacter('x', '---\n名字: A\n---\n## 人設\n短')).toThrow();
  });

  it('檔名不能跳出資料夾', () => {
    expect(sanitizeId('../../etc/passwd.md')).toBe('passwd');
    expect(sanitizeId('我的 角色!.md')).toBe('我的-角色');
  });
});

describe('簡轉繁', () => {
  it('把漏出來的簡體字換成繁體', () => {
    expect(toTw('直球不错，但我还没准备好')).toBe('直球不錯，但我還沒準備好');
    expect(toTw('笑死 你也太可愛')).toBe('笑死 你也太可愛');
  });
});
