/**
 * 重複待辦：完成一次之後，下一次是哪一天。
 * Worker 也用這個檔案（worker/src/todos.ts），所以不能 import 其他東西。
 */

export const REPEATS = ["daily", "weekdays", "weekly", "biweekly", "monthly", "yearly"] as const;
export type Repeat = (typeof REPEATS)[number];

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * 原定的日子（repeatOn）→ 真正的日期。
 * 每月 31 日的在 2 月會記成 02-31：真正的日期是 2/28，但下個月還是 31 日，不會越改越前面
 */
export function repeatDate(on: string): string {
  const [y, m, d] = on.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${on.slice(0, 8)}${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** 往後 n 個月的同一天（不管那個月有沒有那一天） */
function plusMonths(on: string, n: number): string {
  const [y, m] = on.split("-").map(Number);
  const total = y * 12 + m - 1 + n;
  return `${String(Math.floor(total / 12)).padStart(4, "0")}-${String((total % 12) + 1).padStart(2, "0")}${on.slice(7)}`;
}

/**
 * 下一次原定的日子（真正的日期用 repeatDate 換算）。
 * on 是這一次原定的日子，和期限不一定一樣（這一次可能延後了）；
 * after 之後（不含當天）才算，所以逾期很久才完成時不會補一堆過去的
 */
export function nextRepeat(repeat: Repeat, on: string, after: string): string {
  const from = repeatDate(on);
  if (repeat === "monthly" || repeat === "yearly") {
    const step = repeat === "yearly" ? 12 : 1;
    let k = 1;
    while (repeatDate(plusMonths(on, k * step)) <= after) k++;
    return plusMonths(on, k * step);
  }
  if (repeat === "weekdays") {
    let time = Math.max(ms(from), ms(after)) + DAY;
    while (new Date(time).getUTCDay() % 6 === 0) time += DAY;
    return iso(time);
  }
  const step = DAY * { daily: 1, weekly: 7, biweekly: 14 }[repeat];
  const k = Math.max(1, Math.floor((ms(after) - ms(from)) / step) + 1);
  return iso(ms(from) + k * step);
}
