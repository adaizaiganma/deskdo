<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { onMount } from "svelte";
  import { relativeDue } from "@deskdo/core/dates";
  import { pasted, prepare } from "@deskdo/core/pasted.svelte";
  import { parseSteps } from "@deskdo/core/quickadd";
  import { repeatLabel } from "@deskdo/core/repeatlabel";
  import { store } from "@deskdo/core/store.svelte";
  import { acceptSuggestion, suggest } from "@deskdo/core/suggest";
  import { unsent } from "@deskdo/core/unsent.svelte";
  import { ui } from "../lib/ui.svelte";
  import Icon from "./Icon.svelte";
  import Sheet from "./Sheet.svelte";

  /** 新增待辦的底部面板：輸入時用快速新增的語法（#標籤 @期限 ! ~ >），下面即時顯示解析的結果 */
  interface Props {
    /** 沒有輸入 #標籤 時使用（例如目前所在的標籤頁） */
    defaultTag?: string | null;
    /** 沒有輸入 @期限 時使用（例如日曆上選的那一天） */
    defaultDue?: string | null;
    onclose: () => void;
  }
  let { defaultTag = null, defaultDue = null, onclose }: Props = $props();

  // 字放在 unsent 裡：不小心點到外面關掉面板，下次打開還在；按「取消」才丟掉
  const text = $derived(unsent.text);
  let input = $state<HTMLInputElement>();

  // 只寫時間沒寫日期時，放在預設的那天（沒有的話是今天）
  const steps = $derived(parseSteps(text, store.today, defaultDue ?? store.today));
  const parsed = $derived(steps?.[0] ?? null);
  const tags = $derived(parsed?.tags ?? (defaultTag ? [defaultTag] : []));
  const due = $derived(parsed?.due ?? defaultDue);

  /** 正在輸入的 #標籤 或 @期限，下面列出可以點的建議 */
  const suggestions = $derived(suggest(text, store.orderedTags));

  const tokens = [
    { sym: "#", get label() { return t("標籤", "tag"); }, insert: "#" },
    { sym: "@", get label() { return t("期限", "due"); }, insert: "@" },
    { sym: "!", get label() { return t("高優先", "high"); }, insert: "! " },
    { sym: "~", get label() { return t("低優先", "low"); }, insert: "~ " },
    { sym: ">", get label() { return t("下一步", "next step"); }, insert: "> " },
  ];

  onMount(() => input?.focus());

  function insert(tok: string) {
    unsent.text = (text && !/\s$/.test(text) ? `${text} ` : text) + tok;
    input?.focus();
  }

  function complete(value: string) {
    unsent.text = acceptSuggestion(text, value);
    input?.focus();
  }

  /** 點建議、語法按鈕時不要讓輸入框失去焦點（鍵盤會收起來又跳出來） */
  function keep(e: PointerEvent) {
    e.preventDefault();
  }

  async function submit() {
    // 雲端還不支援時保留輸入內容，提示先更新
    const filled = prepare(text, { tag: defaultTag, due: defaultDue });
    if (!filled) return;
    const sent = text;
    const note = unsent.note;
    if (note) filled[0] = { ...filled[0], note: [filled[0].note, note].filter(Boolean).join("\n") };
    const retry = { tag: defaultTag, due: defaultDue };
    discard();
    // 沒有存成功（例如離線）就帶著打好的字重新打開，除非已經在新增下一筆
    if ((await store.addSteps(filled)) || ui.adding || unsent.text) return;
    unsent.text = sent;
    unsent.note = note;
    ui.add(retry);
  }

  /** 關掉面板，不留打到一半的字 */
  function discard() {
    unsent.text = "";
    unsent.note = "";
    pasted.clear();
    onclose();
  }

  function onKey(e: KeyboardEvent) {
    // 中文輸入法選字時按 Enter 不要送出
    if (e.isComposing) return;
    if (e.key === "Enter") submit();
  }
</script>

<Sheet label={t("新增待辦", "Add a to-do")} {onclose}>
  <h2>{t("新增待辦", "Add a to-do")}</h2>
  <label class="field">
    <span class="flabel">{t("待辦內容", "To-do")}</span>
    <input
      bind:this={input}
      bind:value={unsent.text}
      onkeydown={onKey}
      onpaste={(e) => pasted.catch(e)}
      placeholder={t("例如：期中考 #電子學 @10/22 10:10 !", "e.g. Midterm #physics @10/22 10:10 !")}
      enterkeyhint="send"
      autocomplete="off"
    />
  </label>

  {#if pasted.lines}
    {@const n = pasted.lines.length}
    <ol class="pasted">
      {#each pasted.lines as line, i (i)}<li>{line}</li>{/each}
    </ol>
    {#if pasted.cut}<p class="cut">{t(`一次最多 ${n} 行，後面 ${pasted.cut} 行沒有收進來`, `Up to ${n} lines at a time; the last ${pasted.cut} were left out`)}</p>{/if}
    <div class="actions">
      <button class="text-btn" onclick={() => (pasted.join(), input?.focus())} disabled={pasted.busy}>{t("合成一筆", "Join into one")}</button>
      <button class="primary" onclick={async () => (await pasted.addAll({ tag: defaultTag, due: defaultDue })) && !unsent.text && onclose()} disabled={pasted.busy}>{pasted.busy ? t("新增中…", "Adding…") : t(`一行一筆，新增 ${n} 筆`, `Add ${n}, one per line`)}</button>
    </div>
  {:else}
  <div class="chips" aria-live="polite">
    {#if steps && steps.length > 1}
      <span class="chip strong clip">{t(`${steps.length} 個步驟：`, `${steps.length} steps: `)}{steps.map((s) => s.title).join(" → ")}</span>
    {:else if parsed}
      <span class="chip strong clip">{parsed.title}</span>
    {/if}
    {#if due}<span class="chip accent"><Icon name="calendar" size={16} />{relativeDue(due, store.today, parsed?.dueTime ?? null)}</span>{/if}
    {#if parsed?.repeat && due}<span class="chip accent"><Icon name="repeat" size={16} />{repeatLabel(parsed.repeat, due)}</span>{/if}
    {#each tags as tag (tag)}<span class="chip clip">#{tag}</span>{/each}
    {#if parsed?.priority === "high"}<span class="chip warn"><Icon name="flag" size={14} stroke={1.8} />{t("高優先", "High priority")}</span>{/if}
    {#if parsed?.priority === "low"}<span class="chip">{t("低優先", "Low priority")}</span>{/if}
  </div>

  {#if unsent.note}
    <div class="note">
      <Icon name="note" size={16} />
      <span>{unsent.note}</span>
      <button onclick={() => (unsent.note = "")} aria-label={t("不要存備註", "Leave out the note")}><Icon name="close" size={16} /></button>
    </div>
  {/if}

  {#if suggestions.length}
    <div class="row">
      {#each suggestions as s (s)}
        <button class="pill" onpointerdown={keep} onclick={() => complete(s)}>{s}</button>
      {/each}
    </div>
  {/if}

  <div class="row">
    {#each tokens as t (t.sym)}
      <button class="pill" onpointerdown={keep} onclick={() => insert(t.insert)}><b class:warn={t.sym === "!"}>{t.sym}</b>{t.label}</button>
    {/each}
  </div>

  <div class="actions">
    <button class="text-btn" onclick={discard}>{t("取消", "Cancel")}</button>
    <button class="primary" onclick={submit} disabled={!steps}>{t("新增", "Add")}</button>
  </div>
  {/if}
</Sheet>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 16px 10px;
    border-radius: 12px 12px 0 0;
    background: var(--c-highest);
    border-bottom: 2px solid var(--accent);
  }
  .flabel {
    font-size: 12px;
    color: var(--accent);
  }
  input {
    border: 0;
    outline: 0;
    background: none;
    padding: 0;
    font-size: 17px;
    width: 100%;
  }
  input::placeholder {
    color: var(--faint);
  }
  .note {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 12px;
    padding: 4px 4px 4px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--text) 6%, transparent);
    color: var(--sub);
    font-size: 13px;
  }
  .note span {
    flex: 1;
    min-width: 0;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .note button {
    width: 40px;
    height: 40px;
    flex: none;
    display: grid;
    place-items: center;
    color: var(--sub);
  }
  .pasted {
    max-height: 34vh;
    overflow-y: auto;
    margin: 14px 0 0;
    padding: 0 8px 0 32px;
    font-size: 15px;
    line-height: 1.8;
    overflow-wrap: anywhere;
  }
  .cut {
    margin: 10px 0 0;
    font-size: 13px;
    color: var(--warn);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    min-height: 32px;
    margin: 14px 0 6px;
  }
  .chip {
    height: 32px;
    max-width: 100%;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid var(--line);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    animation: chip-in 0.18s ease;
  }
  .chip.strong {
    border-color: transparent;
    background: var(--sel);
    color: var(--on-sel);
    font-weight: 500;
  }
  .chip.accent {
    color: var(--accent);
  }
  .chip.warn {
    color: var(--warn);
  }
  @keyframes chip-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }
  .row .pill {
    height: 36px;
    color: var(--text);
  }
  b {
    color: var(--accent);
  }
  b.warn {
    color: var(--warn);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
  }
</style>
