-- 重複待辦：完成時由 Worker 新增下一次（App、主畫面小工具、AI 助理完成的都一樣）。
-- repeat：daily / weekdays / weekly / biweekly / monthly / yearly，沒有期限的一定是 NULL。
-- repeatOn：這一次原定的日子，只把這一次延後時不變。每月 31 日的在 2 月是 02-31（見 core/src/repeat.ts）。
-- repeatFrom：由哪一筆完成後產生的。每筆只會產生一次；取消完成時靠它找到要收回的那筆。
ALTER TABLE todos ADD COLUMN repeat TEXT;
ALTER TABLE todos ADD COLUMN repeatOn TEXT;
ALTER TABLE todos ADD COLUMN repeatFrom TEXT;
CREATE UNIQUE INDEX idx_todos_repeatFrom ON todos (repeatFrom) WHERE repeatFrom IS NOT NULL;
