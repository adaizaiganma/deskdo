import type { Countdown } from "./countdowns.svelte";
import { REPEATS } from "./repeat";
import type { Folder, NewTodo, Todo } from "./types";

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

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strings = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(text).filter(Boolean))] : []);

/** 讀備份檔；不是 Deskdo 的備份回傳 null。壞掉的欄位當成沒有，沒有標題的跳過 */
export function parseBackup(raw: string): Backup | null {
  let b: Partial<Backup> | null;
  try {
    b = JSON.parse(raw);
  } catch {
    return null;
  }
  if (b?.app !== "deskdo" || !Array.isArray(b.todos)) return null;
  const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  return {
    app: "deskdo",
    format: 1,
    savedAt: text(b.savedAt),
    todos: list(b.todos).flatMap((x) => {
      const title = text(x.title);
      if (!title || typeof x.id !== "string") return [];
      const due = isDay(x.due) ? x.due : null;
      return [
        {
          ...x,
          title,
          done: x.done === true,
          due,
          dueTime: due && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.dueTime ?? "") ? x.dueTime : null,
          tags: strings(x.tags),
          priority: x.priority === "high" || x.priority === "low" ? x.priority : "normal",
          note: text(x.note) || null,
          afterId: typeof x.afterId === "string" ? x.afterId : null,
          repeat: due && x.repeat && REPEATS.includes(x.repeat) ? x.repeat : null,
        },
      ];
    }),
    folders: list(b.folders).flatMap((f) => (text(f.name) ? [{ name: text(f.name), tags: strings(f.tags) }] : [])),
    countdowns: list(b.countdowns).flatMap((c) => (text(c.title) && isDay(c.date) ? [{ id: "", title: text(c.title), date: c.date, yearly: c.yearly === true, pinned: c.pinned !== false }] : [])),
  };
}

/**
 * 要補回哪些待辦：備份裡未完成、現在沒有的。
 * 現在還有同一筆（不管完成了沒），或有標題、期限都一樣的未完成待辦，就不補。
 * 前一步排在後一步前面，新增時才接得起來
 */
export function missingTodos(b: Backup, now: Todo[]): Todo[] {
  const ids = new Set(now.map((x) => x.id));
  const key = (x: Todo) => `${x.due ?? ""} ${x.title}`;
  const same = new Set(now.filter((x) => !x.done).map(key));
  const list = b.todos.filter((x) => !x.done && !ids.has(x.id) && !same.has(key(x)));
  const byId = new Map(list.map((x) => [x.id, x]));
  const out = new Set<Todo>();
  for (const x of list) {
    const chain: Todo[] = [];
    // 前一步繞成圈的（壞掉的檔案）走過就停
    for (let y: Todo | undefined = x; y && !out.has(y) && !chain.includes(y); y = y.afterId ? byId.get(y.afterId) : undefined) chain.unshift(y);
    chain.forEach((y) => out.add(y));
  }
  return [...out];
}

/** 新增用的欄位；afterId 是前一步現在的 id（沒有就不接） */
export function toNew(x: Todo, afterId?: string): NewTodo {
  return {
    title: x.title,
    ...(x.due ? { due: x.due, ...(x.dueTime ? { dueTime: x.dueTime } : {}), ...(x.repeat ? { repeat: x.repeat } : {}) } : {}),
    ...(x.tags.length ? { tags: x.tags } : {}),
    ...(x.priority === "normal" ? {} : { priority: x.priority }),
    ...(x.note ? { note: x.note } : {}),
    ...(afterId ? { afterId } : {}),
  };
}

/** 補回沒有的資料夾；已經分好類的標籤不動。沒有要補的回傳 null */
export function mergeFolders(now: Folder[], old: Folder[]): Folder[] | null {
  const placed = new Set(now.flatMap((f) => f.tags));
  const out = now.map((f) => ({ name: f.name, tags: [...f.tags] }));
  let changed = false;
  for (const f of old) {
    const tags = f.tags.filter((g) => !placed.has(g) && !!placed.add(g));
    const same = out.find((x) => x.name === f.name);
    if (!same) out.push({ name: f.name, tags });
    else if (tags.length) same.tags.push(...tags);
    else continue;
    changed = true;
  }
  return changed ? out : null;
}
