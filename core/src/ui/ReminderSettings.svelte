<script lang="ts">
  import { plural, t } from "../i18n.svelte";
  import { LEADS } from "../reminders";
  import { reminderSettings as r } from "../reminders.svelte";
  import { store } from "../store.svelte";

  /** 設定頁的「提醒」，電腦版和手機版共用；外面的卡片和標題由各自的設定頁畫 */
  const web = !!store.prefs?.web;
  const leadText = (n: number) => (n === 0 ? t("到期的時候", "When it's due") : n < 60 ? t(`${n} 分鐘前`, `${n} min before`) : t(`${n / 60} 小時前`, `${plural(n / 60, "hour")} before`));
</script>

<label class="row">
  <span class="text">
    <span>{t("到期前通知我", "Remind me before to-dos are due")}</span>
    <small>{web ? t("這個網頁開著的時候才會跳（可以放在背景）", "Only while this page is open (it can be in the background)") : t("只影響這台裝置，沒有設時間的待辦不會跳", "This device only. To-dos without a time don't trigger it")}</small>
  </span>
  <input type="checkbox" checked={r.config.on} onchange={(e) => r.set({ on: e.currentTarget.checked })} />
</label>
{#if r.config.on}
  {#if r.denied}<p class="denied">{t("系統沒有允許 Deskdo 通知，要到系統或瀏覽器的設定打開才會跳", "Notifications are blocked. Allow them in your system or browser settings")}</p>{/if}
  <label class="row">
    <span class="text">{t("提前多久", "How early")}</span>
    <select value={r.config.lead} onchange={(e) => r.set({ lead: Number(e.currentTarget.value) })}>
      {#each LEADS as n (n)}<option value={n}>{leadText(n)}</option>{/each}
    </select>
  </label>
  <div class="row">
    <label class="text" for="remind-daily">
      <span>{t("每天提醒今天到期的", "Daily summary of what's due")}</span>
      <small>{t("包含沒有設時間的；那天沒有到期的就不跳", "Includes to-dos without a time. Skipped when nothing is due")}</small>
    </label>
    {#if r.config.daily !== null}
      <input class="time" type="time" value={r.config.daily} aria-label={t("提醒的時間", "Reminder time")} onchange={(e) => e.currentTarget.value && r.set({ daily: e.currentTarget.value })} />
    {/if}
    <input id="remind-daily" type="checkbox" checked={r.config.daily !== null} onchange={(e) => r.set({ daily: e.currentTarget.checked ? "08:00" : null })} />
  </div>
{/if}

<style>
  .row {
    --field: color-mix(in srgb, var(--text) 9%, transparent);
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 4px 0;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  small {
    font-size: 12px;
    line-height: 1.5;
    color: var(--sub);
  }
  .denied {
    margin: 0 0 6px;
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--warn);
  }
  select,
  .time {
    height: 34px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: var(--field);
    color: var(--text);
    font: inherit;
  }
  option {
    background: var(--raised);
    color: var(--text);
  }
  input[type="checkbox"] {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent);
  }
</style>
