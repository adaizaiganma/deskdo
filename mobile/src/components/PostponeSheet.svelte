<script lang="ts">
  import { postponeChoices, relativeDue } from "@deskdo/core/dates";
  import { t } from "@deskdo/core/i18n.svelte";
  import { store } from "@deskdo/core/store.svelte";
  import { ui } from "../lib/ui.svelte";
  import Icon from "./Icon.svelte";
  import Sheet from "./Sheet.svelte";

  /** 往左滑一筆待辦後，選要延到哪一天 */
  let { id, today, onclose }: { id: string; today: string; onclose: () => void } = $props();

  const todo = $derived(store.find(id));
  const choices = $derived(todo ? postponeChoices(todo, today, store.now) : []);

  // 開著的時候在別的地方被完成或刪掉了
  $effect(() => {
    if (!todo || todo.done) onclose();
  });

  function other() {
    // 關掉之後 id 就沒了，所以先打開詳情
    ui.openTodo(id);
    onclose();
  }

  function pick(day: string) {
    if (todo) store.moveTo(todo, day);
    onclose();
  }
</script>

<Sheet label={t("延後到", "Postpone to")} {onclose}>
  {#if todo}
    <h2>{todo.due ? t("延後到", "Postpone to") : t("排期限", "Set a due date")}</h2>
    <p>{todo.title}{todo.due ? ` · ${relativeDue(todo.due, today, todo.dueTime)}` : ""}</p>
    {#each choices as c (c.value)}
      <button onclick={() => pick(c.value)}><Icon name="calendar" size={20} />{c.label}<span>{relativeDue(c.value, today)}</span></button>
    {/each}
    <button onclick={other}><Icon name="clock" size={20} />{t("其他日期…", "Other date…")}</button>
  {/if}
</Sheet>

<style>
  p {
    margin: -8px 4px 8px;
    font-size: 14px;
    color: var(--sub);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button {
    display: flex;
    align-items: center;
    gap: 16px;
    width: 100%;
    height: 52px;
    padding: 0 4px;
    font-size: 16px;
  }
  button span {
    margin-left: auto;
    font-size: 13px;
    color: var(--sub);
  }
</style>
