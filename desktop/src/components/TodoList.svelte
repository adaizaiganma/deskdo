<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { untrack } from "svelte";
  import { flip } from "svelte/animate";
  import { fly, slide } from "svelte/transition";
  import { groupByTag, groupDone, groupOf, groupTodos, tagGroupOf, type Group } from "@deskdo/core/dates";
  import { selection } from "@deskdo/core/select.svelte";
  import { store } from "@deskdo/core/store.svelte";
  import type { Todo } from "@deskdo/core/types";
  import Icon from "./Icon.svelte";
  import TodoRow from "./TodoRow.svelte";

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
    /** 只有一組時不顯示分組標題（例如「已完成」頁面） */
    flat?: boolean;
    /** 已完成的依完成的日子分組（「已完成」頁） */
    byDay?: boolean;
    /** 未完成的依標籤分組，不傳就是依期限 */
    byTag?: boolean;
    /** 可以多選（Ctrl 點一筆開始）；工具列由外面放 */
    selectable?: boolean;
  }
  let {
    todos,
    done = null,
    today,
    showDone,
    ontoggledone,
    doneLimit = 30,
    emptyText = t("沒有待辦事項", "No to-dos"),
    flat = false,
    byDay = false,
    byTag = false,
    selectable = false,
  }: Props = $props();

  // ---- 多選 ----
  const picking = $derived(selectable && selection.on);
  $effect(() => {
    if (picking) untrack(() => setEditing(null));
  });
  // 換頁、換篩選時清單會重建：選到一半的不留著
  $effect(() => () => {
    if (untrack(() => selectable)) selection.stop();
  });

  /** 多選時，點整列都是選取；攔在這一列自己的按鈕之前 */
  function pickClick(e: MouseEvent, id: string) {
    if (!selectable || editingId === id || (!selection.on && !e.ctrlKey && !e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!selection.on) selection.start(id);
    else if (e.shiftKey) selection.range(id, [...root!.querySelectorAll<HTMLElement>("[data-pick]")].map((x) => x.dataset.pick!));
    else selection.toggle(id);
  }

  let editingId = $state<string | null>(null);
  let pinned = $state<{ id: string; key: Group["key"] } | null>(null);
  const groups = $derived(byTag ? groupByTag(todos, store.orderedTags, pinned) : groupTodos(todos, today, pinned, store.now));

  function setEditing(id: string | null) {
    editingId = id;
    const t = id ? todos.find((x) => x.id === id) : undefined;
    pinned = t ? { id: t.id, key: byTag ? tagGroupOf(t) : groupOf(t.due, today, t.dueTime, store.now) } : null;
  }

  // 要展開的那一筆（從主畫面小工具或日曆點進來）：展開並捲到看得到的地方。剛打開 App 時資料可能還沒載入，等找到為止
  $effect(() => {
    const id = store.focus;
    if (!id) return;
    const t = store.find(id);
    if (!t) {
      if (store.snap.status !== "syncing") store.focus = null;
      return;
    }
    untrack(() => {
      store.focus = null;
      if (t.done) return;
      setEditing(id);
      // 等展開的動畫跑完再捲，位置才準
      setTimeout(() => document.querySelector(`[data-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 240);
    });
  });
  /**
   * 正在編輯、但不在清單上的步驟（還沒輪到，平常藏起來）：
   * 暫時顯示在它那一串目前可以做的那一步下方；那一步不在這個清單上時，顯示在最上面。
   */
  const peek = $derived(editingId && !todos.some((t) => t.id === editingId) ? store.find(editingId) : undefined);
  const peekHead = $derived(peek && !peek.done ? store.headOf(peek).id : null);
  const peekOnTop = $derived(!!peek && !peek.done && !todos.some((t) => t.id === peekHead));

  const doneShown = $derived(done ? done.slice(0, doneLimit) : []);
  const doneOpen = $derived(showDone ?? true);

  // 點到編輯中那一列以外的地方就收合
  function onPointerDown(e: PointerEvent) {
    if (!editingId) return;
    const target = e.target as HTMLElement;
    if (!target.closest(`[data-row="${CSS.escape(editingId)}"]`)) setEditing(null);
  }

  // ---- 鍵盤：↑↓ 移動，Enter 編輯（按鈕本來的動作），空白鍵完成，Delete 刪除 ----
  let root = $state<HTMLDivElement>();

  function onKey(e: KeyboardEvent) {
    if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const target = e.target as HTMLElement;
    // 焦點不在任何東西上時，按 ↓ 從第一筆開始
    if (target === document.body) {
      const first = e.key === "ArrowDown" && !editingId && root?.querySelector<HTMLElement>(".row .body");
      if (!first) return;
      e.preventDefault();
      first.focus();
      return;
    }
    const row = root?.contains(target) ? target.closest<HTMLElement>("[data-row]") : null;
    if (!row) return;
    const id = row.dataset.row!;
    if (!target.matches(".body, .chk") || row.classList.contains("editing")) return;
    const bodies = [...root!.querySelectorAll<HTMLElement>(".row .body")];
    const at = bodies.findIndex((b) => row.contains(b));
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      bodies[at + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
    } else if ((e.key === " " && target.matches(".body")) || e.key === "Delete") {
      e.preventDefault();
      if (e.repeat) return;
      if (picking) {
        if (e.key === " ") selection.toggle(id);
        return;
      }
      const todo = store.find(id);
      if (!todo || id.startsWith("tmp-")) return;
      // 這一筆等一下就不見了，先移到旁邊那筆
      (bodies[at + 1] ?? bodies[at - 1])?.focus();
      if (e.key === "Delete") store.remove(todo);
      else row.querySelector<HTMLElement>(".chk")?.click();
    }
  }
</script>

<svelte:window onpointerdown={onPointerDown} onkeydown={onKey} />

{#snippet peekRow(t: Todo)}
  <!-- 換到同一串的另一步時重建，才會重新載入標題、備註的草稿 -->
  {#key t.id}
    <div class="peek" transition:slide={{ duration: 180 }}>
      <TodoRow todo={t} {today} editing onedit={setEditing} />
    </div>
  {/key}
{/snippet}

{#snippet doneRows(items: Todo[])}
  {#each items as t (t.id)}
    <div animate:flip={{ duration: 220 }} in:fly={{ y: -8, duration: 260 }} out:slide={{ duration: 220 }}>
      <TodoRow todo={t} {today} editing={editingId === t.id} onedit={setEditing} />
    </div>
  {/each}
{/snippet}

<div class="list" bind:this={root}>
  {#if peek && peekOnTop}{@render peekRow(peek)}{/if}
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
        <!-- 鍵盤用這一列裡面的按鈕（Enter、空白鍵），一樣會經過這裡 -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class:picking class:picked={picking && selection.has(t.id)} data-pick={t.id} onclickcapture={(e) => pickClick(e, t.id)} animate:flip={{ duration: 220 }} in:fly={{ y: -8, duration: 260 }} out:slide={{ duration: 220 }}>
          <TodoRow todo={t} {today} editing={editingId === t.id} onedit={setEditing} />
          {#if peek && !peekOnTop && peekHead === t.id}{@render peekRow(peek)}{/if}
        </div>
      {/each}
    </section>
  {/each}

  {#if groups.length === 0 && !(done && done.length && !ontoggledone)}
    <div class="empty">{emptyText}</div>
  {/if}

  {#if done && done.length}
    {#if ontoggledone}
      <button class="done-toggle" onclick={ontoggledone} aria-expanded={doneOpen}>
        <span class="chev" class:down={doneOpen}><Icon name="chevron" size={12} stroke={1.8} /></span>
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
  /* 多選：原本打勾的圓圈換成方形的選取框，點整列都是選取 */
  .picking {
    position: relative;
    border-radius: 10px;
    user-select: none;
  }
  .picking::before {
    content: "";
    position: absolute;
    z-index: 1;
    left: 11px;
    top: 11px;
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 1.6px solid var(--ring);
    pointer-events: none;
  }
  .picking :global(.chk) {
    opacity: 0;
  }
  .picked {
    background: var(--accent-soft);
  }
  .picked::before {
    border-color: var(--accent);
    background: var(--accent);
  }
  .picked::after {
    content: "";
    position: absolute;
    z-index: 2;
    left: 17px;
    top: 13.5px;
    width: 5px;
    height: 9px;
    border: solid #fff;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
    pointer-events: none;
  }
  .list {
    padding-bottom: 16px;
  }
  section {
    margin-bottom: 2px;
  }
  /* 平常藏起來的步驟，編輯時暫時縮排顯示在前一步下方 */
  .peek {
    margin-left: 22px;
  }
  .ghead {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    padding: 14px 10px 4px;
    font-size: 12px;
    font-weight: 700;
    color: var(--sub);
    letter-spacing: 0.02em;
  }
  .ghead .warn {
    color: var(--warn);
  }
  .ghead .accent {
    color: var(--accent);
  }
  .gsub {
    font-weight: 400;
    color: var(--faint);
  }
  .move {
    margin-left: auto;
    padding: 1px 8px;
    border-radius: 6px;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--sub);
  }
  .move:hover {
    background: var(--hover);
    color: var(--accent);
  }
  .move + .gcount {
    margin-left: 0;
  }
  .gcount {
    margin-left: auto;
    font-weight: 400;
    color: var(--faint);
  }
  .empty {
    padding: 56px 0;
    text-align: center;
    color: var(--sub);
    font-size: 13px;
    line-height: 1.8;
    white-space: pre-line;
  }
  .done-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 14px 10px 4px;
    height: 28px;
    font-size: 12px;
    font-weight: 700;
    color: var(--faint);
  }
  .done-toggle:hover {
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
    margin: 6px 10px;
    font-size: 12px;
    color: var(--faint);
  }
</style>
