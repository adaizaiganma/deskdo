<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { flip } from "svelte/animate";
  import { fly, slide } from "svelte/transition";
  import { groupDone } from "@deskdo/core/dates";
  import { groupBy, type GroupBy } from "@deskdo/core/grouping.svelte";
  import { store } from "@deskdo/core/store.svelte";
  import type { Todo } from "@deskdo/core/types";
  import Icon from "./Icon.svelte";
  import TodoItem from "./TodoItem.svelte";

  interface Props {
    /** 未完成的項目，依期限分組顯示 */
    todos: Todo[];
    /** 已完成的項目；null 表示不顯示這一區 */
    done?: Todo[] | null;
    today: string;
    /** 已完成區是否展開；不傳則固定展開、不顯示收合按鈕 */
    showDone?: boolean;
    ontoggledone?: () => void;
    doneLimit?: number;
    emptyText?: string;
    /** 不顯示分組標題（例如日曆上的某一天） */
    flat?: boolean;
    /** 已完成的依完成的日子分組（「已完成」頁） */
    byDay?: boolean;
    /** 未完成的怎麼分組，不傳就是依期限 */
    by?: GroupBy;
    /** 可以多選（長按一筆開始）；工具列由外面放 */
    selectable?: boolean;
  }
  let { todos, done = null, today, showDone, ontoggledone, doneLimit = 50, emptyText = t("沒有待辦事項", "No to-dos"), flat = false, byDay = false, by = "due", selectable = false }: Props = $props();

  const groups = $derived(groupBy(by, todos, { today, now: store.now, tags: store.orderedTags }));
  const doneShown = $derived(done ? done.slice(0, doneLimit) : []);
  const doneOpen = $derived(showDone ?? true);
</script>

{#snippet doneRows(items: Todo[])}
  {#each items as t (t.id)}
    <div animate:flip={{ duration: 220 }} in:fly={{ y: -8, duration: 260 }} out:slide={{ duration: 220 }}>
      <TodoItem todo={t} {today} />
    </div>
  {/each}
{/snippet}

<div class="groups">
  {#each groups as g (g.key)}
    <section transition:slide={{ duration: 200 }}>
      {#if !flat}
        <h3 class="ghead">
          <span class={g.tone}>{g.label}</span>
          {#if g.sub}<span class="gsub">{g.sub}</span>{/if}
          {#if g.key === "overdue"}
            <button class="move" onclick={() => store.moveToToday(g.items)} title={t("把逾期的都改成今天到期", "Make everything overdue due today")}>{t("全部移到今天", "Move all to today")}</button>
          {/if}
          <span class="gcount">{g.items.length}</span>
        </h3>
      {/if}
      {#each g.items as t (t.id)}
        <div animate:flip={{ duration: 220 }} in:fly={{ y: -8, duration: 260 }} out:slide={{ duration: 220 }}>
          <TodoItem todo={t} {today} {selectable} />
        </div>
      {/each}
    </section>
  {/each}

  {#if groups.length === 0 && !(done && done.length && !ontoggledone)}
    <p class="empty">{emptyText}</p>
  {/if}

  {#if done && done.length}
    {#if ontoggledone}
      <button class="done-toggle" onclick={ontoggledone} aria-expanded={doneOpen}>
        <span class="chev" class:down={doneOpen}><Icon name="chevron" size={14} stroke={1.8} /></span>
        {t("已完成", "Done")} {done.length}
      </button>
    {/if}
    {#if doneOpen}
      <div transition:slide={{ duration: 200 }}>
        {#if byDay}
          {#each groupDone(doneShown, today) as g (g.day)}
            <h3 class="ghead">
              <span>{g.label}</span>
              {#if g.sub}<span class="gsub">{g.sub}</span>{/if}
              <span class="gcount">{g.items.length}</span>
            </h3>
            {@render doneRows(g.items)}
          {/each}
        {:else}
          {@render doneRows(doneShown)}
        {/if}
        {#if done.length > doneShown.length}
          <p class="more">{t(`還有 ${done.length - doneShown.length} 項較早完成的項目`, `${done.length - doneShown.length} more completed earlier`)}</p>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .ghead {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    padding: 16px 20px 2px;
    font-size: 14px;
    font-weight: 700;
  }
  .ghead .warn {
    color: var(--warn);
  }
  .ghead .accent {
    color: var(--accent);
  }
  .gsub {
    font-size: 12px;
    font-weight: 400;
    color: var(--sub);
  }
  .move {
    margin-left: auto;
    /* 點的範圍大一點，但不要撐高標題 */
    margin-block: -8px;
    padding: 8px 10px;
    border-radius: 18px;
    font-size: 13px;
    font-weight: 500;
    color: var(--accent);
  }
  .move + .gcount {
    margin-left: 0;
  }
  .gcount {
    margin-left: auto;
    font-size: 12px;
    font-weight: 400;
    color: var(--sub);
  }
  .empty {
    margin: 0;
    padding: 48px 24px;
    text-align: center;
    color: var(--sub);
    font-size: 14px;
    line-height: 1.8;
    white-space: pre-line;
  }
  .done-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 48px;
    padding: 0 20px;
    font-size: 14px;
    font-weight: 700;
    color: var(--sub);
  }
  .chev {
    display: grid;
    transition: transform 0.2s;
  }
  .chev.down {
    transform: rotate(90deg);
  }
  .more {
    margin: 8px 20px;
    font-size: 13px;
    color: var(--sub);
  }
</style>
