import { afterEach, describe, expect, test, vi } from "vitest";
import { useBackend } from "./backend";
import { store } from "./store.svelte";
import { toast } from "./toast.svelte";

const answer = (invoke: (cmd: string, args?: Record<string, any>) => unknown) =>
  useBackend({ invoke: async (cmd, args) => invoke(cmd, args) as never, listen: async () => () => {} });
const fail = (message: string) => () => {
  throw message;
};

afterEach(() => {
  toast.dismiss();
  vi.useRealTimers();
});

describe("update", () => {
  test("succeeds whatever the backend returns", async () => {
    answer(() => undefined);
    expect(await store.update("a", { title: "x" })).toBe(true);
    answer(() => null);
    expect(await store.update("a", { title: "x" })).toBe(true);
    expect(toast.current).toBeNull();
  });

  test("a failure is reported and shown", async () => {
    answer(fail("離線中"));
    expect(await store.update("a", { title: "x" })).toBe(false);
    expect(toast.current?.message).toBe("離線中");
  });
});

describe("addSteps", () => {
  const steps = [{ title: "做預報" }, { title: "印預報" }, { title: "交預報" }];

  test("chains each step to the one before and counts them", async () => {
    const after: (string | undefined)[] = [];
    let n = 0;
    answer((_, args) => (after.push(args!.fields.afterId), { id: `s${++n}` }));
    expect(await store.addSteps(steps)).toBe(3);
    expect(after).toEqual([undefined, "s1", "s2"]);
  });

  test("nothing saved: 0, so the text can be put back", async () => {
    answer(fail("離線中"));
    expect(await store.addSteps(steps)).toBe(0);
    expect(toast.current?.message).toBe("離線中");
  });

  test("stops at the first failure and says how far it got", async () => {
    let n = 0;
    answer(() => (++n > 1 ? fail("離線中")() : { id: "s1" }));
    expect(await store.addSteps(steps)).toBe(1);
    expect(n).toBe(2);
    expect(toast.current?.message).toContain("前 1 個步驟");
  });
});
