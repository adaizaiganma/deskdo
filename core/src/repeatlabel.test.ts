import { expect, test } from "vitest";
import { parseRepeat } from "./quickadd";
import { nextDue, repeatHint, repeatLabel, repeatWord } from "./repeatlabel";

const TODAY = "2026-12-25";

test("labels", () => {
  expect(repeatLabel("weekly", "2026-12-28")).toBe("每週一");
  expect(repeatLabel("biweekly", "2026-12-28")).toBe("每兩週的週一");
  expect(repeatLabel("monthly", "2027-02-31")).toBe("每月 31 日");
  expect(repeatLabel("days:3", "2026-12-28")).toBe("每 3 天");
  expect(repeatLabel("week:135", "2026-12-28")).toBe("每週一、三、五");
  // 複製出去的文字貼回來要一樣
  for (const r of ["days:3", "week:135", "weekdays", "biweekly"] as const) expect(parseRepeat(repeatWord(r), TODAY)?.repeat).toBe(r);
});

test("a postponed one goes back to its own day, an edited one moves", () => {
  // 週一的延到週二
  const saved = { due: "2026-12-29", repeat: "weekly" as const, repeatOn: "2026-12-28" };
  expect(nextDue(saved, TODAY)).toBe("2027-01-04");
  expect(repeatHint({ due: saved.due, repeat: "weekly" }, saved, TODAY)).toBe("每週一，完成後下一次是週一 2027/1/4");
  expect(repeatHint({ due: "2026-12-30", repeat: "weekly" }, saved, TODAY)).toBe("每週三，完成後下一次是週三 2027/1/6");
  expect(repeatHint({ due: null, repeat: "weekly" }, saved, TODAY)).toBe("");
});
