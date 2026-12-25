/**
 * 番茄鐘：專注一段時間、休息一下，每幾次專注換一次長休息。
 * 這裡只有計算（時間都是毫秒），狀態、儲存和提醒在 focus.svelte.ts。
 */

export type Phase = "work" | "short" | "long";

/** 長度都是分鐘 */
export interface FocusConfig {
  work: number;
  short: number;
  long: number;
  /** 專注幾次之後換長休息 */
  rounds: number;
  /** 專注完自動開始休息；休息完一律等使用者按開始 */
  autoBreak: boolean;
  sound: boolean;
}

export interface FocusState {
  phase: Phase;
  /** 這一輪已經完成幾次專注 */
  round: number;
  /** 什麼時候結束；null 是還沒開始或暫停中 */
  endsAt: number | null;
  /** 暫停中（或還沒開始）時剩下多久 */
  left: number;
  /** 正在做的待辦；可以不指定 */
  todo: { id: string; title: string } | null;
}

/** 一段專注的紀錄；提早結束的 full 是 false，只算時間不算一次 */
export interface FocusEntry {
  day: string;
  min: number;
  full: boolean;
  todo?: string;
}

export const DEFAULT_CONFIG: FocusConfig = { work: 25, short: 5, long: 15, rounds: 4, autoBreak: true, sound: true };

const MINUTE = 60_000;

/** 讀到的設定可能缺欄位或超出範圍 */
export function cleanConfig(raw: Partial<FocusConfig> | null | undefined): FocusConfig {
  const n = (v: unknown, min: number, max: number, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : or);
  const d = DEFAULT_CONFIG;
  return {
    work: n(raw?.work, 1, 180, d.work),
    short: n(raw?.short, 1, 60, d.short),
    long: n(raw?.long, 1, 120, d.long),
    rounds: n(raw?.rounds, 1, 12, d.rounds),
    autoBreak: raw?.autoBreak ?? d.autoBreak,
    sound: raw?.sound ?? d.sound,
  };
}

export const lengthOf = (phase: Phase, c: FocusConfig) => c[phase] * MINUTE;

export function initial(c: FocusConfig, todo: FocusState["todo"] = null): FocusState {
  return { phase: "work", round: 0, endsAt: null, left: lengthOf("work", c), todo };
}

export const remaining = (s: FocusState, now: number) => (s.endsAt === null ? s.left : Math.max(0, s.endsAt - now));

/** 還沒開始（不是暫停） */
export const untouched = (s: FocusState, c: FocusConfig) => s.endsAt === null && s.left >= lengthOf(s.phase, c);

export const start = (s: FocusState, now: number): FocusState => (s.endsAt === null ? { ...s, endsAt: now + s.left } : s);

export const pause = (s: FocusState, now: number): FocusState => (s.endsAt === null ? s : { ...s, left: remaining(s, now), endsAt: null });

/** 這一段之後是哪一段，還沒開始 */
export function following(s: FocusState, c: FocusConfig): FocusState {
  const round = s.phase === "work" ? s.round + 1 : s.phase === "long" ? 0 : s.round;
  const phase: Phase = s.phase !== "work" ? "work" : round >= c.rounds ? "long" : "short";
  return { ...s, phase, round, endsAt: null, left: lengthOf(phase, c) };
}

/**
 * 時間到了就換下一段；ended 是剛結束的那幾段。
 * 電腦睡著、分頁在背景時可能過了很久才來檢查：休息從專注結束的那一刻算起，也可能已經休息完了
 */
export function advance(s: FocusState, c: FocusConfig, now: number): { state: FocusState; ended: { phase: Phase; at: number }[] } {
  const ended: { phase: Phase; at: number }[] = [];
  let state = s;
  while (state.endsAt !== null && state.endsAt <= now) {
    const at = state.endsAt;
    ended.push({ phase: state.phase, at });
    const next = following(state, c);
    state = state.phase === "work" && c.autoBreak ? start(next, at) : next;
  }
  return { state, ended };
}

/** 「24:59」；超過一小時是「1:05:00」。不足一秒算一秒，才不會一開始就少一秒 */
export function clockText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

export function dayTotal(log: FocusEntry[], day: string): { count: number; min: number } {
  const list = log.filter((e) => e.day === day);
  return { count: list.filter((e) => e.full).length, min: list.reduce((n, e) => n + e.min, 0) };
}

export const todoMinutes = (log: FocusEntry[], id: string) => log.reduce((n, e) => (e.todo === id ? n + e.min : n), 0);
