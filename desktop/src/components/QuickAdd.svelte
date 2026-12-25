<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { relativeDue } from "@deskdo/core/dates";
  import { pasted, prepare } from "@deskdo/core/pasted.svelte";
  import { parseSteps } from "@deskdo/core/quickadd";
  import { repeatLabel } from "@deskdo/core/repeatlabel";
  import { store } from "@deskdo/core/store.svelte";
  import { acceptSuggestion, suggest } from "@deskdo/core/suggest";
  import { unsent } from "@deskdo/core/unsent.svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    /** 沒有輸入 #標籤 時使用（例如目前篩選中的標籤） */
    defaultTag?: string | null;
    /** 沒有輸入 @期限 時使用（例如在「今天」頁面新增） */
    defaultDue?: string | null;
  }
  let { defaultTag = null, defaultDue = null }: Props = $props();

  // 字放在 unsent 裡：換頁、切換篩選時這個輸入框會重建，打到一半的才不會不見
  const text = $derived(unsent.text);
  let input = $state<HTMLInputElement>();

  // 只寫時間沒寫日期時，放在所在頁面的日期（沒有的話是今天）
  const steps = $derived(parseSteps(text, store.today, defaultDue ?? store.today));
  const parsed = $derived(steps?.[0] ?? null);
  const tags = $derived(parsed?.tags ?? (text.trim() && defaultTag ? [defaultTag] : []));
  const due = $derived(parsed?.due ?? (text.trim() ? defaultDue : null));

  /** 正在輸入 #標籤 或 @期限 時的建議；按 Tab 用第一個 */
  const suggestions = $derived(suggest(text, store.orderedTags));

  function accept(value: string) {
    unsent.text = acceptSuggestion(text, value);
    input?.focus();
  }

  export function focus() {
    input?.focus();
  }

  async function submit() {
    // 雲端還不支援時保留輸入內容，提示先更新
    const filled = prepare(text, { tag: defaultTag, due: defaultDue });
    if (!filled) return;
    const sent = text;
    unsent.text = "";
    // 沒有存成功（例如離線）就把字放回來，除非已經開始打下一筆
    if (!(await store.addSteps(filled)) && !unsent.text) unsent.text = sent;
  }

  function onKey(e: KeyboardEvent) {
    // 中文輸入法選字時按 Enter 不要送出
    if (e.isComposing) return;
    if (e.key === "Enter") submit();
    if (e.key === "Escape") {
      if (pasted.lines) pasted.clear();
      else unsent.text = "";
    }
    if (e.key === "Tab" && !e.shiftKey && suggestions.length) {
      e.preventDefault();
      accept(suggestions[0]);
    }
  }
</script>

<div class="quick">
  <label class="box">
    <span class="plus"><Icon name="plus" size={16} stroke={1.8} /></span>
    <input bind:this={input} bind:value={unsent.text} onkeydown={onKey} onpaste={(e) => pasted.catch(e)} placeholder={t("新增待辦，按 Enter 送出", "Add a to-do, press Enter")} aria-label={t("新增待辦", "Add a to-do")} enterkeyhint="send" />
  </label>
  {#if pasted.lines}
    {@const n = pasted.lines.length}
    <div class="pasted" role="group" aria-label={t("貼上了好幾行", "Pasted several lines")}>
      <ol>
        {#each pasted.lines as line, i (i)}<li>{line}</li>{/each}
      </ol>
      {#if pasted.cut}<p>{t(`一次最多 ${n} 行，後面 ${pasted.cut} 行沒有收進來`, `Up to ${n} lines at a time; the last ${pasted.cut} were left out`)}</p>{/if}
      <div class="acts">
        <button class="chip go" onclick={() => pasted.addAll({ tag: defaultTag, due: defaultDue })} disabled={pasted.busy}>{pasted.busy ? t("新增中…", "Adding…") : t(`一行一筆，新增 ${n} 筆`, `Add ${n} to-dos, one per line`)}</button>
        <button class="chip" onclick={() => (pasted.join(), input?.focus())} disabled={pasted.busy}>{t("合成一筆", "Join into one")}</button>
        <button class="chip low" onclick={() => pasted.clear()} disabled={pasted.busy}>{t("取消", "Cancel")}</button>
      </div>
    </div>
  {:else if suggestions.length}
    <div class="meta suggest" role="group" aria-label={t("建議", "Suggestions")}>
      {#each suggestions as s, i (s)}
        <!-- 按下去時不要讓輸入框失去焦點 -->
        <button class="chip" onpointerdown={(e) => e.preventDefault()} onclick={() => accept(s)} title={i ? undefined : t("按 Tab 使用", "Press Tab to use")}><span class="clip">{s}</span>{#if !i}<kbd>Tab</kbd>{/if}</button>
      {/each}
    </div>
  {:else}
  <div class="meta">
    <span class="hint" title={t("例如：交報告 #電路學 @週五 !", "e.g. Report #physics @fri !")}>
      <span><b>#</b>{t("標籤", "tag")}</span>
      <span title={t("@今天 @週五 @下週三 @10/15 @3天後 @月底，加上 15:00 或 下午3點 指定時間；@每天 @每週一 @每月5號 會重複", "@today @fri @nextwed @10/15 @3days @eom, add 15:00 or 3pm for a time; @daily @everymon @monthly repeat")}><b>@</b>{t("期限", "due")}</span>
      <span><b>!</b>{t("高優先", "high")}</span>
      <span><b>~</b>{t("低優先", "low")}</span>
      <span title={t("例如：做預報 > 印預報", "e.g. Write report > Print report")}><b>&gt;</b>{t("下一步", "next step")}</span>
    </span>
    {#if due}<span class="chip"><Icon name="calendar" size={11} stroke={1.7} />{relativeDue(due, store.today, parsed?.dueTime ?? null)}</span>{/if}
    {#if parsed?.repeat && due}<span class="chip"><Icon name="repeat" size={11} stroke={1.7} />{repeatLabel(parsed.repeat, due)}</span>{/if}
    {#each tags as tag (tag)}<span class="chip" title="#{tag}"><span class="clip">#{tag}</span></span>{/each}
    {#if parsed?.priority === "high"}<span class="chip warn">{t("高優先", "High priority")}</span>{/if}
    {#if parsed?.priority === "low"}<span class="chip low">{t("低優先", "Low priority")}</span>{/if}
    {#if steps && steps.length > 1}<span class="chip"><span class="clip">{t(`${steps.length} 個步驟：`, `${steps.length} steps: `)}{steps.map((s) => s.title).join(" → ")}</span></span>{/if}
  </div>
  {/if}
</div>

<style>
  .box {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 42px;
    padding: 0 12px;
    border-radius: 12px;
    background: var(--bg2);
    border: 1.5px solid transparent;
    transition: border-color 0.15s, background 0.15s;
    cursor: text;
  }
  .box:focus-within {
    border-color: var(--accent);
    background: var(--raised);
  }
  .plus {
    color: var(--accent);
    display: grid;
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    font-size: 14px;
    outline: none;
  }
  input::placeholder {
    color: var(--faint);
  }
  .meta {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    align-items: center;
    padding: 8px 2px 0;
    min-height: 30px;
    font-size: 11.5px;
  }
  .chip {
    height: 22px;
    padding: 0 8px;
    border-radius: 6px;
    background: var(--accent-soft);
    color: var(--accent);
    display: inline-flex;
    gap: 4px;
    align-items: center;
    max-width: 100%;
    animation: chip-in 0.18s ease;
  }
  .pasted {
    padding: 8px 2px 0;
    font-size: 12px;
  }
  .pasted ol {
    max-height: 132px;
    overflow-y: auto;
    margin: 0 0 8px;
    padding: 0 8px 0 26px;
    line-height: 1.7;
    color: var(--sub);
    overflow-wrap: anywhere;
  }
  .pasted p {
    margin: 0 0 8px;
    color: var(--warn);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .acts .chip {
    height: 26px;
    animation: none;
  }
  .acts .chip.go {
    background: var(--accent);
    color: var(--bg);
  }
  .acts .chip:disabled {
    opacity: 0.6;
  }
  /* 建議固定一排，放不下的裁掉，打字時下面的清單才不會跳 */
  .meta.suggest {
    flex-wrap: wrap;
    height: 30px;
    min-height: 0;
    overflow: hidden;
  }
  .suggest .chip {
    animation: none;
  }
  .suggest .chip:hover {
    background: var(--accent);
    color: var(--bg);
  }
  kbd {
    font: inherit;
    font-size: 10px;
    opacity: 0.7;
  }
  .chip.warn {
    background: var(--warn-soft);
    color: var(--warn);
  }
  @keyframes chip-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }
  .chip.low {
    background: var(--bg2);
    color: var(--sub);
  }
  .hint {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    color: var(--faint);
  }
  .hint b {
    font-weight: 700;
    color: var(--accent);
    margin-right: 2px;
  }
</style>
