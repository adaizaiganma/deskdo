import { t } from "./i18n.svelte";

export interface ToastItem {
  id: number;
  message: string;
  kind: "info" | "error";
  /** 按「復原」時呼叫 toast.runUndo() */
  undo?: () => void;
}

interface UndoStep {
  message: string;
  undo: () => void;
  /** 過了這個時間就不能再復原（刪除只等幾秒就真的送出了） */
  until: number;
}

/** 訊息消失後，Ctrl+Z 還可以復原多久 */
const UNDO_MS = 2 * 60_000;
const MAX_STEPS = 20;

class Toast {
  current = $state<ToastItem | null>(null);
  /** 目前可以連續復原幾步（顯示訊息的當下算的） */
  steps = $state(0);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #seq = 0;
  /** 可以復原的動作，最新的在最後面 */
  #undos: UndoStep[] = [];

  /** undoMs：多久之內可以復原；沒給的話，訊息消失後一段時間內還可以按 Ctrl+Z */
  show(message: string, opts: { undo?: () => void; undoMs?: number; kind?: "info" | "error"; ms?: number } = {}) {
    if (opts.undo) this.#undos = [...this.#valid(), { message, undo: opts.undo, until: Date.now() + (opts.undoMs ?? UNDO_MS) }].slice(-MAX_STEPS);
    this.#display(message, opts.kind ?? "info", opts.undo, opts.ms ?? 4500);
  }

  error(message: string) {
    this.show(message, { kind: "error", ms: 6000 });
  }

  canUndo(): boolean {
    return this.#valid().length > 0;
  }

  /** 復原最近的一步；前面還有可以復原的就接著顯示，可以再按 */
  runUndo() {
    this.#undos = this.#valid();
    const step = this.#undos.pop();
    // 訊息已經消失、或被別的訊息蓋過去時按 Ctrl+Z：要說復原了什麼
    const unseen = this.current?.message !== step?.message;
    this.dismiss();
    if (!step) return;
    const last = this.#undos.at(-1);
    if (last) this.#display(last.message, "info", last.undo, Math.min(4500, last.until - Date.now()));
    else if (unseen) this.#display(t(`已復原：${step.message}`, `Undone: ${step.message}`), "info", undefined, 3000);
    // 最後才執行：失敗時的錯誤訊息要蓋過上面的
    step.undo();
  }

  dismiss() {
    clearTimeout(this.#timer);
    this.current = null;
  }

  #valid(): UndoStep[] {
    const now = Date.now();
    return this.#undos.filter((u) => u.until > now);
  }

  #display(message: string, kind: "info" | "error", undo: (() => void) | undefined, ms: number) {
    clearTimeout(this.#timer);
    this.steps = this.#valid().length;
    this.current = { id: ++this.#seq, message, kind, undo };
    this.#timer = setTimeout(() => this.dismiss(), ms);
  }
}

export const toast = new Toast();
