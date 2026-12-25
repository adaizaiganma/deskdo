/** 倒數日：只存在這台裝置（localStorage），不同步到雲端 */
import { diffDays, nextYearly } from "./dates";
import { parseDue } from "./quickadd";

export interface Countdown {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** 每年重複（生日、紀念日）：倒數到下一次的這一天 */
  yearly: boolean;
  /** 顯示在主頁；舊的資料沒有這個欄位，當成要顯示 */
  pinned?: boolean;
}

/** 算好的倒數：target = 要倒數到的那一天（每年重複的是下一次），n = 還有幾天（負的是已經過了幾天），nth = 第幾週年 */
export function resolve(c: Countdown, today: string) {
  const target = c.yearly ? nextYearly(c.date, today) : c.date;
  return { ...c, target, n: diffDays(today, target), nth: c.yearly ? Number(target.slice(0, 4)) - Number(c.date.slice(0, 4)) : 0 };
}

const KEY = "deskdo.countdowns";

function read(): Countdown[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((c) => c && typeof c.title === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.date)) : [];
  } catch {
    return [];
  }
}

/** 一行一個：「期末考 2027-01-12」「生日 2005-03-04 每年」 */
export function countdownsText(list: Countdown[]): string {
  return list.map((c) => `${c.title} ${c.date}${c.yearly ? " 每年" : ""}`).join("\n");
}

/** 讀回 countdownsText 的文字，日期也可以用斜線；看不懂的行跳過 */
export function parseCountdowns(text: string, today: string): Omit<Countdown, "id">[] {
  return text.split(/\r\n|\r|\n/).flatMap((line) => {
    const m = /^(.*\S)\s+(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})(?:\s+(每年|yearly))?$/i.exec(line.trim());
    const date = m && parseDue(m[2], today);
    return m && date ? [{ title: m[1], date, yearly: !!m[3], pinned: true }] : [];
  });
}

class Countdowns {
  list = $state<Countdown[]>(read());

  constructor() {
    // 別的視窗、分頁改了就跟著換，不然這邊下次存檔會把它蓋掉
    if (typeof window !== "undefined")
      window.addEventListener("storage", (e) => {
        if (e.key === KEY || e.key === null) this.list = read();
      });
  }

  #save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.list));
    } catch {}
  }

  add(c: Omit<Countdown, "id">) {
    this.list = [...this.list, { ...c, id: crypto.randomUUID() }];
    this.#save();
  }

  update(id: string, c: Omit<Countdown, "id">) {
    this.list = this.list.map((x) => (x.id === id ? { ...x, ...c, id } : x));
    this.#save();
  }

  /** 加入貼上的倒數日，已經有的（名稱、日期都一樣）跳過；回傳加了幾個 */
  import(items: Omit<Countdown, "id">[]): number {
    const seen = new Set(this.list.map((c) => `${c.date} ${c.title}`));
    const fresh = items.filter((c) => !seen.has(`${c.date} ${c.title}`) && seen.add(`${c.date} ${c.title}`));
    this.list = [...this.list, ...fresh.map((c) => ({ ...c, id: crypto.randomUUID() }))];
    this.#save();
    return fresh.length;
  }

  /** 復原刪掉的那一筆，放回原本的位置 */
  restore(c: Countdown, index: number) {
    const list = this.list.filter((x) => x.id !== c.id);
    list.splice(index, 0, c);
    this.list = list;
    this.#save();
  }

  setPinned(id: string, pinned: boolean) {
    this.list = this.list.map((x) => (x.id === id ? { ...x, pinned } : x));
    this.#save();
  }

  remove(id: string) {
    this.list = this.list.filter((x) => x.id !== id);
    this.#save();
  }
}

export const countdowns = new Countdowns();
