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
