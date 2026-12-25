-- 倒數日：以前只存在每台裝置上，現在同步。新增、修改、刪除都是一筆一筆的（見 src/countdowns.ts）。
CREATE TABLE countdowns (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  yearly INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 1
);
