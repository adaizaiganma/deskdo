<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { slide } from "svelte/transition";
  import { checkItems, checkProgress, toggleCheck } from "@deskdo/core/checklist";
  import { localDate, monthDay, relativeDue, rowDue } from "@deskdo/core/dates";
  import { draftOf } from "@deskdo/core/draft";
  import { findLinks } from "@deskdo/core/findlinks";
  import { openLink } from "@deskdo/core/open";
  import { repeatLabel } from "@deskdo/core/repeatlabel";
  import { selection } from "@deskdo/core/select.svelte";
  import { store } from "@deskdo/core/store.svelte";
  import type { Todo } from "@deskdo/core/types";
  import { swipeAction, swipeAxis, swipeOffset } from "../lib/swipe";
  import { ui } from "../lib/ui.svelte";
  import Icon from "./Icon.svelte";

  /** 清單上的一筆：左邊勾選，點其他地方打開詳情；往右滑完成、往左滑延後 */
  /** old：「更早完成的」，沒有同步到這台裝置，不能打開詳情，點了只展開備註 */
  /** selectable：可以多選（長按開始） */
  let { todo, today, old = false, selectable = false }: { todo: Todo; today: string; old?: boolean; selectable?: boolean } = $props();

  /** 勾選後先播完打勾動畫，再真的標記完成 */
  let checking = $state(false);

  const sending = $derived(todo.id.startsWith("tmp-"));
  const high = $derived(todo.priority === "high" && !todo.done);
  const low = $derived(todo.priority === "low" && !todo.done);
  const due = $derived(!todo.done && todo.due ? rowDue(todo.due, today, todo.dueTime, store.now) : null);
  const checked = $derived(todo.done || checking);
  /** 備註裡有檢查清單時，顯示做到第幾項 */
  const progress = $derived(checkProgress(todo.note));
  /** 清單上直接展開檢查項目，不用打開詳情 */
  let ticking = $state(false);
  const items = $derived(progress && !todo.done ? checkItems(todo.note) : []);
  const upNext = $derived(items.find((c) => !c.done));
  const next = $derived(todo.done ? undefined : store.nextOf.get(todo.id));
  /** 前一步還沒完成（標籤頁、搜尋時才看得到） */
  const waitingFor = $derived(store.waiting.has(todo.id) ? store.prevOf(todo) : undefined);
  const doneOn = $derived(todo.done && todo.doneAt ? monthDay(localDate(todo.doneAt) ?? today, today) : "");
  const hasMeta = $derived(high || low || todo.tags.length > 0 || todo.source === "email" || (!!todo.note && !items.length) || !!doneOn || !!waitingFor || (!!todo.repeat && !todo.done));

  function toggle() {
    if (sending || checking) return;
    if (todo.done) {
      store.reopen(todo);
      return;
    }
    checking = true;
    setTimeout(() => store.complete(todo), 380);
    // 送出失敗、項目被復原時，把打勾狀態還原
    setTimeout(() => (checking = false), 2000);
  }

  /** 「更早完成的」展開來看備註（不能改） */
  let reading = $state(false);
  const links = $derived(reading ? findLinks(`${todo.title}\n${todo.note ?? ""}`) : []);
  let copying = $state(false);
  /** 照這一筆再新增一筆；完成的那筆留著 */
  async function again() {
    if (copying) return;
    copying = true;
    await store.duplicate({ ...draftOf(todo), due: null, dueTime: null, repeat: null }, true);
    copying = false;
  }

  // ---- 多選：長按開始，之後點整列都是選取 ----
  const picking = $derived(selectable && selection.on);
  const picked = $derived(picking && selection.has(todo.id));
  let hold: ReturnType<typeof setTimeout> | undefined;
  /** 長按放開時會再觸發一次 click，不要當成點擊 */
  let held = false;

  function holdStart(e: TouchEvent) {
    held = false;
    clearTimeout(hold);
    if (!selectable || picking || sending || e.touches.length !== 1) return;
    hold = setTimeout(() => {
      held = true;
      navigator.vibrate?.(15);
      selection.start(todo.id);
    }, 450);
  }
  const holdStop = () => clearTimeout(hold);
  $effect(() => holdStop);

  function pickClick(e: MouseEvent) {
    if (!held && !picking) return;
    e.preventDefault();
    e.stopPropagation();
    if (!held) selection.toggle(todo.id);
    held = false;
  }

  // ---- 左右滑（詳情頁裡也能做一樣的事，不能滑的人不會少功能） ----
  const swipable = $derived(!todo.done && !sending && !old && !picking);
  let start: { x: number; y: number } | null = null;
  let axis: "x" | "y" | null = null;
  let offset = $state(0);
  let dragging = $state(false);
  const action = $derived(swipeAction(offset));

  function touchStart(e: TouchEvent) {
    holdStart(e);
    start = swipable && !checking && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    axis = null;
  }
  function touchMove(e: TouchEvent) {
    // 手指會有一點抖動
    if (hold && start && Math.hypot(e.touches[0].clientX - start.x, e.touches[0].clientY - start.y) > 8) holdStop();
    if (!start) return;
    const dx = e.touches[0].clientX - start.x;
    axis ??= swipeAxis(dx, e.touches[0].clientY - start.y);
    if (axis !== "x") return;
    dragging = true;
    offset = swipeOffset(dx);
  }
  function touchEnd(e: TouchEvent) {
    holdStop();
    // 系統的返回手勢、第二根手指會變成 touchcancel，不算數
    const act = e.type === "touchend" && dragging ? action : null;
    start = null;
    dragging = false;
    offset = 0;
    if (act === "done") toggle();
    else if (act === "later") ui.postponing = todo.id;
  }
</script>

<div class="swipe" class:picking class:picked role="presentation" onclickcapture={pickClick} oncontextmenu={(e) => selectable && e.preventDefault()} ontouchstart={touchStart} ontouchmove={touchMove} ontouchend={touchEnd} ontouchcancel={touchEnd}>
{#if offset}
  <div class="under" class:later={offset < 0} class:ready={!!action} aria-hidden="true">
    <Icon name={offset > 0 ? "check" : "clock"} size={20} stroke={1.8} />{offset > 0 ? t("完成", "Done") : todo.due ? t("延後", "Postpone") : t("排期限", "Set date")}
  </div>
{/if}
<div class="item" class:dragging class:done={todo.done} class:sending class:low class:waiting={!!waitingFor} data-row={todo.id} style:transform={offset ? `translateX(${offset}px)` : null}>
  <button
    class="chk"
    onclick={toggle}
    disabled={sending}
    aria-label={todo.done ? t(`標記「${todo.title}」為未完成`, `Mark "${todo.title}" as not done`) : t(`完成「${todo.title}」`, `Complete "${todo.title}"`)}
  >
    <span class="ring" class:hi={high && !checked} class:on={checked}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path class="ck" d="M3 8.4l3.2 3.1L13 4.6" />
      </svg>
    </span>
  </button>
  <button class="body" onclick={() => (old ? (reading = !reading) : ui.openTodo(todo.id))} aria-expanded={old ? reading : undefined} disabled={sending}>
    <span class="text">
      <span class="title" class:struck={checked}>{todo.title}</span>
      {#if hasMeta}
        <span class="meta">
          {#if waitingFor}<span class="mi"><Icon name="link" size={13} />{t(`等「${waitingFor.title}」完成`, `After "${waitingFor.title}"`)}</span>{/if}
          {#if doneOn}<span>{t(`${doneOn} 完成`, `Done ${doneOn}`)}</span>{/if}
          {#if high}<span class="mi warn"><Icon name="flag" size={13} stroke={1.8} />{t("高優先", "High")}</span>{/if}
          {#if low}<span class="mi">{t("低優先", "Low")}</span>{/if}
          {#if todo.repeat && todo.due && !todo.done}<span class="mi"><Icon name="repeat" size={13} />{repeatLabel(todo.repeat, todo.repeatOn ?? todo.due)}</span>{/if}
          {#each todo.tags as tag (tag)}<span class="mi clip">#{tag}</span>{/each}
          {#if todo.source === "email"}<span class="mi"><Icon name="mail" size={13} />Gmail</span>{/if}
          {#if todo.note && !items.length}<span class="mi"><Icon name="note" size={13} />{t("備註", "Note")}</span>{/if}
        </span>
      {/if}
      {#if next}
        <span class="next clip">↳ {t("接著：", "Next: ")}{next.title}{next.due ? ` · ${relativeDue(next.due, today, next.dueTime)}` : ""}</span>
      {/if}
    </span>
    {#if due}
      <span class="due {due.tone}">
        <span class="count">{due.count}</span>
        {#if due.date}<span class="date">{due.date}</span>{/if}
      </span>
    {/if}
  </button>
</div>
{#if progress && items.length}
  <button class="steps-line" onclick={() => (ticking = !ticking)} aria-expanded={ticking}>
    <b>{progress.done}/{progress.total}</b><span class="clip">{upNext ? upNext.text : t("都做完了", "All done")}</span><span class="chev" class:up={ticking}><Icon name="chevronDown" size={16} /></span>
  </button>
  {#if ticking}
    <div class="checks" transition:slide={{ duration: 150 }}>
      {#each items as c (c.line)}
        <label class:did={c.done}><input type="checkbox" checked={c.done} disabled={sending} onchange={() => store.update(todo.id, { note: toggleCheck(todo.note ?? "", c.line) })} /><span>{c.text}</span></label>
      {/each}
    </div>
  {/if}
{/if}
{#if reading}
  <div class="reading" transition:slide={{ duration: 150 }}>
    <p>{todo.note || t("沒有備註", "No note")}</p>
    {#each links as l (l.url)}
      <button class="link" onclick={() => openLink(l.url)}><Icon name="link" size={16} /><span>{l.label}</span></button>
    {/each}
    <button class="pill" onclick={again} disabled={copying}>{t("再做一次（新增一筆一樣的）", "Do it again (add a new copy)")}</button>
  </div>
{/if}
</div>

<style>
  /* 上下捲還是交給瀏覽器，左右由上面的程式處理 */
  .swipe {
    position: relative;
    overflow: hidden;
    touch-action: pan-y;
  }
  /* 長按是多選，不要跳出選字 */
  .swipe {
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .picking .ring,
  .picking .ring.hi {
    border-radius: 6px;
    border-color: var(--ring);
  }
  .picked {
    --row-bg: var(--accent-container);
  }
  .picked .ring,
  .picked .ring.hi {
    background: var(--accent);
    border-color: var(--accent);
  }
  .picked .ring .ck {
    stroke: var(--bg);
    stroke-dashoffset: 0;
  }
  .under {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 20px;
    font-size: 14px;
    font-weight: 500;
    color: var(--sub);
    background: var(--hover);
  }
  .under.later {
    justify-content: flex-end;
  }
  .under.ready {
    background: var(--accent-container);
    color: var(--on-accent-container);
  }
  .item {
    position: relative;
    background: var(--row-bg, var(--bg));
    transition: transform 0.18s ease-out;
  }
  .item.dragging {
    transition: none;
  }
  .item {
    display: flex;
    align-items: flex-start;
    min-height: 64px;
    padding: 0 12px 0 4px;
  }
  .item.sending {
    opacity: 0.55;
  }
  .chk {
    flex: none;
    width: 48px;
    height: 56px;
    display: grid;
    place-items: center;
  }
  .ring {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 2px solid var(--ring);
    display: grid;
    place-items: center;
    transition: background 0.18s, border-color 0.18s;
  }
  .ring.hi {
    border-color: var(--warn);
  }
  .ring .ck {
    stroke: transparent;
    stroke-dasharray: 16;
    stroke-dashoffset: 16;
    transition: stroke-dashoffset 0.25s ease;
  }
  .ring.on {
    background: var(--accent);
    border-color: var(--accent);
    animation: pop 0.3s ease;
  }
  .item.done .ring.on {
    background: var(--faint);
    border-color: var(--faint);
    animation: none;
  }
  .ring.on .ck {
    stroke: var(--bg);
    stroke-dashoffset: 0;
  }
  .item.waiting .ring {
    border-style: dashed;
  }
  @keyframes pop {
    50% {
      transform: scale(1.18);
    }
  }
  .body {
    flex: 1;
    min-width: 0;
    min-height: 64px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 0;
    text-align: left;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .title {
    font-size: 16px;
    line-height: 1.4;
    word-break: break-word;
    transition: color 0.2s;
  }
  .title.struck {
    color: var(--faint);
    text-decoration: line-through;
  }
  .item.low .title,
  .item.waiting .title {
    color: var(--sub);
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 12px;
    font-size: 13px;
    color: var(--sub);
  }
  .mi {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    max-width: 100%;
  }
  .mi.warn {
    color: var(--warn);
  }
  .next {
    font-size: 13px;
    color: var(--faint);
  }
  .steps-line {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: 36px;
    margin-top: -6px;
    padding: 0 16px 6px 52px;
    font-size: 13px;
    color: var(--sub);
    background: var(--row-bg, var(--bg));
    text-align: left;
  }
  .steps-line b {
    font-variant-numeric: tabular-nums;
    font-weight: 500;
  }
  .steps-line .chev {
    display: grid;
    transition: transform 0.15s;
  }
  .steps-line .chev.up {
    transform: rotate(180deg);
  }
  .checks {
    padding: 0 16px 10px 52px;
    background: var(--row-bg, var(--bg));
  }
  .checks label {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    font-size: 15px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .checks input {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
  }
  .checks .did {
    color: var(--faint);
    text-decoration: line-through;
  }
  .reading {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 0 16px 14px 52px;
  }
  .reading p {
    margin: 0;
    font-size: 14px;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--sub);
  }
  .reading .link {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    font-size: 14px;
    text-align: left;
    overflow-wrap: anywhere;
    color: var(--accent);
  }
  .due {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    white-space: nowrap;
  }
  .count {
    font-size: 13px;
    font-weight: 700;
    color: var(--sub);
  }
  .date {
    font-size: 12px;
    color: var(--sub);
  }
  .due.soon .count {
    color: var(--accent);
  }
  .due.warn .count {
    color: var(--warn);
  }
</style>
