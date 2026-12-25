import { invoke } from "./backend";
import { store } from "./store.svelte";

/**
 * 把文字存成檔案。電腦版存到「下載」並在檔案總管標出來；網頁版用瀏覽器下載，手機、平板開分享選單（可以存到「檔案」）。
 * 回傳 false 是使用者自己取消；存不了會丟出錯誤
 */
export async function saveFile(name: string, text: string): Promise<boolean> {
  if (!store.prefs?.web) {
    await invoke("save_file", { name, text });
    return true;
  }
  const file = new File([text], name, { type: "application/json" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return false;
      // 不給分享就改用下載
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return true;
}
