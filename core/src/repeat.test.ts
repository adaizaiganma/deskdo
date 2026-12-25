import { expect, test } from "vitest";
import { isRepeat, nextRepeat, repeatDate, repeatWeekdays, weekRepeat, type Repeat } from "./repeat";

const next = (r: Repeat, on: string, after = on) => {
  const n = nextRepeat(r, on, after);
  return [n, repeatDate(n)];
};
const same = (d: string) => [d, d];

test("the next one after an on-time completion", () => {
  expect(next("daily", "2026-12-31")).toEqual(same("2027-01-01"));
  expect(next("weekly", "2026-12-28")).toEqual(same("2027-01-04"));
  expect(next("biweekly", "2026-12-28")).toEqual(same("2027-01-11"));
  expect(next("monthly", "2026-12-05")).toEqual(same("2027-01-05"));
  expect(next("yearly", "2026-12-05")).toEqual(same("2027-12-05"));
});

test("weekdays skip the weekend", () => {
  expect(next("weekdays", "2026-12-24")).toEqual(same("2026-12-25"));
  expect(next("weekdays", "2026-12-25")).toEqual(same("2026-12-28"));
  expect(next("weekdays", "2026-12-23", "2026-12-26")).toEqual(same("2026-12-28"));
});

test("completing late skips the ones in the past but keeps the schedule", () => {
  expect(next("daily", "2026-12-01", "2026-12-25")).toEqual(same("2026-12-26"));
  expect(next("weekly", "2026-12-07", "2026-12-23")).toEqual(same("2026-12-28"));
  // 當天就是下一次原定的日子：算已經做了，再下一次
  expect(next("weekly", "2026-12-07", "2026-12-21")).toEqual(same("2026-12-28"));
  expect(next("biweekly", "2026-12-07", "2026-12-23")).toEqual(same("2027-01-04"));
  expect(next("monthly", "2026-01-31", "2026-04-30")).toEqual(same("2026-05-31"));
});

test("moving one occurrence earlier doesn't bring the same one back", () => {
  expect(next("weekly", "2026-12-28", "2026-12-26")).toEqual(same("2027-01-04"));
  expect(next("monthly", "2026-12-28", "2026-12-20")).toEqual(same("2027-01-28"));
});

test("the 31st stays the 31st after a short month", () => {
  expect(next("monthly", "2026-01-31")).toEqual(["2026-02-31", "2026-02-28"]);
  expect(next("monthly", "2026-02-31", "2026-02-28")).toEqual(same("2026-03-31"));
  expect(next("yearly", "2028-02-29")).toEqual(["2029-02-29", "2029-02-28"]);
  expect(next("yearly", "2031-02-29", "2031-02-28")).toEqual(same("2032-02-29"));
});

test("every few days, several weekdays", () => {
  expect(next("days:3", "2026-12-30")).toEqual(same("2027-01-02"));
  // 晚了才完成：還是照原本的間隔
  expect(next("days:3", "2026-12-01", "2026-12-25")).toEqual(same("2026-12-28"));
  expect(next("week:135", "2026-12-25")).toEqual(same("2026-12-28"));
  expect(next("week:135", "2026-12-28")).toEqual(same("2026-12-30"));
  expect(next("week:7", "2026-12-20", "2026-12-26")).toEqual(same("2026-12-27"));
  // 之後才有的寫法：不能讓整個畫面壞掉
  expect(next("moon:1" as Repeat, "2026-12-25")).toEqual(same("2026-12-26"));
});

test("which values are valid", () => {
  for (const x of ["daily", "days:2", "days:365", "week:1", "week:1234567"]) expect(isRepeat(x)).toBe(true);
  for (const x of ["days:1", "days:366", "days:03", "week:", "week:31", "week:11", "week:8", "hourly", "", null]) expect(isRepeat(x)).toBe(false);
  expect(weekRepeat([4, 0, 0, 2])).toBe("week:135");
  expect(repeatWeekdays("week:17")).toEqual([0, 6]);
});
