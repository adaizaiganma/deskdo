import { expect, test } from "vitest";
import { mergeCountdowns } from "./countdownsync";

const c = (id: string, title = id, x = {}) => ({ id, title, date: "2027-01-12", yearly: false, pinned: true, ...x });
const ids = (list: { id: string }[]) => list.map((x) => x.id);

test("first sync puts both sides together without duplicates", () => {
  const m = mergeCountdowns([], [c("1", "期末考"), c("2", "生日")], [c("9", "期末考"), c("8", "跨年")]);
  expect(ids(m.list)).toEqual(["9", "8", "2"]);
  expect(ids(m.set)).toEqual(["2"]);
  expect(m.remove).toEqual([]);
});

test("nothing changed: nothing to send", () => {
  const a = [c("1"), c("2")];
  // 舊的資料沒有 pinned，等於有釘選
  const old = [{ id: "1", title: "1", date: "2027-01-12", yearly: false }, c("2")];
  expect(mergeCountdowns(a, old, a)).toEqual({ list: a, set: [], remove: [] });
});

test("changes made here go up, changes made elsewhere come down", () => {
  const base = [c("1"), c("2"), c("3"), c("4")];
  const local = [c("1", "這台改的"), c("2"), c("4"), c("5", "這台加的")]; // 刪了 3
  const remote = [c("1"), c("2", "別台改的"), c("3"), c("6", "別台加的")]; // 刪了 4
  const m = mergeCountdowns(base, local, remote);
  expect(m.list.map((x) => x.title)).toEqual(["這台改的", "別台改的", "別台加的", "這台加的"]);
  expect(ids(m.set)).toEqual(["1", "5"]);
  expect(m.remove).toEqual(["3"]);
});

test("edited here, deleted elsewhere: the edit wins; both edited: this device wins", () => {
  expect(mergeCountdowns([c("1")], [c("1", "改過")], [])).toEqual({ list: [c("1", "改過")], set: [c("1", "改過")], remove: [] });
  expect(mergeCountdowns([c("1")], [c("1", "這台")], [c("1", "別台")]).list[0].title).toBe("這台");
  // 兩邊改成一樣的就不用送
  expect(mergeCountdowns([c("1")], [c("1", "一樣")], [c("1", "一樣")]).set).toEqual([]);
});

test("undoing a delete brings it back", () => {
  expect(ids(mergeCountdowns([], [c("1")], []).set)).toEqual(["1"]);
});
