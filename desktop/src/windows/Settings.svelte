<script lang="ts">
  import { LANG_OPTIONS, i18n, t } from "@deskdo/core/i18n.svelte";
  import { invoke } from "@deskdo/core/backend";
  import { openLink as openUrl } from "@deskdo/core/open";
  import { onDestroy, onMount } from "svelte";
  import { CLAUDE_CONNECTORS, SITE_GUIDE } from "@deskdo/core/links";
  import { localDate, monthDay } from "@deskdo/core/dates";
  import { THEME_OPTIONS, theme } from "../lib/theme.svelte";
  import { copyText } from "@deskdo/core/clipboard";
  import { countdown, PairingFlow } from "@deskdo/core/pairing.svelte";
  import { qrPath } from "@deskdo/core/qr";
  import BackupSettings from "@deskdo/core/ui/BackupSettings.svelte";
  import ReminderSettings from "@deskdo/core/ui/ReminderSettings.svelte";
  import { store } from "@deskdo/core/store.svelte";
  import type { Connector, Device, UpdateInfo } from "@deskdo/core/types";

  /** 開啟設定精靈（new：第一次設定；update：更新雲端） */
  let { onsetup }: { onsetup: (mode: "new" | "update") => void } = $props();

  const p = $derived(store.prefs);
  /** 網頁版（寬螢幕）：沒有桌面小工具、App 更新、手動連線，可以登出 */
  const web = $derived(!!p?.web);

  /** 鍵盤快捷鍵；網頁版沒有會和瀏覽器衝突的那幾個 */
  const shortcuts = $derived<[string[], string][]>([
    ...(web
      ? []
      : ([
          [["Ctrl", "1–5"], t("切換主頁、全部、日曆、倒數日、番茄鐘", "Go to Home, All, Calendar, Countdowns, Focus timer")],
          [["Ctrl", ","], t("設定", "Settings")],
          [["Ctrl", "N"], t("新增待辦", "Add a to-do")],
        ] as [string[], string][])),
    [["Ctrl", "F"], t("搜尋", "Search")],
    [["Ctrl", "Z"], t("復原，可以連續按", "Undo, press again to go further back")],
    [["↑", "↓"], t("在清單裡移動", "Move through the list")],
    [["Enter"], t("編輯選到的待辦；編輯標題時收起來", "Edit the selected to-do, or close it from the title")],
    [[t("空白鍵", "Space")], t("完成選到的待辦", "Complete the selected to-do")],
    [["Delete"], t("刪除選到的待辦", "Delete the selected to-do")],
    [["Ctrl", t("點待辦", "click")], t("在「全部」選取好幾項；再按住 Shift 點，選中間全部", "Select several to-dos in All; then Shift+click to select a range")],
    [["PageUp", "PageDown"], t("日曆換月份", "Change month in the calendar")],
  ]);

  let apiBase = $state(store.prefs?.apiBase ?? "");
  let apiToken = $state(store.prefs?.apiToken ?? "");
  let pollSeconds = $state(store.prefs?.pollSeconds ?? 30);
  let showToken = $state(false);
  let testing = $state(false);
  let result = $state<{ ok: boolean; text: string } | null>(null);

  let connector = $state<Connector | null>(null);
  let connectorError = $state("");
  let confirmRotate = $state(false);
  let copied = $state(false);

  let devices = $state<Device[] | null>(null);
  let devicesError = $state("");
  let confirmRevoke = $state<string | null>(null);

  onMount(() => {
    if (store.prefs?.configured) loadDevices();
  });

  /** 在 iPhone、iPad 使用：配對碼和 QR code（網頁版的網址） */
  const pairing = new PairingFlow(() => loadDevices());
  const qr = $derived(pairing.pairing ? qrPath(pairing.pairing.url) : null);
  onDestroy(() => pairing.stop());

  async function saveConnection(e: SubmitEvent) {
    e.preventDefault();
    testing = true;
    result = null;
    try {
      const n = await invoke<number>("save_connection", { apiBase, apiToken, pollSeconds: Number(pollSeconds) || 30 });
      result = { ok: true, text: t(`已儲存，連線成功，目前有 ${n} 項待辦`, `Saved. Connected, ${n} to-dos right now`) };
    } catch (err) {
      result = { ok: false, text: t(`已儲存，但連線失敗：${err}`, `Saved, but the connection failed: ${err}`) };
    } finally {
      testing = false;
    }
  }

  let updateStatus = $state("");

  async function checkUpdate() {
    updateStatus = t("正在檢查…", "Checking…");
    try {
      const found = await invoke<UpdateInfo | null>("check_update");
      if (found) store.appUpdate = found;
      updateStatus = found ? "" : t("已是最新版本", "You're up to date");
    } catch (e) {
      updateStatus = String(e);
    }
  }

  async function setAutostart(on: boolean) {
    try {
      await invoke("set_autostart", { enabled: on });
    } catch (err) {
      result = { ok: false, text: String(err) };
    }
  }

  async function showConnector() {
    connectorError = "";
    try {
      connector = await invoke<Connector>("get_connector");
    } catch (e) {
      connectorError = String(e);
    }
  }

  async function rotateConnector() {
    confirmRotate = false;
    connectorError = "";
    try {
      connector = await invoke<Connector>("rotate_connector");
    } catch (e) {
      connectorError = String(e);
    }
  }

  async function copyConnector() {
    if (!connector || !(await copyText(connector.url))) return;
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }

  let urlCopied = $state(false);

  /** 網頁版的網址：不方便掃 QR code 時（例如要傳給自己）用 */
  async function copyPairUrl() {
    if (!pairing.pairing || !(await copyText(pairing.pairing.url))) return;
    urlCopied = true;
    setTimeout(() => (urlCopied = false), 2000);
  }

  async function loadDevices() {
    devicesError = "";
    try {
      devices = await invoke<Device[]>("list_devices");
    } catch (e) {
      devicesError = String(e);
    }
  }

  async function revoke(id: string) {
    confirmRevoke = null;
    try {
      await invoke("revoke_device", { id });
      await loadDevices();
    } catch (e) {
      devicesError = String(e);
    }
  }

  let confirmLogout = $state(false);
  let logoutError = $state("");

  /** 網頁版：撤銷這個瀏覽器並回到配對頁 */
  async function logout() {
    confirmLogout = false;
    logoutError = "";
    try {
      await invoke("web_logout");
    } catch (e) {
      logoutError = String(e);
    }
  }

  function seen(iso: string | null): string {
    if (!iso) return t("尚未連線", "Never connected");
    const d = new Date(iso);
    const day = localDate(iso);
    if (!day) return "";
    const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    if (i18n.en) return day === store.today ? `Used today at ${time}` : `Used ${monthDay(day, store.today)}`;
    return day === store.today ? `今天 ${time} 使用過` : `${monthDay(day, store.today)} 使用過`;
  }
</script>

<div class="settings">
  <h1>{t("設定", "Settings")}</h1>

  {#if p && !p.configured && !web}
    <section class="card callout">
      <div>
        <h2>{t("還沒有完成設定", "Not set up yet")}</h2>
        <p class="hint">{t("登入 Cloudflare，Deskdo 會自動建立你的雲端，大約 2 分鐘。", "Sign in to Cloudflare and Deskdo sets up your cloud for you. It takes about 2 minutes.")}</p>
      </div>
      <button class="primary" onclick={() => onsetup("new")}>{t("開始設定", "Start setup")}</button>
    </section>
  {/if}

  {#if p?.configured}
    <section class="card">
      <h2>{t("AI 連接器（MCP）", "AI connector (MCP)")}</h2>
      <p class="hint">
        {t("想讓 Claude、ChatGPT 等 AI 助理讀寫你的待辦，就在它們的「自訂連接器」貼上這個網址；不用 AI 的話可以略過。網址等同密碼，請不要分享。", "To let AI assistants like Claude or ChatGPT read and edit your to-dos, paste this URL into their custom connector settings. Skip this if you don't use AI. Treat the URL like a password and don't share it.")}
      </p>
      {#if connector}
        <div class="url-box">
          <code>{connector.url}</code>
          <button class="ghost" onclick={copyConnector}>{copied ? t("已複製", "Copied") : t("複製", "Copy")}</button>
        </div>
        <div class="btns">
          <button class="link" onclick={() => openUrl(CLAUDE_CONNECTORS)}>{t("Claude 連接器設定", "Claude connector settings")}</button>
          <button class="link" onclick={() => openUrl(SITE_GUIDE + "#ai")}>{t("其他 AI 的設定方式", "Setting up other AIs")}</button>
          <span class="grow"></span>
          {#if connector.rotatable}
            {#if confirmRotate}
              <span class="hint">{t("舊網址會立即失效，AI 助理那邊要換成新網址", "The old URL stops working right away; update it in your AI assistant")}</span>
              <button class="ghost danger" onclick={rotateConnector}>{t("確定更換", "Replace")}</button>
              <button class="ghost" onclick={() => (confirmRotate = false)}>{t("取消", "Cancel")}</button>
            {:else}
              <button class="ghost" onclick={() => (confirmRotate = true)}>{t("更換網址", "New URL")}</button>
            {/if}
          {/if}
        </div>
      {:else}
        <div class="btns"><button class="ghost" onclick={showConnector}>{t("顯示網址", "Show URL")}</button></div>
      {/if}
      {#if connectorError}<p class="result bad">{connectorError}</p>{/if}
    </section>

    <section class="card">
      <h2>{t("已連線的裝置", "Connected devices")}</h2>
      {#if devices}
        {#each devices as d (d.id)}
          <div class="toggle-row">
            <div>
              <div>{d.name}{#if d.current}<span class="tag">{web ? t("這個瀏覽器", "This browser") : t("這台電腦", "This PC")}</span>{/if}</div>
              <div class="hint">{seen(d.lastSeenAt)}{t("・", " · ")}{t(`${monthDay(localDate(d.createdAt) ?? store.today, store.today)} 加入`, `Added ${monthDay(localDate(d.createdAt) ?? store.today, store.today)}`)}</div>
            </div>
            {#if !d.current}
              {#if confirmRevoke === d.id}
                <span class="btns">
                  <button class="ghost danger" onclick={() => revoke(d.id)}>{t("確定移除", "Remove")}</button>
                  <button class="ghost" onclick={() => (confirmRevoke = null)}>{t("取消", "Cancel")}</button>
                </span>
              {:else}
                <button class="ghost" onclick={() => (confirmRevoke = d.id)}>{t("移除", "Remove")}</button>
              {/if}
            {/if}
          </div>
        {:else}
          <p class="hint">{t("這個雲端是用舊版的方式（setup.ps1）部署的，沒有個別的電腦紀錄。", "This cloud was deployed the old way (setup.ps1), so there's no per-device record.")}</p>
        {/each}
        <p class="hint">{t("要在另一台電腦或手機使用：安裝 Deskdo，用同一個 Cloudflare 帳號登入即可。移除後，那台裝置就不能再讀寫待辦。", "To use another PC or phone, install Deskdo and sign in with the same Cloudflare account. A removed device can no longer read or edit your to-dos.")}</p>
      {/if}
      {#if devicesError}<p class="result bad">{devicesError}</p>{/if}
    </section>

    <section class="card">
      <h2>{t("在 iPhone、iPad 使用", "Use on iPhone or iPad")}</h2>
      <p class="hint">
        {t("沒有 App 的裝置可以用網頁版：用手機相機掃描 QR code 打開，加到主畫面後輸入配對碼。配對一次之後就不用再輸入。", "Devices without the app can use the web version: scan the QR code with the phone's camera, add it to the home screen, then enter the pairing code. You only need to pair once.")}
      </p>
      {#if pairing.pairing && qr}
        {@const expired = pairing.left === 0}
        <div class="pairing" class:expired>
          <svg class="qr" viewBox="0 0 {qr.size} {qr.size}" role="img" aria-label={t("網頁版網址的 QR code", "QR code for the web version")}>
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.d} fill="#000" />
          </svg>
          <div class="pair-info">
            <div class="pair-code">{pairing.pairing.code.slice(0, 3)} {pairing.pairing.code.slice(3)}</div>
            <div class="hint">{expired ? t("配對碼已失效", "The code has expired") : t(`${countdown(pairing.left)} 後失效`, `Expires in ${countdown(pairing.left)}`)}</div>
            <code class="pair-url">{pairing.pairing.url}</code>
          </div>
        </div>
        <div class="btns">
          <button class="ghost" onclick={copyPairUrl}>{urlCopied ? t("已複製", "Copied") : t("複製網址", "Copy URL")}</button>
          <button class="ghost" onclick={() => pairing.start()}>{expired ? t("重新產生", "New code") : t("換一組", "New code")}</button>
        </div>
      {:else}
        {#if pairing.joined}<p class="result">{t(`已加入「${pairing.joined}」`, `"${pairing.joined}" is connected`)}</p>{/if}
        <div class="btns"><button class="ghost" onclick={() => pairing.start()}>{t("產生配對碼", "Make a pairing code")}</button></div>
      {/if}
      {#if pairing.error}<p class="result bad">{pairing.error}</p>{/if}
    </section>

    <section class="card">
      <h2>{t("雲端", "Cloud")}</h2>
      <div class="toggle-row">
        <div>
          <div>{t("雲端版本", "Cloud version")} {p.cloudVersion ?? "—"}</div>
          <div class="hint">
            {#if store.cloudOutdated}{t(`有新版本 ${p.latestCloudVersion}，更新需要登入 Cloudflare，資料不會變動`, `Version ${p.latestCloudVersion} is available. Updating needs a Cloudflare sign-in; your data stays as is`)}
            {:else if p.cloudVersion === null}{t("還沒連上雲端", "Not connected to the cloud yet")}
            {:else}{t("已是最新版本", "Up to date")}{/if}
          </div>
        </div>
        {#if store.cloudOutdated}<button class="primary" onclick={() => onsetup("update")}>{t("更新雲端", "Update cloud")}</button>{/if}
      </div>
    </section>
  {/if}

  {#if p?.configured}
    <section class="card">
      <h2>{t("提醒", "Reminders")}</h2>
      <ReminderSettings />
    </section>
  {/if}

  <section class="card">
    <h2>{t("外觀", "Appearance")}</h2>
    <div class="toggle-row">
      <div>
        <div>{t("語言", "Language")}</div>
        <div class="hint">{web ? t("只影響這個瀏覽器", "Only for this browser") : t("介面、系統匣和桌面小工具都會換成這個語言", "Used for the app, the tray menu and the desktop widget")}</div>
      </div>
      <div class="seg" role="radiogroup" aria-label={t("語言", "Language")}>
        {#each LANG_OPTIONS as o (o.id)}
          <button role="radio" aria-checked={i18n.pref === o.id} class:on={i18n.pref === o.id} onclick={() => i18n.set(o.id)}>{o.label()}</button>
        {/each}
      </div>
    </div>
    <div class="toggle-row">
      <div>
        <div>{t("深色、淺色", "Theme")}</div>
        <div class="hint">{web ? t("只影響這個瀏覽器的寬螢幕版面", "Only for the wide layout in this browser") : t("主視窗和桌面小工具都會跟著變", "Applies to the main window and the desktop widget")}</div>
      </div>
      <div class="seg" role="radiogroup" aria-label={t("深色、淺色", "Theme")}>
        {#each THEME_OPTIONS as o (o.id)}
          <button role="radio" aria-checked={theme.pref === o.id} class:on={theme.pref === o.id} onclick={() => theme.set(o.id)}>{o.label}</button>
        {/each}
      </div>
    </div>
    <p class="hint home-hint">{t("主頁的外觀改到主頁上設定：在主頁空白處按右鍵 →「自訂主頁」可以換背景圖片、組件背景和字體大小；在組件上按右鍵 →「組件設定」可以個別調整，時鐘樣式、每日一言的類型也在這裡。", "The home page is customized on the home page itself: right-click an empty spot → Customize home to change the background image, widget backgrounds and font size; right-click a widget → Widget settings to adjust it on its own, including the clock style and quote types.")}</p>
  </section>

  {#if p && web}
    <section class="card">
      <h2>{t("系統", "System")}</h2>
      <div class="toggle-row">
        <div>
          <div>{t("網頁版", "Web version")} {p.appVersion}</div>
          <div class="hint">{t("網頁版跟著雲端一起更新：在電腦版按「更新雲端」就會換成新版", "The web version updates with your cloud: press Update cloud in the desktop app")}</div>
        </div>
      </div>
      <div class="toggle-row">
        <div>
          <div>{t("登出", "Sign out")}</div>
          <div class="hint">{t("這個瀏覽器會從已連線的裝置中移除，要再用得重新配對", "This browser is removed from your connected devices; pair it again to use it")}</div>
        </div>
        {#if confirmLogout}
          <span class="btns">
            <button class="ghost danger" onclick={logout}>{t("確定登出", "Sign out")}</button>
            <button class="ghost" onclick={() => (confirmLogout = false)}>{t("取消", "Cancel")}</button>
          </span>
        {:else}
          <button class="ghost" onclick={() => (confirmLogout = true)}>{t("登出", "Sign out")}</button>
        {/if}
      </div>
      {#if logoutError}<p class="result bad">{logoutError}</p>{/if}
    </section>
  {:else if p}
    <section class="card">
      <h2>{t("桌面小工具", "Desktop widget")}</h2>
      <div class="toggle-row">
        <div>
          <div>{t("顯示桌面小工具", "Show desktop widget")}</div>
          <div class="hint">{t("釘在桌面上、永遠在其他視窗下面", "Pinned to the desktop, always below other windows")}</div>
        </div>
        <button
          class="switch"
          role="switch"
          aria-checked={p.showDesktopWidget}
          aria-label={t("顯示桌面小工具", "Show desktop widget")}
          onclick={() => invoke("set_widget_visible", { visible: !p.showDesktopWidget })}
        ><span></span></button>
      </div>
      <label class="toggle-row">
        <div>
          <div>{t("毛玻璃濃度", "Frosted glass strength")}</div>
          <div class="hint">{Math.round(p.desktopOpacity * 100)}%{t("・越低越看得到桌布", " · lower shows more of the wallpaper")}</div>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={Math.round(p.desktopOpacity * 100)}
          oninput={(e) => invoke("set_widget_opacity", { opacity: Number(e.currentTarget.value) / 100 })}
        />
      </label>
    </section>

    <section class="card">
      <h2>{t("系統", "System")}</h2>
      <div class="toggle-row">
        <div>
          <div>{t("開機時啟動", "Start with Windows")}</div>
          <div class="hint">{t("登入 Windows 後自動在系統匣執行", "Runs in the system tray after you sign in to Windows")}</div>
        </div>
        <button class="switch" role="switch" aria-checked={p.autostart} aria-label={t("開機時啟動", "Start with Windows")} onclick={() => setAutostart(!p.autostart)}><span></span></button>
      </div>
      <div class="toggle-row">
        <div>
          <div>{t("版本", "Version")} {p.appVersion}{#if p.beta}{t("（測試版）", " (beta)")}{/if}</div>
          <div class="hint">
            {#if store.appUpdate}{t(`新版 ${store.appUpdate.version} 已經下載好`, `Version ${store.appUpdate.version} is downloaded`)}
            {:else if p.beta}{t("測試版不會自動更新", "Beta builds don't update automatically")}
            {:else}{updateStatus || t("每 6 小時自動檢查一次，有新版會在背景下載", "Checks every 6 hours and downloads new versions in the background")}{/if}
          </div>
        </div>
        {#if store.appUpdate}
          <button class="primary" onclick={() => store.installUpdate()}>{t("重新啟動並更新", "Restart and update")}</button>
        {:else if !p.beta}
          <button class="ghost" onclick={checkUpdate} disabled={updateStatus === t("正在檢查…", "Checking…")}>{t("檢查更新", "Check for updates")}</button>
        {/if}
      </div>
      <div class="toggle-row">
        <div>
          <div>{t("結束程式", "Quit Deskdo")}</div>
          <div class="hint">{t("關閉視窗只會收到系統匣；要完全結束請按這裡", "Closing the window only hides it in the tray; quit here to exit completely")}</div>
        </div>
        <button class="ghost" onclick={() => invoke("quit_app")}>{t("結束", "Quit")}</button>
      </div>
    </section>
  {/if}

  {#if p?.configured}
    <section class="card">
      <h2>{t("備份", "Backup")}</h2>
      <BackupSettings />
    </section>
  {/if}

  <details class="card keys">
    <summary>{t("鍵盤快捷鍵", "Keyboard shortcuts")}</summary>
    <dl>
      {#each shortcuts as [keys, what] (what)}
        <dt>{#each keys as k (k)}<kbd>{k}</kbd>{/each}</dt>
        <dd>{what}</dd>
      {/each}
    </dl>
  </details>

  {#if !web}
  <details class="card advanced">
    <summary>{t("進階：手動設定連線", "Advanced: manual connection")}</summary>
    <p class="hint">{t("給自己用 wrangler 部署 Worker 的開發者。一般使用者請用上面的設定精靈。", "For developers who deploy the Worker with wrangler themselves. Everyone else should use the setup wizard above.")}</p>
    <form onsubmit={saveConnection}>
      <label class="field">
        <span>{t("API 網址", "API URL")}</span>
        <input bind:value={apiBase} placeholder={t("https://deskdo.<子網域>.workers.dev", "https://deskdo.<subdomain>.workers.dev")} spellcheck="false" />
      </label>
      <label class="field">
        <span>API token</span>
        <span class="with-btn">
          <input type={showToken ? "text" : "password"} bind:value={apiToken} spellcheck="false" autocomplete="off" />
          <button type="button" class="ghost" onclick={() => (showToken = !showToken)}>{showToken ? t("隱藏", "Hide") : t("顯示", "Show")}</button>
        </span>
      </label>
      <label class="field">
        <span>{t("同步間隔", "Sync interval")}</span>
        <span class="with-unit"><input type="number" min="10" max="600" bind:value={pollSeconds} />{t("秒", "s")}</span>
      </label>
      <div class="actions">
        <button type="submit" class="primary" disabled={testing}>{testing ? t("連線中…", "Connecting…") : t("儲存並測試連線", "Save and test")}</button>
        {#if result}<span class="result" class:bad={!result.ok}>{result.text}</span>{/if}
      </div>
    </form>
  </details>

  <p class="foot">{t("設定檔位置：", "Config file: ")}%APPDATA%\Deskdo\config.json</p>
  {/if}
</div>

<style>
  .settings {
    max-width: 640px;
    margin: 0 auto;
    padding: 28px 32px 40px;
  }
  h1 {
    font-size: 26px;
    font-weight: 700;
    margin: 0 0 20px;
  }
  h2 {
    font-size: 13px;
    font-weight: 700;
    color: var(--sub);
    margin: 0 0 12px;
  }
  .card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 18px 20px;
    margin-bottom: 16px;
  }
  .field {
    display: grid;
    grid-template-columns: 96px 1fr;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
    font-size: 13px;
  }
  .field input,
  .with-unit input {
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--bg2);
    outline: none;
    font-size: 13px;
  }
  .field input:focus {
    border-color: var(--accent);
    background: var(--raised);
  }
  .with-btn {
    display: flex;
    gap: 8px;
  }
  .with-unit {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--sub);
  }
  .with-unit input {
    width: 90px;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 4px;
    padding-left: 108px;
    flex-wrap: wrap;
  }
  .result {
    font-size: 12.5px;
    color: var(--ok);
  }
  .result.bad {
    color: var(--warn);
  }
  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 10px 0;
    font-size: 13.5px;
  }
  .toggle-row + .toggle-row {
    border-top: 1px solid var(--line);
  }
  .hint {
    font-size: 12px;
    color: var(--faint);
    margin-top: 2px;
  }
  .switch {
    flex: none;
    width: 40px;
    height: 22px;
    border-radius: 999px;
    background: var(--ring);
    position: relative;
    transition: background 0.2s;
  }
  .switch span {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.2s;
  }
  .switch[aria-checked="true"] {
    background: var(--accent);
  }
  .switch[aria-checked="true"] span {
    transform: translateX(18px);
  }
  input[type="range"] {
    width: 200px;
    accent-color: var(--accent);
  }
  .foot {
    font-size: 12px;
    color: var(--faint);
  }
  .callout {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    border-color: var(--accent);
  }
  .callout h2 {
    color: var(--text);
    margin-bottom: 4px;
  }
  .seg {
    flex: none;
    display: inline-flex;
    padding: 2px;
    border-radius: 9px;
    background: var(--bg2);
  }
  .seg button {
    height: 30px;
    padding: 0 14px;
    border-radius: 7px;
    font-size: 13px;
    color: var(--sub);
  }
  .seg button.on {
    background: var(--raised);
    color: var(--text);
    font-weight: 500;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
  }
  .home-hint {
    margin: 10px 0 0;
    padding-top: 10px;
    border-top: 1px solid var(--line);
    line-height: 1.6;
  }
  .keys summary {
    cursor: pointer;
    font-size: 13px;
    font-weight: 700;
    color: var(--sub);
  }
  .keys dl {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 9px 18px;
    margin: 14px 0 0;
    font-size: 13px;
  }
  .keys dt {
    display: flex;
    gap: 4px;
  }
  .keys dd {
    margin: 0;
  }
  kbd {
    min-width: 22px;
    padding: 2px 7px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg2);
    font: inherit;
    font-size: 11.5px;
    text-align: center;
    color: var(--sub);
  }
  .card > .hint {
    margin: 0 0 12px;
    line-height: 1.6;
  }
  .pairing {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .pairing.expired {
    opacity: 0.4;
  }
  .qr {
    flex: none;
    width: 140px;
    height: 140px;
    border-radius: 8px;
  }
  .pair-info {
    min-width: 0;
  }
  .pair-code {
    font-size: 28px;
    font-weight: 700;
    letter-spacing: 0.08em;
    font-variant-numeric: tabular-nums;
  }
  .pair-url {
    display: block;
    margin-top: 6px;
    font-size: 11.5px;
    color: var(--sub);
    word-break: break-all;
    user-select: all;
  }
  .url-box {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .url-box code {
    flex: 1;
    min-width: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--active);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    user-select: all;
  }
  .btns {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
  }
  .toggle-row .btns {
    margin-top: 0;
  }
  .grow {
    flex: 1;
  }
  .tag {
    margin-left: 8px;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 11px;
  }
  .advanced summary {
    font-size: 13px;
    font-weight: 700;
    color: var(--sub);
    cursor: pointer;
  }
  .advanced[open] summary {
    margin-bottom: 10px;
  }
  .result {
    margin: 8px 0 0;
  }
  .actions .result {
    margin: 0;
  }
</style>
