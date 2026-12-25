<script lang="ts">
  import { t } from "@deskdo/core/i18n.svelte";
  import { invoke, listen } from "@deskdo/core/backend";
  import { onMount, tick, untrack } from "svelte";
  import Calendar from "../components/Calendar.svelte";

  import DoneStats from "../components/DoneStats.svelte";
  import Icon, { type IconName } from "../components/Icon.svelte";
  import OldDone from "../components/OldDone.svelte";
  import QuickAdd from "../components/QuickAdd.svelte";
  import Toast from "../components/Toast.svelte";
  import TodoList from "../components/TodoList.svelte";
  import { longDate } from "@deskdo/core/dates";
  import { focus } from "@deskdo/core/focus.svelte";
  import { GROUP_BY, groupByLabel, grouping, type GroupBy } from "@deskdo/core/grouping.svelte";
  import { copyList } from "@deskdo/core/listtext";
  import SelectBar from "@deskdo/core/ui/SelectBar.svelte";
  import { selection } from "@deskdo/core/select.svelte";
  import { reminderSettings } from "@deskdo/core/reminders.svelte";
  import { searcher } from "@deskdo/core/search";
  import { countdowns } from "@deskdo/core/countdowns.svelte";
  import { store } from "@deskdo/core/store.svelte";
  import type { Todo } from "@deskdo/core/types";
  import Countdowns from "./Countdowns.svelte";
  import Focus from "./Focus.svelte";
  import Home from "./Home.svelte";
  import Folders from "./Folders.svelte";
  import Settings from "./Settings.svelte";
  import Setup from "./Setup.svelte";
  import SyncStatus from "./SyncStatus.svelte";
  import TitleBar from "./TitleBar.svelte";

  type View = "home" | "all" | "calendar" | "countdown" | "focus" | "settings" | "folders";
  /** 「全部」頁的篩選：未完成、沒有期限、已完成 */
  type AllFilter = "open" | "nodue" | "done";

  let view = $state<View>("home");
  let allFilter = $state<AllFilter>("open");
  /** 「全部」頁依資料夾、標籤篩選；scopeTag 可能在資料夾裡，也可能是未分類的 */
  let scopeFolder = $state<string | null>(null);
  let scopeTag = $state<string | null>(null);
  /**
   * 設定精靈：new = 第一次設定，update = 更新雲端。
   * 精靈部署到一半就會寫入設定（configured 變成 true），所以用自己的狀態決定何時關閉，
   * 而不是直接看 configured，否則看不到最後一頁的連接器網址。
   */
  let wizard = $state<"new" | "update" | null>(null);
  let query = $state("");
  let showDone = $state(false);
  /** 目前頁面的快速新增（日曆頁的在日曆裡），Ctrl+N 用 */
  let quickAdd = $state<{ focus(): void }>();
  let search = $state<HTMLInputElement>();
  /** 電腦版：側邊欄收合成只剩圖示（每台電腦各自記住） */
  let narrow = $state(readFlag("main.sidebarCollapsed"));
  /** 網頁版：側邊欄平常只剩圖示，按 ☰ 展開蓋在內容上，選好頁面就收回去 */
  let expanded = $state(false);
  /** 電腦版的搜尋框平常收起來，按 Ctrl+F 才打開 */
  let searchOpen = $state(false);
  const showSearch = $derived(searchOpen || !!query);
  const searchText = $derived(query.trim());
  const matches = $derived(searcher(query));

  /** 網頁版（寬螢幕）：沒有標題列、設定精靈，雲端由電腦版更新 */
  const web = !!store.prefs?.web;
  const collapsed = $derived(web ? !expanded : narrow);
  const needsSetup = $derived(!!store.prefs && !store.prefs.configured && !web);

  // 倒數日：收到雲端的清單、這裡改了，就同步
  $effect(() => {
    countdowns.edits;
    const remote = store.snap.countdowns;
    if (remote) untrack(() => void countdowns.sync($state.snapshot(remote)));
  });

  $effect(() => {
    if (needsSetup && !wizard) wizard = "new";
  });
  const today = $derived(store.today);
  const open = $derived(store.open);
  /** 頁面上列出的待辦：搜尋時也找得到還沒輪到的步驟 */
  const list = $derived(searchText ? store.allOpen : store.open);
  const doneDays = $derived(store.prefs?.doneSyncDays ?? 30);

  const nav: { id: View; label: string; icon: IconName; count: () => number }[] = [
    // 主頁的數字：今天到期和逾期的
    { id: "home", get label() { return t("主頁", "Home"); }, icon: "home", count: () => open.filter((t) => t.due && t.due <= today).length },
    { id: "all", get label() { return t("全部", "All"); }, icon: "inbox", count: () => open.length },
    { id: "calendar", get label() { return t("日曆", "Calendar"); }, icon: "calendar", count: () => 0 },
    { id: "countdown", get label() { return t("倒數日", "Countdowns"); }, icon: "hourglass", count: () => 0 },
    { id: "focus", get label() { return t("番茄鐘", "Focus timer"); }, icon: "timer", count: () => 0 },
  ];
  // 依標籤、資料夾篩選時也列出還沒輪到的步驟（淡色顯示）：它的前一步可能是別的標籤，不列出來就找不到了
  const countOf = (tag: string) => store.allOpen.filter((t) => t.tags.includes(tag)).length;
  /** 「全部」頁的標籤列：資料夾（含還沒有待辦的標籤），接著是未分類的標籤 */
  const groups = $derived(
    store.folders.map((f) => {
      const tags = f.tags.map((tag) => ({ tag, count: countOf(tag) }));
      const all = new Set(f.tags);
      // 有好幾個標籤在同一個資料夾的待辦只算一次
      return { name: f.name, all, tags, count: store.allOpen.filter((t) => t.tags.some((g) => all.has(g))).length };
    }),
  );
  const looseCounts = $derived(store.looseTags.map((tag) => ({ tag, count: countOf(tag) })));
  const current = $derived(groups.find((g) => g.name === scopeFolder));
  const scoped = $derived(!!scopeTag || !!current);
  const inScope = (t: Todo) => (scopeTag ? t.tags.includes(scopeTag) : current ? t.tags.some((g) => current.all.has(g)) : true);
  const scopeOpen = $derived(scoped ? store.allOpen.filter(inScope) : open);
  const scopeDone = $derived(scoped ? store.done.filter(inScope) : store.done);

  const allFilters = $derived<{ id: AllFilter; label: string; count: number }[]>([
    { id: "open", label: t("未完成", "Open"), count: scopeOpen.length },
    { id: "nodue", label: t("沒有期限", "No due date"), count: scopeOpen.filter((t) => !t.due).length },
    { id: "done", label: t("已完成", "Done"), count: scopeDone.length },
  ]);
  /** 「全部」頁只看已完成的 */
  const doneOnly = $derived(view === "all" && allFilter === "done");

  function readFlag(key: string): boolean {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  }

  function toggleSidebar() {
    if (web) {
      expanded = !expanded;
      return;
    }
    narrow = !narrow;
    try {
      localStorage.setItem("main.sidebarCollapsed", narrow ? "1" : "0");
    } catch {}
  }

  function clearSearch() {
    query = "";
    searchOpen = false;
  }

  /** 倒數日、番茄鐘、設定、整理標籤沒有待辦可以找：開始打字就到「全部」，側欄維持展開才能繼續打 */
  function onSearch() {
    if (!searchText || view === "home" || view === "all" || view === "calendar") return;
    allFilter = "open";
    view = "all";
    clearScope();
  }

  async function openSearch() {
    if (collapsed) toggleSidebar();
    searchOpen = true;
    await tick();
    search?.focus();
  }

  function pickFolder(name: string) {
    scopeFolder = name;
    scopeTag = null;
    showDone = false;
  }

  /** folder：標籤所在的資料夾，未分類的標籤是 null */
  function pickTag(tag: string, folder: string | null) {
    scopeFolder = folder;
    scopeTag = tag;
    showDone = false;
  }

  /** 標籤欄收合的資料夾（每台電腦各自記住） */
  let shutFolders = $state<string[]>(readCollapsed());
  function readCollapsed(): string[] {
    try {
      return JSON.parse(localStorage.getItem("main.collapsedFolders") ?? "[]");
    } catch {
      return [];
    }
  }

  function toggleFolder(name: string) {
    shutFolders = shutFolders.includes(name) ? shutFolders.filter((n) => n !== name) : [...shutFolders, name];
    try {
      localStorage.setItem("main.collapsedFolders", JSON.stringify(shutFolders));
    } catch {}
  }

  function clearScope() {
    scopeFolder = null;
    scopeTag = null;
    showDone = false;
  }

  /** 每個頁面要顯示的內容 */
  const page = $derived.by(() => {
    switch (view) {
      case "home":
        // 主頁的內容在 Home.svelte，這裡只用標題
        return { title: t("主頁", "Home"), sub: "", todos: [], done: null, defaultTag: null, defaultDue: null, empty: "" };
      case "calendar":
        return { title: t("日曆", "Calendar"), sub: "", todos: [], done: null, defaultTag: null, defaultDue: null, empty: "" };
    }
    const dot = t("・", " · ");
    const where = scopeTag ? `#${scopeTag}${dot}` : current ? `${current.name}${dot}` : "";
    const all = t("全部", "All");
    const todos = scoped ? scopeOpen : list;
    if (allFilter === "nodue")
      return { title: all, sub: `${where}${t("沒有期限的待辦", "To-dos without a due date")}`, todos: todos.filter((x) => !x.due), done: null, defaultTag: scopeTag, defaultDue: null, empty: t("每件事都排好期限了", "Everything has a due date") };
    if (allFilter === "done")
      return {
        title: all,
        sub: where + t(`最近 ${doneDays} 天完成 ${scopeDone.length} 項`, `${scopeDone.length} done in the last ${doneDays} days`),
        todos: [],
        done: scopeDone,
        defaultTag: null,
        defaultDue: null,
        empty: t(`最近 ${doneDays} 天沒有完成的項目`, `Nothing completed in the last ${doneDays} days`),
      };
    // 已完成的改用上面的篩選看
    return {
      title: all,
      sub: where + t(`${scopeOpen.length} 項待辦`, `${scopeOpen.length} to-dos`),
      todos,
      // 搜尋時也列出已經完成的
      done: searchText ? scopeDone : null,
      defaultTag: scopeTag,
      defaultDue: null,
      empty: scopeTag
        ? t("這個標籤沒有待辦", "No to-dos with this tag")
        : current
          ? current.tags.length
            ? t("這個資料夾沒有待辦", "No to-dos in this folder")
            : t("這個資料夾還沒有標籤\n按「整理」把標籤放進來", "This folder has no tags yet\nPress Organize to add some")
          : t("沒有待辦事項\n享受一下空白吧", "No to-dos\nEnjoy the empty space"),
    };
  });

  /** 「全部」頁目前列出來的（篩選、搜尋之後） */
  const listed = $derived([...page.todos.filter(matches), ...(doneOnly ? (page.done ?? []).filter(matches) : [])]);

  // 篩選中的資料夾被改名或刪除、標籤沒有了就取消篩選
  $effect(() => {
    if (scopeFolder && !current) scopeFolder = null;
    const pool = current ? current.tags.map((t) => t.tag) : store.looseTags;
    if (scopeTag && !pool.includes(scopeTag)) scopeTag = null;
  });

  function go(v: View) {
    // 從別頁回到「全部」時從未完成開始看
    if (v !== view) allFilter = "open";
    view = v;
    showDone = false;
    expanded = false;
  }

  /** 到有快速新增的頁面，把游標放進輸入框 */
  async function focusAdd() {
    if (view === "settings" || view === "folders" || view === "countdown" || view === "focus") go("home");
    else if (doneOnly) allFilter = "open";
    await tick();
    quickAdd?.focus();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape" && expanded) {
      expanded = false;
    } else if (e.ctrlKey && e.key.toLowerCase() === "n") {
      e.preventDefault();
      focusAdd();
    } else if (e.ctrlKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      openSearch();
    } else if (!web && e.ctrlKey && !e.altKey && !e.shiftKey && !wizard && nav[Number(e.key) - 1]) {
      // 瀏覽器的 Ctrl+數字 是切換分頁，網頁版不用
      e.preventDefault();
      go(nav[Number(e.key) - 1].id);
    } else if (!web && e.ctrlKey && e.key === "," && !wizard) {
      e.preventDefault();
      go("settings");
    }
  }

  onMount(() => {
    focus.drive();
    reminderSettings.drive(!web);
    invoke<boolean>("get_effects").then((ok) => document.documentElement.classList.toggle("no-effects", !ok));
    if (web) return;
    // 還沒設定時直接打開主視窗顯示設定精靈
    if (store.prefs && !store.prefs.configured) invoke("open_main", { view: null });
    // 從系統匣、桌面小工具、通知打開某一頁；add 是系統匣的「新增待辦」
    const off = listen<View | "add" | `todo:${string}`>("navigate", (v) => {
      if (v === "add") focusAdd();
      else if (v.startsWith("todo:")) {
        // 點了到期的通知：到主頁打開那一筆
        go("home");
        store.focus = v.slice(5);
      } else go(v as View);
    });
    return () => {
      off.then((f) => f());
    };
  });
</script>

<svelte:window onkeydown={onKey} />

{#snippet banners()}
  {#if store.appUpdate}
    <button class="banner" onclick={() => store.installUpdate()} title={store.appUpdate.notes ?? ""}>
      <Icon name="refresh" size={14} />{t(`Deskdo ${store.appUpdate.version} 已經下載好，按這裡重新啟動並更新`, `Deskdo ${store.appUpdate.version} is ready. Click to restart and update`)}
    </button>
  {/if}
  {#if store.cloudOutdated}
    <button class="banner" onclick={() => (wizard = "update")}>
      <Icon name="sparkle" size={14} />{t("雲端有新版本，按這裡更新（需要登入 Cloudflare）", "A cloud update is available. Click to update (needs a Cloudflare sign-in)")}
    </button>
  {/if}
{/snippet}

<div class="app" class:web>
  {#if !web}<TitleBar />{/if}
  {#if wizard}
    <div class="body solo">
      <Setup
        mode={wizard}
        onfinish={() => ((wizard = null), go("home"))}
        oncancel={wizard === "update" ? () => (wizard = null) : undefined}
      />
    </div>
  {:else}
  <div class="body">
    {#if expanded}
      <!-- 網頁版展開的側邊欄蓋在內容上：點旁邊收回去；原本的位置留著，內容才不會跳 -->
      <div class="rail"></div>
      <button class="scrim" onclick={() => (expanded = false)} aria-label={t("收合側欄", "Collapse sidebar")} tabindex="-1"></button>
    {/if}
    <aside class:narrow={collapsed} class:over={expanded}>
      <div class="side-top">
        <button class="icon-btn" onclick={toggleSidebar} aria-label={collapsed ? t("展開側欄", "Expand sidebar") : t("收合側欄", "Collapse sidebar")} title={collapsed ? t("展開側欄", "Expand sidebar") : t("收合側欄（Ctrl+F 搜尋）", "Collapse sidebar (Ctrl+F to search)")} aria-expanded={!collapsed}>
          <Icon name="menu" size={18} />
        </button>
      </div>
      {#if showSearch && !collapsed}
        <label class="search">
          <Icon name="search" size={14} />
          <input
            bind:this={search}
            bind:value={query}
            placeholder={t("搜尋", "Search")}
            oninput={onSearch}
            onkeydown={(e) => e.key === "Escape" && clearSearch()}
            onblur={() => !query && (searchOpen = false)}
          />
        </label>
      {/if}

      <nav>
        {#if web && (collapsed || !showSearch)}
          <!-- 平板沒有 Ctrl+F，要有看得到的搜尋 -->
          <button class="nav" onclick={openSearch} title={collapsed ? t("搜尋", "Search") : undefined}>
            <span class="nicon" class:accent={!!searchText}><Icon name="search" /></span>
            <span class="nlabel">{t("搜尋", "Search")}</span>
          </button>
        {/if}
        {#each nav as n, i (n.id)}
          <button class="nav" class:on={view === n.id || (n.id === "all" && view === "folders")} onclick={() => go(n.id)} title={web ? (collapsed ? n.label : undefined) : t(`${n.label}（Ctrl+${i + 1}）`, `${n.label} (Ctrl+${i + 1})`)}>
            <span class="nicon" class:accent={n.id === "home" || (n.id === "focus" && focus.active)}><Icon name={n.icon} /></span>
            <span class="nlabel">{n.label}</span>
            {#if n.id === "focus" && focus.active}<span class="ncount time">{focus.text}</span>{/if}
            {#if n.count()}<span class="ncount" class:warn={n.id === "home" && store.overdueCount}>{n.count()}</span>{/if}
          </button>
        {/each}
      </nav>

      {#if web}
        <!-- 網頁版和手機版一樣：設定是最下面的一列 -->
        <div class="side-foot rows">
          <SyncStatus dot={collapsed} />
          <button class="nav" class:on={view === "settings"} onclick={() => go("settings")} title={collapsed ? t("設定", "Settings") : undefined}>
            <span class="nicon"><Icon name="settings" /></span>
            <span class="nlabel">{t("設定", "Settings")}</span>
            <span class="ncount">{store.prefs?.appVersion ?? ""}</span>
          </button>
        </div>
      {:else}
        <div class="side-foot">
          <SyncStatus dot={narrow} />
          <button class="icon-btn" class:on={view === "settings"} onclick={() => go("settings")} aria-label={t("設定", "Settings")} title={t("設定", "Settings")}>
            <Icon name="settings" />
          </button>
        </div>
      {/if}
    </aside>

    <main>
      {#if collapsed && searchText && (view === "home" || view === "all" || view === "calendar")}
        <!-- 側欄收起來時看不到搜尋框：讓人知道清單被篩選了，也可以直接清除 -->
        <div class="search-chip">
          <button onclick={openSearch} title={t("修改搜尋", "Edit search")}><Icon name="search" size={13} /><span>{searchText}</span></button>
          <button class="x" onclick={clearSearch} aria-label={t("清除搜尋", "Clear search")} title={t("清除搜尋", "Clear search")}><Icon name="close" size={12} /></button>
        </div>
      {/if}
      {#if view === "settings"}
        <div class="scroll"><Settings onsetup={(mode) => (wizard = mode)} /></div>
      {:else if view === "home"}
        <Home bind:this={quickAdd} {today} {matches} search={searchText} top={banners} oncountdowns={() => go("countdown")} />
      {:else if view === "countdown"}
        <div class="scroll"><Countdowns {today} /></div>
      {:else if view === "focus"}
        <div class="scroll"><Focus /></div>
      {:else if view === "folders"}
        <Folders onupdatecloud={() => (wizard = "update")} onback={() => go("all")} />
      {:else}
        <div class="split">
        {#if view === "all" && (store.tags.length || store.folders.length)}
          <aside class="tagbar" aria-label={t("依資料夾或標籤篩選", "Filter by folder or tag")}>
            <div class="h4-row">
              <h4>{t("標籤", "Tags")}</h4>
              <button class="tidy" onclick={() => go("folders")} title={t("用資料夾整理標籤", "Organize tags into folders")}>{t("整理", "Organize")}</button>
            </div>
            <nav>
              <button class="nav" class:on={!scoped} onclick={clearScope}>
                <span class="nicon"><Icon name="inbox" /></span>
                <span class="nlabel">{t("所有標籤", "All tags")}</span>
                {#if open.length}<span class="ncount">{open.length}</span>{/if}
              </button>
              {#each groups as g (g.name)}
                {@const shut = shutFolders.includes(g.name)}
                <div class="folder-row">
                  <button class="caret" class:shut onclick={() => toggleFolder(g.name)} aria-label={shut ? t("展開", "Expand") : t("收合", "Collapse")} aria-expanded={!shut}>
                    <Icon name="chevron" size={12} />
                  </button>
                  <button class="nav" class:on={scopeFolder === g.name && !scopeTag} onclick={() => pickFolder(g.name)}>
                    <span class="nicon"><Icon name="folder" /></span>
                    <span class="nlabel">{g.name}</span>
                    {#if g.count}<span class="ncount">{g.count}</span>{/if}
                  </button>
                </div>
                {#if !shut}
                  {#each g.tags as t (t.tag)}
                    <button class="nav inner" class:idle={!t.count} class:on={scopeTag === t.tag} onclick={() => pickTag(t.tag, g.name)}>
                      <span class="nicon hash">#</span>
                      <span class="nlabel">{t.tag}</span>
                      {#if t.count}<span class="ncount">{t.count}</span>{/if}
                    </button>
                  {/each}
                {/if}
              {/each}
              {#each looseCounts as t (t.tag)}
                <button class="nav" class:idle={!t.count} class:on={scopeTag === t.tag} onclick={() => pickTag(t.tag, null)}>
                  <span class="nicon hash">#</span>
                  <span class="nlabel">{t.tag}</span>
                  {#if t.count}<span class="ncount">{t.count}</span>{/if}
                </button>
              {/each}
            </nav>
          </aside>
        {/if}
        <div class="scroll">
          <div class="page">
            {@render banners()}
            <header class:cal={view === "calendar"}>
              <h1>{page.title}</h1>
              {#if page.sub}<p>{page.sub}</p>{/if}
            </header>
            {#if view === "all"}
              <div class="filters" role="tablist" aria-label={t("篩選", "Filter")}>
                {#each allFilters as f (f.id)}
                  <button role="tab" aria-selected={allFilter === f.id} class:on={allFilter === f.id} onclick={() => ((allFilter = f.id), (showDone = false))}>
                    {f.label}<span>{f.count}</span>
                  </button>
                {/each}
                <span class="fill"></span>
                {#if !doneOnly}
                  <label class="tool by" title={t("清單要怎麼分組", "How to group the list")}>
                    <select value={grouping.by} aria-label={t("清單要怎麼分組", "How to group the list")} onchange={(e) => grouping.set(e.currentTarget.value as GroupBy)}>
                      {#each GROUP_BY as by (by)}<option value={by}>{groupByLabel(by)}</option>{/each}
                    </select>
                  </label>
                {/if}
                {#if !doneOnly && listed.length}
                  <button class="tool" aria-pressed={selection.on} onclick={() => (selection.on ? selection.stop() : selection.start())} title={t("選好幾項一起改；也可以按住 Ctrl 點待辦", "Change several at once. You can also Ctrl+click a to-do")}>{t("選取", "Select")}</button>
                {/if}
                {#if listed.length}
                  <button class="tool" onclick={() => copyList(listed, today)} title={t("把下面的清單複製成文字，一行一項", "Copy the list below as text, one per line")}>{t("複製清單", "Copy list")}</button>
                {/if}
              </div>
            {/if}
            {#if view === "calendar"}
              <Calendar bind:this={quickAdd} {today} {matches} searching={!!searchText} />
            {:else}
            {#if !doneOnly}
              <QuickAdd bind:this={quickAdd} defaultTag={page.defaultTag} defaultDue={page.defaultDue} />
            {/if}
            {#if doneOnly && !searchText}<DoneStats done={scopeDone} {today} />{/if}
            {#key `${view}:${allFilter}:${scopeFolder}:${scopeTag}:${grouping.by}`}
              <TodoList
                todos={page.todos.filter(matches)}
                done={page.done ? page.done.filter(matches) : null}
                {today}
                showDone={doneOnly ? undefined : showDone || !!searchText}
                ontoggledone={doneOnly ? undefined : () => (showDone = !showDone)}
                doneLimit={doneOnly ? 300 : 50}
                byDay={doneOnly}
                by={view === "all" ? grouping.by : "due"}
                selectable={view === "all" && !doneOnly}
                emptyText={searchText ? t(`找不到「${searchText}」`, `Nothing matches "${searchText}"`) : page.empty}
              />
            {/key}
            {#if doneOnly}<OldDone {today} filter={(x) => inScope(x) && matches(x)} />{/if}
            {#if selection.on && view === "all" && !doneOnly}
              <div class="select-bar"><SelectBar list={listed} /></div>
            {/if}
            {/if}
          </div>
        </div>
        </div>
      {/if}
      <Toast />
    </main>
  </div>
  {/if}
</div>

<style>
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  :global(html.no-effects) .app {
    background: var(--bg);
  }
  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    position: relative;
  }
  /* 網頁版沒有標題列：上面留一點空，右邊的內容區才看得出圓角 */
  .web .body {
    padding-top: 10px;
  }

  aside {
    width: 232px;
    transition: width 0.18s ease;
    flex: none;
    display: flex;
    flex-direction: column;
    padding: 4px 0 10px 10px;
    overflow-y: auto;
    /* 捲軸的寬度（10px）一直留著，代替右邊的 padding；展開資料夾、出現捲軸時才不會跳 */
    scrollbar-gutter: stable;
  }
  .side-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 2px 10px;
  }
  .side-top .icon-btn {
    width: 36px;
    height: 34px;
  }
  /* 收合的側欄：只剩圖示 */
  aside.narrow {
    width: 60px;
    padding-left: 8px;
    padding-right: 8px;
  }
  aside.narrow .nav {
    justify-content: center;
    padding: 0;
  }
  aside.narrow .nlabel,
  aside.narrow .ncount {
    display: none;
  }
  /* 收合時逾期的數字改成一個小點 */
  aside.narrow .ncount.warn {
    display: block;
    position: absolute;
    top: 7px;
    right: 9px;
    width: 7px;
    height: 7px;
    padding: 0;
    border-radius: 50%;
    background: var(--warn);
    font-size: 0;
  }
  aside.narrow .side-foot {
    flex-direction: column;
    gap: 6px;
  }
  /* 網頁版：展開的側邊欄蓋在內容上 */
  aside.over {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 30;
    padding-top: 14px;
    background: var(--bg);
    border-right: 1px solid var(--line);
    box-shadow: 4px 0 24px rgba(0, 0, 0, 0.18);
  }
  .rail {
    width: 60px;
    flex: none;
  }
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 29;
    background: var(--scrim, rgba(0, 0, 0, 0.25));
  }
  .side-foot.rows {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
  }
  .side-foot.rows :global(.sync) {
    align-self: flex-start;
  }
  aside.narrow .side-foot.rows :global(.sync) {
    align-self: center;
  }
  .search {
    /* 側邊欄變矮時不要被壓扁 */
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 10px;
    margin: 0 2px 12px;
    border-radius: 8px;
    background: var(--hover);
    border: 1px solid var(--line);
    color: var(--faint);
    cursor: text;
  }
  .search:focus-within {
    border-color: var(--accent);
    background: var(--raised);
  }
  .search input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    outline: none;
    font-size: 13px;
    color: var(--text);
  }
  .search input::placeholder {
    color: var(--faint);
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .nav {
    height: 36px;
    padding: 0 10px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13.5px;
    text-align: left;
    position: relative;
    transition: background 0.12s;
  }
  .nav:hover {
    background: var(--hover);
  }
  .nav.on {
    background: var(--active);
    font-weight: 500;
  }
  .nav.on::before {
    content: "";
    position: absolute;
    left: 0;
    top: 10px;
    bottom: 10px;
    width: 3px;
    border-radius: 3px;
    background: var(--accent);
  }
  .nicon {
    width: 18px;
    display: grid;
    place-items: center;
    color: var(--sub);
  }
  .nicon.accent {
    color: var(--accent);
  }
  .nlabel {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ncount {
    font-size: 12px;
    color: var(--faint);
  }
  .ncount.warn {
    color: var(--warn);
    font-weight: 500;
  }
  .side-foot {
    margin-top: auto;
    padding-top: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .icon-btn.on {
    background: var(--active);
    color: var(--text);
  }

  main {
    flex: 1;
    min-width: 0;
    position: relative;
    background: var(--layer);
    border-top: 1px solid var(--line);
    border-left: 1px solid var(--line);
    border-top-left-radius: 10px;
  }
  :global(html.no-effects) main {
    background: var(--raised);
  }
  .scroll {
    height: 100%;
    overflow-y: auto;
    scrollbar-gutter: stable;
  }
  .page {
    max-width: 760px;
    margin: 0 auto;
    padding: 28px 28px 80px;
  }
  header {
    padding: 0 10px 14px;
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
  main :global(.toast) {
    left: 50%;
    right: auto;
    width: min(420px, calc(100% - 32px));
    transform: translateX(-50%);
    bottom: 20px;
  }
  /* 側欄收合時的搜尋：浮在內容上方中間 */
  .search-chip {
    position: absolute;
    top: 10px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 5;
    display: flex;
    align-items: center;
    max-width: min(320px, calc(100% - 32px));
    height: 32px;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--accent);
    color: var(--accent);
    box-shadow: var(--pop-shadow);
    font-size: 13px;
  }
  .search-chip button {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    height: 100%;
    padding: 0 4px 0 12px;
  }
  .search-chip span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .search-chip .x {
    flex: none;
    padding: 0 12px 0 8px;
  }
  .body.solo {
    display: block;
  }
  /* 「全部」頁的篩選 */
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 0 2px 14px;
  }
  .filters button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 12px;
    border-radius: 999px;
    background: var(--bg2);
    font-size: 13px;
    color: var(--sub);
    transition: background 0.12s, color 0.12s;
  }
  /* 靠右的工具 */
  .filters .tool {
    background: none;
  }
  .select-bar {
    position: sticky;
    bottom: 16px;
    z-index: 5;
  }
  .by select {
    height: 30px;
    padding: 0 4px;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--sub);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .by select:hover {
    color: var(--text);
  }
  .by option {
    background: var(--raised);
    color: var(--text);
  }
  .filters .fill {
    flex: 1;
  }
  .filters button:hover {
    color: var(--text);
  }
  .filters button span {
    font-size: 12px;
    color: var(--faint);
  }
  .filters button.on {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 500;
  }
  .filters button.on span {
    color: var(--accent);
  }
  /* 「全部」頁左邊的標籤欄 */
  .split {
    height: 100%;
    display: flex;
  }
  .split > .scroll {
    flex: 1;
    min-width: 0;
  }
  .tagbar {
    width: 200px;
    flex: none;
    padding: 18px 4px 16px 10px;
    border-right: 1px solid var(--line);
    overflow-y: auto;
    scrollbar-gutter: stable;
  }
  h4 {
    margin: 0 10px;
    font-size: 11.5px;
    font-weight: 700;
    color: var(--faint);
    letter-spacing: 0.04em;
  }
  .h4-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 4px 8px 0;
  }
  .tidy {
    font-size: 11.5px;
    color: var(--faint);
    padding: 2px 8px;
    border-radius: 6px;
  }
  .tidy:hover {
    color: var(--accent);
    background: var(--hover);
  }
  .nicon.hash {
    font-size: 14px;
    color: var(--faint);
  }
  .folder-row {
    position: relative;
  }
  .folder-row .nav {
    width: 100%;
    padding-right: 30px;
  }
  /* 收合箭頭放在資料夾那一列的右端（數字的右邊），整個右端都可以點 */
  .caret {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: 30px;
    z-index: 1;
    display: grid;
    place-items: center;
    color: var(--faint);
  }
  .caret:hover {
    color: var(--text);
  }
  .caret :global(svg) {
    transform: rotate(90deg);
    transition: transform 0.15s;
  }
  .caret.shut :global(svg) {
    transform: rotate(0deg);
  }
  /* 還沒有待辦的標籤 */
  .nav.idle:not(.on) {
    color: var(--faint);
  }
  .nav.inner {
    padding-left: 30px;
  }
  .banner {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    margin: 0 0 14px;
    padding: 9px 12px;
    border-radius: 10px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 13px;
    text-align: left;
  }
</style>
