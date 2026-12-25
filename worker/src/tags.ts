import { z } from "zod";
import { renameInFolders } from "../../core/src/tags";
import { type Folder, getFolders, saveFolders } from "./folders";
import { BUMP_VERSION } from "./todos";

const tag = z
  .string()
  .transform((s) => s.trim().replace(/^[#＃]+/, "").trim())
  .pipe(z.string().min(1, "標籤不能是空的").max(100));

export const renameSchema = z.object({
  from: tag,
  /** 換成這個標籤；已經有這個標籤時等於合併。null 表示從所有待辦拿掉 */
  to: tag.pipe(z.string().max(50)).nullable(),
});

/**
 * 所有待辦（包含已完成的）和資料夾裡的標籤一起改。只用一個 UPDATE，
 * 不管有幾筆都只算一次查詢（免費方案一個請求的查詢次數有上限）。
 * 不動 updatedAt：不是改了那一筆的內容，下一次重複的收回規則也靠它。
 */
export async function renameTag(db: D1Database, from: string, to: string | null): Promise<{ changed: number; folders: Folder[] }> {
  const old = await getFolders(db);
  if (from === to) return { changed: 0, folders: old };
  const folders = renameInFolders(old, from, to);
  const [res] = await db.batch([
    db
      .prepare(
        `UPDATE todos SET tags = (
           SELECT json_group_array(v) FROM (
             SELECT CASE WHEN value = ?1 THEN ?2 ELSE value END AS v, min(key) AS k
             FROM json_each(todos.tags) GROUP BY v HAVING v IS NOT NULL ORDER BY k
           )
         ) WHERE EXISTS (SELECT 1 FROM json_each(todos.tags) WHERE value = ?1)`,
      )
      .bind(from, to),
    db.prepare(BUMP_VERSION),
    // 舊版 App 看的欄位：一律是第一個標籤
    db.prepare("UPDATE todos SET tag = json_extract(tags, '$[0]') WHERE tag IS NOT json_extract(tags, '$[0]')"),
    ...(folders.some((f, i) => f !== old[i]) ? saveFolders(db, folders) : []),
  ]);
  return { changed: res.meta.changes, folders };
}
