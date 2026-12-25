import { describe, expect, test } from "vitest";
import { Draft, draftOf, draftPatch } from "./draft";
import type { Todo, TodoPatch } from "./types";

const todo = (extra: Partial<Todo> = {}): Todo => ({
  id: "a", title: "期中考", done: false, doneAt: null, due: "2026-10-12", dueTime: "10:10", tags: ["微積分"], tag: "微積分", priority: "normal",
  note: null, createdAt: "", updatedAt: "", source: "manual", sourceRef: null, ...extra,
});

describe("draftPatch", () => {
  test("nothing changed", () => {
    expect(draftPatch(draftOf(todo()), draftOf(todo()))).toEqual({});
  });

  test("only the fields the user changed", () => {
    const base = draftOf(todo());
    expect(draftPatch(base, { ...base, title: " 期末考 ", tags: ["微積分", "考試"] })).toEqual({ title: "期末考", tags: ["微積分", "考試"] });
    expect(draftPatch(base, { ...base, note: "帶計算機", priority: "high" })).toEqual({ note: "帶計算機", priority: "high" });
  });

  test("an empty title keeps the old one, a blank note is no note", () => {
    const base = draftOf(todo());
    expect(draftPatch(base, { ...base, title: "  ", note: "  \n" })).toEqual({});
  });

  test("clearing the due date clears the time", () => {
    const base = draftOf(todo());
    expect(draftPatch(base, { ...base, due: null })).toEqual({ due: null, dueTime: null });
  });
});

describe("Draft", () => {
  const setup = (results: boolean[] = []) => {
    const sent: TodoPatch[] = [];
    const send = async (p: TodoPatch) => (sent.push(p), results.shift() ?? true);
    return { sent, send, draft: new Draft(todo()) };
  };

  test("saving again without changes sends nothing", async () => {
    const { sent, send, draft } = setup();
    const v = { ...draftOf(todo()), title: "B" };
    await draft.save(v, send);
    await draft.save(v, send);
    expect(sent).toEqual([{ title: "B" }]);
  });

  test("changing back after a save is sent too", async () => {
    const { sent, send, draft } = setup();
    await draft.save({ ...draftOf(todo()), title: "B" }, send);
    await draft.save(draftOf(todo()), send);
    expect(sent).toEqual([{ title: "B" }, { title: "期中考" }]);
  });

  test("a failed save is sent again next time", async () => {
    const { sent, send, draft } = setup([false]);
    const v = { ...draftOf(todo()), title: "B" };
    await draft.save(v, send);
    await draft.save({ ...v, note: "x" }, send);
    expect(sent).toEqual([{ title: "B" }, { title: "B", note: "x" }]);
  });

  test("an empty title doesn't become the baseline", async () => {
    const { sent, send, draft } = setup();
    await draft.save({ ...draftOf(todo()), title: "", note: "x" }, send);
    await draft.save({ ...draftOf(todo()), note: "x" }, send);
    expect(sent).toEqual([{ note: "x" }]);
  });
});

describe("repeating", () => {
  const base = draftOf(todo({ repeat: "weekly", repeatOn: "2026-10-12" }));

  test("moving it in the editor moves the whole series", () => {
    expect(draftPatch(base, { ...base, due: "2026-10-13" })).toEqual({ due: "2026-10-13", repeat: "weekly" });
    expect(draftPatch(base, { ...base, title: "x" })).toEqual({ title: "x" });
  });

  test("no due date, no repeat", () => {
    expect(draftPatch(base, { ...base, due: null })).toEqual({ due: null, dueTime: null, repeat: null });
    const once = draftOf(todo({ due: null, dueTime: null }));
    expect(draftPatch(once, { ...once, repeat: "daily" })).toEqual({});
  });
});
