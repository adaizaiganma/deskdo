import { describe, expect, test } from "vitest";
import { parseQuickAdd } from "./quickadd";
import { acceptSuggestion, suggest } from "./suggest";

const TAGS = ["微積分", "微處理機", "普物", "大一微積分"];

describe("suggest", () => {
  test("tags: prefix matches first, then anywhere, without ones already typed", () => {
    expect(suggest("作業 #微", TAGS)).toEqual(["#微積分", "#微處理機", "#大一微積分"]);
    expect(suggest("作業 #微積分 #微", TAGS)).toEqual(["#微處理機", "#大一微積分"]);
    expect(suggest("作業 #微積分", TAGS)).toEqual(["#大一微積分"]);
    expect(suggest("作業 ＃", TAGS, 2)).toEqual(["#微積分", "#微處理機"]);
  });

  test("only while typing a token", () => {
    expect(suggest("作業", TAGS)).toEqual([]);
    expect(suggest("作業 #微 ", TAGS)).toEqual([]);
    expect(suggest("a@b", TAGS)).toEqual([]);
  });

  test("every suggested date can be parsed", () => {
    for (const q of ["", "今", "週", "下", "下下", "半", "月", "3", "31", "大"]) {
      const words = suggest(`x @${q}`, [], 99);
      expect(words.length).toBeGreaterThan(0);
      for (const w of words) expect(parseQuickAdd(`x ${w}`, "2026-10-10")?.due, w).toBeTruthy();
    }
  });

  test("accepting replaces what was being typed", () => {
    expect(acceptSuggestion("作業 #微", "#微積分")).toBe("作業 #微積分 ");
    expect(acceptSuggestion("@", "@明天")).toBe("@明天 ");
  });
});
