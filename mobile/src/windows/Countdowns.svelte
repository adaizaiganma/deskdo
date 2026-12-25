<script lang="ts">
  import { i18n, ordinal, plural, t } from "@deskdo/core/i18n.svelte";
  import { copyText } from "@deskdo/core/clipboard";
  import { countdowns, countdownsText, parseCountdowns, resolve, type Countdown } from "@deskdo/core/countdowns.svelte";
  import { addDays, dayDistance, diffDays, fullDate, shiftDays, spanText } from "@deskdo/core/dates";
  import { onNewDay } from "@deskdo/core/newday.svelte";
  import { store } from "@deskdo/core/store.svelte";
  import { toast } from "@deskdo/core/toast.svelte";
  import Fab from "../components/Fab.svelte";
  import Icon from "../components/Icon.svelte";
  import Sheet from "../components/Sheet.svelte";
  import TopBar from "../components/TopBar.svelte";

  /** 倒數日和日期計算 */
  let { today, onmenu }: { today: string; onmenu: () => void } = $props();

  const items = $derived(
    countdowns.list
      .map((c) => resolve(c, today))
      // 還沒到的（越近越前面），接著是已經過了的（越近越前面）
      .sort((a, b) => ((a.n >= 0) !== (b.n >= 0) ? (a.n >= 0 ? -1 : 1) : Math.abs(a.n) - Math.abs(b.n))),
  );
  const nearest = $derived(items.find((c) => c.n >= 0));

  // ---- 新增、編輯（底部面板） ----
  /** id 為 null 是新增 */
  let form = $state<{ id: string | null; title: string; date: string; yearly: boolean; pinned: boolean } | null>(null);

  function openNew(date = addDays(store.today, 30)) {
    form = { id: null, title: "", date, yearly: false, pinned: true };
  }

  function openEdit(c: Countdown) {
    form = { id: c.id, title: c.title, date: c.date, yearly: c.yearly, pinned: c.pinned !== false };
  }

  function save() {
    if (!form) return;
    const title = form.title.trim();
    if (!title || !form.date) return;
    if (form.id) {
      countdowns.update(form.id, { title, date: form.date, yearly: form.yearly });
      countdowns.setPinned(form.id, form.pinned);
    } else {
      countdowns.add({ title, date: form.date, yearly: form.yearly, pinned: form.pinned });
    }
    form = null;
  }

  function remove() {
    if (!form?.id) return;
    const index = countdowns.list.findIndex((x) => x.id === form!.id);
    const old = countdowns.list[index];
    form = null;
    if (!old) return;
    countdowns.remove(old.id);
    toast.show(t(`已刪除「${old.title}」`, `Deleted "${old.title}"`), { undo: () => countdowns.restore(old, index) });
  }

  function formKey(e: KeyboardEvent) {
    if (!e.isComposing && e.key === "Enter") save();
  }

  // ---- 搬到別台裝置：複製成文字、貼上文字匯入 ----
  let importing = $state(false);
  let importText = $state("");
  const found = $derived(importing ? parseCountdowns(importText, today) : []);

  async function copyAll() {
    const n = countdowns.list.length;
    if (await copyText(countdownsText(countdowns.list))) toast.show(t(`已複製 ${n} 個倒數日，在另一台裝置的倒數日頁面按「匯入」貼上`, `Copied ${plural(n, "countdown")}. On the other device, open Countdowns and paste under Import`));
    else toast.error(t("沒辦法複製", "Couldn't copy"));
  }

  function runImport() {
    const n = countdowns.import(found);
    toast.show(n ? t(`已加入 ${n} 個倒數日`, `Added ${plural(n, "countdown")}`) : t("這些倒數日都已經有了", "You already have all of these"));
    importing = false;
    importText = "";
  }

  // ---- 日期計算 ----
  let mode = $state<"diff" | "add">("diff");
  let from = $state(store.today);
  let to = $state(addDays(store.today, 100));
  let base = $state(store.today);
  let sign = $state<1 | -1>(1);
  let amount = $state(100);
  // 開著過了午夜：還停在「今天」的跟著換
  onNewDay((was, now) => {
    if (from === was) from = now;
    if (base === was) base = now;
  });

  const diff = $derived(from && to ? diffDays(from, to) : null);
  const added = $derived(base && Number.isFinite(amount) ? shiftDays(base, sign * Math.trunc(amount)) : null);

  function weeks(n: number): string {
    const a = Math.abs(n);
    if (a < 7) return "";
    const w = Math.floor(a / 7);
    if (i18n.en) return [plural(w, "week"), a % 7 && plural(a % 7, "day")].filter(Boolean).join(" ");
    return `${w} 週${a % 7 ? ` ${a % 7} 天` : ""}`;
  }
</script>

<div class="page">
  <TopBar title={t("倒數日", "Countdowns")} lead="menu" onlead={onmenu} />

  <div class="scroll">
    {#if nearest}
      <button class="hero" onclick={() => openEdit(nearest)}>
        <span class="htext">
          <span class="hlabel">{t("最近的一個", "Next up")}</span>
          <span class="htitle clip">{nearest.title}</span>
          <span class="hdate">{fullDate(nearest.target)}</span>
        </span>
        {#if nearest.n === 0}
          <b class="hnow">{t("就是今天", "Today")}</b>
        {:else}
          <span class="hnum"><b>{nearest.n}</b>{t("天", nearest.n === 1 ? " day" : " days")}</span>
        {/if}
      </button>
    {/if}

    {#if items.length}
      <h2 class="section">{t("全部", "All")} · {items.length}</h2>
      <div class="cards">
        {#each items as c (c.id)}
          {@const onHome = c.pinned !== false}
          <div class="card" class:past={c.n < 0}>
            <button class="cbody" onclick={() => openEdit(c)} aria-label={t(`編輯「${c.title}」`, `Edit "${c.title}"`)}>
              <span class="ctext">
                <span class="ctitle clip">{c.title}</span>
                <span class="csub">{fullDate(c.target)}{c.yearly ? ` · ${t("每年", "Yearly")}${c.nth > 0 ? ` · ${t(`${c.nth} 週年`, `${ordinal(c.nth)} anniversary`)}` : ""}` : ""}</span>
              </span>
              <span class="cnum">
                {#if c.n === 0}
                  <b class="now">{t("今天", "Today")}</b>
                {:else}
                  {#if i18n.en}
                    <span><b>{Math.abs(c.n)}</b> {Math.abs(c.n) === 1 ? "day" : "days"}</span>
                    <small>{c.n > 0 ? "left" : "ago"}</small>
                  {:else}
                    <small>{c.n > 0 ? "還有" : "已經過了"}</small>
                    <span><b>{Math.abs(c.n)}</b>天</span>
                  {/if}
                {/if}
              </span>
            </button>
            <button
              class="pin"
              class:on={onHome}
              aria-pressed={onHome}
              aria-label={onHome ? t(`從主頁拿掉「${c.title}」`, `Remove "${c.title}" from home`) : t(`把「${c.title}」顯示在主頁`, `Show "${c.title}" on home`)}
              onclick={() => countdowns.setPinned(c.id, !onHome)}
            >
              <Icon name="pin" size={22} fill={onHome} />
            </button>
          </div>
        {/each}
      </div>
      <p class="note"><Icon name="pin" size={16} />{store.supportsV11 ? t("釘選的倒數日會顯示在主頁", "Pinned countdowns show on home") : t("釘選的倒數日會顯示在主頁 · 更新雲端後會和其他裝置同步", "Pinned countdowns show on home · update your cloud to sync them")}</p>
    {:else}
      <p class="empty">{t("還沒有倒數日。按右下角的「新增倒數」，例如考試、生日、紀念日。", "No countdowns yet. Tap New countdown at the bottom right, for an exam, a birthday or an anniversary.")}</p>
    {/if}

    <div class="move">
      {#if countdowns.list.length}<button class="text-btn" onclick={copyAll}>{t("複製全部", "Copy all")}</button>{/if}
      <button class="text-btn" onclick={() => (importing = true)}>{t("匯入", "Import")}</button>
    </div>

    <section class="calc">
      <div class="calc-head">
        <h2>{t("日期計算", "Date calculator")}</h2>
        <div class="seg" role="tablist">
          <button role="tab" aria-selected={mode === "diff"} class:on={mode === "diff"} onclick={() => (mode = "diff")}>{t("相差幾天", "Days between")}</button>
          <button role="tab" aria-selected={mode === "add"} class:on={mode === "add"} onclick={() => (mode = "add")}>{t("加減天數", "Add or subtract")}</button>
        </div>
      </div>

      {#if mode === "diff"}
        <div class="row">
          <label class="pair"><span>{t("從", "From")}</span><input class="input" type="date" bind:value={from} /></label>
          <label class="pair"><span>{t("到", "To")}</span><input class="input" type="date" bind:value={to} /></label>
        </div>
        {#if diff !== null}
          <div class="result">
            <span class="big">{#if i18n.en}<b>{Math.abs(diff)}</b><small>{Math.abs(diff) === 1 ? "day" : "days"} apart</small>{:else}<small>相差</small><b>{Math.abs(diff)}</b><small>天</small>{/if}</span>
            <span class="rsub">{[weeks(diff), spanText(from, to)].filter(Boolean).join(" · ") || (diff === 0 ? t("同一天", "Same day") : "")}</span>
            <button class="text-btn" onclick={() => openNew(to)}><Icon name="plus" size={16} stroke={1.8} />{t("存成倒數日", "Save as countdown")}</button>
          </div>
        {/if}
      {:else}
        <div class="row">
          <input class="input" type="date" bind:value={base} aria-label={t("日期", "Date")} />
          <div class="seg small">
            <button class:on={sign === 1} onclick={() => (sign = 1)} aria-label={t("往後", "Later")}>＋</button>
            <button class:on={sign === -1} onclick={() => (sign = -1)} aria-label={t("往前", "Earlier")}>－</button>
          </div>
          <input class="input num" type="number" min="0" inputmode="numeric" bind:value={amount} aria-label={t("天數", "Days")} />
          <span class="unit">{t("天", "days")}</span>
        </div>
        {#if added}
          <div class="result">
            <span class="big"><b class="date-big">{fullDate(added)}</b></span>
            <span class="rsub">{added === today ? t("就是今天", "Today") : dayDistance(added, today)}</span>
            <button class="text-btn" onclick={() => openNew(added)}><Icon name="plus" size={16} stroke={1.8} />{t("存成倒數日", "Save as countdown")}</button>
          </div>
        {/if}
      {/if}
    </section>
  </div>

  <Fab label={t("新增倒數", "New countdown")} onclick={() => openNew()} />
</div>

{#if importing}
  <Sheet label={t("匯入倒數日", "Import countdowns")} onclose={() => (importing = false)}>
    <h2>{t("匯入倒數日", "Import countdowns")}</h2>
    <!-- svelte-ignore a11y_autofocus -->
    <textarea class="import" bind:value={importText} rows="6" autofocus placeholder={t("一行一個，例如：\n期末考 2027-01-12\n生日 2005-03-04 每年", "One per line, e.g.\nFinals 2027-01-12\nBirthday 2005-03-04 yearly")} aria-label={t("要匯入的倒數日", "Countdowns to import")}></textarea>
    <div class="actions">
      <span class="grow"></span>
      <button class="text-btn" onclick={() => (importing = false)}>{t("取消", "Cancel")}</button>
      <button class="primary" onclick={runImport} disabled={!found.length}>{found.length ? t(`加入 ${found.length} 個`, `Add ${found.length}`) : t("加入", "Add")}</button>
    </div>
  </Sheet>
{/if}

{#if form}
  <Sheet label={form.id ? t("編輯倒數日", "Edit countdown") : t("新增倒數日", "New countdown")} onclose={() => (form = null)}>
    <h2>{form.id ? t("編輯倒數日", "Edit countdown") : t("新增倒數日", "New countdown")}</h2>
    <label class="field">
      <span class="flabel">{t("名稱", "Name")}</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input bind:value={form.title} onkeydown={formKey} placeholder={t("例如：期末考、生日", "e.g. Finals, Birthday")} enterkeyhint="done" autofocus={!form.id} />
    </label>
    <label class="field">
      <span class="flabel">{t("日期", "Date")}</span>
      <input type="date" bind:value={form.date} />
    </label>
    <label class="switch-row">
      <span><span class="sw-title">{t("每年重複", "Repeat yearly")}</span><span class="sw-sub">{t("生日、紀念日：倒數到下一次的這一天", "Birthdays and anniversaries: counts down to the next one")}</span></span>
      <input type="checkbox" role="switch" class="switch" bind:checked={form.yearly} />
    </label>
    <label class="switch-row">
      <span class="sw-title">{t("顯示在主頁", "Show on home")}</span>
      <input type="checkbox" role="switch" class="switch" bind:checked={form.pinned} />
    </label>
    <div class="actions">
      {#if form.id}<button class="text-btn danger" onclick={remove}><Icon name="trash" size={18} />{t("刪除", "Delete")}</button>{/if}
      <span class="grow"></span>
      <button class="text-btn" onclick={() => (form = null)}>{t("取消", "Cancel")}</button>
      <button class="primary" onclick={save} disabled={!form.title.trim() || !form.date}>{form.id ? t("儲存", "Save") : t("新增", "Add")}</button>
    </div>
  </Sheet>
{/if}

<style>
  .move {
    display: flex;
    justify-content: flex-end;
    padding: 4px 12px 0;
  }
  .import {
    width: 100%;
    padding: 12px 14px;
    border: 0;
    border-radius: 12px;
    background: var(--c-highest);
    font: inherit;
    font-size: 15px;
    line-height: 1.6;
    color: var(--text);
    resize: none;
    outline: none;
  }
  .page {
    flex: 1;
    min-height: 0;
    position: relative;
    display: flex;
    flex-direction: column;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 96px;
  }
  .hero {
    width: calc(100% - 32px);
    margin: 4px 16px 0;
    padding: 20px;
    border-radius: 28px;
    background: var(--accent-container);
    color: var(--on-accent-container);
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    text-align: left;
  }
  .htext {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .hlabel,
  .hdate {
    font-size: 13px;
  }
  .htitle {
    font-size: 22px;
    font-weight: 700;
  }
  .hnum {
    flex: none;
    display: flex;
    align-items: baseline;
    gap: 4px;
    font-size: 15px;
  }
  .hnum b {
    font-size: 60px;
    line-height: 1;
  }
  .hnow {
    font-size: 26px;
  }
  .section {
    margin: 0;
    padding: 20px 20px 8px;
    font-size: 14px;
    font-weight: 700;
  }
  .cards {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0 16px;
  }
  .card {
    display: flex;
    align-items: center;
    border-radius: 20px;
    background: var(--c);
  }
  .cbody {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 4px 12px 18px;
    text-align: left;
  }
  .ctext {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .ctitle {
    font-size: 16px;
    font-weight: 500;
  }
  .csub {
    font-size: 13px;
    color: var(--sub);
  }
  .cnum {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    font-size: 13px;
    color: var(--sub);
  }
  .cnum b {
    font-size: 26px;
    font-weight: 700;
    margin-right: 3px;
    color: var(--accent);
  }
  .card.past .cnum b {
    color: var(--text);
  }
  .cnum b.now {
    font-size: 20px;
    color: var(--warn);
  }
  .pin {
    flex: none;
    width: 48px;
    height: 48px;
    margin-right: 6px;
    border-radius: 24px;
    display: grid;
    place-items: center;
    color: var(--faint);
  }
  .pin.on {
    color: var(--accent);
  }
  .note {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    padding: 12px 20px 0;
    font-size: 13px;
    color: var(--sub);
  }
  .empty {
    margin: 0;
    padding: 32px 24px 8px;
    text-align: center;
    font-size: 14px;
    line-height: 1.7;
    color: var(--sub);
  }
  .calc {
    margin: 24px 16px 0;
    padding: 16px;
    border-radius: 20px;
    background: var(--c);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .calc-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .calc h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
  }
  .seg {
    display: inline-flex;
    height: 36px;
    border: 1px solid var(--faint);
    border-radius: 18px;
    overflow: hidden;
  }
  .seg button {
    padding: 0 14px;
    font-size: 13px;
    font-weight: 500;
  }
  .seg button + button {
    border-left: 1px solid var(--faint);
  }
  .seg button.on {
    background: var(--sel);
    color: var(--on-sel);
  }
  .seg.small button {
    width: 40px;
    padding: 0;
    font-size: 16px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .pair {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    color: var(--sub);
  }
  .input {
    height: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: 12px;
    background: var(--c-highest);
    font-size: 15px;
    outline: none;
  }
  .input.num {
    width: 90px;
  }
  .unit {
    font-size: 14px;
    color: var(--sub);
  }
  .result {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }
  .big {
    display: flex;
    align-items: baseline;
    gap: 4px;
  }
  .big b {
    font-size: 32px;
    font-weight: 700;
    color: var(--accent);
  }
  .big b.date-big {
    font-size: 20px;
  }
  .big small,
  .rsub {
    font-size: 13px;
    color: var(--sub);
  }
  .result .text-btn {
    margin-left: -12px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 12px;
    padding: 8px 16px 10px;
    border-radius: 12px 12px 0 0;
    background: var(--c-highest);
    border-bottom: 2px solid var(--accent);
  }
  .flabel {
    font-size: 12px;
    color: var(--accent);
  }
  .field input {
    border: 0;
    outline: 0;
    background: none;
    padding: 0;
    font-size: 17px;
  }
  .field input::placeholder {
    color: var(--faint);
  }
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 56px;
    padding: 4px 4px;
  }
  .switch-row > span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .sw-title {
    font-size: 16px;
  }
  .sw-sub {
    font-size: 13px;
    color: var(--sub);
  }
  .switch {
    appearance: none;
    flex: none;
    position: relative;
    width: 52px;
    height: 32px;
    margin: 0;
    border-radius: 16px;
    border: 2px solid var(--faint);
    background: var(--c-highest);
    transition: background 0.2s, border-color 0.2s;
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 6px;
    left: 6px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--faint);
    transition: transform 0.2s, width 0.2s, height 0.2s, top 0.2s, left 0.2s, background 0.2s;
  }
  .switch:checked {
    background: var(--accent);
    border-color: var(--accent);
  }
  .switch:checked::after {
    top: 2px;
    left: 2px;
    width: 24px;
    height: 24px;
    transform: translateX(20px);
    background: var(--on-accent);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 16px;
  }
  .grow {
    flex: 1;
  }
</style>
