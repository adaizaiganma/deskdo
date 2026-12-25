import { describe, expect, it } from "vitest";
import type { Todo } from "./types";
import { dropPatch, patchText, quadrants, type QuadrantKey } from "./matrix";

const TODAY = "2026-10-12";

function todo(id: string, fields: Partial<Todo> = {}): Todo {
  return {
    id,
    title: id,
    done: false,
    doneAt: null,
    due: null,
    dueTime: null,
    tags: [],
    tag: null,
    priority: "normal",
    note: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    source: "manual",
    sourceRef: null,
    ...fields,
  };
}

describe("dropping on a quadrant", () => {
  const drop = (x: Todo, key: QuadrantKey, now = "12:00") => dropPatch(x, key, TODAY, now);

  it("changes only what is needed", () => {
    expect(drop(todo("a", { due: "2026-10-14" }), "do")).toEqual({ priority: "high" });
    expect(drop(todo("a", { due: "2026-10-14" }), "quick")).toEqual({});
    expect(drop(todo("a", { priority: "low" }), "quick")).toEqual({ due: TODAY });
    expect(drop(todo("a", { priority: "high", due: "2026-10-01" }), "later")).toEqual({ priority: "normal", due: "2026-10-15" });
  });

  it("drops a time that has already passed", () => {
    expect(drop(todo("a", { due: "2026-10-30", dueTime: "09:00" }), "quick")).toEqual({ due: TODAY, dueTime: null });
    expect(drop(todo("a", { due: "2026-10-30", dueTime: "18:00" }), "quick")).toEqual({ due: TODAY });
  });

  it("lands in that quadrant and says what changes", () => {
    for (const x of [todo("a"), todo("b", { priority: "high", due: "2026-10-01" }), todo("c", { priority: "low", due: "2026-11-01" })])
      for (const key of ["do", "plan", "quick", "later"] as const)
        expect(quadrants([{ ...x, ...drop(x, key) } as Todo], TODAY).find((q) => q.items.length)?.key).toBe(key);
    expect(patchText({ priority: "high", due: TODAY }, TODAY)).toBe("高優先、今天到期");
  });
});

describe("quadrants", () => {
  it("sorts by priority and how soon it is due", () => {
    const q = quadrants(
      [
        todo("quiz", { priority: "high", due: "2026-10-12" }),
        todo("exam", { priority: "high", due: "2026-10-20" }),
        todo("late", { due: "2026-10-01" }),
        todo("soon", { due: "2026-10-14" }),
        todo("someday"),
        todo("in3", { due: "2026-10-15" }),
      ],
      TODAY,
    );
    const ids = Object.fromEntries(q.map((x) => [x.key, x.items.map((t) => t.id)]));
    expect(ids).toEqual({ do: ["quiz"], plan: ["exam"], quick: ["late", "soon"], later: ["in3", "someday"] });
  });
});
