import { localDate } from "./dates";
import { advance, cleanConfig, clockText, dayTotal, following, initial, lengthOf, pause, remaining, start, todoMinutes, untouched, type FocusConfig, type FocusEntry, type FocusState, type Phase } from "./focus";
import { t } from "./i18n.svelte";
import { allowNotify, cancelNotify, notifyAt } from "./notify";
import { store } from "./store.svelte";
import { toast } from "./toast.svelte";
import type { Todo } from "./types";

const STATE_KEY = "focus.state";
const CONFIG_KEY = "focus.config";
const LOG_KEY = "focus.log";
const MAX_LOG = 1000;
const NOTICE = "focus";

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function phaseLabel(p: Phase): string {
  return { work: t("專注", "Focus"), short: t("休息", "Break"), long: t("長休息", "Long break") }[p];
}

/**
 * 番茄鐘的狀態，只存在這台裝置。電腦版的主視窗和桌面小工具共用 localStorage，
 * 任何一邊都可以開始、暫停；時間到了由主視窗（呼叫 drive 的那個）換下一段、記錄，才不會算兩次。
 */
class Focus {
  config = $state<FocusConfig>(cleanConfig(read<Partial<FocusConfig>>(CONFIG_KEY)));
  state = $state<FocusState>(initial(cleanConfig(read<Partial<FocusConfig>>(CONFIG_KEY))));
  log = $state<FocusEntry[]>([]);
  #now = $state(Date.now());
  #timer: ReturnType<typeof setInterval> | undefined;
  #driving = false;
  #audio: AudioContext | undefined;

  running = $derived(this.state.endsAt !== null);
  /** 開始過了（正在跑或暫停中），或在休息：要顯示小計時器 */
  active = $derived(this.running || !untouched(this.state, this.config));
  left = $derived(remaining(this.state, this.#now));
  text = $derived(clockText(this.left));
  /** 0 → 1 */
  progress = $derived(1 - Math.min(1, this.left / lengthOf(this.state.phase, this.config)));
  today = $derived(dayTotal(this.log, store.today));

  constructor() {
    this.#load();
    if (typeof addEventListener === "undefined") return;
    addEventListener("storage", (e) => {
      if (e.key === STATE_KEY || e.key === CONFIG_KEY || e.key === LOG_KEY) this.#load();
    });
  }

  #load() {
    this.config = cleanConfig(read<Partial<FocusConfig>>(CONFIG_KEY));
    const s = read<FocusState>(STATE_KEY);
    this.state = s && ["work", "short", "long"].includes(s.phase) && typeof s.left === "number" ? s : initial(this.config);
    this.log = read<FocusEntry[]>(LOG_KEY) ?? [];
    this.#tick();
  }

  /** 主視窗呼叫一次：之後由它在時間到的時候換下一段 */
  drive() {
    this.#driving = true;
    this.#tick();
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => this.#tick());
  }

  #tick() {
    this.#now = Date.now();
    if (this.#driving && this.state.endsAt !== null && this.state.endsAt <= this.#now) this.#finish();
    if (this.state.endsAt !== null) this.#timer ??= setInterval(() => this.#tick(), 500);
    else {
      clearInterval(this.#timer);
      this.#timer = undefined;
    }
  }

  #set(s: FocusState) {
    this.state = s;
    write(STATE_KEY, s);
    this.#schedule();
    this.#tick();
  }

  /** 系統通知先排好：視窗藏起來時計時器會變慢，通知還是準時 */
  #schedule() {
    const s = this.state;
    if (s.endsAt === null) return cancelNotify(NOTICE);
    const next = following(s, this.config);
    if (s.phase !== "work") notifyAt(NOTICE, s.endsAt, t("休息結束", "Break's over"), t("準備好就開始下一段專注", "Start the next focus session when you're ready"));
    else
      notifyAt(
        NOTICE,
        s.endsAt,
        t("專注時間到，休息一下", "Focus session done, take a break"),
        [s.todo?.title, t(`${phaseLabel(next.phase)} ${this.config[next.phase]} 分鐘`, `${phaseLabel(next.phase)}: ${this.config[next.phase]} min`)].filter(Boolean).join(t("・", " · ")),
      );
  }

  #finish() {
    const before = this.state;
    const { state, ended } = advance(before, this.config, Date.now());
    for (const e of ended) if (e.phase === "work") this.#record(this.config.work, true, e.at);
    this.#set(state);
    const last = ended.at(-1);
    if (!last) return;
    // 睡醒才發現早就結束的，不用再出聲
    if (Date.now() - last.at < 60_000) this.#chime();
    toast.show(
      last.phase === "work"
        ? t(`專注了 ${this.config.work} 分鐘，休息一下`, `You focused for ${this.config.work} min. Take a break`)
        : t("休息結束，準備好就開始下一段專注", "Break's over. Start the next session when you're ready"),
      { ms: 8000 },
    );
  }

  #record(min: number, full: boolean, at: number) {
    if (min < 1) return;
    const day = localDate(new Date(at).toISOString()) ?? store.today;
    this.log = [...this.log, { day, min, full, ...(this.state.todo ? { todo: this.state.todo.id } : {}) }].slice(-MAX_LOG);
    write(LOG_KEY, this.log);
  }

  /** 兩個短音；瀏覽器要使用者按過按鈕才能出聲，所以在按開始時先準備好 */
  #chime() {
    if (!this.config.sound || !this.#audio) return;
    const ctx = this.#audio;
    void ctx.resume().catch(() => {});
    for (const [i, hz] of [880, 1175].entries()) {
      const at = ctx.currentTime + i * 0.22;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.55);
    }
  }

  #prepare() {
    void allowNotify();
    try {
      this.#audio ??= new AudioContext();
    } catch {}
  }

  start() {
    this.#prepare();
    this.#set(start(this.state, Date.now()));
  }

  /** 對著某一筆待辦開始專注；正在專注別的時，時間繼續走，只換成這一筆 */
  startWith(todo: Pick<Todo, "id" | "title">) {
    this.#prepare();
    const s = this.state.phase === "work" ? this.state : { ...initial(this.config), round: this.state.phase === "long" ? 0 : this.state.round };
    this.#set(start({ ...s, todo: { id: todo.id, title: todo.title } }, Date.now()));
    toast.show(t(`開始專注「${todo.title}」`, `Focusing on "${todo.title}"`));
  }

  pause() {
    this.#set(pause(this.state, Date.now()));
  }

  setTodo(todo: Pick<Todo, "id" | "title"> | null) {
    this.#set({ ...this.state, todo: todo && { id: todo.id, title: todo.title } });
  }

  /** 專注到一半就結束：做了多久還是記下來 */
  #keepPartial() {
    if (this.state.phase !== "work") return;
    this.#record(Math.floor((lengthOf("work", this.config) - remaining(this.state, Date.now())) / 60_000), false, Date.now());
  }

  /** 結束：回到還沒開始的樣子，重新數第幾次 */
  stop() {
    this.#keepPartial();
    this.#set(initial(this.config, this.state.todo));
  }

  /** 跳過這一段，到下一段（還沒開始） */
  skip() {
    this.#keepPartial();
    this.#set(following(this.state, this.config));
  }

  configure(patch: Partial<FocusConfig>) {
    const fresh = untouched(this.state, this.config);
    this.config = cleanConfig({ ...this.config, ...patch });
    write(CONFIG_KEY, this.config);
    // 還沒開始的跟著換成新的長度；正在跑的這一段不變
    if (fresh) this.#set({ ...this.state, left: lengthOf(this.state.phase, this.config) });
  }

  minutesOn(id: string): number {
    return todoMinutes(this.log, id);
  }
}

export const focus = new Focus();
