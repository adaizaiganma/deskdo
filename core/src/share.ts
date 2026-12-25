import { findLinks } from "./findlinks";
import { splitLines } from "./pasted.svelte";

/** 從別的 App 分享過來的文字，怎麼變成待辦 */
export interface Shared {
  /** 放進新增面板的輸入框 */
  title: string;
  /** 一起存進備註的（網址、太長放不進標題的內容） */
  note: string;
  /** 沒有標題的好幾行：和貼上一樣，讓人選一行一筆還是合成一筆 */
  lines: string[] | null;
}

/** 標題放得下的長度 */
const TITLE = 80;
/** 備註最長（雲端的上限是 4000） */
const NOTE = 3500;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const cut = (s: string) => (s.length > TITLE ? `${s.slice(0, TITLE - 1).trimEnd()}…` : s);

/**
 * subject 是分享的 App 給的標題（瀏覽器給網頁標題），不一定有。
 * 網址放備註，標題留給人看得懂的字；只有網址又沒有標題時，用網站名稱當標題。
 */
export function fromShare(subject: string | null | undefined, text: string | null | undefined): Shared {
  const head = oneLine(subject ?? "");
  const body = (text ?? "").trim();
  const urls = findLinks(body).map((l) => l.label);
  // 拿掉網址之後剩下的字
  let words = body;
  for (const u of urls) words = words.replace(u, " ");
  const lines = splitLines(words);

  if (urls.length && lines.length < 2) {
    // 有的 App 把標題用引號包起來："標題" https://…
    const said = oneLine(words).replace(/^["“「](.*)["”」]$/, "$1").replace(/[\s:：\-–—|]+$/, "");
    const title = head || said || host(urls[0]);
    const extra = said && said !== head && title === head ? `${said}\n` : "";
    return { title: cut(title), note: (title.length > TITLE ? `${title}\n` : "") + extra + urls.join("\n"), lines: null };
  }
  if (head && head !== oneLine(body)) return { title: cut(head), note: body.slice(0, NOTE), lines: null };
  if (lines.length > 1) return { title: "", note: urls.join("\n"), lines };
  const one = oneLine(body) || head;
  return { title: cut(one), note: one.length > TITLE ? body.slice(0, NOTE) : "", lines: null };
}

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
