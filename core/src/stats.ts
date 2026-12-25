import { addDays, localDate } from "./dates";
import type { Todo } from "./types";

export interface DoneStats {
  /** 最近 7 天每天完成幾項，最舊的在前面、今天在最後 */
  days: { day: string; count: number }[];
  /** 最近 7 天、再前面 7 天各完成幾項 */
  week: number;
  before: number;
  /** 連續幾天都有完成的事；今天還沒完成任何事時，從昨天往前算 */
  streak: number;
}

/** done：同步到這台裝置的已完成項目（最近 30 天），所以連續天數最多也只算得到那麼多 */
export function doneStats(done: Todo[], today: string): DoneStats {
  const counts = new Map<string, number>();
  for (const x of done) {
    const day = localDate(x.doneAt);
    if (day) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const at = (back: number) => counts.get(addDays(today, -back)) ?? 0;
  const days = Array.from({ length: 7 }, (_, i) => ({ day: addDays(today, i - 6), count: at(6 - i) }));
  let streak = 0;
  for (let back = at(0) ? 0 : 1; at(back); back++) streak++;
  return {
    days,
    week: days.reduce((n, d) => n + d.count, 0),
    before: Array.from({ length: 7 }, (_, i) => at(i + 7)).reduce((n, c) => n + c, 0),
    streak,
  };
}
