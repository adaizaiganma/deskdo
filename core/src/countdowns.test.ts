import { beforeEach, expect, test } from "vitest";
import { countdowns, countdownsText, parseCountdowns } from "./countdowns.svelte";

const TODAY = "2026-12-25";

beforeEach(() => (countdowns.list = []));

test("text survives a round trip", () => {
  const list = [
    { id: "a", title: "期末考 微積分", date: "2027-01-12", yearly: false },
    { id: "b", title: "生日", date: "2005-03-04", yearly: true },
  ];
  expect(parseCountdowns(countdownsText(list), TODAY)).toEqual([
    { title: "期末考 微積分", date: "2027-01-12", yearly: false, pinned: true },
    { title: "生日", date: "2005-03-04", yearly: true, pinned: true },
  ]);
});

test("skips lines it can't read", () => {
  expect(parseCountdowns("我的倒數日\n2027-01-01\n錯的 2027-02-30\nTrip 2027/7/1 yearly", TODAY)).toEqual([{ title: "Trip", date: "2027-07-01", yearly: true, pinned: true }]);
});

test("importing twice adds nothing new", () => {
  const items = parseCountdowns("a 2027-01-01\na 2027-01-01\nb 2027-01-01", TODAY);
  expect(countdowns.import(items)).toBe(2);
  expect(countdowns.import(items)).toBe(0);
  expect(countdowns.list).toHaveLength(2);
});
