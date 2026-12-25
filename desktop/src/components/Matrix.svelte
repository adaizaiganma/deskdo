<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { rowDue } from "@deskdo/core/dates";
  import { dropPatch, patchText, quadrants, type Quadrant, type QuadrantKey } from "@deskdo/core/matrix";
  import { store } from "@deskdo/core/store.svelte";
  import type { Todo } from "@deskdo/core/types";

  /** 艾森豪矩陣，分類的規則在 core/matrix.ts。拖到別格會改優先、期限 */
  interface Props {
    today: string;
    matches: (t: Todo) => boolean;
    onpick: (t: Todo) => void;
  }
  let { today, matches, onpick }: Props = $props();

  const quads = $derived(quadrants(store.open.filter(matches), today));

  // ---- 拖到別格 ----
  let drag = $state<{ todo: Todo; x: number; y: number; moved: boolean; over: QuadrantKey | null } | null>(null);
  /** 剛拖完放開時會再觸發一次 click，不要當成點擊 */
  let suppressClick = false;
  const drop = $derived(drag?.over ? dropPatch(drag.todo, drag.over, today, store.now) : null);
  const willChange = $derived(!!drop && Object.keys(drop).length > 0);

  function dragStart(e: PointerEvent, x: Todo) {
    // 觸控要留給捲動
    if (e.button !== 0 || e.pointerType === "touch" || x.id.startsWith("tmp-")) return;
    drag = { todo: x, x: e.clientX, y: e.clientY, moved: false, over: null };
  }

  function dragMove(e: PointerEvent) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-quadrant]");
    drag = { ...drag, x: e.clientX, y: e.clientY, moved: true, over: (cell?.dataset.quadrant as QuadrantKey | undefined) ?? null };
  }

  function dragEnd() {
    if (!drag) return;
    const { todo, moved } = drag;
    const patch = drop;
    drag = null;
    if (!moved) return;
    suppressClick = true;
    setTimeout(() => (suppressClick = false));
    if (patch && Object.keys(patch).length) store.change([{ todo, patch }], t(`「${todo.title}」改成${patchText(patch, today)}`, `"${todo.title}" is now ${patchText(patch, today).toLowerCase()}`));
  }
</script>

<svelte:window onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={() => (drag = null)} onkeydown={(e) => e.key === "Escape" && (drag = null)} />

<section class="matrix" class:dragging={drag?.moved} aria-label={t("優先矩陣", "Priority matrix")} title={t("高優先算重要，3 天內到期或逾期算緊急；拖到別格就會改", "High priority counts as important; due within 3 days or overdue counts as urgent. Drag a to-do to another box to change it")}>
  <div class="cols" aria-hidden="true">
    <span></span><span>{t("緊急", "Urgent")}</span><span>{t("不緊急", "Not urgent")}</span>
  </div>
  <div class="grid">
    <span class="row-label" aria-hidden="true">{t("重要", "Important")}</span>
    {#each quads.slice(0, 2) as q (q.key)}{@render quadrant(q)}{/each}
    <span class="row-label" aria-hidden="true">{t("不重要", "Not important")}</span>
    {#each quads.slice(2) as q (q.key)}{@render quadrant(q)}{/each}
  </div>
</section>

{#snippet quadrant(q: Quadrant)}
  {@const over = drag?.moved && drag.over === q.key && willChange}
  <div class="q {q.key}" class:drop={over} data-quadrant={q.key} aria-label="{q.title} ({q.axis})">
    <div class="qhead">
      <span class="qtitle">{q.title}</span>
      {#if over && drop}<span class="hint">{patchText(drop, today)}</span>{:else}<span class="qcount">{q.items.length}</span>{/if}
    </div>
    {#each q.items as t (t.id)}
      {@const due = t.due ? rowDue(t.due, today, t.dueTime, store.now) : null}
      <button class="item" class:lifted={drag?.moved && drag.todo.id === t.id} onpointerdown={(e) => dragStart(e, t)} onclick={() => suppressClick || onpick(t)} title={t.title}>
        <span class="ititle">{t.title}</span>
        {#if due}<span class="idue {due.tone}">{due.count}</span>{/if}
      </button>
    {:else}
      <span class="none">{t("沒有", "None")}</span>
    {/each}
  </div>
{/snippet}

{#if drag?.moved}
  <div class="ghost" style:left="{drag.x}px" style:top="{drag.y}px">{drag.todo.title}</div>
{/if}

<style>
  /* 填滿組件的格子；每一格的待辦太多時在格子裡捲動 */
  .matrix {
    height: 100%;
    padding: 10px;
    display: flex;
    flex-direction: column;
  }
  .cols,
  .grid {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
  }
  .grid {
    flex: 1;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
  }
  .cols {
    flex: none;
    margin-bottom: 6px;
    font-size: calc(11.5px * var(--fs, 1));
    font-weight: 700;
    color: var(--sub);
    text-align: center;
  }
  .row-label {
    writing-mode: vertical-rl;
    display: grid;
    place-items: center;
    font-size: calc(11.5px * var(--fs, 1));
    font-weight: 700;
    color: var(--sub);
    letter-spacing: 0.2em;
  }
  /* 英文側躺著由下往上讀，字距不用拉開 */
  :global(html[lang="en"]) .row-label {
    transform: rotate(180deg);
    letter-spacing: 0.02em;
  }
  .q {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    padding: 10px 8px 8px;
    border-radius: 12px;
    background: var(--inner, var(--raised));
    box-shadow: 0 0 0 1px var(--line);
    border-top: 3px solid var(--tone);
  }
  .q.drop {
    background: var(--accent-soft);
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  .hint {
    margin-left: auto;
    font-size: calc(12px * var(--fs, 1));
    color: var(--accent);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dragging,
  .dragging .item {
    cursor: grabbing;
    user-select: none;
  }
  .item.lifted {
    opacity: 0.35;
  }
  .ghost {
    position: fixed;
    z-index: 50;
    max-width: 180px;
    padding: 3px 10px;
    border-radius: 6px;
    background: var(--raised);
    color: var(--text);
    box-shadow: var(--pop-shadow);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
    transform: translate(-50%, -130%);
  }
  .q.do {
    --tone: var(--warn);
  }
  .q.plan {
    --tone: var(--accent);
  }
  .q.quick {
    --tone: #d4a015;
  }
  .q.later {
    --tone: var(--ring);
  }
  .qhead {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 0 4px 6px;
  }
  .qtitle {
    white-space: nowrap;
    font-size: calc(13.5px * var(--fs, 1));
    font-weight: 700;
    color: var(--tone);
  }
  .q.later .qtitle {
    color: var(--sub);
  }
  .qcount {
    margin-left: auto;
    font-size: calc(12px * var(--fs, 1));
    color: var(--faint);
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 30px;
    padding: 0 6px;
    border-radius: 7px;
    text-align: left;
    font-size: calc(13px * var(--fs, 1));
  }
  .item:hover {
    background: var(--hover);
  }
  .ititle {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .idue {
    flex: none;
    font-size: calc(11.5px * var(--fs, 1));
    color: var(--faint);
    font-variant-numeric: tabular-nums;
  }
  .idue.warn {
    color: var(--warn);
  }
  .idue.soon {
    color: var(--accent);
  }
  .none {
    padding: 4px 6px;
    font-size: calc(12px * var(--fs, 1));
    color: var(--faint);
  }
</style>
