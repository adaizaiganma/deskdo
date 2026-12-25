import type { Repeat } from "./repeat";
import type { Todo, TodoPatch } from "./types";

/** 編輯畫面上可以改的欄位 */
export interface DraftFields {
  title: string;
  note: string;
  due: string | null;
  /** 期限的時間；null 是一整天 */
  dueTime: string | null;
  tags: string[];
  priority: Todo["priority"];
  repeat: Repeat | null;
}

export function draftOf(t: Todo): DraftFields {
  return { title: t.title, note: t.note ?? "", due: t.due, dueTime: t.dueTime, tags: [...t.tags], priority: t.priority, repeat: t.repeat ?? null };
}

/** 整理成要存的樣子：標題清空時保留原本的；沒有期限就沒有時間、不重複（雲端也會清掉） */
function clean(base: DraftFields, d: DraftFields): DraftFields {
  return { ...d, title: d.title.trim() || base.title, note: d.note.trim(), dueTime: d.due ? d.dueTime : null, repeat: d.due ? d.repeat : null, tags: [...d.tags] };
}

/** 使用者改了哪些欄位 */
export function draftPatch(base: DraftFields, draft: DraftFields): TodoPatch {
  const d = clean(base, draft);
  const p: TodoPatch = {};
  if (d.title !== base.title) p.title = d.title;
  if (d.note !== base.note.trim()) p.note = d.note || null;
  if (d.due !== base.due) p.due = d.due;
  // 在編輯畫面改期限是整串都改；只延後這一次的用 store.moveTo，那時候不送 repeat
  if (d.repeat !== base.repeat || (d.repeat && d.due !== base.due)) p.repeat = d.repeat;
  if (d.dueTime !== base.dueTime) p.dueTime = d.dueTime;
  if (d.tags.join("\n") !== base.tags.join("\n")) p.tags = d.tags;
  if (d.priority !== base.priority) p.priority = d.priority;
  return p;
}

/**
 * 編輯中的一筆待辦。改了什麼是和「打開編輯時」的內容比，不是和現在的比：
 * 編輯到一半，AI 助理或別台裝置改了別的欄位時，收合不會把它改回舊的。
 */
export class Draft {
  #base: DraftFields;

  constructor(todo: Todo) {
    this.#base = draftOf(todo);
  }

  /** 送出改過的欄位；send 回傳有沒有成功，失敗的下次會再送一次 */
  async save(draft: DraftFields, send: (patch: TodoPatch) => Promise<boolean>): Promise<void> {
    const old = this.#base;
    const patch = draftPatch(old, draft);
    const keys = Object.keys(patch) as (keyof DraftFields)[];
    if (!keys.length) return;
    this.#base = clean(old, draft);
    if (await send(patch)) return;
    this.#base = { ...this.#base, ...Object.fromEntries(keys.map((k) => [k, old[k]])) };
  }
}
