import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { toast } from "./toast.svelte";

let undone: string[] = [];
const act = (name: string, undoMs?: number) => toast.show(name, { undo: () => undone.push(name), undoMs });

beforeEach(() => {
  vi.useFakeTimers();
  // 前一個測試留下來的都過期
  vi.setSystemTime(Date.now() + 10 * 60_000);
  undone = [];
});
afterEach(() => {
  toast.dismiss();
  vi.useRealTimers();
});

test("undoes one step after another, newest first", () => {
  act("a");
  act("b");
  expect(toast.steps).toBe(2);
  toast.runUndo();
  expect(toast.current?.message).toBe("a");
  toast.runUndo();
  expect(undone).toEqual(["b", "a"]);
  expect(toast.current).toBeNull();
  expect(toast.canUndo()).toBe(false);
});

test("still works after the message is gone, and says what was undone", () => {
  act("a");
  vi.advanceTimersByTime(5000);
  expect(toast.current).toBeNull();
  toast.runUndo();
  expect(undone).toEqual(["a"]);
  expect(toast.current?.message).toBe("已復原：a");
  expect(toast.current?.undo).toBeUndefined();
});

test("a delete can't be undone once it has been sent", () => {
  act("complete");
  act("delete", 4500);
  vi.advanceTimersByTime(4600);
  toast.runUndo();
  expect(undone).toEqual(["complete"]);
  vi.advanceTimersByTime(3 * 60_000);
  expect(toast.canUndo()).toBe(false);
});

test("an error from undoing stays on screen", () => {
  toast.show("a", { undo: () => toast.error("離線中") });
  toast.runUndo();
  expect(toast.current).toMatchObject({ message: "離線中", kind: "error" });
});
