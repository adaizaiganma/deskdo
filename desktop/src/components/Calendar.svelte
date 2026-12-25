<script lang="ts">
  import { ordinal, t } from "@deskdo/core/i18n.svelte";
  import { countdowns } from "@deskdo/core/countdowns.svelte";
  import { countdownsByDay, futureByDay } from "@deskdo/core/calendar";
  import { addDays, addMonths, dayDistance, longDate, monthGrid, monthTitle, weekdayHeads } from "@deskdo/core/dates";
  import { onNewDay } from "@deskdo/core/newday.svelte";
  import { repeatLabel } from "@deskdo/core/repeatlabel";
  import { store } from "@deskdo/core/store.svelte";
  import { tick } from "svelte";
  import type { Todo } from "@deskdo/core/types";
  import Icon from "./Icon.svelte";
  import QuickAdd from "./QuickAdd.svelte";
  import TodoList from "./TodoList.svelte";

  interface Props {
    today: string;
    /** 搜尋：只顯示符合的待辦 */
    matches: (t: Todo) => boolean;
    /** 搜尋中（已完成區固定展開） */
    searching: boolean;
  }
  let { today, matches, searching }: Props = $props();

  /** 選到的那一天，下方列出那天到期的待辦 */
  let selected = $state(store.today);
  /** 正在看的月份，例如 "2026-10" */
  let month = $state(store.today.slice(0, 7));
  let showDone = $state(false);
  let quickAdd = $state<ReturnType<typeof QuickAdd>>();

  export function focus() {
    quickAdd?.focus();
  }

  const days = $derived(monthGrid(month));
  const monthLabel = $derived(monthTitle(month));

  const PRIORITY_RANK = { high: 0, normal: 1, low: 2 } as const;
  /** 每一天到期的待辦：未完成的在前（有時間的照時間、再來高優先先），已完成的在後 */
  const byDay = $derived.by(() => {
    const first = days[0];
    const last = days[days.length - 1];
    const map = new Map<string, Todo[]>();
    const add = (t: Todo) => {
      if (!t.due || t.due < first || t.due > last || !matches(t)) return;
      const list = map.get(t.due);
      if (list) list.push(t);
      else map.set(t.due, [t]);
    };
    store.allOpen.forEach(add);
    store.done.forEach(add);
    for (const list of map.values())
      list.sort(
        (a, b) =>
          Number(a.done) - Number(b.done) ||
          Number(store.waiting.has(a.id)) - Number(store.waiting.has(b.id)) ||
          (a.dueTime ?? "99:99").localeCompare(b.dueTime ?? "99:99") ||
          (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) ||
          a.createdAt.localeCompare(b.createdAt),
      );
    return map;
  });

  /** 重複的待辦之後會再出現的日子：只顯示，完成前一次才真的有 */
  const future = $derived(futureByDay(store.allOpen.filter(matches), days[0], days[days.length - 1], today));
  const dayFuture = $derived(future.get(selected) ?? []);

  /** 倒數日標在日期旁邊 */
  const marks = $derived(countdownsByDay(countdowns.list, days[0], days[days.length - 1]));
  const dayMarks = $derived(marks.get(selected) ?? []);

  const dayTodos = $derived(store.allOpen.filter((t) => t.due === selected && matches(t)));
  const dayDone = $derived(store.done.filter((t) => t.due === selected && matches(t)));

  /** 格子裡最多列幾筆，其餘顯示「還有 N 項」 */
  const SHOWN = 3;

  function select(day: string) {
    selected = day;
    if (day.slice(0, 7) !== month) month = day.slice(0, 7);
  }

  function shift(n: number) {
    month = addMonths(month, n);
  }

  // 開著過了午夜：還停在「今天」的話跟著換到新的今天
  onNewDay((was, now) => {
    if (selected !== was) return;
    selected = now;
    if (month === was.slice(0, 7)) month = now.slice(0, 7);
  });

  function goToday() {
    month = today.slice(0, 7);
    selected = today;
  }

  /** 點格子裡的待辦：選那一天，並在下方展開它 */
  function openTodo(t: Todo) {
    if (suppressClick) return;
    select(t.due!);
    if (!t.done) store.focus = t.id;
  }

  // ---- 把待辦拖到別天改期限 ----
  let drag = $state<{ todo: Todo; x: number; y: number; moved: boolean; over: string | null } | null>(null);
  /** 剛拖完放開時會再觸發一次 click，不要當成點擊 */
  let suppressClick = false;

  function dragStart(e: PointerEvent, t: Todo) {
    if (e.button !== 0 || t.done || t.id.startsWith("tmp-")) return;
    drag = { todo: t, x: e.clientX, y: e.clientY, moved: false, over: null };
  }

  function dragMove(e: PointerEvent) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-day]");
    drag = { ...drag, x: e.clientX, y: e.clientY, moved: true, over: cell?.dataset.day ?? null };
  }

  function dragEnd() {
    if (!drag) return;
    const { todo, moved, over } = drag;
    drag = null;
    if (!moved) return;
    suppressClick = true;
    setTimeout(() => (suppressClick = false));
    if (over && over !== todo.due) {
      store.moveTo(todo, over);
      select(over);
    }
  }

  // ---- 鍵盤：方向鍵換日子（焦點在日曆上時），PageUp、PageDown 換月份 ----
  let grid = $state<HTMLDivElement>();
  const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

  async function gridKey(e: KeyboardEvent) {
    const step = STEPS[e.key];
    if (!step || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    select(addDays(selected, step));
    await tick();
    grid?.querySelector<HTMLElement>(`[data-day="${selected}"] .num`)?.focus();
  }

  function onWindowKey(e: KeyboardEvent) {
    if (e.key !== "PageUp" && e.key !== "PageDown") return;
    if ((e.target as Element | null)?.closest?.("textarea, select, input[type=date], input[type=time]")) return;
    e.preventDefault();
    shift(e.key === "PageUp" ? -1 : 1);
  }

  /** 「還有 N 項」：選那一天，捲到下面的完整清單 */
  let dayHead = $state<HTMLDivElement>();
  async function showAll(day: string) {
    select(day);
    await tick();
    dayHead?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  // ---- 觸控螢幕：左右滑換月份 ----
  let touch: { x: number; y: number } | null = null;
  function touchStart(e: TouchEvent) {
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
  function touchEnd(e: TouchEvent) {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) shift(dx < 0 ? 1 : -1);
  }

  function tone(t: Todo): string {
    if (t.done) return "done";
    if (store.waiting.has(t.id)) return "waiting";
    if (store.overdue(t)) return "late";
    return t.priority;
  }
</script>

<svelte:window onkeydown={onWindowKey} onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={() => (drag = null)} />

<div class="cal" class:dragging={drag?.moved}>
  <div class="bar">
    <h2>{monthLabel}</h2>
    <button class="icon-btn" onclick={() => shift(-1)} aria-label={t("上個月", "Previous month")} title={t("上個月（PageUp）", "Previous month (PageUp)")}>
      <span class="flip"><Icon name="chevron" size={14} /></span>
    </button>
    <button class="icon-btn" onclick={() => shift(1)} aria-label={t("下個月", "Next month")} title={t("下個月（PageDown）", "Next month (PageDown)")}><Icon name="chevron" size={14} /></button>
    <button class="today-btn" onclick={goToday} disabled={month === today.slice(0, 7) && selected === today}>{t("今天", "Today")}</button>
  </div>

  <div class="week" aria-hidden="true">
    {#each weekdayHeads() as w, i (w)}<span class:weekend={i >= 5}>{w}</span>{/each}
  </div>

  <!-- 方向鍵的焦點在格子裡的日期按鈕上 -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="grid" bind:this={grid} onkeydown={gridKey} ontouchstart={touchStart} ontouchend={touchEnd} role="group" aria-label={monthLabel}>
    {#each days as day (day)}
      {@const items = byDay.get(day) ?? []}
      {@const later = future.get(day) ?? []}
      {@const rest = items.length + later.length - SHOWN}
      <!-- 鍵盤使用者用格子裡的日期按鈕 -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div
        class="cell"
        class:out={day.slice(0, 7) !== month}
        class:on={day === selected}
        class:drop={drag?.moved && drag.over === day}
        data-day={day}
        onclick={() => select(day)}
        ondblclick={() => (select(day), quickAdd?.focus())}
      >
        <div class="top">
        <button class="num" class:today={day === today} onclick={(e) => (e.stopPropagation(), select(day))} aria-label={longDate(day)} aria-pressed={day === selected}>
          {Number(day.slice(8))}
        </button>
        {#if marks.has(day)}
          {@const names = marks.get(day)!.map((c) => c.title).join(t("、", ", "))}
          <span class="mark" title={names}><Icon name="hourglass" size={11} stroke={1.5} /><span class="clip">{names}</span></span>
        {/if}
        </div>
          {#each items.slice(0, SHOWN) as t (t.id)}
            <button
              class="chip {tone(t)}"
              class:lifted={drag?.moved && drag.todo.id === t.id}
              title={t.dueTime ? `${t.dueTime} ${t.title}` : t.title}
              onpointerdown={(e) => dragStart(e, t)}
              onclick={(e) => (e.stopPropagation(), openTodo(t))}
            >
              {#if t.dueTime}<span class="at">{t.dueTime}</span>{/if}{t.title}
            </button>
          {/each}
          {#each later.slice(0, Math.max(0, SHOWN - items.length)) as t (t.id)}
            <span class="chip future" title={t.title}>{#if t.dueTime}<span class="at">{t.dueTime}</span>{/if}{t.title}</span>
          {/each}
          {#if rest > 0}
            <button class="more" onclick={(e) => (e.stopPropagation(), showAll(day))} title={t("看這天的全部待辦", "See everything on this day")}>{t(`還有 ${rest} 項`, `${rest} more`)}</button>
          {/if}
      </div>
    {/each}
  </div>

  <div class="day-head" bind:this={dayHead}>
    <h3>{longDate(selected)}</h3>
    <span>{dayDistance(selected, today)}</span>
  </div>
  {#each dayMarks as c (c.id)}
    <div class="day-mark"><Icon name="hourglass" size={14} stroke={1.5} />{c.title}{#if c.nth > 0}<small>{t(`${c.nth} 週年`, `${ordinal(c.nth)} anniversary`)}</small>{/if}</div>
  {/each}
  <QuickAdd bind:this={quickAdd} defaultDue={selected} />
  {#key selected}
    <TodoList
      todos={dayTodos}
      done={dayDone}
      {today}
      flat
      showDone={showDone || searching}
      ontoggledone={() => (showDone = !showDone)}
      emptyText={searching ? t("這天沒有符合的待辦", "No matching to-dos on this day") : t("這天沒有待辦", "Nothing due this day")}
    />
    {#if dayFuture.length}
      <div class="again">
        <h4>{t("到時候會再出現", "Repeats on this day")}</h4>
        {#each dayFuture as x (x.id)}
          <button onclick={() => (select(x.due!), (store.focus = x.id))} title={t("打開現在這一次", "Open the current one")}>
            <Icon name="repeat" size={13} stroke={1.5} /><span class="clip">{x.title}</span><small>{[x.dueTime, repeatLabel(x.repeat!, x.repeatOn ?? x.due!)].filter(Boolean).join(t("・", " · "))}</small>
          </button>
        {/each}
      </div>
    {/if}
  {/key}
</div>

{#if drag?.moved}
  <div class="ghost" style:left="{drag.x}px" style:top="{drag.y}px">{drag.todo.title}</div>
{/if}

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 4px 10px 10px;
  }
  h2 {
    margin: 0 auto 0 0;
    font-size: 16px;
    font-weight: 700;
  }
  .flip {
    display: grid;
    transform: scaleX(-1);
  }
  .today-btn {
    margin-left: 6px;
    height: 28px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid var(--line);
    font-size: 12.5px;
    color: var(--sub);
  }
  .today-btn:hover:not(:disabled) {
    background: var(--hover);
    color: var(--text);
  }
  .today-btn:disabled {
    opacity: 0.45;
  }
  .week,
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
  .week span {
    padding: 0 0 6px;
    text-align: center;
    font-size: 11.5px;
    font-weight: 700;
    color: var(--sub);
  }
  .week .weekend {
    color: var(--faint);
  }
  .grid {
    border-top: 1px solid var(--line);
    border-left: 1px solid var(--line);
    border-radius: 10px;
    overflow: hidden;
  }
  .cell {
    min-height: 96px;
    min-width: 0;
    padding: 4px 4px 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    border-right: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    transition: background 0.12s;
  }
  .cell:hover {
    background: var(--hover);
  }
  .cell.on {
    background: var(--accent-soft);
  }
  .cell.drop {
    background: var(--accent-soft);
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .cell.out .num,
  .cell.out .chip {
    opacity: 0.45;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 3px;
    min-width: 0;
  }
  .mark {
    display: flex;
    align-items: center;
    gap: 3px;
    min-width: 0;
    font-size: 11px;
    color: var(--accent);
  }
  .mark :global(svg) {
    flex: none;
  }
  .cell.out .mark {
    opacity: 0.45;
  }
  .day-mark {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px 12px;
    font-size: 13.5px;
    color: var(--accent);
  }
  .day-mark small {
    font-size: 12px;
    color: var(--sub);
  }
  .num {
    flex: none;
    align-self: flex-start;
    min-width: 24px;
    height: 24px;
    padding: 0 6px;
    border-radius: 999px;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    color: var(--sub);
  }
  .num.today {
    background: var(--accent);
    color: #fff;
    font-weight: 700;
  }
  /* 有時間的待辦，時間放在標題前面 */
  .chip .at {
    margin-right: 4px;
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
    color: var(--sub);
  }
  .chip {
    display: block;
    width: 100%;
    height: 20px;
    padding: 0 6px;
    border-radius: 5px;
    border-left: 2.5px solid var(--accent);
    background: var(--raised);
    box-shadow: 0 0 0 1px var(--line);
    font-size: 11.5px;
    line-height: 20px;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: grab;
  }
  .chip:hover {
    background: var(--bg2);
  }
  .chip.high,
  .chip.late {
    border-left-color: var(--warn);
  }
  .chip.late {
    color: var(--warn);
  }
  .chip.low,
  .chip.waiting {
    border-left-color: var(--ring);
    color: var(--sub);
  }
  .chip.done {
    border-left-color: var(--ring);
    color: var(--faint);
    text-decoration: line-through;
    cursor: pointer;
  }
  .chip.future {
    border-left-style: dashed;
    border-left-color: var(--ring);
    background: none;
    color: var(--faint);
    cursor: inherit;
  }
  .again {
    padding: 14px 10px 0;
  }
  .again h4 {
    margin: 0 0 4px;
    font-size: 12px;
    font-weight: 700;
    color: var(--sub);
  }
  .again button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: calc(100% + 20px);
    margin: 0 -10px;
    padding: 7px 10px;
    border-radius: 8px;
    font-size: 13px;
    color: var(--sub);
    text-align: left;
  }
  .again button:hover {
    background: var(--hover);
  }
  .again small {
    margin-left: auto;
    flex: none;
    font-size: 12px;
    color: var(--faint);
  }
  .chip.lifted {
    opacity: 0.35;
  }
  .more {
    padding: 0 6px;
    font-size: 11px;
    line-height: 18px;
    text-align: left;
    border-radius: 5px;
    color: var(--faint);
  }
  .more:hover {
    background: var(--hover);
    color: var(--accent);
  }
  .dragging,
  .dragging .chip {
    cursor: grabbing;
  }
  .ghost {
    position: fixed;
    z-index: 50;
    max-width: 180px;
    padding: 3px 10px;
    border-radius: 6px;
    background: var(--raised);
    box-shadow: var(--pop-shadow);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
    transform: translate(-50%, -130%);
  }
  .day-head {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 22px 10px 12px;
  }
  h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
  }
  .day-head span {
    font-size: 12.5px;
    color: var(--sub);
  }
</style>
