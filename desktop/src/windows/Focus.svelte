<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import FocusTimer from "@deskdo/core/ui/FocusTimer.svelte";
</script>

<div class="page">
  <header>
    <h1>{t("番茄鐘", "Focus timer")}</h1>
    <p>{t("專注一段時間、休息一下，再繼續・紀錄只存在這台裝置", "Focus for a while, take a break, repeat · history stays on this device")}</p>
  </header>
  <FocusTimer />
</div>

<style>
  .page {
    max-width: 760px;
    margin: 0 auto;
    padding: 28px 28px 80px;
  }
  header {
    padding: 0 10px 22px;
  }
  h1 {
    margin: 0;
    font-size: 26px;
    font-weight: 700;
  }
  header p {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--sub);
  }
</style>
