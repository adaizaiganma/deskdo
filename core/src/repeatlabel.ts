import { mondayIndex, monthDay, relativeDue, weekday } from "./dates";
import { t } from "./i18n.svelte";
import { nextRepeat, repeatDate, type Repeat } from "./repeat";
import type { Todo } from "./types";

/** 編輯畫面上的選項；null 是不重複 */
export function repeatChoices(): { value: Repeat | null; label: string }[] {
  return [
    { value: null, label: t("不重複", "Never") },
    { value: "daily", label: t("每天", "Daily") },
    { value: "weekdays", label: t("平日", "Weekdays") },
    { value: "weekly", label: t("每週", "Weekly") },
    { value: "biweekly", label: t("每兩週", "Every 2 weeks") },
    { value: "monthly", label: t("每月", "Monthly") },
    { value: "yearly", label: t("每年", "Yearly") },
  ];
}

/** 快速新增的寫法（不含 @） */
export function repeatWord(repeat: Repeat): string {
  return {
    daily: t("每天", "daily"),
    weekdays: t("平日", "weekdays"),
    weekly: t("每週", "weekly"),
    biweekly: t("每兩週", "biweekly"),
    monthly: t("每月", "monthly"),
    yearly: t("每年", "yearly"),
  }[repeat];
}

/** 「每週一」「每月 31 日」；on 是原定的日子（可能是 02-31 這種，見 repeat.ts） */
export function repeatLabel(repeat: Repeat, on: string): string {
  const [, m, d] = on.split("-").map(Number);
  const day = weekday(repeatDate(on));
  return {
    daily: t("每天", "Every day"),
    weekdays: t("每個平日", "Every weekday"),
    weekly: t(`每${day}`, `Every ${day}`),
    biweekly: t(`每兩週的${day}`, `Every other ${day}`),
    monthly: t(`每月 ${d} 日`, `Monthly on day ${d}`),
    yearly: t(`每年 ${m}/${d}`, `Yearly on ${m}/${d}`),
  }[repeat];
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

/** 重複的從哪一天開始：day 是週末時，平日的從下週一開始 */
export function firstDay(repeat: Repeat, day: string): string {
  return repeat === "weekdays" && mondayIndex(day) > 4 ? nextRepeat("weekdays", day, day) : day;
}

/** 完成後的提示用：「明天」「週一 1/4」 */
export function nextDueText(x: Repeating, today: string): string | null {
  const next = nextDue(x, today);
  return next && relativeDue(next, today);
}
