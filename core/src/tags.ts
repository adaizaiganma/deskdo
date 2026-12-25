/** 標籤改名、合併、拿掉時怎麼改；App 先在本機這樣改，雲端（worker/src/tags.ts）再確認一次 */

/** 去掉前面的 # 和空白 */
export const cleanTag = (raw: string) => raw.trim().replace(/^[#＃]+/, "").trim();

/** 一筆待辦的標籤：from 換成 to，位置不變；本來就有 to 就只留一個。to 是 null 表示拿掉 */
export function renameIn(tags: string[], from: string, to: string | null): string[] {
  const next = tags.flatMap((t) => (t === from ? (to ? [to] : []) : [t]));
  return [...new Set(next)];
}

/** 資料夾裡的標籤：to 已經在某個資料夾裡時（合併），留在原本的地方 */
export function renameInFolders<F extends { tags: string[] }>(folders: F[], from: string, to: string | null): F[] {
  const placed = to !== null && folders.some((f) => f.tags.includes(to));
  return folders.map((f) => (f.tags.includes(from) ? { ...f, tags: renameIn(f.tags, from, placed ? null : to) } : f));
}
