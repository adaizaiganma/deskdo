<script lang="ts">
  import { backupName, makeBackup, MAX_DONE, mergeFolders, missingTodos, parseBackup, toNew, type Backup } from "../backup";
  import { countdowns } from "../countdowns.svelte";
  import { plural, t } from "../i18n.svelte";
  import { saveFile } from "../savefile";
  import { store } from "../store.svelte";
  import { toast } from "../toast.svelte";

  /** 設定頁的「備份」，電腦版和網頁版共用；外面的卡片和標題由各自的設定頁畫 */
  const web = !!store.prefs?.web;
  let busy = $state(false);

  // ---- 還原：先說會補回什麼，按了才做 ----
  let picker = $state<HTMLInputElement>();
  let found = $state<Backup | null>(null);
  let restored = $state(0);
  /** 備份裡的 id → 新增後的 id，後面的步驟才接得回去；中途失敗再按一次也要接得起來 */
  let ids = new Map<string, string>();
  const missing = $derived(found ? missingTodos(found, store.snap.todos) : []);
  const folders = $derived(found && store.supportsFolders ? mergeFolders(store.folders, found.folders) : null);
  const newDays = $derived(found ? found.countdowns.filter((c) => !countdowns.list.some((x) => x.date === c.date && x.title === c.title)) : []);
  const summary = $derived(
    [
      missing.length && t(`${missing.length} 項待辦`, plural(missing.length, "to-do")),
      folders && t("標籤資料夾", "tag folders"),
      newDays.length && t(`${newDays.length} 個倒數日`, plural(newDays.length, "countdown")),
    ]
      .filter(Boolean)
      .join(t("、", ", ")),
  );

  async function pick(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;
    ids = new Map();
    found = parseBackup(await file.text().catch(() => ""));
    if (!found) toast.error(t("這不是 Deskdo 的備份檔", "This isn't a Deskdo backup"));
  }

  async function restore() {
    if (busy || !found) return;
    busy = true;
    restored = 0;
    // 新增時清單會跟著變，先記下要做的
    const [todos, dirs, days] = [missing, folders, newDays];
    const alive = new Set(store.snap.todos.map((x) => x.id));
    for (const x of todos) {
      const before = x.afterId ? (ids.get(x.afterId) ?? (alive.has(x.afterId) ? x.afterId : undefined)) : undefined;
      const made = await store.add(toNew(x, before));
      // 原因已經顯示了；剩下的再按一次「還原」會接著補
      if (!made) break;
      ids.set(x.id, made.id);
      restored++;
    }
    const all = restored === todos.length;
    if (all) {
      if (dirs) await store.setFolders(dirs);
      if (days.length) countdowns.import(days.map(({ title, date, yearly, pinned }) => ({ title, date, yearly, pinned })));
      found = null;
      toast.show(t("已經補回備份裡的東西", "Restored from the backup"));
    }
    busy = false;
  }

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

<div class="row">
  <span class="text">
    <span>{t("從檔案還原", "Restore from a file")}</span>
    <small>{t("只補回現在沒有的，不會改掉或刪掉現在的；已完成的不會補", "Only adds what's missing; nothing you have now is changed or deleted. Completed to-dos aren't added")}</small>
  </span>
  <button onclick={() => picker?.click()} disabled={busy}>{t("選擇檔案", "Choose file")}</button>
  <input bind:this={picker} type="file" accept=".json,application/json" onchange={pick} hidden />
</div>
{#if found}
  <div class="row found">
    <span class="text">
      {#if busy}{t(`正在補回 ${restored}/${missing.length + restored}`, `Restoring ${restored} of ${missing.length + restored}`)}
      {:else if summary}{t(`會補回${/^\d/.test(summary) ? " " : ""}${summary}`, `Will add ${summary}`)}
      {:else}{t("備份裡的東西現在都還在", "Everything in this backup is already here")}{/if}
      {#if found.savedAt}<small>{t(`備份時間 ${new Date(found.savedAt).toLocaleString("zh-TW")}`, `Backed up ${new Date(found.savedAt).toLocaleString("en")}`)}</small>{/if}
    </span>
    {#if !busy}
      <button onclick={() => (found = null)}>{summary ? t("取消", "Cancel") : t("好", "OK")}</button>
      {#if summary}<button class="go" onclick={restore}>{t("還原", "Restore")}</button>{/if}
    {/if}
  </div>
{/if}

<style>
  .found {
    margin-top: 6px;
    padding: 8px 12px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .found .go {
    color: var(--accent);
    font-weight: 600;
  }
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
