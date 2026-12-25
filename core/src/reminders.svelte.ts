import { invoke } from "./backend";
import { allowNotify, cancelNotify, notifyAt } from "./notify";
import { cleanReminders, reminders, type Reminder, type ReminderConfig } from "./reminders";
import { store } from "./store.svelte";

const KEY = "reminders.config";

function read(): Partial<ReminderConfig> | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

/** 到期提醒：把接下來幾天要跳的通知排給系統，清單或設定一變就重排。設定只存在這台裝置 */
class Reminders {
  config = $state<ReminderConfig>(cleanReminders(read(), false));
  /** 使用者（或瀏覽器）不允許通知 */
  denied = $state(false);
  #sent = new Map<string, Reminder>();
  /** 每次重排都從現在算起；到期時間差一分鐘以內的不用重排 */
  #plan = $derived(reminders(store.open, this.config, store.today, Date.now()));

  /**
   * 主視窗呼叫一次。電腦版不用先問使用者，預設就打開；瀏覽器、手機等使用者自己打開。
   * 桌面小工具的視窗不呼叫，才不會排兩次
   */
  drive(defaultOn: boolean) {
    this.config = cleanReminders(read(), defaultOn);
    // Android 由原生程式從小工具那份清單自己算（Reminders.kt），App 沒開也會跳
    if (this.#native) return this.#push();
    $effect.root(() => {
      $effect(() => {
        // 剛啟動、還沒有資料時先不動：不然上次排好的會被取消
        if (store.snap.status === "syncing" && !store.snap.todos.length) return;
        const plan = this.#plan;
        const keep = new Set(plan.map((r) => r.id));
        for (const id of this.#sent.keys())
          if (!keep.has(id)) {
            cancelNotify(id);
            this.#sent.delete(id);
          }
        for (const r of plan) {
          const old = this.#sent.get(r.id);
          if (old && old.at === r.at && old.title === r.title && old.body === r.body) continue;
          this.#sent.set(r.id, r);
          notifyAt(r.id, r.at, r.title, r.body);
        }
      });
    });
  }

  get #native() {
    return store.prefs?.platform === "android";
  }

  #push() {
    invoke("set_reminders", { config: $state.snapshot(this.config) }).catch(() => {});
  }

  async set(patch: Partial<ReminderConfig>) {
    this.config = { ...this.config, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.config));
    } catch {}
    if (this.#native) this.#push();
    if (this.config.on) this.denied = !(await allowNotify());
  }
}

export const reminderSettings = new Reminders();
