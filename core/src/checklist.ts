/** 備註裡的檢查清單，一行一項，和 Markdown 一樣：「- [ ] 還沒做」「- [x] 做完了」 */
export interface CheckItem {
  /** 在備註的第幾行（從 0 開始） */
  line: number;
  text: string;
  done: boolean;
}

const ITEM = /^(\s*[-*+]\s*\[)([ xX]?)(\]\s*)(.*)$/;

/** 備註裡的檢查項目；只有框、還沒寫字的不算 */
export function checkItems(note: string | null): CheckItem[] {
  if (!note?.includes("[")) return [];
  return note.split("\n").flatMap((raw, line) => {
    const m = ITEM.exec(raw);
    const text = m?.[4].trim();
    return m && text ? [{ line, text, done: m[2].toLowerCase() === "x" }] : [];
  });
}

/** 做完幾項、共幾項；沒有檢查項目時是 null */
export function checkProgress(note: string | null): { done: number; total: number } | null {
  const items = checkItems(note);
  return items.length ? { done: items.filter((x) => x.done).length, total: items.length } : null;
}

/** 把那一行打勾或取消，其他內容不動 */
export function toggleCheck(note: string, line: number): string {
  return note
    .split("\n")
    .map((raw, i) => (i === line ? raw.replace(ITEM, (_, a: string, x: string, b: string, text: string) => `${a}${x.toLowerCase() === "x" ? " " : "x"}${b}${text}`) : raw))
    .join("\n");
}

/** 全部取消打勾（複製待辦時用） */
export function uncheckAll(note: string): string {
  return note
    .split("\n")
    .map((raw) => raw.replace(ITEM, (_, a: string, x: string, b: string, text: string) => `${a}${x.toLowerCase() === "x" ? " " : x}${b}${text}`))
    .join("\n");
}

/** 在備註最後面加一個空的檢查項目 */
export function appendCheck(note: string): string {
  const rest = note.trimEnd();
  if (/(?:^|\n)\s*[-*+]\s*\[[ ]?\]$/.test(rest)) return `${rest} `;
  return `${rest}${rest ? "\n" : ""}- [ ] `;
}

/**
 * 在檢查項目那一行按 Enter：下一行自動接著一個空的項目；在空的項目上按就結束清單。
 * 回傳新的內容和游標位置；不是檢查項目時回傳 null，照一般的換行
 */
export function continueCheck(note: string, caret: number): { note: string; caret: number } | null {
  const start = note.lastIndexOf("\n", caret - 1) + 1;
  const end = note.indexOf("\n", caret);
  const m = ITEM.exec(note.slice(start, end < 0 ? undefined : end));
  // 游標在框框前面或中間：照一般的換行
  if (!m || caret < start + m[1].length + m[2].length + 1) return null;
  if (!m[4].trim()) return { note: note.slice(0, start) + note.slice(end < 0 ? note.length : end), caret: start };
  const next = `\n${m[1]} ] `;
  return { note: note.slice(0, caret) + next + note.slice(caret).trimStart(), caret: caret + next.length };
}
