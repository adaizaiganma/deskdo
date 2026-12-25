import { addDays } from "./dates";
import { nextRepeat, repeatDate } from "./repeat";
import type { Todo } from "./types";

/**
 * 重複的待辦之後會出現在哪幾天（first 到 last，不含現在這一次）。
 * 假設都照時完成：下一次從現在這一次的期限（逾期的從今天）往後算，和雲端一樣
 */
export function futureDays(x: Pick<Todo, "due" | "repeat" | "repeatOn" | "done">, first: string, last: string, today: string): string[] {
  if (x.done || !x.due || !x.repeat) return [];
  const out: string[] = [];
  let on = x.repeatOn ?? x.due;
  // 看很久以後的月份時直接跳到那附近，不用一次一次算
  let after = [x.due, today, addDays(first, -1)].sort().at(-1)!;
  while (true) {
    on = nextRepeat(x.repeat, on, after);
    after = repeatDate(on);
    if (after > last) return out;
    out.push(after);
  }
}

/** 日期 → 那天會再出現的重複待辦 */
export function futureByDay(todos: Todo[], first: string, last: string, today: string): Map<string, Todo[]> {
  const map = new Map<string, Todo[]>();
  for (const x of todos)
    for (const day of futureDays(x, first, last, today)) {
      const list = map.get(day);
      if (list) list.push(x);
      else map.set(day, [x]);
    }
  for (const list of map.values()) list.sort((a, b) => (a.dueTime ?? "99:99").localeCompare(b.dueTime ?? "99:99"));
  return map;
}
