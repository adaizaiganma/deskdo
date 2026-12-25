import { untrack } from "svelte";
import { store } from "./store.svelte";

/**
 * 跨日時呼叫 run（在元件初始化時用）。畫面常常開著好幾天不關，
 * 打開時停在「今天」的日期要跟著換成新的今天；使用者自己選過的別天不要動。
 */
export function onNewDay(run: (was: string, now: string) => void) {
  let last = store.today;
  $effect(() => {
    const now = store.today;
    if (now === last) return;
    const was = last;
    last = now;
    untrack(() => run(was, now));
  });
}
