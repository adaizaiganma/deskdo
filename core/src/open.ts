import { openUrl } from "@tauri-apps/plugin-opener";
import { store } from "./store.svelte";
import { toast } from "./toast.svelte";

/** 用外部瀏覽器開連結；網頁版開新分頁 */
export function openLink(url: string) {
  if (store.prefs?.web) window.open(url, "_blank", "noopener,noreferrer");
  else openUrl(url).catch((e) => toast.error(String(e)));
}
