<script lang="ts">
  import { slide } from "svelte/transition";
  import { dueChoices, relativeDue } from "../dates";
  import { plural, t } from "../i18n.svelte";
  import { selection } from "../select.svelte";
  import { store } from "../store.svelte";
  import type { Todo, TodoPatch } from "../types";

  /** 多選時底下的工具列。list 是現在清單上看得到的，只會改這些；touch：按鈕放大給手指點 */
  let { list, touch = false }: { list: Todo[]; touch?: boolean } = $props();

  const shown = $derived(new Set(list.map((x) => x.id)));
  const picked = $derived(selection.todos.filter((x) => shown.has(x.id)));
  const n = $derived(picked.length);
  const all = $derived(n > 0 && n === list.filter((x) => !x.id.startsWith("tmp-")).length);

  let panel = $state<"due" | "tag" | "priority" | null>(null);
  let newTag = $state("");
  const items = $derived(plural(n, "to-do"));

  const open = (p: typeof panel) => (panel = panel === p ? null : p);

  function apply(patch: (x: Todo) => TodoPatch, msg: string) {
    store.change(
      picked.map((x) => ({ todo: x, patch: patch(x) })),
      msg,
    );
    selection.stop();
  }

  function setDue(due: string | null) {
    const msg = due ? t(`已把 ${n} 項改到${/^\d/.test(relativeDue(due, store.today)) ? " " : ""}${relativeDue(due, store.today)}`, `Moved ${items} to ${relativeDue(due, store.today)}`) : t(`已拿掉 ${n} 項的期限`, `Removed the due date from ${items}`);
    apply((x) => {
      // 沒有期限就沒有時間、不重複；改到今天、時間卻已經過了的，拿掉時間
      if (!due) return { due, ...(x.dueTime ? { dueTime: null } : {}), ...(x.repeat ? { repeat: null } : {}) };
      return { due, ...(due === store.today && x.dueTime && x.dueTime < store.now ? { dueTime: null } : {}) };
    }, msg);
  }

  const everyHas = (tag: string) => picked.every((x) => x.tags.includes(tag));

  function setTag(tag: string) {
    if (!tag) return;
    if (everyHas(tag)) return apply((x) => ({ tags: x.tags.filter((g) => g !== tag) }), t(`已從 ${n} 項拿掉 #${tag}`, `Removed #${tag} from ${items}`));
    if (picked.some((x) => x.tags.length && !x.tags.includes(tag)) && !store.canUseV6("tags")) return;
    apply((x) => ({ tags: x.tags.includes(tag) ? x.tags : [...x.tags, tag] }), t(`已幫 ${n} 項加上 #${tag}`, `Added #${tag} to ${items}`));
  }

  function setPriority(p: Todo["priority"], label: string) {
    if (p === "low" && !store.canUseLow()) return;
    apply(() => ({ priority: p }), t(`已把 ${n} 項改成${label}`, `${items} set to ${label.toLowerCase()}`));
  }

  function remove() {
    store.removeMany(picked);
    selection.stop();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (panel) panel = null;
    else selection.stop();
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="bar" class:touch role="toolbar" aria-label={t("多選", "Selection")} transition:slide={{ duration: 140 }}>
  {#if panel && n}
    <div class="panel">
      {#if panel === "due"}
        {#each dueChoices(store.today) as c (c.label)}<button onclick={() => setDue(c.value)}>{c.label}</button>{/each}
        <input type="date" aria-label={t("其他日期", "Other date")} onchange={(e) => e.currentTarget.value && setDue(e.currentTarget.value)} />
      {:else if panel === "tag"}
        {#each store.orderedTags as tag (tag)}<button class:on={everyHas(tag)} aria-pressed={everyHas(tag)} onclick={() => setTag(tag)}>#{tag}</button>{/each}
        <input
          bind:value={newTag}
          placeholder={t("新標籤", "New tag")}
          aria-label={t("新標籤", "New tag")}
          enterkeyhint="done"
          onkeydown={(e) => e.key === "Enter" && !e.isComposing && setTag(newTag.trim().replace(/^[#＃]/, "").trim())}
        />
      {:else}
        <button onclick={() => setPriority("high", t("高優先", "High priority"))}>{t("高優先", "High priority")}</button>
        <button onclick={() => setPriority("normal", t("一般優先", "Normal priority"))}>{t("一般優先", "Normal priority")}</button>
        <button onclick={() => setPriority("low", t("低優先", "Low priority"))}>{t("低優先", "Low priority")}</button>
      {/if}
    </div>
  {/if}
  <div class="line">
    <b>{n ? t(`已選 ${n} 項`, `${n} selected`) : t("點待辦來選", "Pick some to-dos")}</b>
    <button class="quiet" onclick={() => selection.set(all ? [] : list.map((x) => x.id))}>{all ? t("全部不選", "Select none") : t("全選", "Select all")}</button>
    <button class="quiet end" onclick={() => selection.stop()}>{t("取消", "Cancel")}</button>
  </div>
  <div class="line acts">
    <button disabled={!n} onclick={() => apply(() => ({ done: true }), t(`已完成 ${n} 項`, `Completed ${items}`))}>{t("完成", "Complete")}</button>
    <button disabled={!n} class:on={panel === "due"} aria-expanded={panel === "due"} onclick={() => open("due")}>{t("期限", "Due date")}</button>
    <button disabled={!n} class:on={panel === "tag"} aria-expanded={panel === "tag"} onclick={() => open("tag")}>{t("標籤", "Tag")}</button>
    <button disabled={!n} class:on={panel === "priority"} aria-expanded={panel === "priority"} onclick={() => open("priority")}>{t("優先", "Priority")}</button>
    <button disabled={!n} class="danger" onclick={remove}>{t("刪除", "Delete")}</button>
  </div>
</div>

<style>
  .bar {
    --field: color-mix(in srgb, var(--text) 9%, transparent);
    padding: 10px 14px;
    border-radius: 14px;
    background: var(--raised);
    color: var(--text);
    box-shadow: 0 0 0 1px var(--line), var(--card-shadow);
    font-size: 13px;
  }
  .line,
  .panel {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .panel {
    flex-wrap: wrap;
    max-height: 168px;
    overflow-y: auto;
    padding-bottom: 10px;
    margin-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  b {
    margin-right: 6px;
    font-variant-numeric: tabular-nums;
  }
  .end {
    margin-left: auto;
  }
  .acts {
    margin-top: 8px;
  }
  .acts button {
    flex: 1;
    white-space: nowrap;
  }
  button,
  input {
    height: 32px;
    padding: 0 12px;
    border: 0;
    border-radius: 9px;
    background: var(--field);
    color: var(--text);
    font: inherit;
  }
  input {
    width: 130px;
  }
  button:disabled {
    opacity: 0.4;
  }
  button.on {
    color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .quiet {
    background: none;
    color: var(--accent);
    padding: 0 8px;
  }
  .danger {
    color: var(--warn);
  }
  .touch {
    border-radius: 20px 20px 0 0;
    padding: 12px 14px calc(12px + env(safe-area-inset-bottom));
    font-size: 14.5px;
  }
  .touch button,
  .touch input {
    height: 44px;
    border-radius: 12px;
  }
  .touch .acts button {
    padding: 0 4px;
  }
</style>
