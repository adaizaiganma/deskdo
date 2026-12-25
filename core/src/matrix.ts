import { t } from "./i18n.svelte";
import { addDays, compareDue, diffDays, relativeDue } from "./dates";
import type { Todo, TodoPatch } from "./types";

/**
 * 艾森豪矩陣：依優先和期限自動分類。
 * 重要 = 高優先；緊急 = 已經逾期，或 3 天內（今天、明天、後天）到期。
 */
export type QuadrantKey = "do" | "plan" | "quick" | "later";

export interface Quadrant {
  key: QuadrantKey;
  title: string;
  axis: string;
  items: Todo[];
}

const URGENT_DAYS = 2;

export function isUrgent(t: Todo, today: string): boolean {
  return !!t.due && diffDays(today, t.due) <= URGENT_DAYS;
}

export function quadrants(todos: Todo[], today: string): Quadrant[] {
  // 依期限（同一天有時間的在前）、優先排序
  const sorted = [...todos].sort(compareDue);
  const important = (t: Todo) => t.priority === "high";
  const urgent = (t: Todo) => isUrgent(t, today);
  return [
    { key: "do", title: t("馬上做", "Do now"), axis: t("重要・緊急", "Important · Urgent"), items: sorted.filter((t) => important(t) && urgent(t)) },
    { key: "plan", title: t("排時間做", "Schedule"), axis: t("重要・不緊急", "Important · Not urgent"), items: sorted.filter((t) => important(t) && !urgent(t)) },
    { key: "quick", title: t("盡快處理", "Get it done"), axis: t("不重要・緊急", "Not important · Urgent"), items: sorted.filter((t) => !important(t) && urgent(t)) },
    { key: "later", title: t("有空再做", "Someday"), axis: t("不重要・不緊急", "Not important · Not urgent"), items: sorted.filter((t) => !important(t) && !urgent(t)) },
  ];
}

/** 拖到某一格要改什麼，才會真的落在那一格：上下改優先，左右改期限（緊急 = 今天，不緊急 = 3 天後）。本來就在那一格的不改 */
export function dropPatch(x: Todo, key: QuadrantKey, today: string, now: string): TodoPatch {
  const patch: TodoPatch = {};
  const important = key === "do" || key === "plan";
  if (important !== (x.priority === "high")) patch.priority = important ? "high" : "normal";
  const urgent = key === "do" || key === "quick";
  if (urgent === isUrgent(x, today)) return patch;
  patch.due = urgent ? today : addDays(today, URGENT_DAYS + 1);
  // 改到今天、時間卻已經過了，會馬上變成逾期
  if (urgent && x.dueTime && x.dueTime < now) patch.dueTime = null;
  return patch;
}

/** 這樣改會變成什麼，拖曳時顯示在那一格 */
export function patchText(p: TodoPatch, today: string): string {
  const day = p.due ? relativeDue(p.due, today) : "";
  return [p.priority && (p.priority === "high" ? t("高優先", "High priority") : t("一般優先", "Normal priority")), day && t(`${day}${/\d$/.test(day) ? " " : ""}到期`, `due ${day}`)].filter(Boolean).join(t("、", ", "));
}
