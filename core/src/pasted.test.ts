import { beforeEach, expect, test, vi } from "vitest";
import { pasted, splitLines } from "./pasted.svelte";
import { store } from "./store.svelte";

const paste = (text: string) => {
  const e = { clipboardData: { getData: () => text }, preventDefault: vi.fn() };
  pasted.catch(e as unknown as ClipboardEvent);
  return e.preventDefault.mock.calls.length > 0;
};

beforeEach(() => pasted.clear());

test("one to-do per line, without the bullets", () => {
  expect(splitLines("- 買菜\r\n\r\n• 倒垃圾\n1. 寫作業\n2)念書\n- [ ] 洗碗\n10/15 交報告\n1.5 公斤米\n-5 度的天氣")).toEqual([
    "買菜", "倒垃圾", "寫作業", "念書", "洗碗", "10/15 交報告", "1.5 公斤米", "-5 度的天氣",
  ]);
});

test("a single line is pasted as usual", () => {
  expect(paste("買菜\n")).toBe(false);
  expect(pasted.lines).toBeNull();
  expect(paste("買菜\n倒垃圾")).toBe(true);
  expect(pasted.lines).toEqual(["買菜", "倒垃圾"]);
});

test("adds them all with the page's tag and date", async () => {
  const add = vi.spyOn(store, "addSteps").mockResolvedValue(1);
  paste("買菜\n倒垃圾 #雜事 @2030-01-05");
  expect(await pasted.addAll({ tag: "家事", due: "2030-01-01" })).toBe(true);
  expect(add.mock.calls.map((c) => c[0])).toEqual([[{ title: "買菜", tags: ["家事"], due: "2030-01-01" }], [{ title: "倒垃圾", tags: ["雜事"], due: "2030-01-05" }]]);
  expect(pasted.lines).toBeNull();
  add.mockRestore();
});

test("keeps the lines that weren't saved", async () => {
  const add = vi.spyOn(store, "addSteps").mockResolvedValueOnce(1).mockResolvedValue(0);
  paste("a\nb\nc");
  expect(await pasted.addAll({ tag: null, due: null })).toBe(false);
  expect(pasted.lines).toEqual(["b", "c"]);
  expect(add).toHaveBeenCalledTimes(2);
  add.mockRestore();
});
