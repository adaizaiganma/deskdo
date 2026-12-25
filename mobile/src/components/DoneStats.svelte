<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { monthDay, weekday } from "@deskdo/core/dates";
  import { doneStats } from "@deskdo/core/stats";
  import type { Todo } from "@deskdo/core/types";

  /** 「已完成」頁上面的統計：最近 7 天每天完成幾項、和前 7 天比、連續幾天 */
  let { done, today }: { done: Todo[]; today: string } = $props();

  const s = $derived(doneStats(done, today));
  const max = $derived(Math.max(1, ...s.days.map((d) => d.count)));
</script>

{#if s.week || s.before}
  <div class="stats">
    <div class="nums">
      <span class="lbl">{t("最近 7 天", "Last 7 days")}</span>
      <span class="big">{s.week}<small>{t(" 項", " done")}</small></span>
      <span class="lbl">{t(`前 7 天 ${s.before} 項`, `${s.before} in the 7 days before`)}</span>
      {#if s.streak > 1}<span class="lbl">{t(`連續 ${s.streak} 天都有完成`, `${s.streak}-day streak`)}</span>{/if}
    </div>
    <ol class="bars" aria-label={t("最近 7 天每天完成的項目", "Completed per day, last 7 days")}>
      {#each s.days as d (d.day)}
        {@const tip = t(`${monthDay(d.day, today)} ${weekday(d.day)}：完成 ${d.count} 項`, `${weekday(d.day)} ${monthDay(d.day, today)}: ${d.count} done`)}
        <li class:now={d.day === today} title={tip}>
          <span class="sr">{tip}</span>
          <span class="count" aria-hidden="true">{d.count || ""}</span>
          <span class="bar" class:none={!d.count} style:height="{d.count ? Math.max(4, (d.count / max) * 44) : 2}px"></span>
          <span class="day" aria-hidden="true">{d.day === today ? t("今天", "Today") : t(weekday(d.day).slice(1), weekday(d.day))}</span>
        </li>
      {/each}
    </ol>
  </div>
{/if}

<style>
  .stats {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px 24px;
    margin: 8px 16px 4px;
    padding: 14px 18px 12px;
    border-radius: 14px;
    background: var(--raised);
    box-shadow: var(--card-shadow);
  }
  .nums {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .lbl {
    font-size: 12px;
    color: var(--sub);
  }
  .big {
    font-size: 28px;
    font-weight: 700;
    line-height: 1.25;
  }
  .big small {
    font-size: 13px;
    font-weight: 400;
    color: var(--sub);
  }
  .bars {
    display: flex;
    align-items: flex-end;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .bars li {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    width: 34px;
    height: 82px;
    border-radius: 8px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--sub);
  }
  .bars li:hover {
    background: var(--hover);
  }
  .bar {
    width: 14px;
    margin: 2px 0 5px;
    border-radius: 4px 4px 0 0;
    background: var(--accent);
  }
  .bar.none {
    border-radius: 0;
    background: var(--line);
  }
  .now .day {
    font-weight: 700;
    color: var(--text);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
