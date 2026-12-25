import { i18n } from "./i18n.svelte";

/** 快速新增的建議：正在輸入的 #標籤 或 @期限 可以接什麼。只看最後一個字詞（游標在最後面的時候） */
const PARTIAL = /(?:^|\s)([#＃@＠])(\S*)$/;

const DAYS = "一二三四五六日";

function dueWords(q: string): string[] {
  const n = /^\d{1,3}$/.exec(q)?.[0];
  if (i18n.en) {
    if (n) return [`${n}days`, `${n}hours`, `${n}weeks`, `${n}months`];
    const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    return q ? ["today", "tomorrow", "weekend", ...days, ...days.map((d) => `next${d}`), "eom", "daily", "weekdays", "weekly", "every2days", "every3days", ...days.map((d) => `every${d}`), "biweekly", "monthly", "yearly"] : ["today", "tomorrow", "fri", "nextmon", "weekend", "3days"];
  }
  if (n) return [`${n}天後`, ...(+n <= 168 ? [`${n}小時後`] : []), `${n}週後`, `${n}個月後`, ...(+n >= 1 && +n <= 31 ? [`${n}號`] : [])];
  if (!q) return ["今天", "明天", "後天", "週五", "下週一", "月底", "3天後"];
  return ["今天", "明天", "後天", "大後天", ...[...DAYS].map((d) => `週${d}`), "週末", ...[...DAYS].map((d) => `下週${d}`), ...[...DAYS].map((d) => `下下週${d}`), "半小時後", "月底", "下個月底", "年底", "每天", "每週", "每2天", "每3天", "每兩週", "每月", "每年", ...[...DAYS].map((d) => `每週${d}`), "每週一三五", "每週二四", "平日"];
}

/** 建議的完整寫法（含 # 或 @），最多 limit 個；tags 是現有的標籤，排前面的先建議 */
export function suggest(text: string, tags: string[], limit = 8): string[] {
  const m = PARTIAL.exec(text);
  if (!m) return [];
  const q = m[2].toLowerCase();
  if (m[1] === "@" || m[1] === "＠")
    return dueWords(q)
      .filter((w) => w !== q && w.startsWith(q))
      .slice(0, limit)
      .map((w) => `@${w}`);
  // 已經打在前面的標籤不用再建議；開頭符合的排前面
  const used = new Set(text.slice(0, m.index).split(/\s+/).map((w) => w.replace(/^＃/, "#")));
  const rest = tags.filter((t) => t !== m[2] && !used.has(`#${t}`));
  const starts = rest.filter((t) => t.toLowerCase().startsWith(q));
  const inside = rest.filter((t) => !starts.includes(t) && t.toLowerCase().includes(q));
  return [...starts, ...inside].slice(0, limit).map((t) => `#${t}`);
}

/** 把正在輸入的那個字詞換成選到的建議 */
export function acceptSuggestion(text: string, value: string): string {
  const m = PARTIAL.exec(text);
  return m ? `${text.slice(0, text.length - m[1].length - m[2].length)}${value} ` : text;
}
