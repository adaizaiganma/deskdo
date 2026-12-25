/**
 * 快速新增語法：
 *
 *     交作業三 #微積分 @明天 !
 *
 * - `#標籤`              設定標籤，可以寫好幾個
 * - `@今天` `@明天` `@後天` `@週五` `@下週三` `@10/15` `@10-15` `@2026-10-15`   設定期限
 *   還有 `@12月25日` `@25號` `@3天後` `@兩週後` `@1個月後` `@+3` `@週末` `@月底` `@年底`
 *   `@這週五` `@下下週三`；幾小時後會連時間一起設：`@3小時後` `@半小時後` `@90分鐘後`
 *   英文也可以：`@today` `@tomorrow`（`@tmr`）`@fri` `@friday` `@nextfri` `@dec25` `@3days` `@+2w` `@weekend` `@eom` `@thisfri` `@2hours` `@30min`
 * - `15:00` 或 `@15:00`  期限的時間；沒寫日期就是今天，沒寫時間就是一整天
 *   還有 `下午3點` `晚上8點半` `3pm` `3:30pm`；也可以接在日期後面：`@明天下午3點` `@週五14:30`
 * - `@每天` `@平日` `@每週` `@每週一` `@每兩週` `@每月` `@每月5號` `@每年` `@每年10/5`   重複，後面可以接時間：`@每天9:00`
 *   英文是 `@daily` `@weekdays` `@weekly` `@everymon` `@biweekly` `@monthly` `@yearly`；沒寫從哪天開始就是今天
 *   一週好幾天、每幾天：`@每週一三五` `@每週二、四` `@每3天` `@隔天`，英文是 `@everymon,wed,fri` `@every3days`
 * - `!` 或 `！`          高優先
 * - `~` 或 `～`          低優先
 * 其餘文字為標題。各部分以空白分隔，順序不限。
 *
 * 用 `>`（或 `＞`、`→`）隔開好幾個步驟，後一步要等前一步完成才出現：
 *
 *     做預報 @週三 > 印預報 @週四 #機工實驗
 */
import { addDays, addMonths, clampDay, diffDays, localTime, mondayIndex, shiftDays } from "./dates";
import { daysRepeat, MAX_DAYS, weekRepeat, type Repeat } from "./repeat";
import { firstDay } from "./repeatlabel";
import type { NewTodo } from "./types";

const WEEKDAYS = "一二三四五六日";
const RELATIVE: Record<string, number> = {
  今天: 0,
  今日: 0,
  明天: 1,
  明日: 1,
  後天: 2,
  后天: 2,
  大後天: 3,
  today: 0,
  tod: 0,
  tomorrow: 1,
  tmr: 1,
  tmrw: 1,
  tom: 1,
};
/** 英文的星期，0 = 週一 */
const WEEKDAYS_EN = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const WEEKDAY_EN = /^(next[-_]?|this[-_]?)?(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs?|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)$/;

function validDate(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const MONTHS_EN = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DIGITS = "零一二三四五六七八九十";

/** 「3」「三」「兩」「十」→ 數字 */
function count(s: string): number {
  if (/^\d+$/.test(s)) return +s;
  return s === "兩" ? 2 : DIGITS.indexOf(s);
}

/** 只寫月日：今年的那一天；已經過了超過兩個月，或今年沒有這一天（2/29），就往後找 */
function monthDayDue(month: number, day: number, today: string): string | null {
  const year = +today.slice(0, 4);
  for (let y = year; y <= year + 8; y++) {
    const d = validDate(y, month, day);
    if (d && diffDays(d, today) <= 60) return d;
  }
  return null;
}

/** 幾天、幾週、幾個月後；太遠的日期不算 */
function later(n: number, unit: string, today: string): string | null {
  if (unit === "d" || unit === "w") return shiftDays(today, unit === "w" ? n * 7 : n);
  return n <= 1200 ? clampDay(addMonths(today.slice(0, 7), n), +today.slice(8)) : null;
}

export function parseDue(text: string, today: string): string | null {
  text = text.trim();
  const lower = text.toLowerCase();
  if (Object.hasOwn(RELATIVE, lower)) return addDays(today, RELATIVE[lower]);

  const cur = mondayIndex(today);
  // 「週X」：今天起最近的那一天
  const onWeekday = (target: number) => addDays(today, (((target - cur) % 7) + 7) % 7);
  // 「這週X」「下週X」「下下週X」：那一週（週一開始）的那一天。這週已經過了的不猜是哪一天
  const inWeek = (target: number, weeks: number) => (!weeks && target < cur ? null : addDays(today, target - cur + weeks * 7));

  let m = text.match(/^(下{0,2}|[這这本])個?(?:週|周|星期|禮拜)([一二三四五六日天])$/);
  if (m) {
    const target = WEEKDAYS.indexOf(m[2] === "天" ? "日" : m[2]);
    return m[1] ? inWeek(target, m[1].startsWith("下") ? m[1].length : 0) : onWeekday(target);
  }

  m = lower.match(WEEKDAY_EN);
  if (m) {
    const target = WEEKDAYS_EN.indexOf(m[2].slice(0, 3));
    return m[1] ? inWeek(target, m[1].startsWith("next") ? 1 : 0) : onWeekday(target);
  }

  m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return validDate(+m[1], +m[2], +m[3]);

  m = text.match(/^(\d{1,2})[-/.](\d{1,2})$/) ?? text.match(/^(\d{1,2})月(\d{1,2})[日號号]?$/);
  if (m) return monthDayDue(+m[1], +m[2], today);

  m = lower.match(/^([a-z]{3,9})[-.]?(\d{1,2})$/);
  if (m) {
    const name = m[1];
    const i = MONTHS_EN.indexOf(name.slice(0, 3));
    const full = i >= 0 && new Date(Date.UTC(2000, i, 1)).toLocaleString("en", { month: "long", timeZone: "UTC" }).toLowerCase();
    if (full && (full.startsWith(name) || name === "sept")) return monthDayDue(i + 1, +m[2], today);
  }

  // 「25號」：這個月的，過了（或這個月沒有這一天）就找下一個有的月份
  m = text.match(/^(\d{1,2})[日號号]$/);
  if (m) {
    for (let i = 0; i < 3; i++) {
      const [y, mon] = addMonths(today.slice(0, 7), i).split("-").map(Number);
      const d = validDate(y, mon, +m[1]);
      if (d && d >= today) return d;
    }
    return null;
  }

  m = text.match(/^(\d{1,4}|[一二兩三四五六七八九十])(天|日|週|周|個?星期|個?禮拜|個?月)[後后]$/);
  if (m) return later(count(m[1]), /[天日]/.test(m[2]) ? "d" : m[2].endsWith("月") ? "m" : "w", today);

  // 只有一個字母的單位要加上 +，免得 @3m 這種名稱被當成日期
  m = lower.match(/^\+(\d{1,4})([dwm]?)$/) ?? lower.match(/^\+?(\d{1,4})(day|week|month)s?$/);
  if (m) return later(+m[1], m[2][0] ?? "d", today);

  const month = today.slice(0, 7);
  if (/^(月底|月末|eom)$/.test(lower)) return clampDay(month, 31);
  if (/^下個?月底$/.test(text)) return clampDay(addMonths(month, 1), 31);
  if (/^(年底|eoy)$/.test(lower)) return `${today.slice(0, 4)}-12-31`;
  // 週末：今天就是週六、週日的話就是今天
  if (/^(週末|周末|weekend)$/.test(lower)) return cur >= 5 ? today : onWeekday(5);
  return null;
}

/** 「每天」「平日」「每週一」「每月5號」；有寫哪一天的附上最近的那一天 */
export function parseRepeat(text: string, today: string): { repeat: Repeat; due?: string } | null {
  const s = text.trim().toLowerCase();
  if (/^(?:每[天日]|天天|daily|everyday)$/.test(s)) return { repeat: "daily" };
  if (/^(?:每個?)?(?:平日|工作日)$|^(?:every)?weekdays?$/.test(s)) return { repeat: "weekdays" };
  const word = { weekly: "weekly", biweekly: "biweekly", monthly: "monthly", yearly: "yearly", annually: "yearly" }[s];
  if (word) return { repeat: word as Repeat };

  // 每 3 天、隔天
  let m = s.match(/^每(\d{1,3}|[二兩三四五六七八九十])[天日]$/) ?? s.match(/^every(\d{1,3})days?$/);
  const n = m ? count(m[1]) : /^(?:每?隔[天日]|everyotherday)$/.test(s) ? 2 : 0;
  if (n) return n <= MAX_DAYS ? { repeat: daysRepeat(n) } : null;
  // 每週一三五、每週二、四
  m = s.match(/^每個?(?:週|周|星期|禮拜)([一二三四五六日天](?:[、,，和]?[一二三四五六日天])+)$/);
  if (m) return { repeat: weekRepeat([...m[1].replace(/[、,，和]/g, "").replace(/天/g, "日")].map((d) => WEEKDAYS.indexOf(d))) };
  m = s.match(/^every((?:mon|tue|wed|thu|fri|sat|sun)(?:[,/]?(?:mon|tue|wed|thu|fri|sat|sun))+)$/);
  if (m) return { repeat: weekRepeat(m[1].match(/[a-z]{3}/g)!.map((d) => ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].indexOf(d))) };

  const on = (repeat: Repeat, day: string): { repeat: Repeat; due?: string } | null => {
    if (!day) return { repeat };
    const due = parseDue(day, today);
    return due ? { repeat, due } : null;
  };
  m = s.match(/^(每兩個?|每2個?|隔|每個?)(?:週|周|星期|禮拜)([一二三四五六日天]?)$/);
  if (m) return on(/^(?:每個?)$/.test(m[1]) ? "weekly" : "biweekly", m[2] && `週${m[2]}`);
  m = s.match(/^every([a-z]+)$/);
  if (m) return WEEKDAY_EN.test(m[1]) && !/^(?:next|this)/.test(m[1]) ? on("weekly", m[1]) : null;
  m = s.match(/^每個?月(\d{1,2}[日號号])?$/);
  if (m) return on("monthly", m[1] ?? "");
  m = s.match(/^每年(\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}[日號号]?)?$/);
  if (m) return on("yearly", m[1] ?? "");
  return null;
}

/** 重複和時間寫在一起：「每天9:00」「每週一下午3點」 */
function parseRepeatTime(text: string, today: string): Partial<NewTodo> | null {
  const whole = parseRepeat(text, today);
  if (whole) return whole;
  for (let i = text.length - 1; i > 0; i--) {
    const dueTime = parseTime(text.slice(i));
    const repeat = dueTime && parseRepeat(text.slice(0, i), today);
    if (repeat) return { ...repeat, dueTime };
  }
  return null;
}

const MORNING = /^(上午|早上|凌晨|am)$/;
const NOON = "中午";

/** 「9:30」「09:30」「＠15：00」「下午3點半」「3:30pm」→ HH:MM */
export function parseTime(text: string): string | null {
  const s = text.trim().replace(/^[@＠]/, "").toLowerCase();
  let m = s.match(/^([01]?\d|2[0-3])[:：]([0-5]\d)$/);
  if (m) return `${m[1].padStart(2, "0")}:${m[2]}`;

  let period: string;
  let hour: number;
  let minute = 0;
  if ((m = s.match(/^(上午|早上|凌晨|中午|下午|傍晚|晚上)(\d{1,2}|十[一二]?|[一二兩三四五六七八九])(?:[:：]([0-5]\d)|[點点](?:(半)|([0-5]?\d)分?)?)$/))) {
    period = m[1];
    hour = m[2].length === 2 && m[2][0] === "十" ? 10 + count(m[2][1]) : count(m[2]);
    minute = m[4] ? 30 : +(m[3] ?? m[5] ?? 0);
  } else if ((m = s.match(/^(\d{1,2})(?:[:：]([0-5]\d))?(am|pm)$/))) {
    period = m[3];
    hour = +m[1];
    minute = +(m[2] ?? 0);
    if (hour < 1 || hour > 12) return null;
  } else return null;

  if (MORNING.test(period)) {
    if (hour > 12) return null;
    hour %= 12;
  } else if (period === NOON) {
    if (hour < 3) hour += 12; // 中午 1 點
    if (hour < 11 || hour > 14) return null;
  } else {
    // 晚上 12 點是哪一天的午夜說不清楚，不猜
    if ((period === "晚上" && hour === 12) || hour < 1) return null;
    if (hour < 12) hour += 12;
  }
  if (hour > 23) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** 「3小時後」「1.5小時後」「半小時後」「一個半小時後」「90分鐘後」「2hours」「30min」：從現在算起的分鐘數；超過 7 天的不算 */
function minutesLater(text: string): number | null {
  const s = text.trim().toLowerCase();
  let n: number | null = null;
  let m = s.match(/^(半|\d{1,3}(?:\.\d)?|[一二兩三四五六七八九十])個?(半)?(?:小時|鐘頭)[後后]$/);
  if (m) n = ((m[1] === "半" ? 0.5 : /^\d/.test(m[1]) ? Number(m[1]) : count(m[1])) + (m[2] ? 0.5 : 0)) * 60;
  else if ((m = s.match(/^(\d{1,4}|[一二兩三四五六七八九十])分鐘?[後后]$/))) n = count(m[1]);
  else if ((m = s.match(/^\+?(\d{1,3}(?:\.\d)?)(?:hours?|hrs?)$/) ?? s.match(/^\+(\d{1,3}(?:\.\d)?)h$/))) n = Number(m[1]) * 60;
  else if ((m = s.match(/^\+?(\d{1,4})min(?:ute)?s?$/))) n = Number(m[1]);
  return n && n <= 7 * 24 * 60 ? Math.round(n) : null;
}

/** 日期和時間寫在一起：「明天下午3點」「週五14:30」。now 是現在的時間 HH:MM（「3小時後」用） */
function parseDueTime(text: string, today: string, now: string): { due: string; dueTime?: string } | null {
  const later = minutesLater(text);
  if (later) {
    const [h, min] = now.split(":").map(Number);
    const total = h * 60 + min + later;
    const two = (x: number) => String(x).padStart(2, "0");
    return { due: addDays(today, Math.floor(total / 1440)), dueTime: `${two(Math.floor((total % 1440) / 60))}:${two(total % 60)}` };
  }
  const due = parseDue(text, today);
  if (due) return { due };
  // 從後面切，日期會取最長的：「10/1512:00」是 10/15 的 12:00
  for (let i = text.length - 1; i > 0; i--) {
    const dueTime = parseTime(text.slice(i));
    const day = dueTime && parseDue(text.slice(0, i), today);
    if (day) return { due: day, dueTime };
  }
  return null;
}

/** 有時間、有重複但沒日期的放在 day（預設是今天） */
function withDay(t: NewTodo, day: string): NewTodo {
  if (t.due || (!t.dueTime && !t.repeat)) return t;
  return { ...t, due: t.repeat ? firstDay(t.repeat, day) : day };
}

function parseOne(text: string, today: string, now: string): NewTodo | null {
  const titleParts: string[] = [];
  const fields: Partial<NewTodo> = {};
  const tags: string[] = [];
  for (const tok of text.split(/\s+/).filter(Boolean)) {
    const head = tok[0];
    let due: ReturnType<typeof parseDueTime>;
    let repeat: ReturnType<typeof parseRepeatTime>;
    let time: string | null;
    if (tok === "!" || tok === "！") {
      fields.priority = "high";
    } else if (tok === "~" || tok === "～") {
      fields.priority = "low";
    } else if ((head === "#" || head === "＃") && tok.length > 1) {
      if (!tags.includes(tok.slice(1))) tags.push(tok.slice(1));
    } else if ((time = parseTime(tok))) {
      fields.dueTime = time;
    } else if ((head === "@" || head === "＠") && tok.length > 1 && (due = parseDueTime(tok.slice(1), today, now))) {
      Object.assign(fields, due);
    } else if ((head === "@" || head === "＠") && (repeat = parseRepeatTime(tok.slice(1), today))) {
      // 另外寫了日期的話用那一天（「@每週 @10/20」）
      Object.assign(fields, repeat, fields.due ? { due: fields.due } : {});
    } else {
      titleParts.push(tok);
    }
  }
  const title = titleParts.join(" ").trim();
  if (!title) return null;
  return { ...fields, ...(tags.length ? { tags } : {}), title };
}

/** 回傳可直接送給 API 的欄位；標題為空時回傳 null。day：只寫時間沒寫日期時用哪一天 */
export function parseQuickAdd(text: string, today: string, day = today, now = localTime()): NewTodo | null {
  const t = parseOne(text, today, now);
  return t && withDay(t, day);
}

const STEP_SEPARATOR = /\s*(?:>|＞|→)\s*/;

/**
 * 拆成好幾個步驟。標籤和優先度寫一次就套用到每一步（某一步自己有寫的除外）；
 * 沒寫期限的步驟用後面最近一步的期限（要在下一步之前做完），最後幾步沒寫的用前面的。
 * 時間不會套用到別的步驟。
 * 沒有任何步驟時回傳 null。
 */
export function parseSteps(text: string, today: string, day = today, now = localTime()): NewTodo[] | null {
  const steps = text
    .split(STEP_SEPARATOR)
    .map((part) => parseOne(part, today, now))
    .filter((s): s is NewTodo => s !== null);
  if (!steps.length) return null;

  const tags = steps.find((s) => s.tags)?.tags;
  const priority = steps.find((s) => s.priority)?.priority;
  const dues = steps.map((s) => s.due);
  return steps.map((s, i) => {
    const due = s.due ?? dues.slice(i + 1).find(Boolean) ?? dues.slice(0, i).reverse().find(Boolean);
    return withDay(
      {
        ...s,
        ...(s.tags || !tags ? {} : { tags }),
        ...(s.priority || !priority ? {} : { priority }),
        ...(due ? { due } : {}),
      },
      day,
    );
  });
}
