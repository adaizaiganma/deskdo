import { beforeEach, describe, expect, test, vi } from "vitest";
import { useBackend } from "./backend";
import { countdowns, countdownsText, parseCountdowns } from "./countdowns.svelte";
import type { RemoteCountdowns } from "./countdownsync";

const TODAY = "2026-12-25";

beforeEach(() => (countdowns.list = []));

test("text survives a round trip", () => {
  const list = [
    { id: "a", title: "期末考 微積分", date: "2027-01-12", yearly: false },
    { id: "b", title: "生日", date: "2005-03-04", yearly: true },
  ];
  expect(parseCountdowns(countdownsText(list), TODAY)).toEqual([
    { title: "期末考 微積分", date: "2027-01-12", yearly: false, pinned: true },
    { title: "生日", date: "2005-03-04", yearly: true, pinned: true },
  ]);
});

test("skips lines it can't read", () => {
  expect(parseCountdowns("我的倒數日\n2027-01-01\n錯的 2027-02-30\nTrip 2027/7/1 yearly", TODAY)).toEqual([{ title: "Trip", date: "2027-07-01", yearly: true, pinned: true }]);
});

test("importing twice adds nothing new", () => {
  const items = parseCountdowns("a 2027-01-01\na 2027-01-01\nb 2027-01-01", TODAY);
  expect(countdowns.import(items)).toBe(2);
  expect(countdowns.import(items)).toBe(0);
  expect(countdowns.list).toHaveLength(2);
});

describe("syncing", () => {
  const c = (id: string, title = id) => ({ id, title, date: "2027-01-12", yearly: false, pinned: true });
  let cloud: RemoteCountdowns;
  let offline = false;
  let calls = 0;
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    cloud = { db: `db${Math.random()}`, v: 1, items: [] };
    offline = false;
    calls = 0;
    useBackend({
      listen: async () => () => {},
      invoke: async (_cmd, args: any) => {
        calls++;
        if (offline) throw "離線";
        const set = new Map<string, any>(args.set.map((x: any) => [x.id, x]));
        const items = cloud.items.filter((x) => !args.remove.includes(x.id)).map((x) => set.get(x.id) ?? x);
        cloud = { ...cloud, v: cloud.v + 1, items: [...items, ...[...set.values()].filter((x) => !items.some((y) => y.id === x.id))] };
        return structuredClone(cloud) as any;
      },
    });
  });
  const titles = (list: { title: string }[]) => list.map((x) => x.title);

  test("uploads what's here, then follows the cloud", async () => {
    countdowns.add({ title: "期末考", date: "2027-01-12", yearly: false });
    await countdowns.sync(cloud);
    expect(titles(cloud.items)).toEqual(["期末考"]);
    // 別台改名、又加了一個
    cloud = { ...cloud, v: 9, items: [{ ...cloud.items[0], title: "期末考（改期）" }, c("x", "跨年")] };
    await countdowns.sync(cloud);
    expect(titles(countdowns.list)).toEqual(["期末考（改期）", "跨年"]);
    expect(calls).toBe(1);
  });

  test("an old list doesn't undo a change that was just sent", async () => {
    cloud.items = [c("1", "舊")];
    const old = structuredClone(cloud);
    await countdowns.sync(cloud);
    countdowns.update("1", { title: "新", date: "2027-01-12", yearly: false });
    await countdowns.sync(old);
    await countdowns.sync(old);
    expect([titles(countdowns.list), titles(cloud.items), calls]).toEqual([["新"], ["新"], 1]);
    // 手上的還是舊的清單時再改一次，也要馬上送
    countdowns.remove("1");
    await countdowns.sync(old);
    expect([countdowns.list, cloud.items]).toEqual([[], []]);
  });

  test("offline changes are kept, and sent later without hammering", async () => {
    offline = true;
    countdowns.add({ title: "生日", date: "2005-03-04", yearly: true });
    await countdowns.sync(cloud);
    await countdowns.sync(cloud);
    expect([titles(countdowns.list), calls]).toEqual([["生日"], 1]);
    offline = false;
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    await countdowns.sync(cloud);
    vi.useRealTimers();
    expect(titles(cloud.items)).toEqual(["生日"]);
  });

  test("another cloud: nothing disappears, everything goes there", async () => {
    countdowns.add({ title: "期末考", date: "2027-01-12", yearly: false });
    await countdowns.sync(cloud);
    cloud = { db: "other", v: 1, items: [] };
    await countdowns.sync(cloud);
    expect([titles(countdowns.list), titles(cloud.items)]).toEqual([["期末考"], ["期末考"]]);
  });
});
