import { describe, expect, it } from "vitest";
import { searcher } from "./search";
import { normalized } from "./web/backend";

const todo = (title: string, tags: string[] = [], note: string | null = null) => normalized({ id: title, title, tags, note });
const hits = (query: string, ...todos: ReturnType<typeof todo>[]) => todos.filter(searcher(query)).map((t) => t.title);

describe("searcher", () => {
  const hw = todo("微積分作業", ["課程", "微積分"], "第三章 Integrals");
  const report = todo("實驗報告", ["普物"], "issue #3");
  const calc = todo("買計算機", [], "微積分要用");

  it("finds text in the title, note and tags, ignoring case", () => {
    expect(hits("integrals", hw, report, calc)).toEqual(["微積分作業"]);
    expect(hits("普物", hw, report, calc)).toEqual(["實驗報告"]);
  });

  it("needs every word, in any order and any field", () => {
    expect(hits("課程 作業", hw, report, calc)).toEqual(["微積分作業"]);
    expect(hits("作業　微積分", hw, report, calc)).toEqual(["微積分作業"]);
    expect(hits("作業 普物", hw, report, calc)).toEqual([]);
  });

  it("#word looks at tags, or the literal text", () => {
    expect(hits("#微積分", hw, report, calc)).toEqual(["微積分作業"]);
    expect(hits("＃普", hw, report, calc)).toEqual(["實驗報告"]);
    expect(hits("#3", hw, report, calc)).toEqual(["實驗報告"]);
  });

  it("an empty search matches everything", () => {
    expect(hits("  ", hw, report, calc)).toHaveLength(3);
  });
});
