// @ts-expect-error opencc-js 沒有附型別宣告
import * as OpenCC from 'opencc-js';

/**
 * 簡體 → 臺灣繁體（只換字，不換詞）。很多本地模型就算被要求用繁體，
 * 還是會漏出幾個簡體字，所以模型輸出一律過這一道。
 */
const converter: (text: string) => string = (
  OpenCC as { Converter: (o: { from: string; to: string }) => (t: string) => string }
).Converter({ from: 'cn', to: 'tw' });

/** 少數幾個一看就不是臺灣人會講的詞，順手換掉。 */
const WORDS: Array<[RegExp, string]> = [
  [/地鐵/g, '捷運'],
  [/視頻/g, '影片'],
  [/信息/g, '訊息'],
  [/靠譜/g, '可靠'],
  [/夜宵/g, '宵夜'],
];

export function toTw(text: string): string {
  try {
    let out = converter(text);
    for (const [re, to] of WORDS) out = out.replace(re, to);
    return out;
  } catch {
    return text;
  }
}
