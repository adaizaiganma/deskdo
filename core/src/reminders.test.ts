import { describe, expect, it } from "vitest";
import { cleanReminders, reminders, type ReminderConfig } from "./reminders";
import type { Todo } from "./types";

const todo = (id: string, due: string | null, dueTime: string | null = null, x: Partial<Todo> = {}) => ({ id, title: `事${id}`, due, dueTime, tags: [], done: false, updatedAt: "2026-12-01T00:00:00Z", ...x }) as Todo;
const at = (s: string) => new Date(s).getTime();
const C: ReminderConfig = { on: true, lead: 10, daily: null };
const NOW = at("2026-12-25T09:00:00");
const run = (todos: Todo[], c = C) => reminders(todos, c, "2026-12-25", NOW);

describe("到期提醒", () => {
  it("提前提醒；提前的時間過了就到期時提醒；過期、太遠、沒有時間的不提醒", () => {
    const r = run([todo("a", "2026-12-25", "14:00"), todo("b", "2026-12-25", "09:05", { updatedAt: new Date(NOW - 60_000).toISOString() }), todo("c", "2026-12-25", "08:00"), todo("d", "2027-01-20", "08:00"), todo("e", "2026-12-25")]);
    expect(r.map((x) => [x.id, x.at])).toEqual([
      ["due:b", at("2026-12-25T09:05:00")],
      ["due:a", at("2026-12-25T13:50:00")],
    ]);
    expect(r[0].body).toBe("現在到期");
    expect(r[1].body).toBe("10 分鐘後・14:00");
  });

  it("已經提前提醒過的，到期時不再提醒一次", () => {
    expect(run([todo("a", "2026-12-25", "09:05")])).toEqual([]);
  });

  it("跨午夜的提前提醒在前一天晚上", () => {
    expect(run([todo("a", "2026-12-26", "00:05")])[0].at).toBe(at("2026-12-25T23:55:00"));
  });

  it("每天的摘要：只有那天有到期的才提醒，今天的時間過了從明天開始", () => {
    const todos = [todo("a", "2026-12-25"), ...["b", "c", "d", "e", "f"].map((id) => todo(id, "2026-12-26"))];
    expect(run(todos, { ...C, daily: "08:00" })).toEqual([{ id: "day:2026-12-26", at: at("2026-12-26T08:00:00"), title: "今天到期 5 項", body: "事b、事c、事d、事e…" }]);
    expect(run(todos, { ...C, daily: "09:30" }).map((x) => x.id)).toEqual(["day:2026-12-25", "day:2026-12-26"]);
  });

  it("關掉就沒有", () => {
    expect(run([todo("a", "2026-12-25", "14:00")], { ...C, on: false })).toEqual([]);
  });

  it("讀到壞掉的設定用預設", () => {
    expect(cleanReminders(null, false)).toEqual({ on: false, lead: 10, daily: null });
    expect(cleanReminders({ on: true, lead: 7, daily: "25:00" }, false)).toEqual({ on: true, lead: 10, daily: null });
    expect(cleanReminders({ lead: 0, daily: "08:30" }, true)).toEqual({ on: true, lead: 0, daily: "08:30" });
  });
});
