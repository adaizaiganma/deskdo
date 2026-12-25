import { z } from "zod";
import { BUMP_VERSION, getVersion } from "./todos";

export interface Countdown {
  id: string;
  title: string;
  date: string;
  yearly: boolean;
  pinned: boolean;
}

/**
 * v：資料版本號，App 用來略過比較舊的回應。
 * db：這個資料庫的代號。App 換了另一個雲端時，不會把「這裡沒有」當成「在別台刪掉了」
 */
export interface Countdowns {
  db: string;
  v: number;
  items: Countdown[];
}

export const countdownsSchema = z.object({
  /** App 是照哪個資料庫的內容算出這些修改的 */
  db: z.string().max(40),
  set: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        title: z.string().trim().min(1).max(200),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        yearly: z.boolean(),
        pinned: z.boolean(),
      }),
    )
    .max(200),
  remove: z.array(z.string().max(60)).max(200),
});

const DB_KEY = "countdowns_db";

/** 第一次用到時才產生 */
async function createName(db: D1Database): Promise<string> {
  await db.prepare("INSERT INTO settings (key, value) VALUES (?, lower(hex(randomblob(8)))) ON CONFLICT (key) DO NOTHING").bind(DB_KEY).run();
  return (await db.prepare("SELECT value FROM settings WHERE key = ?").bind(DB_KEY).first<{ value: string }>())!.value;
}

/** v 是讀資料之前的版本號（讀的途中有人改的話，下一次輪詢會再拿到） */
export async function getCountdowns(db: D1Database, v: number): Promise<Countdowns> {
  const [name, rows] = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT value FROM settings WHERE key = ?").bind(DB_KEY),
    db.prepare("SELECT id, title, date, yearly, pinned FROM countdowns ORDER BY rowid"),
  ]);
  const items = rows.results.map((r) => ({ ...(r as unknown as Countdown), yearly: !!r.yearly, pinned: !!r.pinned }));
  return { db: String(name.results[0]?.value ?? (await createName(db))), v, items };
}

/** 重送同一份修改也沒關係。資料庫不是 App 以為的那個時不動，回傳 null */
export async function saveCountdowns(db: D1Database, input: z.infer<typeof countdownsSchema>): Promise<Countdowns | null> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind(DB_KEY).first<{ value: string }>();
  if (row?.value !== input.db) return null;
  await db.batch([
    db
      .prepare(
        `INSERT INTO countdowns (id, title, date, yearly, pinned)
         SELECT json_extract(value, '$.id'), json_extract(value, '$.title'), json_extract(value, '$.date'),
                json_extract(value, '$.yearly'), json_extract(value, '$.pinned')
         FROM json_each(?) WHERE true
         ON CONFLICT (id) DO UPDATE SET title = excluded.title, date = excluded.date, yearly = excluded.yearly, pinned = excluded.pinned
         WHERE (title, date, yearly, pinned) IS NOT (excluded.title, excluded.date, excluded.yearly, excluded.pinned)`,
      )
      .bind(JSON.stringify(input.set)),
    db.prepare(BUMP_VERSION),
    db.prepare("DELETE FROM countdowns WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(input.remove)),
    db.prepare(BUMP_VERSION),
  ]);
  return getCountdowns(db, await getVersion(db));
}
