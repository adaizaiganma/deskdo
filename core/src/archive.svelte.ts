import { store } from "./store.svelte";
import type { Todo } from "./types";

/** 雲端一次最多給這麼多筆 */
export const ARCHIVE_LIMIT = 500;

/** 比「已完成」頁更早的紀錄：平常不同步，按了才從雲端抓。離開頁面還留著，重開 App 才清掉 */
class Archive {
  #all = $state<Todo[] | null>(null);
  loading = $state(false);
  loaded = $derived(this.#all !== null);
  /** 還有更早的沒有拿到 */
  capped = $derived((this.#all?.length ?? 0) >= ARCHIVE_LIMIT);
  /** 不在這台裝置上的那些；放回未完成的會回到一般的清單，這裡就不再列出 */
  list = $derived.by(() => {
    if (!this.#all) return [];
    const here = new Set(store.snap.todos.map((t) => t.id));
    return this.#all.filter((t) => t.done && !here.has(t.id));
  });

  async load() {
    if (this.loading) return;
    this.loading = true;
    this.#all = (await store.listDone(ARCHIVE_LIMIT)) ?? this.#all;
    this.loading = false;
  }
}

export const archive = new Archive();
