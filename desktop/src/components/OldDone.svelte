<script lang="ts">
  import { ARCHIVE_LIMIT, archive } from "@deskdo/core/archive.svelte";
  import { t } from "@deskdo/core/i18n.svelte";
  import type { Todo } from "@deskdo/core/types";
  import TodoRow from "./TodoRow.svelte";

  /** 「已完成」頁最下面：更早完成的，按了才從雲端載入 */
  let { today, filter = () => true }: { today: string; filter?: (t: Todo) => boolean } = $props();

  /** 一次先畫這麼多筆 */
  const PAGE = 100;
  let shown = $state(PAGE);
  const list = $derived(archive.list.filter(filter));
</script>

<section>
  {#if archive.loaded}
    <h3>{t("更早完成的", "Completed earlier")}<span>{list.length}</span></h3>
    {#each list.slice(0, shown) as x (x.id)}
      <TodoRow todo={x} {today} editing={false} onedit={() => {}} old />
    {:else}
      <p>{t("沒有更早的紀錄了", "Nothing earlier")}</p>
    {/each}
    {#if list.length > shown}
      <button onclick={() => (shown += PAGE)}>{t(`再顯示 ${Math.min(PAGE, list.length - shown)} 項`, `Show ${Math.min(PAGE, list.length - shown)} more`)}</button>
    {:else if archive.capped}
      <p>{t(`只列出最近完成的 ${ARCHIVE_LIMIT} 項，更早的可以請 AI 助理查`, `Only the latest ${ARCHIVE_LIMIT} are listed; ask your AI assistant for older ones`)}</p>
    {/if}
  {:else}
    <button onclick={() => archive.load()} disabled={archive.loading}>{archive.loading ? t("載入中…", "Loading…") : t("載入更早的紀錄", "Load earlier ones")}</button>
  {/if}
</section>

<style>
  section {
    padding-top: 8px;
  }
  h3 {
    display: flex;
    justify-content: space-between;
    margin: 0;
    padding: 14px 10px 4px;
    font-size: calc(13px - 1px);
    font-weight: 700;
  }
  h3 span {
    font-weight: 400;
    color: var(--sub);
  }
  p {
    margin: 8px 10px;
    font-size: 13px;
    color: var(--sub);
  }
  button {
    display: block;
    margin: 10px auto;
    padding: 8px 18px;
    border-radius: 999px;
    background: var(--bg2);
    font-size: 13px;
    font-weight: 500;
    color: var(--accent);
  }
  button:disabled {
    opacity: 0.6;
  }
</style>
