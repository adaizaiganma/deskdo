<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { untrack, type Snippet } from "svelte";
  import type { GroupBy } from "@deskdo/core/grouping.svelte";
  import { copyList } from "@deskdo/core/listtext";
  import { selection } from "@deskdo/core/select.svelte";
  import SelectBar from "@deskdo/core/ui/SelectBar.svelte";
  import type { Todo } from "@deskdo/core/types";
  import DoneStats from "../components/DoneStats.svelte";
  import Fab from "../components/Fab.svelte";
  import Icon from "../components/Icon.svelte";
  import OldDone from "../components/OldDone.svelte";
  import TodoGroups from "../components/TodoGroups.svelte";
  import TopBar from "../components/TopBar.svelte";
  import { closeOnBack } from "../lib/back.svelte";

  /** 依期限分組的待辦清單頁：「全部」、標籤、資料夾、搜尋結果 */
  interface Props {
    title?: string;
    lead: "menu" | "back";
    onlead: () => void;
    /** 取代標題的內容（搜尋框） */
    head?: Snippet;
    actions?: Snippet;
    /** 篩選（全部頁的未完成／沒有期限／已完成） */
    chips?: { id: string; label: string; count?: number }[];
    chip?: string;
    onchip?: (id: string) => void;
    sub?: string;
    /** 換篩選時重建清單（不要播移動的動畫） */
    listKey?: string;
    todos: Todo[];
    done?: Todo[] | null;
    showDone?: boolean;
    ontoggledone?: () => void;
    doneLimit?: number;
    /** 已完成的依完成的日子分組 */
    byDay?: boolean;
    by?: GroupBy;
    emptyText: string;
    today: string;
    fab?: { label?: string; onclick: () => void } | null;
  }
  let {
    title = "",
    lead,
    onlead,
    head,
    actions,
    chips,
    chip,
    onchip,
    sub,
    listKey = "",
    todos,
    done = null,
    showDone,
    ontoggledone,
    doneLimit,
    byDay = false,
    by = "due",
    emptyText,
    today,
    fab = null,
  }: Props = $props();

  // 多選：按返回取消；換頁、換篩選時不留著
  closeOnBack("select", () => selection.on, () => selection.stop());
  $effect(() => {
    void listKey;
    return () => untrack(() => selection.stop());
  });
</script>

<div class="page">
  <TopBar {title} {lead} {onlead} children={head} {actions} />
  {#if chips}
    <div class="chips" role="tablist" aria-label={t("篩選", "Filter")}>
      {#each chips as c (c.id)}
        <button class="pill" class:on={chip === c.id} role="tab" aria-selected={chip === c.id} onclick={() => onchip?.(c.id)}>
          {c.label}{#if c.count !== undefined}<span class="n">{c.count}</span>{/if}
        </button>
      {/each}
    </div>
  {/if}
  <div class="scroll">
    {#if sub}<p class="sub">{sub}</p>{/if}
    {#if byDay && done}<DoneStats {done} {today} />{/if}
    {#key listKey}
      <TodoGroups {todos} {done} {today} {showDone} {ontoggledone} {doneLimit} {byDay} {by} {emptyText} selectable />
    {/key}
    {#if todos.length && !selection.on}
      <button class="copy" onclick={() => selection.start()}><Icon name="check" size={16} />{t("選取好幾項（也可以長按）", "Select several (or long-press)")}</button>
    {/if}
    {#if (byDay ? done : todos)?.length}
      <button class="copy" onclick={() => copyList((byDay ? done : todos) ?? [], today)}><Icon name="copy" size={16} />{t("複製這份清單", "Copy this list")}</button>
    {/if}
    {#if byDay}<OldDone {today} />{/if}
  </div>
  {#if selection.on}
    <div class="select-bar"><SelectBar list={todos} touch /></div>
  {:else if fab}<Fab label={fab.label} aria={t("新增待辦", "Add a to-do")} onclick={fab.onclick} />{/if}
</div>

<style>
  .page {
    flex: 1;
    min-height: 0;
    position: relative;
    display: flex;
    flex-direction: column;
  }
  .select-bar {
    flex: none;
    z-index: 2;
  }
  .copy {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    margin: 8px auto 0;
    padding: 0 16px;
    font-size: 14px;
    color: var(--sub);
  }
  .chips {
    flex: none;
    display: flex;
    gap: 8px;
    padding: 4px 16px 8px;
    overflow-x: auto;
  }
  .n {
    font-weight: 400;
    opacity: 0.85;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 96px;
  }
  .sub {
    margin: 0;
    padding: 4px 20px 0;
    font-size: 13px;
    color: var(--sub);
  }
</style>
