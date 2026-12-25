import { describe, expect, it } from "vitest";
import { fromShare } from "./share";

describe("fromShare", () => {
  it("瀏覽器分享網頁：標題當待辦，網址放備註", () => {
    expect(fromShare("期末報告格式說明", "https://example.com/a?b=1")).toEqual({ title: "期末報告格式說明", note: "https://example.com/a?b=1", lines: null });
  });
  it("只有網址：用網站名稱", () => {
    expect(fromShare(null, "https://www.example.com/x")).toEqual({ title: "example.com", note: "https://www.example.com/x", lines: null });
  });
  it("文字和網址放在一起", () => {
    expect(fromShare("", "“看這篇” https://example.com/p")).toEqual({ title: "看這篇", note: "https://example.com/p", lines: null });
    expect(fromShare("看這篇", "看這篇：https://example.com/p")).toEqual({ title: "看這篇", note: "https://example.com/p", lines: null });
    expect(fromShare("影片", "老師推薦的 https://example.com/v")).toEqual({ title: "影片", note: "老師推薦的\nhttps://example.com/v", lines: null });
  });
  it("一句話", () => {
    expect(fromShare(null, " 記得帶\t學生證 ")).toEqual({ title: "記得帶 學生證", note: "", lines: null });
    expect(fromShare("記得帶學生證", "")).toEqual({ title: "記得帶學生證", note: "", lines: null });
  });
  it("好幾行、沒有標題：讓人選", () => {
    expect(fromShare(null, "- 牛奶\n- 蛋\n")).toEqual({ title: "", note: "", lines: ["牛奶", "蛋"] });
  });
  it("有標題的長文章：全文放備註", () => {
    expect(fromShare("會議通知", "第一行\n第二行")).toEqual({ title: "會議通知", note: "第一行\n第二行", lines: null });
  });
  it("太長的一句話：標題剪短，全文放備註", () => {
    const long = "字".repeat(100);
    const s = fromShare(null, long);
    expect(s.title).toHaveLength(80);
    expect(s.note).toBe(long);
  });
});
