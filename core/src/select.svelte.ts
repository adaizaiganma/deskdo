import { store } from "./store.svelte";
import type { Todo } from "./types";

/** 多選：選好幾項一次完成、改期限、加標籤、刪除。同一時間只有一個清單在選 */
class Selection {
  on = $state(false);
  ids = $state<string[]>([]);
  /** 上一次點的那一筆，Shift 點另一筆就選中間全部 */
  #last: string | null = null;

  /** 選到、而且還沒完成的（可能已經在別處完成或刪掉了） */
  todos = $derived(this.ids.map((id) => store.find(id)).filter((x): x is Todo => !!x && !x.done));

  has(id: string) {
    return this.ids.includes(id);
  }

  start(id?: string) {
    this.on = true;
    this.ids = [];
    if (id) this.toggle(id);
  }

  toggle(id: string) {
    if (id.startsWith("tmp-")) return;
    this.#last = id;
    this.ids = this.has(id) ? this.ids.filter((x) => x !== id) : [...this.ids, id];
  }

  /** 從上一次點的到這一筆都選起來；order 是畫面上的順序 */
  range(id: string, order: string[]) {
    const a = this.#last ? order.indexOf(this.#last) : -1;
    const b = order.indexOf(id);
    if (a < 0 || b < 0) return this.toggle(id);
    this.#last = id;
    this.ids = [...new Set([...this.ids, ...order.slice(Math.min(a, b), Math.max(a, b) + 1).filter((x) => !x.startsWith("tmp-"))])];
  }

  set(ids: string[]) {
    this.ids = ids.filter((x) => !x.startsWith("tmp-"));
  }

  stop() {
    this.on = false;
    this.ids = [];
    this.#last = null;
  }
}

export const selection = new Selection();
