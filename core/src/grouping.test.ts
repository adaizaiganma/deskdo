import { expect, test } from "vitest";
import { groupBy, type GroupBy } from "./grouping.svelte";
import type { Todo } from "./types";

const TODAY = "2026-12-25";
const x = (id: string, o: Partial<Todo>) => ({ id, title: id, due: null, dueTime: null, tags: [], priority: "normal", createdAt: "2026-12-25T10:00:00", ...o }) as Todo;
const list = [
  x("a", { createdAt: "2026-12-25T08:00:00", due: "2026-12-30" }),
  x("b", { createdAt: "2026-12-25T09:00:00", priority: "low" }),
  x("c", { createdAt: "2026-12-20T09:00:00", priority: "high", due: "2026-12-28" }),
  x("d", { createdAt: "2026-11-30T09:00:00", priority: "high", due: "2026-12-26" }),
  x("e", { createdAt: "2026-01-01T09:00:00" }),
];
const shape = (by: GroupBy, pinned?: { id: string; key: `priority:${string}` }) => groupBy(by, list, { today: TODAY, now: "12:00", tags: [], pinned }).map((g) => [g.label, g.items.map((i) => i.id).join("")]);

test("依優先：同一組裡依期限排", () => {
  expect(shape("priority")).toEqual([["高優先", "dc"], ["一般優先", "ae"], ["低優先", "b"]]);
  // 編輯中的留在原本那一組
  expect(shape("priority", { id: "b", key: "priority:high" })).toEqual([["高優先", "dcb"], ["一般優先", "ae"]]);
});

test("依新增時間：新的在前", () => {
  expect(shape("added")).toEqual([["今天新增", "ba"], ["最近 7 天", "c"], ["最近 30 天", "d"], ["更早", "e"]]);
});

test("依期限和以前一樣", () => {
  expect(shape("due").map(([, ids]) => ids)).toEqual(["d", "ca", "eb"]);
});
