import { afterEach, describe, expect, test, vi } from "vitest";
import { useBackend } from "./backend";
import { store } from "./store.svelte";
import { toast } from "./toast.svelte";
import { normalized } from "./web/backend";

const answer = (invoke: (cmd: string, args?: Record<string, any>) => unknown) =>
  useBackend({ invoke: async (cmd, args) => invoke(cmd, args) as never, listen: async () => () => {} });
const fail = (message: string) => () => {
  throw message;
};

afterEach(() => {
  toast.dismiss();
  vi.useRealTimers();
});

describe("update", () => {
  test("succeeds whatever the backend returns", async () => {
    answer(() => undefined);
    expect(await store.update("a", { title: "x" })).toBe(true);
    answer(() => null);
    expect(await store.update("a", { title: "x" })).toBe(true);
    expect(toast.current).toBeNull();
  });

  test("a failure is reported and shown", async () => {
    answer(fail("離線中"));
    expect(await store.update("a", { title: "x" })).toBe(false);
    expect(toast.current?.message).toBe("離線中");
  });
});

describe("clock", () => {
  test("changes right at the minute, and rolls over to the next day", async () => {
    vi.useFakeTimers({ now: new Date(2030, 0, 9, 23, 58, 40) });
    store.snap = { ...store.snap, today: "2030-01-09", todos: [] };
    answer((cmd) => (cmd === "get_state" ? store.snap : null));
    await store.init();
    expect([store.today, store.now]).toEqual(["2030-01-09", "23:58"]);
    vi.advanceTimersByTime(20_100);
    expect(store.now).toBe("23:59");
    vi.advanceTimersByTime(60_000);
    expect([store.today, store.now]).toEqual(["2030-01-10", "00:00"]);
  });
});

test("duplicate copies the fields, unticks the checklist and leaves out defaults", async () => {
  const sent: unknown[] = [];
  answer((cmd, args) => (sent.push([cmd, args!.fields]), normalized({ id: "b", title: "x" })));
  const base = { title: " 週報 ", note: "- [x] 數字", due: null, dueTime: null, tags: ["工作"], priority: "normal" as const, repeat: null };
  expect((await store.duplicate(base))?.id).toBe("b");
  expect((await store.duplicate({ ...base, title: "  " }))).toBeUndefined();
  expect(sent).toEqual([["add_todo", { title: "週報", tags: ["工作"], note: "- [ ] 數字" }]]);
});

describe("moveTo", () => {
  test("can be undone, unless it was changed again", async () => {
    const x = normalized({ id: "a", title: "考試", due: "2030-01-08" });
    store.snap = { ...store.snap, today: "2030-01-07", todos: [x] };
    const sent: unknown[] = [];
    answer((_, args) => (sent.push(args!.patch), void Object.assign(store.find("a")!, args!.patch)));
    store.moveTo(store.find("a")!, "2030-01-12");
    await toast.current!.undo!();
    expect(sent).toEqual([{ due: "2030-01-12" }, { due: "2030-01-08" }]);
    store.moveTo(store.find("a")!, "2030-01-12");
    store.find("a")!.due = "2030-02-01";
    await toast.current!.undo!();
    expect(sent).toHaveLength(3);
  });
});

describe("moveToToday", () => {
  const todo = (id: string, due: string | null, dueTime: string | null = null) => normalized({ id, title: id, due, dueTime });

  test("moves overdue ones, drops passed times, and one undo puts everything back", async () => {
    vi.useFakeTimers({ now: new Date(2030, 0, 10, 12, 0) });
    const todos = [todo("day", "2030-01-08"), todo("early", "2030-01-09", "09:00"), todo("late", "2030-01-09", "18:00"), todo("now", "2030-01-10", "08:00"), todo("ok", "2030-01-10", "15:00"), todo("tmp-1", "2030-01-01")];
    const before = structuredClone(todos);
    store.snap = { ...store.snap, today: "2030-01-10", todos };
    answer((_, args) => void Object.assign(store.find(args!.id)!, args!.patch));

    await store.moveToToday(store.snap.todos);
    const at = () => Object.fromEntries(store.snap.todos.map((x) => [x.id, [x.due, x.dueTime]]));
    expect(at()).toEqual({
      day: ["2030-01-10", null],
      early: ["2030-01-10", null],
      late: ["2030-01-10", "18:00"],
      now: ["2030-01-10", null],
      ok: ["2030-01-10", "15:00"],
      "tmp-1": ["2030-01-01", null],
    });

    // 之後又改過的那一筆不要被復原蓋掉
    store.find("day")!.due = "2030-02-01";
    toast.current!.undo!();
    await vi.advanceTimersByTimeAsync(0);
    expect(at()).toEqual({ ...Object.fromEntries(before.map((x) => [x.id, [x.due, x.dueTime]])), day: ["2030-02-01", null] });
  });

  test("says how many failed", async () => {
    vi.useFakeTimers({ now: new Date(2030, 0, 10, 12, 0) });
    store.snap = { ...store.snap, today: "2030-01-10", todos: [todo("a", "2030-01-08"), todo("b", "2030-01-08")] };
    answer((_, args) => {
      if (args!.id === "b") throw "離線中";
    });
    await store.moveToToday(store.snap.todos);
    expect(toast.current?.message).toBe("有 1 項沒有儲存：離線中");
  });
});

describe("addSteps", () => {
  const steps = [{ title: "做預報" }, { title: "印預報" }, { title: "交預報" }];

  test("chains each step to the one before and counts them", async () => {
    const after: (string | undefined)[] = [];
    let n = 0;
    answer((_, args) => (after.push(args!.fields.afterId), { id: `s${++n}` }));
    expect(await store.addSteps(steps)).toBe(3);
    expect(after).toEqual([undefined, "s1", "s2"]);
  });

  test("nothing saved: 0, so the text can be put back", async () => {
    answer(fail("離線中"));
    expect(await store.addSteps(steps)).toBe(0);
    expect(toast.current?.message).toBe("離線中");
  });

  test("stops at the first failure and says how far it got", async () => {
    let n = 0;
    answer(() => (++n > 1 ? fail("離線中")() : { id: "s1" }));
    expect(await store.addSteps(steps)).toBe(1);
    expect(n).toBe(2);
    expect(toast.current?.message).toContain("前 1 個步驟");
  });
});
