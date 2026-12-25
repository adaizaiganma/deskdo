/**
 * 倒數日：存在這台裝置（localStorage），沒網路也能改；雲端版本 11 起會和其他裝置同步。
 * 每次收到雲端的清單就和「上次同步完的樣子」比對、合併（countdownsync.ts），有改的再送上去
 */
import { invoke } from "./backend";
import { type MergeResult, mergeCountdowns, plain, type RemoteCountdowns } from "./countdownsync";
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
const BASE_KEY = "deskdo.countdowns.base";
/** 送不出去時，同樣的內容隔這麼久才再試 */
const RETRY_MS = 30_000;
/** 一次最多送幾筆，其餘的下一輪再送 */
const BATCH = 200;

/** 上次同步完的樣子；不是這個雲端的就當作還沒同步過 */
function readBase(db: string): RemoteCountdowns {
  try {
    const b = JSON.parse(localStorage.getItem(BASE_KEY) ?? "null");
    if (b?.db === db && Array.isArray(b.items)) return b;
  } catch {}
  return { db, v: 0, items: [] };
}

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
  /** 這個視窗改了幾次；主視窗看到變了就同步。別的視窗改的由它自己送 */
  edits = $state(0);
  #busy = false;
  /** 看過最新的雲端清單：剛送出修改時，畫面手上的還是舊的 */
  #latest: RemoteCountdowns | null = null;
  #failed = { ops: "", at: 0 };

  constructor() {
    // 別的視窗、分頁改了就跟著換，不然這邊下次存檔會把它蓋掉
    if (typeof window !== "undefined")
      window.addEventListener("storage", (e) => {
        if (e.key === KEY || e.key === null) this.list = read();
      });
  }

  #save() {
    this.#store();
    this.edits++;
  }

  #store() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.list));
    } catch {}
  }

  /** 收到雲端的清單，或這台改了之後。送不出去時什麼都不會丟，下次再試 */
  async sync(remote: RemoteCountdowns): Promise<void> {
    if (this.#busy) return;
    this.#busy = true;
    try {
      let r: RemoteCountdowns | null = this.#latest?.db === remote.db && this.#latest.v > remote.v ? this.#latest : remote;
      while (r) {
        this.#latest = r;
        r = await this.#round(r);
      }
    } finally {
      this.#busy = false;
    }
  }

  /** 合併一次；有東西送上去的話回傳雲端的新清單，再合併一次 */
  async #round(remote: RemoteCountdowns): Promise<RemoteCountdowns | null> {
    const base = readBase(remote.db);
    // 比上次同步還舊的（例如送出修改之前抓的）：照它合併會把剛改的改回去
    if (remote.v < base.v) return null;
    const m = mergeCountdowns(base.items, this.list, remote.items);
    if (JSON.stringify(m.list) !== JSON.stringify(this.list.map(plain))) {
      this.list = m.list;
      this.#store();
    }
    if (!m.set.length && !m.remove.length) {
      this.#saveBase(remote);
      return null;
    }
    const ops: Omit<MergeResult, "list"> = { set: m.set.slice(0, BATCH), remove: m.remove.slice(0, BATCH) };
    const key = JSON.stringify(ops);
    if (key === this.#failed.ops && Date.now() - this.#failed.at < RETRY_MS) return null;
    try {
      const next = await invoke<RemoteCountdowns>("save_countdowns", { db: remote.db, ...ops });
      this.#failed = { ops: "", at: 0 };
      // 送出去的算同步過了；雲端存的如果有點不一樣（例如去掉空白），下一輪用雲端的
      const sent = new Map(ops.set.map((c) => [c.id, c]));
      const kept = remote.items.filter((c) => !sent.has(c.id) && !ops.remove.includes(c.id));
      this.#saveBase({ db: next.db, v: next.v, items: [...kept, ...sent.values()] });
      return next;
    } catch {
      this.#failed = { ops: key, at: Date.now() };
      return null;
    }
  }

  /** 網頁版登出：已經同步過的不留在這個瀏覽器上 */
  forget() {
    try {
      if (!localStorage.getItem(BASE_KEY)) return;
      localStorage.removeItem(BASE_KEY);
      localStorage.removeItem(KEY);
      this.list = [];
      this.#latest = null;
    } catch {}
  }

  #saveBase(b: RemoteCountdowns) {
    try {
      localStorage.setItem(BASE_KEY, JSON.stringify({ db: b.db, v: b.v, items: b.items.map(plain) }));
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
