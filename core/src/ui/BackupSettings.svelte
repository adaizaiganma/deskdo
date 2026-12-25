<script lang="ts">
  import { backupName, makeBackup, MAX_DONE } from "../backup";
  import { countdowns } from "../countdowns.svelte";
  import { plural, t } from "../i18n.svelte";
  import { saveFile } from "../savefile";
  import { store } from "../store.svelte";
  import { toast } from "../toast.svelte";

  /** 設定頁的「備份」，電腦版和網頁版共用；外面的卡片和標題由各自的設定頁畫 */
  const web = !!store.prefs?.web;
  let busy = $state(false);

  async function save() {
    if (busy) return;
    busy = true;
    try {
      const done = await store.listDone(MAX_DONE);
      // 沒有抓到完整的就不要存一份缺東西的備份；原因已經顯示了
      if (!done) return;
      const b = makeBackup({ todos: store.snap.todos, done, folders: store.folders, countdowns: countdowns.list, now: new Date() });
      if (!(await saveFile(backupName(store.today), JSON.stringify(b, null, 2)))) return;
      toast.show(web ? t(`已備份 ${b.todos.length} 項待辦`, `Backed up ${plural(b.todos.length, "to-do")}`) : t(`已備份 ${b.todos.length} 項待辦到「下載」資料夾`, `Backed up ${plural(b.todos.length, "to-do")} to your Downloads folder`));
    } catch (e) {
      toast.error(t(`沒辦法存檔：${e}`, `Couldn't save the file: ${e}`));
    } finally {
      busy = false;
    }
  }
</script>

<div class="row">
  <span class="text">
    <span>{t("存成檔案", "Save to a file")}</span>
    <small>{t(`所有未完成的待辦、最近完成的 ${MAX_DONE} 項、資料夾和這台裝置的倒數日`, `All open to-dos, the last ${MAX_DONE} completed ones, folders and this device's countdowns`)}</small>
  </span>
  <button onclick={save} disabled={busy}>{busy ? t("正在備份…", "Backing up…") : t("備份", "Back up")}</button>
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 4px 0;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  small {
    font-size: 12px;
    line-height: 1.5;
    color: var(--sub);
  }
  button {
    flex: none;
    height: 34px;
    padding: 0 14px;
    border: 0;
    border-radius: 8px;
    background: color-mix(in srgb, var(--text) 9%, transparent);
    color: var(--text);
    font: inherit;
  }
  button:disabled {
    opacity: 0.5;
  }
</style>
