import type { Countdown } from "./countdowns.svelte";
import type { Folder, Todo } from "./types";

/** 備份檔：待辦（含已完成的）、標籤資料夾、這台裝置的倒數日 */
export interface Backup {
  app: "deskdo";
  format: 1;
  /** ISO 時間 */
  savedAt: string;
  todos: Todo[];
  folders: Folder[];
  countdowns: Countdown[];
}

/** 雲端一次最多給這麼多筆已完成的 */
export const MAX_DONE = 500;

/** 已完成的從兩個地方來（同步到這台的、另外抓的更早的），同一筆只留一次 */
export function makeBackup(o: { todos: Todo[]; done: Todo[]; folders: Folder[]; countdowns: Countdown[]; now: Date }): Backup {
  const seen = new Set<string>();
  const todos = [...o.todos, ...o.done].filter((x) => !x.id.startsWith("tmp-") && !seen.has(x.id) && !!seen.add(x.id));
  return { app: "deskdo", format: 1, savedAt: o.now.toISOString(), todos, folders: o.folders, countdowns: o.countdowns };
}

/** deskdo-2026-12-25.json */
export function backupName(day: string): string {
  return `deskdo-${day}.json`;
}
