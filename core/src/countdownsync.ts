import type { Countdown } from "./countdowns.svelte";

/** 雲端的倒數日。v：資料版本號，愈大愈新；db：資料庫的代號（換了雲端就不一樣） */
export interface RemoteCountdowns {
  db: string;
  v: number;
  items: Countdown[];
}

export interface MergeResult {
  list: Countdown[];
  /** 要送到雲端的：新增或修改、刪除 */
  set: Countdown[];
  remove: string[];
}

/** 欄位固定的順序和預設值，才能直接比較 */
export const plain = (c: Countdown): Countdown => ({ id: c.id, title: c.title, date: c.date, yearly: !!c.yearly, pinned: c.pinned !== false });
export const sameCountdown = (a: Countdown, b: Countdown) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));

const byId = (list: Countdown[]) => new Map(list.map((c) => [c.id, plain(c)]));
const name = (c: Countdown) => `${c.date} ${c.title}`;

/**
 * 三方合併：base 是上次同步完的樣子，和它比就知道這台、雲端各改了什麼（離線時改的也算）。
 * 同一筆兩邊都改了用這台的；這台新增的如果雲端已經有同名同一天的（兩台都自己打過），用雲端的那筆
 */
export function mergeCountdowns(base: Countdown[], local: Countdown[], remote: Countdown[]): MergeResult {
  const [b, l, r] = [byId(base), byId(local), byId(remote)];
  const out: MergeResult = { list: [], set: [], remove: [] };
  for (const [id, theirs] of r) {
    const old = b.get(id);
    const mine = l.get(id);
    if (!mine && old) out.remove.push(id);
    else if (mine && old && !sameCountdown(mine, old) && !sameCountdown(mine, theirs)) {
      out.list.push(mine);
      out.set.push(mine);
    } else out.list.push(theirs);
  }
  const names = new Set([...r.values()].map(name));
  for (const [id, mine] of l) {
    if (r.has(id)) continue;
    const old = b.get(id);
    // 別台刪掉了，這台也沒改過 → 跟著刪；新加的、改過的留著並送上去
    if (old ? sameCountdown(mine, old) : names.has(name(mine))) continue;
    out.list.push(mine);
    out.set.push(mine);
  }
  return out;
}
