import { expect, test } from "vitest";
import { makeBackup } from "./backup";
import type { Todo } from "./types";

const x = (id: string, done = false) => ({ id, title: id, done }) as Todo;

test("同一筆只留一次，還在送出的不放", () => {
  const b = makeBackup({ todos: [x("a"), x("tmp-1"), x("b", true)], done: [x("b", true), x("c", true)], folders: [{ name: "課程", tags: ["微積分"] }], countdowns: [], now: new Date("2026-12-25T00:00:00Z") });
  expect(b.todos.map((t) => t.id)).toEqual(["a", "b", "c"]);
  expect(JSON.parse(JSON.stringify(b))).toEqual(b);
  expect([b.app, b.format, b.savedAt]).toEqual(["deskdo", 1, "2026-12-25T00:00:00.000Z"]);
});
