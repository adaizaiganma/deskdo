export interface TextLink {
  /** 要打開的網址 */
  url: string;
  /** 顯示給人看的：照原文，但會讓人看錯網站的（帳號@網站、長得像的外文字母）顯示實際的網址 */
  label: string;
}

/** 中文的標點、括號、引號不會是網址的一部分 */
const LINK = /https?:\/\/[^\s<>"「」『』（）《》〈〉【】〔〕，。、；：！？…“”]+/gi;

/** 找出文字裡的 http(s) 網址，去掉重複的 */
export function findLinks(text: string): TextLink[] {
  const found = new Map<string, TextLink>();
  for (let [raw] of text.matchAll(LINK)) {
    // 句子結尾的標點不算；右括號只有在網址裡沒有對應的左括號時才不算（維基百科的網址會有括號）
    for (;;) {
      const last = raw.at(-1)!;
      const extra = /[.,;:!?'*]/.test(last) || (last === ")" && raw.split(")").length > raw.split("(").length) || (last === "]" && !raw.includes("["));
      if (!extra) break;
      raw = raw.slice(0, -1);
    }
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    const honest = !url.username && !url.password && raw.toLowerCase().includes(`//${url.hostname}`);
    if (!found.has(url.href)) found.set(url.href, { url: url.href, label: honest ? raw : url.href });
  }
  return [...found.values()];
}
