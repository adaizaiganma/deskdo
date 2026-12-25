import { plural, t } from "./i18n.svelte";
import { parseSteps } from "./quickadd";
import { store } from "./store.svelte";
import { toast } from "./toast.svelte";
import type { NewTodo } from "./types";
import { unsent } from "./unsent.svelte";

export const MAX_LINES = 100;

/** 清單前面的符號：「- 」「• 」「1. 」「(2) 」「- [ ] 」 */
const BULLET = /^\s*(?:(?:[-*+]\s+|[•·‧●○▪◦]\s*|\(?\d{1,3}[.)、]\s*)(?:\[[ xX]?\]\s*)?(?=\S)|\[[ xX]?\]\s*)/;

/** 貼上的文字拆成一行一筆：去掉清單符號和空行。日期、小數、負數（10/15、1.5、-5）不是清單符號 */
export function splitLines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => (/^\s*\d+\.\d/.test(line) ? line : line.replace(BULLET, "")).trim())
    .filter(Boolean);
}

export interface AddDefaults {
  tag: string | null;
  due: string | null;
}

/** 一行 → 要新增的步驟，補上預設的標籤、期限；雲端太舊、用不了時提示並回傳 null */
export function prepare(text: string, defaults: AddDefaults): NewTodo[] | null {
  const steps = parseSteps(text, store.today, defaults.due ?? store.today);
  if (!steps) return null;
  if (steps.some((s) => s.priority === "low") && !store.canUseLow()) return null;
  if (steps.length > 1 && !store.canUseSteps()) return null;
  if (steps.some((s) => s.dueTime) && !store.canUseV6("time")) return null;
  if (steps.some((s) => (s.tags?.length ?? 0) > 1) && !store.canUseV6("tags")) return null;
  if (steps.some((s) => s.repeat && !store.canUseRepeat(s.repeat))) return null;
  // 只補在沒寫的步驟上
  return steps.map((s) => ({
    ...s,
    ...(!s.tags && defaults.tag ? { tags: [defaults.tag] } : {}),
    ...(!s.due && defaults.due ? { due: defaults.due } : {}),
  }));
}

/** 在快速新增貼上好幾行：先問要一行一筆，還是合成一筆 */
class Pasted {
  lines = $state<string[] | null>(null);
  busy = $state(false);
  /** 超過上限、沒有收進來的行數 */
  cut = $state(0);

  /** 給輸入框的 onpaste；只有一行的照平常貼上 */
  catch(e: ClipboardEvent) {
    const lines = splitLines(e.clipboardData?.getData("text/plain") ?? "");
    if (lines.length < 2 || this.busy) return;
    e.preventDefault();
    this.offer(lines);
  }

  offer(lines: string[]) {
    this.lines = lines.slice(0, MAX_LINES);
    this.cut = lines.length - this.lines.length;
  }

  /** 一行一筆；中間失敗時（已經顯示原因）留下還沒新增的。回傳有沒有全部新增 */
  async addAll(defaults: AddDefaults): Promise<boolean> {
    const lines = this.lines;
    if (!lines || this.busy) return false;
    this.busy = true;
    let i = 0;
    let added = 0;
    for (; i < lines.length; i++) {
      // 整行只有 #標籤 之類、沒有標題的跳過
      if (!parseSteps(lines[i], store.today)) continue;
      const steps = prepare(lines[i], defaults);
      if (!steps || !(await store.addSteps(steps))) break;
      added++;
    }
    this.busy = false;
    if (i < lines.length) {
      this.lines = lines.slice(i);
      return false;
    }
    this.clear();
    toast.show(t(`已新增 ${added} 筆待辦`, `Added ${plural(added, "to-do")}`));
    return true;
  }

  /** 合成一筆放進輸入框，和以前一樣 */
  join() {
    unsent.text = [unsent.text.trim(), ...(this.lines ?? [])].filter(Boolean).join(" ");
    this.clear();
  }

  clear() {
    if (this.busy) return;
    this.lines = null;
    this.cut = 0;
  }
}

export const pasted = new Pasted();
