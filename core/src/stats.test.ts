import { expect, test } from "vitest";
import { doneStats } from "./stats";
import { normalized } from "./web/backend";

const TODAY = "2026-12-25";
const on = (...days: string[]) => days.map((d, i) => normalized({ id: `${i}`, done: true, doneAt: `${d}T12:00:00` }));

test("counts the last 7 days and the 7 before", () => {
  const s = doneStats(on("2026-12-25", "2026-12-25", "2026-12-19", "2026-12-18", "2026-12-12", "2026-12-11"), TODAY);
  expect(s.days.map((d) => d.count)).toEqual([1, 0, 0, 0, 0, 0, 2]);
  expect(s.days[0].day).toBe("2026-12-19");
  expect([s.week, s.before]).toEqual([3, 2]);
});

test("a streak isn't broken before today is over", () => {
  expect(doneStats(on("2026-12-25", "2026-12-24", "2026-12-23", "2026-12-21"), TODAY).streak).toBe(3);
  expect(doneStats(on("2026-12-24", "2026-12-23"), TODAY).streak).toBe(2);
  expect(doneStats(on("2026-12-23"), TODAY).streak).toBe(0);
  expect(doneStats([], TODAY)).toMatchObject({ week: 0, streak: 0 });
});
