import { expect, test } from "vitest";
import { listText } from "./listtext";
import { splitLines } from "./pasted.svelte";
import { parseQuickAdd } from "./quickadd";
import { normalized } from "./web/backend";

const TODAY = "2026-12-25";

test("copied lines turn back into the same to-dos when pasted", () => {
  const todos = [
    normalized({ id: "a", title: "買菜", tags: ["家事"] }),
    normalized({ id: "b", title: "期中考", tags: ["微積分", "考試"], due: "2026-12-27", dueTime: "10:10", priority: "high" }),
    normalized({ id: "c", title: "報名", due: "2027-06-01", priority: "low" }),
    normalized({ id: "d", title: "很久以前", due: "2026-03-01" }),
  ];
  const text = listText(todos, TODAY);
  expect(text.split("\n")).toEqual(["- [ ] 很久以前 @2026-03-01", "- [ ] 期中考 #微積分 #考試 @12/27 10:10 !", "- [ ] 報名 @2027/6/1 ~", "- [ ] 買菜 #家事"]);
  const back = splitLines(text).map((l) => parseQuickAdd(l, TODAY));
  expect(back[1]).toEqual({ title: "期中考", tags: ["微積分", "考試"], due: "2026-12-27", dueTime: "10:10", priority: "high" });
  expect(back.map((x) => x!.due)).toEqual(["2026-03-01", "2026-12-27", "2027-06-01", undefined]);
});

test("completed ones are ticked and have no due date", () => {
  expect(listText([normalized({ id: "a", title: "洗碗", done: true, due: "2026-12-20" })], TODAY)).toBe("- [x] 洗碗");
});

test("repeats survive a copy and paste", () => {
  const line = listText([normalized({ id: "a", title: "週報", due: "2026-12-28", repeat: "weekly" })], TODAY);
  expect(line).toBe("- [ ] 週報 @12/28 @每週");
  expect(parseQuickAdd(splitLines(line)[0], TODAY)).toEqual({ title: "週報", due: "2026-12-28", repeat: "weekly" });
});
