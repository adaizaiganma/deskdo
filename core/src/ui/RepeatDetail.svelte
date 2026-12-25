<script lang="ts">
  import { plural, t } from "../i18n.svelte";
  import { daysRepeat, everyDays, MAX_DAYS, repeatWeekdays, weekRepeat, type Repeat } from "../repeat";
  import { weekdayShort } from "../repeatlabel";

  /** 選了「每幾天」「選星期」之後的細節：隔幾天、一週的哪幾天。touch：按鈕放大給手指點 */
  let { repeat = $bindable(), touch = false }: { repeat: Repeat | null; touch?: boolean } = $props();

  const every = $derived(repeat && everyDays(repeat));
  const week = $derived(repeat && repeatWeekdays(repeat));

  const setDays = (n: number) => (repeat = daysRepeat(Math.min(MAX_DAYS, Math.max(2, Math.round(n) || 2))));

  function toggle(day: number) {
    const next = week!.includes(day) ? week!.filter((d) => d !== day) : [...week!, day];
    // 至少留一天
    if (next.length) repeat = weekRepeat(next);
  }
</script>

{#if every}
  <div class="detail" class:touch role="group" aria-label={t("每幾天重複一次", "Repeat every how many days")}>
    <button onclick={() => setDays(every - 1)} disabled={every <= 2} aria-label={t("少一天", "One day less")}>−</button>
    <label>
      {t("每", "Every")}
      <input type="number" inputmode="numeric" min="2" max={MAX_DAYS} value={every} onchange={(e) => {
        setDays(e.currentTarget.valueAsNumber);
        // 超出範圍時改回來
        e.currentTarget.value = String(everyDays(repeat!));
      }} />
      {t("天", plural(every, "day").replace(/^\S+ /, ""))}
    </label>
    <button onclick={() => setDays(every + 1)} disabled={every >= MAX_DAYS} aria-label={t("多一天", "One day more")}>+</button>
  </div>
{:else if week}
  <div class="detail" class:touch role="group" aria-label={t("一週的哪幾天", "Days of the week")}>
    {#each [0, 1, 2, 3, 4, 5, 6] as d (d)}
      <button class="day" class:on={week.includes(d)} aria-pressed={week.includes(d)} aria-label={weekdayShort(d, true)} onclick={() => toggle(d)}>{weekdayShort(d)}</button>
    {/each}
  </div>
{/if}

<style>
  .detail {
    flex-basis: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    padding-left: 26px;
    font-size: 12.5px;
    color: var(--sub);
  }
  button,
  input {
    height: 28px;
    border: 0;
    border-radius: 8px;
    background: color-mix(in srgb, var(--text) 9%, transparent);
    color: var(--text);
    font: inherit;
    text-align: center;
  }
  button {
    width: 28px;
    padding: 0;
  }
  button:disabled {
    opacity: 0.4;
  }
  .day {
    border-radius: 999px;
  }
  .day.on {
    color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  input {
    width: 48px;
    appearance: textfield;
  }
  input::-webkit-inner-spin-button {
    display: none;
  }
  .touch {
    min-width: 0;
    gap: 4px;
    padding-left: 0;
    font-size: 15px;
  }
  .touch button,
  .touch input {
    height: 40px;
  }
  .touch button {
    width: 40px;
    flex: 0 1 40px;
    min-width: 0;
  }
  .touch input {
    width: 64px;
  }
</style>
