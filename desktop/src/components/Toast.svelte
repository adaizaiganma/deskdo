<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { fly } from "svelte/transition";
  import { toast } from "@deskdo/core/toast.svelte";

  /** Ctrl+Z 等於按「復原」，訊息消失後兩分鐘內也可以，連按會一步一步往前；正在打字時留給輸入框自己復原文字 */
  function onKey(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z" || !toast.canUndo()) return;
    if ((e.target as Element | null)?.closest?.("input:not([type=checkbox]), textarea, select, [contenteditable]")) return;
    e.preventDefault();
    toast.runUndo();
  }
</script>

<svelte:window onkeydown={onKey} />

{#if toast.current}
  {#key toast.current.id}
    <div class="toast" class:error={toast.current.kind === "error"} role="status" transition:fly={{ y: 10, duration: 220 }}>
      <span class="msg" title={toast.current.message}>{toast.current.message}</span>
      {#if toast.current.undo}
        <button class="undo" onclick={() => toast.runUndo()} title="Ctrl+Z">{t("復原", "Undo")}{#if toast.steps > 1}<span class="n">{toast.steps}</span>{/if}</button>
      {:else}
        <button class="undo" onclick={() => toast.dismiss()} aria-label={t("關閉", "Close")}>✕</button>
      {/if}
    </div>
  {/key}
{/if}

<style>
  .toast {
    position: absolute;
    left: 12px;
    right: 12px;
    bottom: 12px;
    z-index: 10;
    min-height: 42px;
    padding: 5px 6px 5px 14px;
    border-radius: 10px;
    background: var(--toast-bg);
    color: var(--toast-text);
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    box-shadow: var(--pop-shadow);
  }
  .toast.error {
    background: var(--warn);
    color: #fff;
  }
  .msg {
    flex: 1;
    min-width: 0;
    /* 錯誤訊息可能很長：換行，最多四行 */
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
    overflow-wrap: anywhere;
    line-height: 1.45;
  }
  .undo {
    flex: none;
    height: 32px;
    padding: 0 10px;
    border-radius: 6px;
    font-weight: 700;
    color: var(--toast-accent);
  }
  /* 還可以往前復原幾步 */
  .n {
    margin-left: 5px;
    font-weight: 400;
    opacity: 0.75;
  }
  .toast.error .undo {
    color: #fff;
  }
</style>
