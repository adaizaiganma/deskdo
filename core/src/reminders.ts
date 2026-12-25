import { shiftDays } from "./dates";
import { plural, t } from "./i18n.svelte";
import type { Todo } from "./types";

export interface ReminderConfig {
  on: boolean;
  /** 有時間的待辦提前幾分鐘 */
  lead: number;
  /** 每天幾點提醒今天到期的（HH:MM）；null 是不提醒 */
  daily: string | null;
}

export const LEADS = [0, 5, 10, 30, 60, 120] as const;

export interface Reminder {
  id: string;
  /** 毫秒的時間戳 */
  at: number;
  title: string;
  body: string;
}

/** 先排這幾天的就好：清單一變、換日都會重排 */
const DAYS = 7;
const MAX = 60;

export function cleanReminders(raw: Partial<ReminderConfig> | null | undefined, on: boolean): ReminderConfig {
  return {
    on: typeof raw?.on === "boolean" ? raw.on : on,
    lead: LEADS.includes(raw?.lead as never) ? raw!.lead! : 10,
    daily: raw?.daily === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(raw?.daily ?? "") ? raw!.daily! : null,
  };
}

const stamp = (day: string, time: string) => new Date(`${day}T${time}:00`).getTime();

/**
 * 接下來要跳的提醒，照時間排。todos 是現在可以做的（不含還沒輪到的步驟）。
 * 新增、修改時已經過了提前的時間，就到期的那一刻再提醒
 */
export function reminders(todos: Todo[], c: ReminderConfig, today: string, now: number): Reminder[] {
  if (!c.on) return [];
  const until = shiftDays(today, DAYS) ?? today;
  const out: Reminder[] = [];
  for (const x of todos) {
    if (x.done || !x.due || !x.dueTime || x.due < today || x.due > until || x.id.startsWith("tmp-")) continue;
    const due = stamp(x.due, x.dueTime);
    const early = due - c.lead * 60_000;
    // 提前的時間過了還會再排一次的，只有那之後才新增或改過的；其他的已經提醒過了
    const at = early > now ? early : Date.parse(x.updatedAt) > early ? due : 0;
    if (at <= now) continue;
    const left = Math.round((due - at) / 60_000);
    const when = left ? (left % 60 ? t(`${left} 分鐘後`, `In ${left} min`) : t(`${left / 60} 小時後`, `In ${plural(left / 60, "hour")}`)) : t("現在到期", "Due now");
    out.push({ id: `due:${x.id}`, at, title: x.title, body: [left ? `${when}${t("・", " · ")}${x.dueTime}` : when, ...x.tags.map((g) => `#${g}`)].join(" ") });
  }
  if (c.daily)
    for (let i = 0; i <= DAYS; i++) {
      const day = shiftDays(today, i)!;
      const at = stamp(day, c.daily);
      const due = todos.filter((x) => !x.done && x.due === day);
      if (at <= now || !due.length) continue;
      out.push({
        id: `day:${day}`,
        at,
        title: t(`今天到期 ${due.length} 項`, `${plural(due.length, "to-do")} due today`),
        body: due.slice(0, 4).map((x) => x.title).join(t("、", ", ")) + (due.length > 4 ? "…" : ""),
      });
    }
  return out.sort((a, b) => a.at - b.at).slice(0, MAX);
}
