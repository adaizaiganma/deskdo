import { expect, test } from "vitest";
import { appendCheck, checkItems, checkProgress, continueCheck, toggleCheck, uncheckAll } from "./checklist";

const NOTE = "帶去學校\n- [ ] 計算機\n- [x] 講義\n  * [] 尺\n- [ ] \n[連結] 不是項目";

test("finds items and counts progress", () => {
  expect(checkItems(NOTE)).toEqual([
    { line: 1, text: "計算機", done: false },
    { line: 2, text: "講義", done: true },
    { line: 3, text: "尺", done: false },
  ]);
  expect(checkProgress(NOTE)).toEqual({ done: 1, total: 3 });
  expect(checkProgress("買 [2] 個")).toBeNull();
  expect(checkProgress(null)).toBeNull();
});

test("ticks one line and leaves the rest alone", () => {
  expect(toggleCheck(NOTE, 1)).toBe(NOTE.replace("- [ ] 計算機", "- [x] 計算機"));
  expect(toggleCheck(toggleCheck(NOTE, 3), 3)).toBe(NOTE.replace("* [] 尺", "* [ ] 尺"));
  expect(toggleCheck(NOTE, 0)).toBe(NOTE);
});

test("unticks everything", () => {
  expect(uncheckAll(NOTE)).toBe(NOTE.replace("- [x] 講義", "- [ ] 講義"));
});

test("adds an item at the end, once", () => {
  expect(appendCheck("")).toBe("- [ ] ");
  expect(appendCheck("a\n")).toBe("a\n- [ ] ");
  expect(appendCheck("a\n- [ ] ")).toBe("a\n- [ ] ");
});

test("Enter continues the list, and ends it on an empty item", () => {
  expect(continueCheck("- [x] 尺", 7)).toEqual({ note: "- [x] 尺\n- [ ] ", caret: 14 });
  expect(continueCheck("- [ ] 尺規", 7)).toEqual({ note: "- [ ] 尺\n- [ ] 規", caret: 14 });
  expect(continueCheck("a\n- [ ] ", 8)).toEqual({ note: "a\n", caret: 2 });
  expect(continueCheck("- [ ] 尺", 0)).toBeNull();
  expect(continueCheck("一般的字", 2)).toBeNull();
});
