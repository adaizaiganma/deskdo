import { compareDue, diffDays, groupByTag, groupOf, groupTodos, localDate, tagGroupOf, type Group } from "./dates";
import { t } from "./i18n.svelte";
import type { Todo } from "./types";

/** 清單怎麼排：依期限、標籤、優先、新增的時間 */
export const GROUP_BY = ["due", "tag", "priority", "added"] as const;
export type GroupBy = (typeof GROUP_BY)[number];

export const groupByLabel = (by: GroupBy) => ({ due: t("依期限", "By due date"), tag: t("依標籤", "By tag"), priority: t("依優先", "By priority"), added: t("依新增時間", "By date added") })[by];

const addedKey = (x: Todo, today: string): Group["key"] => {
  const n = diffDays(localDate(x.createdAt) ?? today, today);
  return n <= 0 ? "added:0" : n < 7 ? "added:1" : n < 30 ? "added:2" : "added:3";
};

/** 這一筆在哪一組；編輯時先記下來，改了也留在原本的組 */
export function groupKeyOf(by: GroupBy, x: Todo, today: string, now: string): Group["key"] {
  if (by === "tag") return tagGroupOf(x);
  if (by === "priority") return `priority:${x.priority}`;
  if (by === "added") return addedKey(x, today);
  return groupOf(x.due, today, x.dueTime, now);
}

export function groupBy(by: GroupBy, todos: Todo[], o: { today: string; now: string; tags: string[]; pinned?: { id: string; key: Group["key"] } | null }): Group[] {
  if (by === "due") return groupTodos(todos, o.today, o.pinned, o.now);
  if (by === "tag") return groupByTag(todos, o.tags, o.pinned);
  const defs: [Group["key"], string, Group["tone"]][] =
    by === "priority"
      ? [
          ["priority:high", t("高優先", "High priority"), "warn"],
          ["priority:normal", t("一般優先", "Normal priority"), ""],
          ["priority:low", t("低優先", "Low priority"), ""],
        ]
      : [
          ["added:0", t("今天新增", "Added today"), "accent"],
          ["added:1", t("最近 7 天", "Last 7 days"), ""],
          ["added:2", t("最近 30 天", "Last 30 days"), ""],
          ["added:3", t("更早", "Earlier"), ""],
        ];
  const order = by === "priority" ? compareDue : (a: Todo, b: Todo) => b.createdAt.localeCompare(a.createdAt);
  return defs.flatMap(([key, label, tone]) => {
    const items = todos.filter((x) => (o.pinned?.id === x.id ? o.pinned.key : groupKeyOf(by, x, o.today, o.now)) === key).sort(order);
    return items.length ? [{ key, label, sub: "", tone, items }] : [];
  });
}

const KEY = "main.groupBy";

function read(): GroupBy {
  try {
    const v = localStorage.getItem(KEY) as GroupBy;
    if (GROUP_BY.includes(v)) return v;
    // 1.0.41 以前只能選要不要依標籤
    return localStorage.getItem("main.byTag") === "1" ? "tag" : "due";
  } catch {
    return "due";
  }
}

/** 「全部」頁選的排法，每台裝置各自記住 */
class Grouping {
  by = $state<GroupBy>(read());

  set(by: GroupBy) {
    this.by = by;
    try {
      localStorage.setItem(KEY, by);
    } catch {}
  }
}

export const grouping = new Grouping();
