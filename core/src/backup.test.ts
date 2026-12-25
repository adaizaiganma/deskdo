import { expect, test } from "vitest";
import { makeBackup, mergeFolders, missingTodos, parseBackup, toNew } from "./backup";
import type { Todo } from "./types";

const x = (id: string, done = false) => ({ id, title: id, done }) as Todo;

const read = (todos: unknown[], more = {}) => parseBackup(JSON.stringify({ app: "deskdo", format: 1, todos, ...more }));

test("不是備份檔、壞掉的欄位", () => {
  for (const bad of ["", "null", "[]", "{}", '{"app":"other","todos":[]}', '{"app":"deskdo"}']) expect(parseBackup(bad)).toBe(null);
  const b = read([{ id: "a", title: " 期中考 ", due: "2026-12-27", dueTime: "25:00", tags: ["數學", 3, "數學"], priority: "?", repeat: "hourly", note: 5 }, { id: "b", title: "" }, null, { title: "沒有 id" }], {
    folders: [{ name: "課程", tags: null }, {}],
    countdowns: [{ title: "生日", date: "2005-03-04", yearly: true }, { title: "壞的", date: "明天" }],
  })!;
  expect(b.todos).toEqual([expect.objectContaining({ title: "期中考", due: "2026-12-27", dueTime: null, tags: ["數學"], priority: "normal", repeat: null, note: null, done: false })]);
  expect(b.folders).toEqual([{ name: "課程", tags: [] }]);
  expect(b.countdowns.map((c) => c.title)).toEqual(["生日"]);
});

test("只補回現在沒有的，前一步在前", () => {
  const b = read([
    { id: "3", title: "交報告", afterId: "2" },
    { id: "2", title: "印報告", afterId: "1" },
    { id: "1", title: "寫報告" },
    { id: "還在", title: "改過名字了" },
    { id: "舊", title: "買菜", due: "2026-12-26" },
    { id: "做完的", title: "做完的", done: true },
    { id: "圈a", title: "圈a", afterId: "圈b" },
    { id: "圈b", title: "圈b", afterId: "圈a" },
  ])!;
  const now = [{ ...x("還在", true) }, { ...x("別的 id"), title: "買菜", due: "2026-12-26" }] as Todo[];
  expect(missingTodos(b, now).map((t) => t.id)).toEqual(["1", "2", "3", "圈b", "圈a"]);
  expect(missingTodos(b, [...now, ...b.todos])).toEqual([]);
});

test("新增用的欄位", () => {
  const [a] = read([{ id: "a", title: "週報", due: "2026-12-27", repeat: "weekly", tags: ["工作"], priority: "high", note: "x" }])!.todos;
  expect(toNew(a)).toEqual({ title: "週報", due: "2026-12-27", repeat: "weekly", tags: ["工作"], priority: "high", note: "x" });
  expect(toNew(read([{ id: "b", title: "b" }])!.todos[0], "new1")).toEqual({ title: "b", afterId: "new1" });
});

test("資料夾只補沒有的", () => {
  const now = [{ name: "課程", tags: ["數學"] }];
  expect(mergeFolders(now, [{ name: "課程", tags: ["數學"] }])).toBe(null);
  expect(mergeFolders(now, [{ name: "課程", tags: ["英文"] }, { name: "生活", tags: ["數學", "家事"] }])).toEqual([{ name: "課程", tags: ["數學", "英文"] }, { name: "生活", tags: ["家事"] }]);
});

test("同一筆只留一次，還在送出的不放", () => {
  const b = makeBackup({ todos: [x("a"), x("tmp-1"), x("b", true)], done: [x("b", true), x("c", true)], folders: [{ name: "課程", tags: ["微積分"] }], countdowns: [], now: new Date("2026-12-25T00:00:00Z") });
  expect(b.todos.map((t) => t.id)).toEqual(["a", "b", "c"]);
  expect(JSON.parse(JSON.stringify(b))).toEqual(b);
  expect([b.app, b.format, b.savedAt]).toEqual(["deskdo", 1, "2026-12-25T00:00:00.000Z"]);
});
