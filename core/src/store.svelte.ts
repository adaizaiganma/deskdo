import { invoke, listen } from "./backend";
import { uncheckAll } from "./checklist";
import { isOverdue, localDate, localTime, localToday, relativeDue } from "./dates";
import { collator, plural, t } from "./i18n.svelte";
import type { DraftFields } from "./draft";
import { isCustom, type Repeat } from "./repeat";
import { nextDueText } from "./repeatlabel";
import { toast } from "./toast.svelte";
import type { Folder, NewTodo, Prefs, Snapshot, Todo, TodoPatch, UpdateInfo } from "./types";

/** 後端按下刪除 5 秒後才真的送出；留一點餘裕，免得按了復原卻來不及 */
const DELETE_UNDO_MS = 4700;

/** 資料都在後端（App 是 Rust 端，網頁版是 web/backend.ts）；這裡只保留最新快照，修改一律透過 invoke */
class Store {
  snap = $state<Snapshot>({ todos: [], folders: [], today: localToday(), status: "syncing", message: "", lastSync: null });
  prefs = $state<Prefs | null>(null);
  /** 已下載好的新版 App；有值時顯示「重新啟動並更新」 */
  appUpdate = $state<UpdateInfo | null>(null);
  /** 要展開的待辦（手機上從主畫面小工具點進來）；清單展開它之後清掉 */
  focus = $state<string | null>(null);
  #localToday = $state(localToday());
  /** 現在的時間 HH:MM，每分鐘更新：今天有時間的待辦過了時間就算逾期 */
  now = $state(localTime());

  /** 跨日時不必等伺服器，本機日期往前就跟著換 */
  today = $derived(this.snap.today > this.#localToday ? this.snap.today : this.#localToday);
  /** 所有未完成的，包含還沒輪到的步驟 */
  allOpen = $derived(this.snap.todos.filter((t) => !t.done));
  /** 前一步還沒完成、先不顯示的步驟 */
  waiting = $derived.by(() => {
    const ids = new Set(this.allOpen.map((t) => t.id));
    return new Set(this.allOpen.filter((t) => t.afterId && ids.has(t.afterId)).map((t) => t.id));
  });
  /** 現在可以做的待辦（清單、數量都用這個） */
  open = $derived(this.allOpen.filter((t) => !this.waiting.has(t.id)));
  /** 前一步 id → 接著的那一步（未完成的） */
  nextOf = $derived(new Map(this.allOpen.flatMap((t) => (t.afterId ? [[t.afterId, t] as const] : []))));
  done = $derived(
    this.snap.todos.filter((t) => t.done).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? "")),
  );
  doneToday = $derived(this.done.filter((t) => localDate(t.doneAt) === this.today));
  tags = $derived([...new Set(this.snap.todos.flatMap((t) => t.tags))].sort((a, b) => a.localeCompare(b, collator())));
  folders = $derived(this.snap.folders ?? []);
  /** 標籤 → 所在的資料夾 */
  folderOf = $derived(new Map(this.folders.flatMap((f) => f.tags.map((t) => [t, f.name] as const))));
  /** 不在任何資料夾裡的標籤 */
  looseTags = $derived(this.tags.filter((t) => !this.folderOf.has(t)));
  /** 依資料夾排序的標籤（資料夾裡的照資料夾順序，含還沒有待辦的；其餘照名稱） */
  orderedTags = $derived([...this.folders.flatMap((f) => f.tags), ...this.looseTags]);
  overdueCount = $derived(this.open.filter((t) => this.overdue(t)).length);
  /** 雲端版本 3 起才支援低優先；還不知道版本時先放行 */
  supportsLow = $derived((this.prefs?.cloudVersion ?? 3) >= 3);
  /** 雲端版本 5 起才有接續的步驟 */
  supportsSteps = $derived((this.prefs?.cloudVersion ?? 5) >= 5);
  /** 雲端版本 6 起才有多個標籤、期限的時間 */
  supportsV6 = $derived((this.prefs?.cloudVersion ?? 6) >= 6);
  /** 雲端版本 10 起才有重複的待辦 */
  supportsRepeat = $derived((this.prefs?.cloudVersion ?? 10) >= 10);
  /** 雲端版本 4 起才能儲存資料夾 */
  supportsFolders = $derived((this.prefs?.cloudVersion ?? 4) >= 4);
  /** 標籤改名、每隔幾天和一週好幾天的重複、倒數日同步（雲端版本 11） */
  supportsV11 = $derived((this.prefs?.cloudVersion ?? 11) >= 11);
  cloudOutdated = $derived(
    !!this.prefs?.configured && this.prefs.cloudVersion !== null && this.prefs.cloudVersion < this.prefs.latestCloudVersion,
  );

  async init() {
    await listen<Snapshot>("state", (s) => (this.snap = s));
    await listen<Prefs>("prefs", (p) => (this.prefs = p));
    await listen<UpdateInfo>("update", (u) => (this.appUpdate = u));
    this.snap = await invoke<Snapshot>("get_state");
    this.prefs = await invoke<Prefs>("get_prefs");
    this.appUpdate = (await invoke<UpdateInfo | null>("get_update")) ?? null;
    this.#tick();
    // 電腦睡醒、App 回到前景時計時器可能停過，馬上對一次時間
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && this.#tick());
  }

  #clock: ReturnType<typeof setTimeout> | undefined;
  /** 更新日期和時間，並排在下一分鐘一開始再更新一次 */
  #tick() {
    clearTimeout(this.#clock);
    this.#localToday = localToday();
    this.now = localTime();
    this.#clock = setTimeout(() => this.#tick(), 60_000 - (Date.now() % 60_000) + 50);
  }

  /** 執行指令；失敗時顯示錯誤並回傳 undefined */
  async #call<T>(cmd: string, args?: Record<string, unknown>): Promise<T | undefined> {
    let result: T | undefined;
    await this.#ok(async () => (result = await invoke<T>(cmd, args)));
    return result;
  }

  /** 有沒有成功；失敗時顯示錯誤。成功時回傳什麼都有可能（網頁版是 undefined），所以不能看回傳值 */
  async #ok(run: () => Promise<unknown>): Promise<boolean> {
    try {
      await run();
      return true;
    } catch (e) {
      toast.error(String(e));
      return false;
    }
  }

  /** 要設成低優先前先問；雲端太舊時提示更新並回傳 false */
  canUseLow(): boolean {
    if (!this.supportsLow) toast.error(t("低優先需要先更新雲端：到「設定 → 雲端」按「更新雲端」", "Low priority needs a cloud update: go to Settings → Cloud and press Update cloud"));
    return this.supportsLow;
  }

  /** 已經過期了（今天到期、時間已經過了的也算） */
  overdue(t: Todo): boolean {
    return isOverdue(t, this.today, this.now);
  }

  /** 要用期限的時間、第二個標籤前先問；雲端太舊時提示更新並回傳 false */
  canUseV6(what: "time" | "tags"): boolean {
    if (!this.supportsV6)
      toast.error(
        t(
          `${what === "time" ? "期限的時間" : "多個標籤"}需要先更新雲端：到「設定 → 雲端」按「更新雲端」`,
          `${what === "time" ? "Due times need" : "Multiple tags need"} a cloud update: go to Settings → Cloud and press Update cloud`,
        ),
      );
    return this.supportsV6;
  }

  /** 要設成重複前先問；雲端太舊時提示更新並回傳 false */
  canUseRepeat(repeat: Repeat): boolean {
    const ok = isCustom(repeat) ? this.supportsV11 : this.supportsRepeat;
    if (!ok) toast.error(t("重複的待辦需要先更新雲端：到「設定 → 雲端」按「更新雲端」", "Repeating to-dos need a cloud update: go to Settings → Cloud and press Update cloud"));
    return ok;
  }

  /** 從雲端抓最近完成的 limit 筆，不限 30 天；失敗時已經顯示錯誤，回傳 undefined */
  listDone(limit: number) {
    return this.#call<Todo[]>("list_done", { limit });
  }

  setFolders(folders: Folder[]) {
    return this.#call("set_folders", { folders });
  }

  /** 要用標籤改名前先問；雲端太舊時提示更新並回傳 false */
  canRenameTags(): boolean {
    if (!this.supportsV11) toast.error(t("改標籤名稱需要先更新雲端：到「設定 → 雲端」按「更新雲端」", "Renaming tags needs a cloud update: go to Settings → Cloud and press Update cloud"));
    return this.supportsV11;
  }

  /** 所有待辦（包含已完成的）和資料夾裡的標籤一起改；to 已經有了就是合併，null 是拿掉。回傳有沒有成功 */
  async renameTag(from: string, to: string | null): Promise<boolean> {
    return this.canRenameTags() && this.#ok(() => invoke("rename_tag", { from, to }));
  }

  /** 要建立步驟前先問；雲端太舊時提示更新並回傳 false */
  canUseSteps(): boolean {
    if (!this.supportsSteps) toast.error(t("接續的步驟需要先更新雲端：到「設定 → 雲端」按「更新雲端」", "Follow-up steps need a cloud update: go to Settings → Cloud and press Update cloud"));
    return this.supportsSteps;
  }

  /**
   * 依序新增好幾個步驟，每一步接在前一步後面（只有一個就是一般的新增）。
   * 回傳新增了幾個：中間失敗時後面的就不送了；一個都沒有時，畫面要把使用者打的字放回去
   */
  async addSteps(steps: NewTodo[]): Promise<number> {
    let prev: string | undefined;
    for (const [i, step] of steps.entries()) {
      const created = await this.add(prev ? { ...step, afterId: prev } : step);
      if (!created?.id) {
        // 第一個就失敗時，add 已經顯示原因了
        if (i) toast.error(t(`只新增了前 ${i} 個步驟，「${step.title}」之後的沒有儲存`, `Only the first ${plural(i, "step")} were saved; "${step.title}" and later weren't`));
        return i;
      }
      prev = created.id;
    }
    return steps.length;
  }

  /** 一串步驟中目前可以做的那一步（還沒輪到的步驟往前找） */
  headOf(todo: Todo): Todo {
    const seen = new Set<string>();
    let t = todo;
    while (this.waiting.has(t.id) && !seen.has(t.id)) {
      seen.add(t.id);
      const prev = this.prevOf(t);
      if (!prev) break;
      t = prev;
    }
    return t;
  }

  /** 前一步（如果有的話） */
  prevOf(todo: Todo): Todo | undefined {
    return todo.afterId ? this.find(todo.afterId) : undefined;
  }

  find(id: string): Todo | undefined {
    return this.snap.todos.find((t) => t.id === id);
  }

  add(fields: NewTodo) {
    return this.#call<Todo>("add_todo", { fields });
  }

  /** 回傳有沒有成功（失敗時已經顯示錯誤） */
  update(id: string, patch: TodoPatch): Promise<boolean> {
    return this.#ok(() => invoke("update_todo", { id, patch }));
  }

  /** 完成；畫面底部會出現「復原」 */
  complete(todo: Todo) {
    const next = this.nextOf.get(todo.id);
    // 重複的：下一次由雲端新增，同步後就會出現
    const again = nextDueText(this.find(todo.id) ?? todo, this.today);
    const completing = this.update(todo.id, { done: true });
    const msg = next
      ? t(`已完成「${todo.title}」，接著：${next.title}`, `Completed "${todo.title}". Next: ${next.title}`)
      : again
        ? t(`已完成「${todo.title}」，下一次：${again}`, `Completed "${todo.title}". Next one: ${again}`)
        : t(`已完成「${todo.title}」`, `Completed "${todo.title}"`);
    toast.show(msg, {
      undo: async () => {
        // 等完成先送到再改回來，雲端才會把新增的下一次收回；可能已經在別處改回來或刪掉了
        await completing;
        if (this.find(todo.id)?.done) this.update(todo.id, { done: false });
      },
    });
  }

  /** 把逾期的都改成今天到期；已經過了的時間拿掉（不然還是逾期），還沒到的留著。可以一次全部復原 */
  async moveToToday(todos: Todo[]) {
    const now = localTime();
    const today = this.today;
    const moves = todos
      .filter((x) => !x.id.startsWith("tmp-") && isOverdue(x, today, now))
      .map((x) => {
        const dueTime = x.dueTime && x.dueTime >= now ? x.dueTime : null;
        // 沒有動到時間就不送：舊版雲端沒有這個欄位
        return { todo: x, patch: { due: today, ...(x.dueTime !== dueTime ? { dueTime } : {}) } };
      });
    await this.change(moves, t(`已把 ${moves.length} 項移到今天`, `Moved ${plural(moves.length, "to-do")} to today`));
  }

  /** 一次改好幾項，可以一次全部復原。沒有要改的跳過；回傳改了幾項 */
  async change(changes: { todo: Todo; patch: TodoPatch }[], msg: string): Promise<number> {
    type Key = "title" | "due" | "dueTime" | "tags" | "priority" | "note" | "repeat" | "done";
    const eq = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    const moves = changes
      .filter(({ todo, patch }) => !todo.id.startsWith("tmp-") && Object.entries(patch).some(([k, v]) => !eq(v, todo[k as Key])))
      .map(({ todo, patch }) => ({
        id: todo.id,
        to: patch,
        back: Object.fromEntries(Object.keys(patch).map((k) => [k, $state.snapshot(todo[k as Key])])) as TodoPatch,
        same: () => {
          const cur = this.find(todo.id);
          return !!cur && Object.entries(patch).every(([k, v]) => eq(v, cur[k as Key]));
        },
      }));
    if (!moves.length) return 0;
    let error = "";
    const send = async (list: { id: string; patch: TodoPatch }[]) => {
      const ok = await Promise.all(list.map(({ id, patch }) => invoke("update_todo", { id, patch }).then(() => true, (e) => ((error = String(e)), false))));
      const failed = ok.filter((x) => !x).length;
      if (failed) toast.error(t(`有 ${failed} 項沒有儲存：${error}`, `${plural(failed, "to-do")} couldn't be saved: ${error}`));
      return ok;
    };
    const moving = send(moves.map((m) => ({ id: m.id, patch: m.to })));
    toast.show(msg, {
      undo: async () => {
        // 等前面的送完再改回去，順序才不會反過來；失敗的、之後又被改過的不動
        const ok = await moving;
        await send(moves.filter((m, i) => ok[i] && m.same()).map((m) => ({ id: m.id, patch: m.back })));
      },
    });
    return (await moving).filter(Boolean).length;
  }

  /**
   * 複製成新的一筆（內容是編輯畫面上看到的，包含還沒存的）：備註裡的檢查項目回到沒打勾，前後步驟不跟著複製。
   * 回傳新的那一筆；沒有成功時已經顯示錯誤。stay：畫面不會跟著切到新的那一筆
   */
  async duplicate(d: DraftFields, stay = false): Promise<Todo | undefined> {
    const title = d.title.trim();
    if (!title) return;
    const note = uncheckAll(d.note.trim());
    const copy = await this.add({
      title,
      ...(d.due ? { due: d.due, ...(d.dueTime ? { dueTime: d.dueTime } : {}) } : {}),
      ...(d.tags.length ? { tags: [...d.tags] } : {}),
      ...(d.priority === "normal" ? {} : { priority: d.priority }),
      ...(note ? { note } : {}),
      ...(d.due && d.repeat ? { repeat: d.repeat } : {}),
    });
    if (copy)
      toast.show(
        stay
          ? t(`已新增「${title}」，在「沒有期限」裡`, `Added "${title}" with no due date`)
          : t(`已複製「${title}」，現在編輯的是新的這一筆`, `Copied "${title}". You're editing the new one`),
      );
    return copy;
  }

  /** 改到另一天（日曆拖曳、延後），時間不變；可以復原 */
  moveTo(todo: Todo, due: string) {
    if (todo.due === due) return;
    const back = todo.due;
    const moving = this.update(todo.id, { due });
    const day = relativeDue(due, this.today);
    toast.show(t(`「${todo.title}」改到${/^[\d週]/.test(day) ? " " : ""}${day}`, `Moved "${todo.title}" to ${day}`), {
      undo: async () => {
        // 等前面的送完再改回去；之後又被改過的不動
        if ((await moving) && this.find(todo.id)?.due === due) this.update(todo.id, { due: back });
      },
    });
  }

  /** 放回未完成。今天才完成的可以復原；更早的不行，因為再完成一次，完成的日子會變成今天 */
  async reopen(todo: Todo) {
    const undoable = localDate(todo.doneAt) === this.today;
    if (!(await this.update(todo.id, { done: false }))) return;
    toast.show(t(`「${todo.title}」放回未完成了`, `"${todo.title}" is open again`), {
      undo: undoable ? () => void (this.find(todo.id)?.done === false && this.update(todo.id, { done: true })) : undefined,
    });
  }

  /** 刪除；5 秒內可以復原，之後才真的送出 */
  remove(todo: Todo) {
    this.#call("delete_todo", { id: todo.id });
    const ends = todo.repeat && !todo.done;
    toast.show(ends ? t(`已刪除「${todo.title}」，之後也不會再重複`, `Deleted "${todo.title}". It won't repeat anymore`) : t(`已刪除「${todo.title}」`, `Deleted "${todo.title}"`), { undo: () => this.#call("undo_delete", { id: todo.id }), undoMs: DELETE_UNDO_MS });
  }

  /** 一次刪除好幾項，一樣 5 秒內可以全部復原 */
  removeMany(todos: Todo[]) {
    const list = todos.filter((x) => !x.id.startsWith("tmp-"));
    if (!list.length) return;
    let error = "";
    Promise.all(list.map((x) => invoke("delete_todo", { id: x.id }).then(() => true, (e) => ((error = String(e)), false)))).then((ok) => {
      const failed = ok.filter((x) => !x).length;
      if (failed) toast.error(t(`有 ${failed} 項沒有刪除：${error}`, `${plural(failed, "to-do")} couldn't be deleted: ${error}`));
    });
    toast.show(t(`已刪除 ${list.length} 項`, `Deleted ${plural(list.length, "to-do")}`), { undo: () => list.forEach((x) => this.#call("undo_delete", { id: x.id })), undoMs: DELETE_UNDO_MS });
  }

  /** 安裝已下載的新版；Deskdo 會關閉，裝完自動重新開啟 */
  installUpdate() {
    return this.#call("install_update");
  }

  refresh() {
    return this.#call("refresh_now");
  }
}

export const store = new Store();
