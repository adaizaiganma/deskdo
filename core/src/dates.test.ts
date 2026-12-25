import { describe, expect, test } from "vitest";
import { addMonths, dayDistance, dueChoices, fullDate, groupByTag, groupDone, longDate, monthGrid, monthTitle, nextYearly, postponeChoices, rowDue, spanParts, spanText } from "./dates";
import { i18n } from "./i18n.svelte";
import { QUOTES, quoteOf } from "./quotes";
import type { Todo } from "./types";

describe("addMonths", () => {
  test("within and across years", () => {
    expect(addMonths("2026-10", 1)).toBe("2026-11");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-10", -22)).toBe("2024-12");
  });
});

describe("monthGrid", () => {
  test("starts on Monday and ends on Sunday", () => {
    // 2026-10-01 是週四，10-31 是週六
    const days = monthGrid("2026-10");
    expect(days[0]).toBe("2026-09-28");
    expect(days.at(-1)).toBe("2026-11-01");
    expect(days.length).toBe(35);
  });

  test("month that starts on Monday", () => {
    // 2026-06-01 是週一，06-30 是週二
    const days = monthGrid("2026-06");
    expect(days[0]).toBe("2026-06-01");
    expect(days.at(-1)).toBe("2026-07-05");
  });

  test("February that fits in four weeks", () => {
    // 2027-02-01 是週一，28 天剛好四週
    expect(monthGrid("2027-02").length).toBe(28);
  });
});

describe("dayDistance", () => {
  test("labels", () => {
    expect(dayDistance("2026-10-11", "2026-10-11")).toBe("今天");
    expect(dayDistance("2026-10-12", "2026-10-11")).toBe("明天");
    expect(dayDistance("2026-10-10", "2026-10-11")).toBe("昨天");
    expect(dayDistance("2026-10-15", "2026-10-11")).toBe("4 天後");
    expect(dayDistance("2026-10-01", "2026-10-11")).toBe("10 天前");
  });
});

describe("nextYearly", () => {
  test("this year or next", () => {
    expect(nextYearly("2001-12-25", "2026-10-11")).toBe("2026-12-25");
    expect(nextYearly("2001-03-01", "2026-10-11")).toBe("2027-03-01");
    expect(nextYearly("2001-10-11", "2026-10-11")).toBe("2026-10-11");
  });

  test("leap day in a common year", () => {
    expect(nextYearly("2004-02-29", "2026-10-11")).toBe("2027-02-28");
    expect(nextYearly("2004-02-29", "2027-10-11")).toBe("2028-02-29");
  });
});

describe("spanParts", () => {
  test("years, months and days", () => {
    expect(spanParts("2025-08-20", "2026-10-11")).toEqual({ years: 1, months: 1, days: 21 });
    expect(spanParts("2026-10-11", "2025-08-20")).toEqual({ years: 1, months: 1, days: 21 });
    expect(spanParts("2026-01-31", "2026-03-01")).toEqual({ years: 0, months: 1, days: 1 });
    expect(spanParts("2025-12-15", "2026-01-10")).toEqual({ years: 0, months: 0, days: 26 });
  });

  test("text", () => {
    expect(spanText("2026-10-11", "2026-10-30")).toBe("");
    expect(spanText("2026-10-11", "2027-10-11")).toBe("1 年");
    expect(spanText("2026-10-11", "2026-12-14")).toBe("2 個月 3 天");
  });
});

describe("quoteOf", () => {
  test("same day, same quote; next day, next quote", () => {
    expect(quoteOf("2026-10-11")).toBe(quoteOf("2026-10-11"));
    const i = QUOTES.indexOf(quoteOf("2026-10-11"));
    expect(QUOTES.indexOf(quoteOf("2026-10-12"))).toBe((i + 1) % QUOTES.length);
  });
});

describe("english", () => {
  test("labels", () => {
    i18n.pref = "en";
    try {
      expect(dayDistance("2026-10-15", "2026-10-11")).toBe("in 4 days");
      expect(dayDistance("2026-10-10", "2026-10-11")).toBe("Yesterday");
      expect(spanText("2026-10-11", "2027-12-12")).toBe("1 year 2 months 1 day");
      expect(longDate("2026-10-16")).toBe("Fri, Oct 16");
      expect(fullDate("2026-10-11")).toBe("Sun, Oct 11, 2026");
      expect(monthTitle("2026-10")).toBe("October 2026");
      expect(rowDue("2026-10-09", "2026-10-11").count).toBe("2 days overdue");
      expect(rowDue("2026-10-12", "2026-10-11").count).toBe("1 day left");
    } finally {
      i18n.pref = "zh";
    }
  });
});

test("groupDone splits completed to-dos by the day they were done", () => {
  const done = (id: string, doneAt: string | null) => ({ id, doneAt }) as Todo;
  const at = (day: number, hour: number) => new Date(2026, 9, day, hour).toISOString();
  const groups = groupDone([done("a", at(10, 9)), done("b", at(10, 1)), done("c", at(9, 23)), done("d", at(5, 8)), done("e", null)], "2026-10-10");
  expect(groups.map((g) => [g.label, g.sub, g.items.map((x) => x.id).join("")])).toEqual([
    ["今天", "週六 10/10", "ab"],
    ["昨天", "週五 10/9", "c"],
    ["週一 10/5", "", "d"],
    ["更早", "", "e"],
  ]);
});

test("due choices don't list the same day twice", () => {
  const days = (today: string) => dueChoices(today).map((c) => c.value);
  // 週三：今天、明天、週六、下週一、一週後
  expect(days("2026-10-14")).toEqual(["2026-10-14", "2026-10-15", "2026-10-17", "2026-10-19", "2026-10-21", null]);
  // 週日的明天就是下週一；週一的一週後也是下週一
  expect(days("2026-10-18")).toEqual(["2026-10-18", "2026-10-19", "2026-10-25", null]);
  expect(days("2026-10-19")).toEqual(["2026-10-19", "2026-10-20", "2026-10-24", "2026-10-26", null]);
});

test("postponing only offers later days", () => {
  const wed = "2026-10-14";
  const days = (due: string | null, dueTime: string | null = null) => postponeChoices({ due, dueTime }, wed, "12:00").map((c) => c.value);
  expect(days("2026-10-12")[0]).toBe(wed);
  expect(days("2026-10-12", "09:00")[0]).toBe("2026-10-15");
  expect(days(wed)).toEqual(["2026-10-15", "2026-10-17", "2026-10-19", "2026-10-21"]);
  expect(days("2026-10-19")).toEqual(["2026-10-21"]);
  expect(days(null)[0]).toBe("2026-10-15");
});

test("groups by the first tag, in folder order, untagged last", () => {
  const x = (id: string, tags: string[], due: string | null = null) => ({ id, tags, due, dueTime: null, priority: "normal", createdAt: "" }) as unknown as Todo;
  const list = [x("1", []), x("2", ["b", "a"]), x("3", ["a"], "2026-12-27"), x("4", ["a"], "2026-12-26"), x("5", ["新"])];
  const shape = (pinned?: Parameters<typeof groupByTag>[2]) => groupByTag(list, ["a", "b", "空"], pinned).map((g) => [g.label, g.items.map((i) => i.id).join("")]);
  expect(shape()).toEqual([["#a", "43"], ["#b", "2"], ["沒有標籤", "1"], ["#新", "5"]]);
  // 編輯中的留在原本那一組
  expect(shape({ id: "1", key: "tag:b" })[1]).toEqual(["#b", "12"]);
});
