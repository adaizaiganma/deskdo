import { describe, expect, it } from "vitest";
import { countdownsByDay, futureByDay, futureDays } from "./calendar";
import type { Todo } from "./types";

const x = (repeat: Todo["repeat"], due: string, repeatOn = due) => ({ repeat, due, repeatOn, done: false });

describe("日曆上的倒數日", () => {
  const c = (title: string, date: string, yearly = false) => ({ id: title, title, date, yearly });
  const run = (list: ReturnType<typeof c>[], first: string, last: string) => [...countdownsByDay(list, first, last)].map(([d, l]) => [d, l.map((x) => `${x.title}${x.nth}`)]);

  it("一次的在那一天，每年重複的每年都有，第一次之前沒有", () => {
    const list = [c("期末考", "2027-01-12"), c("生日", "2005-01-12", true), c("以後", "2030-01-20", true)];
    expect(run(list, "2026-12-28", "2027-01-31")).toEqual([["2027-01-12", ["期末考0", "生日22"]]]);
  });

  it("跨年的月份、2 月 29 日", () => {
    expect(run([c("元旦", "2020-01-01", true)], "2026-11-30", "2027-01-03")).toEqual([["2027-01-01", ["元旦7"]]]);
    expect(run([c("閏日", "2024-02-29", true)], "2027-02-01", "2027-02-28")).toEqual([["2027-02-28", ["閏日3"]]]);
  });
});

describe("重複待辦之後的日子", () => {
  it("這個月剩下的每一週，不含現在這一次", () => {
    expect(futureDays(x("weekly", "2026-12-07"), "2026-11-30", "2027-01-03", "2026-12-05")).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
  });

  it("逾期的從今天之後算；只延後這一次的照原定的日子", () => {
    expect(futureDays(x("daily", "2026-12-01"), "2026-12-01", "2026-12-12", "2026-12-10")).toEqual(["2026-12-11", "2026-12-12"]);
    expect(futureDays(x("weekly", "2026-12-09", "2026-12-07"), "2026-12-01", "2026-12-15", "2026-12-05")).toEqual(["2026-12-14"]);
  });

  it("每月 31 日到了短的月份是最後一天，之後還是 31 日", () => {
    expect(futureDays(x("monthly", "2027-01-31"), "2027-02-01", "2027-03-31", "2027-01-01")).toEqual(["2027-02-28", "2027-03-31"]);
  });

  it("很久以後的月份、平日", () => {
    expect(futureDays(x("weekdays", "2026-12-25"), "2036-02-01", "2036-02-05", "2026-12-25")).toEqual(["2036-02-01", "2036-02-04", "2036-02-05"]);
  });

  it("不重複、已完成的沒有；同一天有時間的排前面", () => {
    const todo = (id: string, extra: Partial<Todo>) => ({ id, title: id, dueTime: null, tags: [], ...x("daily", "2026-12-25"), ...extra }) as Todo;
    const map = futureByDay([todo("a", {}), todo("b", { dueTime: "09:00" }), todo("c", { repeat: null }), todo("d", { done: true })], "2026-12-26", "2026-12-26", "2026-12-25");
    expect([...map].map(([d, l]) => [d, l.map((t) => t.id)])).toEqual([["2026-12-26", ["b", "a"]]]);
  });
});
