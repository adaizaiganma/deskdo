<script lang="ts">
  import { phaseLabel, focus } from "../focus.svelte";
  import { plural, t } from "../i18n.svelte";
  import { store } from "../store.svelte";

  /** 番茄鐘頁面的內容，電腦版和手機版共用（顏色用兩邊都有的 CSS 變數） */
  const s = $derived(focus.state);
  const R = 92;
  const RING = 2 * Math.PI * R;
  /** 今天到期和逾期的排前面，其他照清單的順序 */
  const choices = $derived.by(() => {
    const soon = store.open.filter((x) => x.due && x.due <= store.today);
    return [...soon, ...store.open.filter((x) => !soon.includes(x))].filter((x) => !x.id.startsWith("tmp-"));
  });
  const current = $derived(s.todo && store.find(s.todo.id));
  const lengths = $derived([
    { key: "work", label: t("專注", "Focus"), value: focus.config.work, max: 180 },
    { key: "short", label: t("休息", "Break"), value: focus.config.short, max: 60 },
    { key: "long", label: t("長休息", "Long break"), value: focus.config.long, max: 120 },
  ] as const);

  function pick(id: string) {
    focus.setTodo(store.find(id) ?? null);
  }

  /** 做完了：完成這筆待辦，計時繼續 */
  function finishTodo() {
    if (!current || current.done) return;
    store.complete(current);
    focus.setTodo(null);
  }
</script>

<div class="focus">
  <div class="dial" class:rest={s.phase !== "work"} role="timer" aria-label={`${phaseLabel(s.phase)} ${focus.text}`}>
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <circle class="track" cx="100" cy="100" r={R} />
      <circle class="arc" cx="100" cy="100" r={R} stroke-dasharray={RING} stroke-dashoffset={RING * focus.progress} />
    </svg>
    <div class="mid">
      <span class="phase">{phaseLabel(s.phase)}</span>
      <span class="time">{focus.text}</span>
      <span class="dots" aria-label={t(`這一輪完成 ${s.round} 次`, `${s.round} done this round`)}>
        {#each { length: focus.config.rounds } as _, i (i)}<i class:on={i < s.round}></i>{/each}
      </span>
    </div>
  </div>

  <div class="buttons">
    {#if focus.running}
      <button class="main" onclick={() => focus.pause()}>{t("暫停", "Pause")}</button>
    {:else}
      <button class="main" onclick={() => focus.start()}>{focus.active && s.phase === "work" ? t("繼續", "Resume") : s.phase === "work" ? t("開始專注", "Start focusing") : t("開始休息", "Start the break")}</button>
    {/if}
    {#if focus.active || s.phase !== "work"}
      <button onclick={() => focus.skip()}>{s.phase === "work" ? t("跳到休息", "Skip to break") : t("跳過休息", "Skip the break")}</button>
      <button onclick={() => focus.stop()}>{t("結束", "End")}</button>
    {/if}
  </div>

  <div class="task">
    <label for="focus-todo">{t("正在做", "Working on")}</label>
    <select id="focus-todo" value={current && !current.done ? current.id : ""} onchange={(e) => pick(e.currentTarget.value)}>
      <option value="">{t("不指定待辦", "Nothing in particular")}</option>
      {#if current && !current.done && !choices.some((c) => c.id === current.id)}<option value={current.id}>{current.title}</option>{/if}
      {#each choices as c (c.id)}<option value={c.id}>{c.title}</option>{/each}
    </select>
    {#if current && !current.done}
      <button onclick={finishTodo}>{t("做完了", "Done")}</button>
    {/if}
  </div>

  <p class="today">
    {#if focus.today.min}
      {t(`今天完成 ${focus.today.count} 個番茄鐘，專注了 ${focus.today.min} 分鐘`, `${plural(focus.today.count, "session")} today, ${focus.today.min} min focused`)}
    {:else}
      {t("今天還沒有專注紀錄", "No focus time yet today")}
    {/if}
  </p>

  <section class="set">
    <h2>{t("時間", "Lengths")}</h2>
    {#each lengths as l (l.key)}
      <label><span>{l.label}</span>
        <input type="number" inputmode="numeric" min="1" max={l.max} value={l.value} onchange={(e) => { focus.configure({ [l.key]: e.currentTarget.valueAsNumber }); e.currentTarget.value = String(focus.config[l.key]); }} />
        <small>{t("分鐘", "min")}</small></label>
    {/each}
    <label><span>{t("長休息前要專注幾次", "Sessions before a long break")}</span>
      <input type="number" inputmode="numeric" min="1" max="12" value={focus.config.rounds} onchange={(e) => { focus.configure({ rounds: e.currentTarget.valueAsNumber }); e.currentTarget.value = String(focus.config.rounds); }} />
      <small>{t("次", "times")}</small></label>
    <label><span>{t("專注完自動開始休息", "Start breaks automatically")}</span><input type="checkbox" checked={focus.config.autoBreak} onchange={(e) => focus.configure({ autoBreak: e.currentTarget.checked })} /></label>
    <label><span>{t("時間到時出聲", "Play a sound when time's up")}</span><input type="checkbox" checked={focus.config.sound} onchange={(e) => focus.configure({ sound: e.currentTarget.checked })} /></label>
  </section>
</div>

<style>
  .focus {
    --field: color-mix(in srgb, var(--text) 9%, transparent);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
  }
  .dial {
    position: relative;
    width: min(260px, 70vw);
    aspect-ratio: 1;
  }
  svg {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  circle {
    fill: none;
    stroke-width: 7;
  }
  .track {
    stroke: var(--field);
  }
  .arc {
    stroke: var(--accent);
    stroke-linecap: round;
    transition: stroke-dashoffset 0.5s linear;
  }
  .rest .arc {
    stroke: var(--ok);
  }
  .mid {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .phase {
    font-size: 14px;
    font-weight: 500;
    color: var(--sub);
  }
  .time {
    font-size: 48px;
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .dots {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }
  .dots i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ring);
    opacity: 0.45;
  }
  .dots i.on {
    background: var(--accent);
    opacity: 1;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .buttons button,
  .task button {
    min-height: 40px;
    padding: 0 18px;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 500;
    background: var(--field);
    color: var(--text);
  }
  .buttons .main {
    background: var(--accent);
    color: var(--on-accent, #fff);
  }
  .task {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    max-width: 460px;
    font-size: 14px;
  }
  .task label {
    flex: none;
    color: var(--sub);
  }
  select {
    flex: 1;
    min-width: 0;
    height: 40px;
    padding: 0 10px;
    border: 0;
    border-radius: 10px;
    background: var(--field);
    color: var(--text);
    font: inherit;
  }
  option {
    background: var(--raised);
    color: var(--text);
  }
  .today {
    margin: 0;
    font-size: 13px;
    color: var(--sub);
  }
  .set {
    width: 100%;
    max-width: 460px;
    padding: 6px 16px 10px;
    border-radius: 14px;
    background: var(--raised);
    box-shadow: var(--card-shadow);
  }
  h2 {
    margin: 8px 0 4px;
    font-size: 14px;
    font-weight: 700;
  }
  .set label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    font-size: 14px;
  }
  .set label span {
    flex: 1;
  }
  .set small {
    min-width: 30px;
    font-size: 13px;
    color: var(--sub);
  }
  .set input[type="number"] {
    width: 68px;
    height: 34px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: var(--field);
    color: var(--text);
    font: inherit;
    text-align: right;
  }
  .set input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
</style>
