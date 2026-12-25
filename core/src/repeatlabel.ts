import { mondayIndex, monthDay, relativeDue, weekday } from "./dates";
import { t } from "./i18n.svelte";
import { daysRepeat, everyDays, nextRepeat, repeatDate, repeatWeekdays, weekRepeat, type Repeat } from "./repeat";
import type { Todo } from "./types";

/** 星期幾的簡寫（0 是週一）：「一」「Mon」；full 是「週一」 */
export const weekdayShort = (d: number, full = false) => t(`${full ? "週" : ""}${"一二三四五六日"[d]}`, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d]);

/** 同一種選項：每 2 天、每 3 天都算「每幾天」 */
const kind = (r: Repeat | null) => r?.split(":")[0] ?? null;
export const sameKind = (a: Repeat | null, b: Repeat | null) => kind(a) === kind(b);

/** 編輯畫面上的選項；null 是不重複。due 是期限：「選星期」一開始先選那一天 */
export function repeatChoices(due: string): { value: Repeat | null; label: string }[] {
  return [
    { value: null, label: t("不重複", "Never") },
    { value: "daily", label: t("每天", "Daily") },
    { value: "weekdays", label: t("平日", "Weekdays") },
    { value: "weekly", label: t("每週", "Weekly") },
    { value: "biweekly", label: t("每兩週", "Every 2 weeks") },
    { value: "monthly", label: t("每月", "Monthly") },
    { value: "yearly", label: t("每年", "Yearly") },
    { value: weekRepeat([mondayIndex(due)]), label: t("選星期", "Pick days") },
    { value: daysRepeat(3), label: t("每幾天", "Every few days") },
  ];
}

/** 快速新增的寫法（不含 @） */
export function repeatWord(repeat: Repeat): string {
  const n = everyDays(repeat);
  const days = repeatWeekdays(repeat);
  if (n) return t(`每${n}天`, `every${n}days`);
  if (days) return t(`每週${days.map((d) => weekdayShort(d)).join("")}`, `every${days.map((d) => weekdayShort(d).toLowerCase()).join(",")}`);
  return ({
    daily: t("每天", "daily"),
    weekdays: t("平日", "weekdays"),
    weekly: t("每週", "weekly"),
    biweekly: t("每兩週", "biweekly"),
    monthly: t("每月", "monthly"),
    yearly: t("每年", "yearly"),
  } as Record<string, string>)[repeat] ?? "";
}

/** 「每週一」「每月 31 日」；on 是原定的日子（可能是 02-31 這種，見 repeat.ts） */
export function repeatLabel(repeat: Repeat, on: string): string {
  const n = everyDays(repeat);
  const days = repeatWeekdays(repeat);
  if (n) return t(`每 ${n} 天`, `Every ${n} days`);
  if (days?.length === 7) return t("每天", "Every day");
  if (days) return t(`每週${days.map((d) => weekdayShort(d)).join("、")}`, `Every ${days.map((d) => weekdayShort(d)).join(", ")}`);
  const [, m, d] = on.split("-").map(Number);
  const day = weekday(repeatDate(on));
  return ({
    daily: t("每天", "Every day"),
    weekdays: t("每個平日", "Every weekday"),
    weekly: t(`每${day}`, `Every ${day}`),
    biweekly: t(`每兩週的${day}`, `Every other ${day}`),
    monthly: t(`每月 ${d} 日`, `Monthly on day ${d}`),
    yearly: t(`每年 ${m}/${d}`, `Yearly on ${m}/${d}`),
  } as Record<string, string>)[repeat] ?? t("重複", "Repeats");
}

type Repeating = Pick<Todo, "due" | "repeat" | "repeatOn">;

/** 現在完成的話，下一次是哪一天；不重複的是 null（和雲端算的一樣，只用來顯示） */
export function nextDue(x: Repeating, today: string): string | null {
  if (!x.repeat || !x.due) return null;
  return repeatDate(nextRepeat(x.repeat, x.repeatOn ?? x.due, x.due > today ? x.due : today));
}

/**
 * 編輯中的說明：「每週一，完成後下一次是 1/4」。
 * 改了期限或重複方式就會從新的期限重新算起，沒改的話照原定的日子
 */
export function repeatHint(draft: { due: string | null; repeat: Repeat | null }, saved: Repeating, today: string): string {
  if (!draft.due || !draft.repeat) return "";
  const same = draft.due === saved.due && draft.repeat === saved.repeat;
  const on = (same && saved.repeatOn) || draft.due;
  const next = nextDue({ ...draft, repeatOn: on }, today)!;
  const when = `${weekday(next)} ${monthDay(next, today)}`;
  return t(`${repeatLabel(draft.repeat, on)}，完成後下一次是${when}`, `${repeatLabel(draft.repeat, on)}. Next after this: ${when}`);
}

/** 重複的從哪一天開始：day 不在要重複的星期裡時（平日的遇到週末、每週一三五的遇到週二），從下一個有的那天開始 */
export function firstDay(repeat: Repeat, day: string): string {
  const days = repeat === "weekdays" ? [0, 1, 2, 3, 4] : repeatWeekdays(repeat);
  return days && !days.includes(mondayIndex(day)) ? nextRepeat(repeat, day, day) : day;
}

/** 完成後的提示用：「明天」「週一 1/4」 */
export function nextDueText(x: Repeating, today: string): string | null {
  const next = nextDue(x, today);
  return next && relativeDue(next, today);
}
