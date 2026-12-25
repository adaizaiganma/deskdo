import { describe, expect, it } from "vitest";
import { cleanTag, renameIn, renameInFolders } from "./tags";

describe("tags", () => {
  it("去掉 #", () => expect(cleanTag(" ＃ 電子學 ")).toBe("電子學"));
  it("改名時位置不變，已經有的不重複", () => {
    expect(renameIn(["a", "b", "c"], "b", "x")).toEqual(["a", "x", "c"]);
    expect(renameIn(["a", "b", "c"], "a", "c")).toEqual(["c", "b"]);
    expect(renameIn(["a", "b"], "a", null)).toEqual(["b"]);
    expect(renameIn(["a"], "z", "x")).toEqual(["a"]);
  });
  it("資料夾跟著改；合併時留在另一個標籤原本的資料夾", () => {
    const f = [{ name: "課", tags: ["a", "b"] }, { name: "工作", tags: ["c"] }];
    expect(renameInFolders(f, "a", "x").map((x) => x.tags)).toEqual([["x", "b"], ["c"]]);
    expect(renameInFolders(f, "a", "c").map((x) => x.tags)).toEqual([["b"], ["c"]]);
    expect(renameInFolders(f, "a", "b").map((x) => x.tags)).toEqual([["b"], ["c"]]);
    expect(renameInFolders(f, "c", null).map((x) => x.tags)).toEqual([["a", "b"], []]);
  });
});
