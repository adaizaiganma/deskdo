<script lang="ts">
  import { focus, phaseLabel } from "@deskdo/core/focus.svelte";
  import { t } from "@deskdo/core/i18n.svelte";
  import Icon from "./Icon.svelte";

  /** 番茄鐘在跑的時候，畫面最下面的一條：點了到番茄鐘頁，右邊可以直接暫停 */
  /** last：下面沒有導覽列（子頁面），自己讓開系統導覽列 */
  let { onopen, last = false }: { onopen: () => void; last?: boolean } = $props();
</script>

<div class="bar" class:last>
  <button class="open" onclick={onopen}>
    <Icon name="timer" size={20} />
    <b>{focus.text}</b>
    <span class="clip">{focus.state.phase === "work" && focus.state.todo ? focus.state.todo.title : phaseLabel(focus.state.phase)}</span>
  </button>
  <button class="act" onclick={() => (focus.running ? focus.pause() : focus.start())}>{focus.running ? t("暫停", "Pause") : t("繼續", "Resume")}</button>
</div>

<style>
  .bar {
    flex: none;
    display: flex;
    align-items: center;
    background: var(--accent-container);
    color: var(--on-accent-container);
  }
  .bar.last {
    padding-bottom: var(--nav-inset);
  }
  .open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    padding: 0 0 0 20px;
    font-size: 14px;
    text-align: left;
  }
  b {
    font-variant-numeric: tabular-nums;
  }
  .act {
    flex: none;
    height: 48px;
    padding: 0 20px;
    font-size: 14px;
    font-weight: 700;
  }
</style>
