import { invoke } from "./backend";

/**
 * 到了某個時間跳出系統通知，App 在背景時也會跳。id 一樣的會蓋掉前一個。
 * 這個平台做不到（或使用者不允許）時安靜地略過，畫面上的提示還是會有。
 */
export function notifyAt(id: string, at: number, title: string, body: string) {
  invoke("notify_at", { id, at, title, body }).catch(() => {});
}

export function cancelNotify(id: string) {
  invoke("notify_cancel", { id }).catch(() => {});
}

/** 問使用者可不可以通知（瀏覽器、Android 要先問，而且要在按了按鈕的當下問）；回傳現在能不能 */
export async function allowNotify(): Promise<boolean> {
  return invoke<boolean>("notify_allow").catch(() => false);
}
