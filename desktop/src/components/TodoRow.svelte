<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { tick, untrack } from "svelte";
  import { fade, slide } from "svelte/transition";
  import { appendCheck, checkItems, checkProgress, continueCheck, toggleCheck } from "@deskdo/core/checklist";
  import { dueChoices, localDate, monthDay, postponeChoices, relativeDue, rowDue } from "@deskdo/core/dates";
  import { Draft, draftOf } from "@deskdo/core/draft";
  import { findLinks } from "@deskdo/core/findlinks";
  import { openLink } from "@deskdo/core/open";
  import { parseQuickAdd } from "@deskdo/core/quickadd";
  import type { Repeat } from "@deskdo/core/repeat";
  import { repeatChoices, repeatHint, repeatLabel, sameKind } from "@deskdo/core/repeatlabel";
  import RepeatDetail from "@deskdo/core/ui/RepeatDetail.svelte";
  import { focus } from "@deskdo/core/focus.svelte";
  import { store } from "@deskdo/core/store.svelte";
  import type { Todo, TodoPatch } from "@deskdo/core/types";
  import Icon from "./Icon.svelte";

  interface Props {
    todo: Todo;
    today: string;
    editing: boolean;
    onedit: (id: string | null) => void;
    /** 「更早完成的」：沒有同步到這台裝置，只能看備註、複製，或放回未完成 */
    old?: boolean;
  }
  let { todo, today, editing, onedit, old = false }: Props = $props();

  /** 勾選後先播完打勾動畫，再真的標記完成 */
  let checking = $state(false);
  let draftTitle = $state("");
  let draftNote = $state("");
  /** 期限、標籤、優先也先改在這裡，收合時才一起存（每按一下就送出、重新整理清單，手機上會卡） */
  let draftDue = $state<string | null>(null);
  /** 期限的時間；null 是一整天 */
  let draftTime = $state<string | null>(null);
  let draftTags = $state<string[]>([]);
  let draftPriority = $state<Todo["priority"]>("normal");
  let draftRepeat = $state<Repeat | null>(null);
  let titleInput = $state<HTMLInputElement>();
  let rowEl = $state<HTMLDivElement>();
  /** 展開的選單：tag = 選標籤，new = 新增下一步，link = 從現有的待辦挑一筆接在後面 */
  let panel = $state<"tag" | "new" | "link" | null>(null);
  let query = $state("");
  let panelInput = $state<HTMLInputElement>();

  const sending = $derived(todo.id.startsWith("tmp-"));
  const high = $derived(todo.priority === "high");
  const low = $derived(todo.priority === "low");
  const due = $derived(!todo.done && todo.due ? rowDue(todo.due, today, todo.dueTime, store.now) : null);
  const draftHigh = $derived(draftPriority === "high");
  const draftLow = $derived(draftPriority === "low");
  const checked = $derived(todo.done || checking);
  /** 備註裡有檢查清單時，顯示做到第幾項 */
  const progress = $derived(checkProgress(todo.note));
  /** 清單上直接展開檢查項目，不用打開編輯 */
  let ticking = $state(false);
  const items = $derived(progress && !todo.done ? checkItems(todo.note) : []);
  const upNext = $derived(items.find((c) => !c.done));
  const source = $derived(({ email: t("來自 Gmail", "From Gmail"), claude: t("由 AI 助理新增", "Added by AI assistant"), manual: t("手動新增", "Added manually") } as Record<string, string>)[todo.source] ?? "");
  const created = $derived(localDate(todo.createdAt));
  const next = $derived(todo.done ? undefined : store.nextOf.get(todo.id));
  /** 前一步還沒完成（平常不會顯示，搜尋時才看得到） */
  const waitingFor = $derived(store.waiting.has(todo.id) ? store.prevOf(todo) : undefined);

  /** 可以接在這一筆後面的待辦：排除自己、目前的下一步，以及它前面的步驟（會繞成圈） */
  const candidates = $derived.by(() => {
    if (panel !== "link") return [];
    const ancestors = new Set<string>();
    for (let p: Todo | undefined = todo; p; p = store.prevOf(p)) {
      if (ancestors.has(p.id)) break;
      ancestors.add(p.id);
    }
    const q = query.trim().toLowerCase();
    return store.allOpen
      .filter((t) => !ancestors.has(t.id) && t.id !== next?.id && !t.id.startsWith("tmp-"))
      .filter((t) => !q || t.title.toLowerCase().includes(q) || t.tags.some((g) => g.toLowerCase().includes(q)))
      .slice(0, 8);
  });

  const dueChips = $derived(dueChoices(today));

  // 打開編輯時載入草稿；收合時把標題、備註、期限、標籤、優先一起存回去
  let wasEditing = false;
  /** 草稿是從哪一筆載入的。這一列換成顯示別筆時（例如在步驟之間切換），不能把草稿存到別筆上 */
  let draftId: string | null = null;
  let draft: Draft | null = null;
  $effect(() => {
    const now = editing;
    untrack(() => {
      if (now && !wasEditing) {
        draftId = todo.id;
        draft = new Draft(todo);
        draftTitle = todo.title;
        draftNote = todo.note ?? "";
        draftDue = todo.due;
        draftTime = todo.dueTime;
        draftTags = [...todo.tags];
        draftPriority = todo.priority;
        draftRepeat = todo.repeat ?? null;
        panel = null;
        queueMicrotask(() => titleInput?.focus());
      } else if (!now && wasEditing) {
        commit();
      }
      wasEditing = now;
    });
  });
  // 編輯中這一列不見了（換頁、被同步拿掉）也要存
  $effect(() => () => {
    if (wasEditing) commit();
  });

  function patch(p: TodoPatch) {
    store.update(todo.id, p);
  }

  function commit() {
    if (draftId !== todo.id) return;
    const id = todo.id;
    saving = draft?.save({ title: draftTitle, note: draftNote, due: draftDue, dueTime: draftTime, tags: draftTags, priority: draftPriority, repeat: draftRepeat }, (p) => store.update(id, p));
  }
  /** 正在存的草稿 */
  let saving: Promise<void> | undefined;

  /** 用番茄鐘專注在這一筆上多久了 */
  const focused = $derived(editing ? focus.minutesOn(todo.id) : 0);

  let copying = $state(false);
  /** 複製這一筆，接著編輯新的 */
  async function duplicate() {
    if (copying) return;
    copying = true;
    const copy = await store.duplicate({ title: draftTitle, note: draftNote, due: draftDue, dueTime: draftTime, tags: draftTags, priority: draftPriority, repeat: draftRepeat });
    copying = false;
    if (copy && editing) onedit(copy.id);
  }

  async function toggle() {
    if (sending || checking) return;
    if (todo.done) {
      if (editing) {
        onedit(null);
        await tick();
        await saving;
      }
      store.reopen(todo);
      return;
    }
    checking = true;
    if (editing) onedit(null);
    // 剛改的先存好再完成：重複的待辦，下一次的內容是照雲端上的複製
    setTimeout(async () => {
      await saving;
      store.complete(todo);
    }, 380);
    // 送出失敗、項目被復原時，把打勾狀態還原
    setTimeout(() => (checking = false), 2000);
  }

  /** 「更早完成的」展開來看備註（不能改） */
  let reading = $state(false);

  /** 標題、備註裡的網址，編輯時列在備註下面可以點 */
  const links = $derived(editing ? findLinks(`${draftTitle}\n${draftNote}`) : reading ? findLinks(`${todo.title}\n${todo.note ?? ""}`) : []);

  // ---- 備註裡的檢查清單 ----
  const checks = $derived(checkItems(editing ? draftNote : null));
  let noteBox = $state<HTMLTextAreaElement>();

  async function addCheck() {
    draftNote = appendCheck(draftNote);
    await tick();
    noteBox?.focus();
    noteBox?.setSelectionRange(draftNote.length, draftNote.length);
  }

  /** 在檢查項目上按 Enter，下一行接著一個新的項目 */
  async function noteKey(e: KeyboardEvent) {
    if (e.key !== "Enter" || e.isComposing || e.shiftKey || !noteBox || noteBox.selectionStart !== noteBox.selectionEnd) return;
    const r = continueCheck(draftNote, noteBox.selectionStart);
    if (!r) return;
    e.preventDefault();
    draftNote = r.note;
    await tick();
    noteBox.setSelectionRange(r.caret, r.caret);
  }

  let dateInput = $state<HTMLInputElement>();
  function pickDate() {
    try {
      dateInput?.showPicker();
    } catch {
      dateInput?.focus();
    }
  }

  let timeInput = $state<HTMLInputElement>();
  function pickTime() {
    if (!store.canUseV6("time")) return;
    try {
      timeInput?.showPicker();
    } catch {
      timeInput?.focus();
    }
  }

  function setTime(v: string) {
    if (v && !store.canUseV6("time")) return;
    draftTime = v || null;
  }

  /** 延後：在列的下面展開幾個日子可以直接點 */
  let postponing = $state(false);
  const later = $derived(postponing ? postponeChoices(todo, today, store.now) : []);

  function postpone(day: string) {
    postponing = false;
    store.moveTo(todo, day);
  }

  function openEditor() {
    postponing = false;
    if (old) reading = !reading;
    else if (!sending) onedit(todo.id);
  }

  /** 照這一筆再新增一筆；完成的那筆留著 */
  async function again() {
    if (copying) return;
    copying = true;
    await store.duplicate({ ...draftOf(todo), due: null, dueTime: null, repeat: null }, true);
    copying = false;
  }

  /** 標籤清單：依資料夾排序，可以搜尋；搜尋的字不是現有標籤時，第一項是「新增」 */
  const tagQuery = $derived(panel === "tag" ? query.trim().replace(/^[#＃]/, "").trim() : "");
  const tagOptions = $derived.by(() => {
    if (panel !== "tag") return [];
    const q = tagQuery.toLowerCase();
    return store.orderedTags.filter((t) => !q || t.toLowerCase().includes(q));
  });
  const canCreateTag = $derived(!!tagQuery && !store.orderedTags.some((t) => t.toLowerCase() === tagQuery.toLowerCase()));

  function openTags() {
    panel = panel === "tag" ? null : "tag";
    query = "";
    queueMicrotask(() => panelInput?.focus());
  }

  /** 點一下加上，已經有的再點一下拿掉；選單保持打開，可以連續選好幾個 */
  function pickTag(tag: string) {
    if (draftTags.includes(tag)) {
      removeTag(tag);
    } else {
      if (draftTags.length && !store.canUseV6("tags")) return;
      draftTags = [...draftTags, tag];
    }
    query = "";
    panelInput?.focus();
  }

  function removeTag(tag: string) {
    draftTags = draftTags.filter((t) => t !== tag);
  }

  function tagKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === "Escape") panel = null;
    if (e.key === "Enter") {
      // Enter 只加不拿掉
      const exact = store.orderedTags.find((t) => t.toLowerCase() === tagQuery.toLowerCase());
      const tag = exact ?? (canCreateTag ? tagQuery : tagOptions.length === 1 ? tagOptions[0] : null);
      if (tag && !draftTags.includes(tag)) pickTag(tag);
      else query = "";
    }
  }

  function setPriority(p: Todo["priority"]) {
    if (p === "low" && !store.canUseLow()) return;
    draftPriority = p;
  }

  function startStep(mode: "new" | "link") {
    if (!store.canUseSteps()) return;
    panel = panel === mode ? null : mode;
    query = "";
    queueMicrotask(() => panelInput?.focus());
  }

  /** 新增下一步；可以用快速新增的語法（@期限、#標籤、!），沒寫標籤就沿用這一筆的 */
  async function addStep() {
    const step = parseQuickAdd(query, today);
    if (!step) return;
    if (step.priority === "low" && !store.canUseLow()) return;
    if (step.dueTime && !store.canUseV6("time")) return;
    if ((step.tags?.length ?? 0) > 1 && !store.canUseV6("tags")) return;
    if (step.repeat && !store.canUseRepeat(step.repeat)) return;
    const sent = query;
    query = "";
    panel = null;
    const created = await store.add({ ...(draftTags.length ? { tags: draftTags } : {}), ...step, afterId: todo.id });
    // 沒有存成功就把字放回來，除非已經在做別的
    if (!created && editing && !panel) {
      panel = "new";
      query = sent;
    }
  }

  function link(t: Todo) {
    store.update(t.id, { afterId: todo.id });
    panel = null;
  }

  function stepKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === "Escape") panel = null;
    if (e.key === "Enter") {
      if (panel === "new") addStep();
      else if (candidates.length === 1) link(candidates[0]);
    }
  }

  /**
   * 編輯中點到這一列的空白處（不是輸入框或按鈕）就收合；點到列外面由 TodoList 處理。
   * 按下時也要在空白處：在備註框拖曳選字、放開時剛好停在空白處，不算點擊。
   */
  let downOnBlank = false;
  const isBlank = (t: EventTarget | null) => !(t as HTMLElement | null)?.closest("input, textarea, button, select, label, a");

  function onRowClick(e: MouseEvent) {
    if (editing && downOnBlank && isBlank(e.target)) onedit(null);
  }

  function titleKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key !== "Enter" && e.key !== "Escape") return;
    if (e.key === "Escape") draftTitle = todo.title;
    onedit(null);
    // 焦點回到這一列，才能繼續用方向鍵移動
    tick().then(() => rowEl?.querySelector<HTMLElement>(".body")?.focus());
  }
</script>

{#snippet linkList()}
  <div class="links">
    {#each links as l (l.url)}
      <button onclick={() => openLink(l.url)} title={`${t("在瀏覽器打開", "Open in browser")}\n${l.url}`}><Icon name="open" size={12} stroke={1.5} /><span>{l.label}</span></button>
    {/each}
  </div>
{/snippet}

<!-- 鍵盤使用者用 Enter／Esc（標題輸入框）收合，所以點擊收合不需要對應的按鍵處理 -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="row" class:editing class:done={todo.done} class:sending class:low class:waiting={!!waitingFor} data-row={todo.id} bind:this={rowEl} onpointerdown={(e) => (downOnBlank = isBlank(e.target))} onclick={onRowClick}>
  <div class="line">
    <button
      class="chk"
      class:hi={high && !checked}
      class:on={checked}
      onclick={toggle}
      disabled={sending}
      aria-label={todo.done ? t(`標記「${todo.title}」為未完成`, `Mark "${todo.title}" as not done`) : t(`完成「${todo.title}」`, `Complete "${todo.title}"`)}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path class="ck" d="M2.5 6.3l2.3 2.3L9.6 3.6" />
      </svg>
    </button>

    {#if editing}
      <input
        class="title-input"
        bind:this={titleInput}
        bind:value={draftTitle}
        onkeydown={titleKey}
        onblur={commit}
        aria-label={t("標題", "Title")}
      />
    {:else}
      <!-- 左鍵、右鍵都會展開編輯 -->
      <button
        class="body"
        onclick={openEditor}
        oncontextmenu={(e) => {
          e.preventDefault();
          openEditor();
        }}
        disabled={sending}
      >
        <span class="title" class:struck={checked}>{todo.title}</span>
        {#if high || low || todo.tags.length || todo.source === "email" || todo.note || todo.done || todo.repeat || waitingFor}
          <span class="meta">
            {#if waitingFor}
              <span class="mi faint"><Icon name="link" size={12} stroke={1.5} />{t(`等「${waitingFor.title}」完成`, `After "${waitingFor.title}"`)}</span>
            {/if}
            {#if todo.done && todo.doneAt}
              <span>{t(`${monthDay(localDate(todo.doneAt) ?? today, today)} 完成`, `Done ${monthDay(localDate(todo.doneAt) ?? today, today)}`)}</span>
            {/if}
            {#if high && !todo.done}
              <span class="mi warn"><Icon name="flag" size={11} stroke={1.8} />{t("高優先", "High")}</span>
            {/if}
            {#if low && !todo.done}
              <span class="mi faint">{t("低優先", "Low")}</span>
            {/if}
            {#if todo.repeat && todo.due && !todo.done}
              <span class="mi"><Icon name="repeat" size={12} stroke={1.5} />{repeatLabel(todo.repeat, todo.repeatOn ?? todo.due)}</span>
            {/if}
            {#each todo.tags as tag (tag)}<span class="mi tagname" title="#{tag}"><span class="clip">#{tag}</span></span>{/each}
            {#if todo.source === "email"}<span class="mi"><Icon name="mail" size={12} stroke={1.5} />Gmail</span>{/if}
            {#if todo.note && !(progress && !todo.done)}<span class="mi" title={todo.note}><Icon name="note" size={12} stroke={1.5} />{t("備註", "Note")}</span>{/if}
          </span>
        {/if}
      </button>
      {#if !todo.done && !sending}
        <button class="del later" class:on={postponing} onclick={() => (postponing = !postponing)} aria-expanded={postponing} aria-label={t(`延後「${todo.title}」`, `Postpone "${todo.title}"`)} title={todo.due ? t("延後", "Postpone") : t("排期限", "Set a due date")}><Icon name="upcoming" size={15} stroke={1.5} /></button>
      {/if}
      {#if due}
        <!-- 點期限也會展開；鍵盤使用者用標題那顆按鈕 -->
        <button class="due {due.tone}" title={todo.dueTime ? `${todo.due} ${todo.dueTime}` : todo.due} tabindex="-1" onclick={openEditor} disabled={sending}>
          <span class="count">{due.count}</span>
          {#if due.date}<span class="date">{due.date}</span>{/if}
        </button>
      {/if}
      {#if todo.done && !old}
        <button class="del" onclick={() => store.remove(todo)} aria-label={t(`刪除「${todo.title}」`, `Delete "${todo.title}"`)} title={t("刪除", "Delete")}><Icon name="trash" size={14} stroke={1.5} /></button>
      {/if}
    {/if}
  </div>
  {#if reading}
    <div class="reading" transition:slide={{ duration: 130 }}>
      {#if todo.note}<p>{todo.note}</p>{:else}<p class="hint-none">{t("沒有備註", "No note")}</p>{/if}
      {#if links.length}{@render linkList()}{/if}
      <button class="pill" onclick={again} disabled={copying}>{t("再做一次（新增一筆一樣的）", "Do it again (add a new copy)")}</button>
    </div>
  {/if}
  {#if postponing && !editing}
    <div class="postpone" role="group" aria-label={t("延後到", "Postpone to")} transition:slide={{ duration: 130 }}>
      {#each later as c (c.value)}
        <button class="pill" onclick={() => postpone(c.value)}>{c.label}</button>
      {/each}
      <button class="pill" onclick={openEditor}>{t("其他日期…", "Other date…")}</button>
    </div>
  {/if}
  {#if progress && !todo.done && !editing}
    <button class="next steps-line" onclick={() => (ticking = !ticking)} aria-expanded={ticking} title={ticking ? t("收起檢查清單", "Hide the checklist") : t("展開檢查清單", "Show the checklist")}>
      <b>{progress.done}/{progress.total}</b>{upNext ? upNext.text : t("都做完了", "All done")}<span class="chev" class:down={ticking}><Icon name="chevron" size={10} stroke={1.8} /></span>
    </button>
    {#if ticking}
      <div class="checks inline" transition:slide={{ duration: 130 }}>
        {#each items as c (c.line)}
          <label class:did={c.done}><input type="checkbox" checked={c.done} disabled={sending} onchange={() => patch({ note: toggleCheck(todo.note ?? "", c.line) })} /><span>{c.text}</span></label>
        {/each}
      </div>
    {/if}
  {/if}
  {#if next && !editing}
    <button class="next" onclick={() => onedit(next.id)} title={t("編輯下一步", "Edit next step")}>
      ↳ {t("接著：", "Next: ")}{next.title}{next.due ? ` · ${relativeDue(next.due, today, next.dueTime)}` : ""}
    </button>
  {/if}

  {#if editing}
    <!-- 直接展開、只淡入：用 slide 的話，變成卡片的底色和陰影會跟著高度從上往下刷過去，看起來像閃一下 -->
    <div class="editor" in:fade={{ duration: 120 }}>
      <div class="field">
        <span class="ficon"><Icon name="calendar" size={14} stroke={1.5} /></span>
        {#each dueChips as c (c.label)}
          <button class="pill" class:on={draftDue === c.value} onclick={() => (draftDue = c.value)}>{c.label}</button>
        {/each}
        <!-- 沒有期限時，空的日期欄在手機上什麼都不顯示，所以蓋一顆「選擇日期」按鈕上去 -->
        <span class="date-wrap">
          <input
            bind:this={dateInput}
            type="date"
            class="pill date-input"
            class:empty={!draftDue}
            value={draftDue ?? ""}
            onchange={(e) => (draftDue = e.currentTarget.value || null)}
            aria-label={t("選擇日期", "Pick a date")}
          />
          {#if !draftDue}
            <button class="pill pick-date" onclick={pickDate} tabindex="-1">{t("選擇日期", "Pick a date")}</button>
          {/if}
        </span>
      </div>
      {#if draftDue}
        <!-- 有期限才能設時間；沒設時間就是一整天 -->
        <div class="field">
          <span class="ficon"><Icon name="upcoming" size={14} stroke={1.5} /></span>
          <button class="pill" class:on={!draftTime} onclick={() => setTime("")}>{t("整天", "All day")}</button>
          <span class="date-wrap">
            <input
              bind:this={timeInput}
              type="time"
              class="pill date-input"
              class:on={!!draftTime}
              class:empty={!draftTime}
              value={draftTime ?? ""}
              onchange={(e) => setTime(e.currentTarget.value)}
              aria-label={t("期限的時間", "Due time")}
            />
            {#if !draftTime}
              <button class="pill pick-date" onclick={pickTime} tabindex="-1">{t("指定時間", "Set time")}</button>
            {/if}
          </span>
        </div>
        <div class="field" role="group" aria-label={t("重複", "Repeat")}>
          <span class="ficon"><Icon name="repeat" size={14} stroke={1.5} /></span>
          {#each repeatChoices(draftDue) as r (r.label)}
            {@const on = sameKind(draftRepeat, r.value)}
            <button class="pill" class:on aria-pressed={on} onclick={() => !on && (!r.value || store.canUseRepeat(r.value)) && (draftRepeat = r.value)}>{r.label}</button>
          {/each}
          <RepeatDetail bind:repeat={draftRepeat} />
          {#if draftRepeat}<span class="hint">{repeatHint({ due: draftDue, repeat: draftRepeat }, todo, today)}</span>{/if}
        </div>
      {/if}
      <div class="field">
        <span class="ficon"><Icon name="hash" size={14} stroke={1.5} /></span>
        {#each draftTags as tag (tag)}
          <span class="pill on tag-on" title="#{tag}">
            <span class="clip">#{tag}</span>
            <button onclick={() => removeTag(tag)} aria-label={t(`移除標籤 ${tag}`, `Remove tag ${tag}`)}><Icon name="close" size={10} stroke={2} /></button>
          </span>
        {/each}
        <button class="pill" class:on={panel === "tag"} onclick={openTags}>{draftTags.length ? t("加標籤", "Add tag") : t("選擇標籤", "Choose tag")}</button>
      </div>
      {#if panel === "tag"}
        <div class="step-box" transition:slide={{ duration: 150 }}>
          <input
            class="step-input"
            bind:this={panelInput}
            bind:value={query}
            onkeydown={tagKey}
            placeholder={t("搜尋或新增標籤", "Search or create a tag")}
            aria-label={t("搜尋或新增標籤", "Search or create a tag")}
          />
          <div class="cands">
            {#if canCreateTag}
              <button class="cand" onclick={() => pickTag(tagQuery)}>
                <span class="ctitle"><Icon name="plus" size={11} stroke={1.8} /> {t(`新增標籤「${tagQuery}」`, `Create tag "${tagQuery}"`)}</span>
              </button>
            {/if}
            {#each tagOptions as tag (tag)}
              <button class="cand" class:cur={draftTags.includes(tag)} onclick={() => pickTag(tag)}>
                <span class="ctitle" title="#{tag}">#{tag}</span>
                {#if store.folderOf.get(tag)}<span class="ctag">{store.folderOf.get(tag)}</span>{/if}
                {#if draftTags.includes(tag)}<span class="ctag check">✓</span>{/if}
              </button>
            {:else}
              {#if !canCreateTag}<span class="none">{t("還沒有標籤，輸入名稱就能新增", "No tags yet, type a name to create one")}</span>{/if}
            {/each}
          </div>
        </div>
      {/if}
      <div class="field">
        <span class="ficon"><Icon name="flag" size={14} stroke={1.5} /></span>
        <button class="pill" class:warn-on={draftHigh} onclick={() => setPriority(draftHigh ? "normal" : "high")}>! {t("高優先", "High priority")}</button>
        <button class="pill" class:on={draftLow} onclick={() => setPriority(draftLow ? "normal" : "low")}>~ {t("低優先", "Low priority")}</button>
      </div>
      {#if !todo.done}
      <div class="field steps">
        <span class="ficon"><Icon name="link" size={14} stroke={1.5} /></span>
        {#if waitingFor}
          <button class="step-info" onclick={() => onedit(waitingFor.id)} title={t("編輯前一步", "Edit previous step")}>{t("前一步：", "Previous: ")}{waitingFor.title}</button>
          <button class="tbtn" onclick={() => patch({ afterId: null })}>{t("取消連接", "Unlink")}</button>
        {/if}
        {#if next}
          <button class="step-info" onclick={() => onedit(next.id)} title={t("編輯下一步", "Edit next step")}>{t("接著：", "Next: ")}{next.title}{next.due ? ` · ${relativeDue(next.due, today, next.dueTime)}` : ""}</button>
          <button class="tbtn" onclick={() => store.update(next.id, { afterId: null })}>{t("取消連接", "Unlink")}</button>
        {/if}
        <button class="pill" class:on={panel === "new"} onclick={() => startStep("new")}>
          <Icon name="plus" size={12} stroke={1.8} />{next ? t("插入下一步", "Insert next step") : t("新增下一步", "Add next step")}
        </button>
        <button class="pill" class:on={panel === "link"} onclick={() => startStep("link")}>
          <Icon name="link" size={12} stroke={1.6} />{t("連接已有待辦", "Link existing to-do")}
        </button>
      </div>
      {/if}
      {#if panel === "new" || panel === "link"}
        <div class="step-box" transition:slide={{ duration: 150 }}>
          <input
            class="step-input"
            bind:this={panelInput}
            bind:value={query}
            onkeydown={stepKey}
            placeholder={panel === "new" ? t("下一步要做什麼？例如：印預報 @週四", "What comes next? e.g. Print report @thu") : t("搜尋要接在後面的待辦", "Search for a to-do to follow this one")}
            aria-label={panel === "new" ? t("下一步", "Next step") : t("搜尋待辦", "Search to-dos")}
          />
          {#if panel === "link"}
            <div class="cands">
              {#each candidates as c (c.id)}
                <button class="cand" onclick={() => link(c)}>
                  <span class="ctitle">{c.title}</span>
                  {#if c.tags.length}<span class="ctag">{c.tags.map((t) => `#${t}`).join(" ")}</span>{/if}
                  {#if c.due}<span class="ctag">{relativeDue(c.due, today, c.dueTime)}</span>{/if}
                </button>
              {:else}
                <span class="none">{t("沒有符合的待辦", "No matching to-dos")}</span>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      {#if checks.length}
        <div class="checks">
          {#each checks as c (c.line)}
            <label class:did={c.done}><input type="checkbox" checked={c.done} onchange={() => (draftNote = toggleCheck(draftNote, c.line))} /><span>{c.text}</span></label>
          {/each}
        </div>
      {/if}
      <textarea class="note" bind:this={noteBox} placeholder={t("備註…", "Note…")} bind:value={draftNote} onkeydown={noteKey} onblur={commit} aria-label={t("備註", "Note")}></textarea>
      {#if links.length}{@render linkList()}{/if}
      <div class="foot">
        <span>{source}{created ? ` · ${t(`${monthDay(created, today)} 建立`, `Created ${monthDay(created, today)}`)}` : ""}</span>
        <span class="grow"></span>
        {#if !todo.done}
          <button class="tbtn" onclick={() => (onedit(null), focus.startWith({ id: todo.id, title: draftTitle.trim() || todo.title }))} title={t("用番茄鐘專注做這一筆", "Start a focus session on this")}><Icon name="timer" size={13} stroke={1.5} />{focused ? t(`專注（已 ${focused} 分鐘）`, `Focus (${focused} min so far)`) : t("專注", "Focus")}</button>
        {/if}
        <button class="tbtn" onclick={addCheck} title={t("在備註裡加一個可以打勾的項目（- [ ]）", "Add an item you can tick to the note (- [ ])")}><Icon name="plus" size={12} stroke={1.8} />{t("檢查項目", "Checklist item")}</button>
        <button class="tbtn" onclick={duplicate} disabled={copying} title={t("複製成新的一筆", "Make a copy of this to-do")}>{t("複製", "Duplicate")}</button>
        <button class="tbtn danger" onclick={() => store.remove(todo)}><Icon name="trash" size={13} stroke={1.5} />{t("刪除", "Delete")}</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .row {
    border-radius: 10px;
    transition: background 0.15s;
  }
  /* 展開、收起時底色、陰影直接換，不要動畫 */
  .row.editing {
    transition: none;
  }
  /* 只在有滑鼠時：觸控螢幕點過之後 :hover 會一直留著 */
  @media (hover: hover) {
    .row:not(.editing):hover {
      background: var(--hover);
    }
  }
  .row.editing {
    background: var(--raised);
    box-shadow: var(--card-shadow);
    margin: 6px 0 8px;
  }
  .row.sending {
    opacity: 0.55;
  }
  .line {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 9px 10px;
  }

  .chk {
    flex: none;
    width: 20px;
    height: 20px;
    margin-top: 1px;
    border-radius: 50%;
    border: 1.6px solid var(--ring);
    display: grid;
    place-items: center;
    transition: background 0.18s, border-color 0.18s;
  }
  .chk.hi {
    border-color: var(--warn);
  }
  .chk .ck {
    stroke: transparent;
    stroke-dasharray: 14;
    stroke-dashoffset: 14;
    transition: stroke-dashoffset 0.25s ease, stroke 0.15s;
  }
  .chk:not(:disabled):hover {
    border-color: var(--accent);
  }
  .chk:not(:disabled):hover .ck {
    stroke: var(--accent);
    stroke-dashoffset: 0;
    opacity: 0.6;
  }
  .chk.on {
    background: var(--accent);
    border-color: var(--accent);
    animation: pop 0.3s ease;
  }
  .row.done .chk.on {
    background: var(--ring);
    border-color: var(--ring);
    animation: none;
  }
  .chk.on .ck,
  .chk.on:hover .ck {
    stroke: var(--bg);
    stroke-dashoffset: 0;
    opacity: 1;
  }
  @keyframes pop {
    50% {
      transform: scale(1.18);
    }
  }

  .body {
    flex: 1;
    min-width: 0;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 3px;
    cursor: pointer;
  }
  .title {
    font-size: 14px;
    line-height: 1.45;
    word-break: break-word;
    transition: color 0.2s;
  }
  .title.struck {
    color: var(--faint);
    text-decoration: line-through;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    align-items: center;
    font-size: 11.5px;
    color: var(--sub);
  }
  .mi {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .mi.warn {
    color: var(--warn);
  }
  .mi.faint {
    color: var(--faint);
  }
  .due {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
    margin-top: 1px;
    white-space: nowrap;
  }
  .due .count {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--sub);
    font-variant-numeric: tabular-nums;
  }
  .due .date {
    font-size: 11px;
    color: var(--faint);
  }
  .due.soon .count {
    color: var(--accent);
  }
  .due.warn .count {
    color: var(--warn);
  }

  .del {
    flex: none;
    width: 26px;
    height: 26px;
    margin: -2px -4px -2px 0;
    display: grid;
    place-items: center;
    border-radius: 6px;
    color: var(--faint);
  }
  .del:hover {
    background: var(--hover);
    color: var(--warn);
  }
  .later:hover,
  .later.on {
    color: var(--accent);
  }
  .hint {
    flex-basis: 100%;
    padding-left: 26px;
    font-size: 12px;
    color: var(--sub);
  }
  .reading {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 0 10px 12px 40px;
  }
  .reading p {
    margin: 0;
    font-size: 12.5px;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--sub);
  }
  .reading .pill {
    background: var(--bg2);
  }
  .reading .hint-none {
    color: var(--faint);
  }
  .postpone {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 0 10px 10px 40px;
  }
  /* 有滑鼠時，移到那一列才出現；觸控螢幕一直都在 */
  @media (hover: hover) {
    .row:not(:hover) .del:not(:focus-visible, .on) {
      opacity: 0;
    }
  }

  /* 寬度跟著內容，右邊留白可以點擊收合 */
  .title-input {
    flex: 0 1 auto;
    field-sizing: content;
    min-width: 7em;
    max-width: 100%;
    margin: -3px 0 -3px -6px;
    padding: 2px 6px;
    font-size: 14px;
    line-height: 1.45;
    border: 0;
    border-radius: 6px;
    background: var(--bg2);
    outline: none;
  }
  .title-input:focus {
    box-shadow: 0 0 0 1.5px var(--accent);
  }
  .row.editing {
    cursor: default;
  }
  /* 還沒輪到的步驟（標籤頁、搜尋時才看得到） */
  .row.waiting .title {
    color: var(--faint);
  }
  .row.waiting .chk {
    border-style: dashed;
  }
  .row.low:not(.done) .title {
    color: var(--sub);
  }

  .editor {
    padding: 0 12px 12px 40px;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .field {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .ficon {
    color: var(--faint);
    width: 22px;
    margin-left: -28px;
    display: grid;
    place-items: center;
  }
  .date-input {
    border: 0;
    outline: none;
    cursor: pointer;
  }
  .date-wrap {
    position: relative;
    display: inline-flex;
  }
  /* 沒有期限：日期欄藏在「選擇日期」按鈕下面，日曆從這裡彈出 */
  .date-input.empty {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    pointer-events: none;
  }
  /* 對齊標題（勾選框 20px + 間距 10px + 列的左邊距 10px） */
  .next {
    display: block;
    max-width: calc(100% - 50px);
    margin: -7px 0 0 40px;
    padding: 0 0 8px;
    font-size: 11.5px;
    color: var(--faint);
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .steps-line b {
    margin-right: 6px;
    font-weight: 500;
    color: var(--sub);
    font-variant-numeric: tabular-nums;
  }
  .steps-line .chev {
    display: inline-block;
    margin-left: 5px;
    vertical-align: -1px;
    transition: transform 0.15s;
  }
  .steps-line .chev.down {
    transform: rotate(90deg);
  }
  .checks.inline {
    padding: 0 10px 10px 32px;
  }
  .next:hover {
    color: var(--accent);
  }
  .step-info:hover {
    text-decoration: underline;
  }
  .step-info {
    font-size: 12px;
    color: var(--accent);
    text-align: left;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .step-box {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: -3px;
  }
  .step-input {
    height: 30px;
    padding: 0 10px;
    font-size: 12.5px;
    border: 0;
    border-radius: 8px;
    background: var(--bg2);
    outline: none;
  }
  .step-input:focus {
    box-shadow: 0 0 0 1.5px var(--accent);
  }
  .cands {
    display: flex;
    flex-direction: column;
    max-height: 180px;
    overflow-y: auto;
  }
  .cand {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    padding: 4px 10px;
    border-radius: 6px;
    text-align: left;
    font-size: 12.5px;
  }
  .cand:hover {
    background: var(--hover);
  }
  .ctitle {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tag-on {
    max-width: 100%;
    padding-right: 4px;
  }
  .tag-on button {
    flex: none;
  }
  .tagname {
    max-width: 100%;
    min-width: 0;
  }
  .tag-on button {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    display: grid;
    place-items: center;
  }
  .tag-on button:hover {
    background: var(--hover);
  }
  .cand.cur .ctitle {
    color: var(--accent);
    font-weight: 500;
  }
  .ctag.check {
    color: var(--accent);
  }
  .ctag {
    flex: none;
    font-size: 11px;
    color: var(--faint);
  }
  .none {
    padding: 6px 10px;
    font-size: 12px;
    color: var(--faint);
  }
  .checks {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .checks label {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 3px 8px;
    border-radius: 6px;
    font-size: 12.5px;
    line-height: 1.45;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .checks label:hover {
    background: var(--hover);
  }
  .checks input {
    flex: none;
    margin: 0;
    accent-color: var(--accent);
    transform: translateY(2px);
  }
  .checks .did {
    color: var(--faint);
    text-decoration: line-through;
  }
  .note {
    font-size: 12.5px;
    line-height: 1.5;
    background: var(--bg2);
    border: 0;
    border-radius: 8px;
    padding: 8px 10px;
    resize: vertical;
    min-height: 54px;
    max-height: 260px;
    field-sizing: content;
    outline: none;
  }
  .note::placeholder {
    color: var(--faint);
  }
  .links {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    margin-top: -2px;
  }
  .links button {
    display: flex;
    align-items: baseline;
    gap: 6px;
    max-width: 100%;
    padding: 3px 8px;
    border-radius: 6px;
    font-size: 12px;
    line-height: 1.4;
    text-align: left;
    color: var(--accent);
  }
  .links button:hover {
    background: var(--hover);
    text-decoration: underline;
  }
  .links button :global(svg) {
    flex: none;
    transform: translateY(1.5px);
  }
  .links span {
    overflow-wrap: anywhere;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    font-size: 11.5px;
    color: var(--faint);
  }
  .grow {
    flex: 1;
  }
  .tbtn {
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: var(--sub);
  }
  .tbtn:hover {
    background: var(--hover);
    color: var(--text);
  }
  .tbtn.danger {
    color: var(--warn);
  }
</style>
