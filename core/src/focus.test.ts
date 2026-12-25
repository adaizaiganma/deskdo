import { describe, expect, it } from "vitest";
import { advance, cleanConfig, clockText, dayTotal, DEFAULT_CONFIG as C, following, initial, pause, remaining, start, todoMinutes, untouched } from "./focus";

const MIN = 60_000;

describe("番茄鐘", () => {
  it("開始、暫停、繼續，剩下的時間接得起來", () => {
    let s = start(initial(C), 0);
    expect(remaining(s, 10 * MIN)).toBe(15 * MIN);
    s = pause(s, 10 * MIN);
    expect(remaining(s, 99 * MIN)).toBe(15 * MIN);
    expect(untouched(s, C)).toBe(false);
    expect(remaining(start(s, 100 * MIN), 101 * MIN)).toBe(14 * MIN);
  });

  it("專注完自動休息，休息完等使用者", () => {
    const r = advance(start(initial(C), 0), C, 25 * MIN);
    expect(r.ended).toEqual([{ phase: "work", at: 25 * MIN }]);
    expect(r.state).toMatchObject({ phase: "short", round: 1, endsAt: 30 * MIN });
    const later = advance(r.state, C, 31 * MIN);
    expect(later.state).toMatchObject({ phase: "work", round: 1, endsAt: null, left: 25 * MIN });
  });

  it("睡醒才檢查：專注和休息都過了，只算一次專注", () => {
    const r = advance(start(initial(C), 0), C, 500 * MIN);
    expect(r.ended.map((e) => e.phase)).toEqual(["work", "short"]);
    expect(r.state).toMatchObject({ phase: "work", endsAt: null });
  });

  it("不自動休息時停在休息前", () => {
    expect(advance(start(initial(C), 0), { ...C, autoBreak: false }, 26 * MIN).state).toMatchObject({ phase: "short", endsAt: null, left: 5 * MIN });
  });

  it("第四次之後是長休息，然後重新數", () => {
    const s = following({ ...initial(C), round: 3 }, C);
    expect(s).toMatchObject({ phase: "long", round: 4, left: 15 * MIN });
    expect(following(s, C)).toMatchObject({ phase: "work", round: 0 });
  });

  it("時間的寫法", () => {
    expect([clockText(25 * MIN), clockText(59_001), clockText(1), clockText(0), clockText(65 * MIN)]).toEqual(["25:00", "01:00", "00:01", "00:00", "1:05:00"]);
  });

  it("壞掉的設定回到合理的範圍", () => {
    expect(cleanConfig({ work: 0, short: 999, long: NaN })).toEqual({ ...C, work: 1, short: 60 });
    expect(cleanConfig(null)).toEqual(C);
  });

  it("今天的次數不含提早結束的，時間有算", () => {
    const log = [
      { day: "2026-12-25", min: 25, full: true, todo: "a" },
      { day: "2026-12-25", min: 7, full: false, todo: "a" },
      { day: "2026-12-24", min: 25, full: true },
    ];
    expect(dayTotal(log, "2026-12-25")).toEqual({ count: 1, min: 32 });
    expect(todoMinutes(log, "a")).toBe(32);
  });
});
