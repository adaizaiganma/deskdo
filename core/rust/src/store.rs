//! 待辦資料的本機狀態：輪詢、樂觀更新、失敗時復原。
//! 兩個視窗共用這一份資料；每次變動都會送出 "state" 事件。

use crate::{
    i18n::tr,
    api::{self, ApiResult},
    config::{self, Cache, Config},
};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::HashSet,
    sync::{
        atomic::{AtomicBool, AtomicU32},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

/// 刪除後可以「復原」的時間；過了才真的送出 DELETE
const DELETE_DELAY: Duration = Duration::from_secs(5);

/// 已完成的項目只同步最近這幾天的；更早的留在伺服器上（可以請 Claude 查詢）
pub const DONE_SYNC_DAYS: u32 = 30;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Todo {
    pub id: String,
    pub title: String,
    pub done: bool,
    pub done_at: Option<String>,
    pub due: Option<String>,
    /// 期限的時間 HH:MM；沒有就是一整天的待辦（雲端版本 6 起）
    pub due_time: Option<String>,
    /// 雲端版本 6 起可以有好幾個標籤；舊版雲端只有 tag
    pub tags: Vec<String>,
    /// 第一個標籤（舊版雲端只認得這個欄位）
    pub tag: Option<String>,
    pub priority: String,
    pub note: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub source: String,
    pub source_ref: Option<String>,
    /// 前一步的 id；前一步還沒完成時，這一筆先不顯示（雲端版本 5 起）
    pub after_id: Option<String>,
    /// 完成後多久再出現一次（daily、weekly…）；下一次由雲端新增（雲端版本 10 起）
    pub repeat: Option<String>,
    /// 這一次原定的日子；只把這一次改天時和 due 不一樣
    pub repeat_on: Option<String>,
}

impl Todo {
    /// 舊版雲端沒有 tags 時用 tag 補上；tag 一律是第一個標籤，沒有期限就沒有時間、不重複
    fn normalized(mut self) -> Todo {
        if self.tags.is_empty() {
            self.tags.extend(self.tag.take());
        }
        self.tag = self.tags.first().cloned();
        if self.due.is_none() {
            self.due_time = None;
            self.repeat = None;
        }
        self.repeat_on = self.repeat.as_ref().and(self.repeat_on.take().or_else(|| self.due.clone()));
        self
    }
}

/// 新增、修改時 tags 和 tag 一起送：新版雲端看 tags，舊版雲端只看 tag
fn pair_tags(fields: &mut Map<String, Value>) {
    if let Some(tags) = fields.get("tags").and_then(Value::as_array) {
        let first = tags.iter().find_map(Value::as_str).map(|s| Value::String(s.into())).unwrap_or(Value::Null);
        fields.insert("tag".into(), first);
    } else if let Some(tag) = fields.get("tag").cloned() {
        let tags = match tag.as_str().map(str::trim).filter(|s| !s.is_empty()) {
            Some(t) => vec![Value::String(t.into())],
            None => vec![],
        };
        fields.insert("tags".into(), Value::Array(tags));
    }
}

/// 標籤資料夾（只影響顯示；順序就是顯示順序）
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Folder {
    pub name: String,
    pub tags: Vec<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub todos: Vec<Todo>,
    pub folders: Vec<Folder>,
    /// 倒數日（雲端版本 11 起），原樣交給畫面合併；這次開啟後真的抓到清單才有
    #[serde(skip_serializing_if = "Option::is_none")]
    pub countdowns: Option<Value>,
    pub today: String,
    /// "syncing" | "ok" | "offline" | "error"
    pub status: &'static str,
    pub message: String,
    pub last_sync: Option<String>,
}

/// 系統匣要顯示的數字
#[derive(Debug, Default, PartialEq)]
pub struct DueCounts {
    pub open: usize,
    /// 今天到期、還沒過期的
    pub today: usize,
    pub overdue: usize,
    /// 今天接下來有時間的那一筆
    pub next: Option<(String, String)>,
}

impl Snapshot {
    /// 現在的時間 HH:MM 由本機決定
    pub fn due_counts(&self) -> DueCounts {
        self.due_counts_at(&chrono::Local::now().format("%H:%M").to_string())
    }

    /// 和介面的算法一樣：今天到期而且時間已經過了的算逾期；前一步還沒完成的步驟還不能做，不算進去
    fn due_counts_at(&self, now: &str) -> DueCounts {
        let open_ids: HashSet<&str> = self.todos.iter().filter(|t| !t.done).map(|t| t.id.as_str()).collect();
        let mut c = DueCounts::default();
        for t in self.todos.iter().filter(|t| !t.done && !t.after_id.as_deref().is_some_and(|p| open_ids.contains(p))) {
            c.open += 1;
            let Some(due) = t.due.as_deref() else { continue };
            let time = t.due_time.as_deref();
            if due < self.today.as_str() || (due == self.today && time.is_some_and(|x| x < now)) {
                c.overdue += 1;
            } else if due == self.today {
                c.today += 1;
                if let Some(time) = time.filter(|x| c.next.as_ref().is_none_or(|(n, _)| *x < n.as_str())) {
                    c.next = Some((time.into(), t.title.clone()));
                }
            }
        }
        c
    }
}

pub struct Inner {
    todos: Vec<Todo>,
    folders: Vec<Folder>,
    /// 不存進快取：舊的拿來合併會出錯
    countdowns: Option<Value>,
    server_today: Option<String>,
    status: &'static str,
    message: String,
    last_sync: Option<String>,
    etag: Option<String>,
    pending: u32, // 進行中的修改請求數
    /// 每次開始、完成修改都加一；抓清單的途中變了，抓到的就可能是修改前的舊資料
    changes: u64,
    fetching: bool,
    refetch_after: bool,
    force_next: bool,
    /// 已按刪除、還在等待復原期限的項目
    hidden: HashSet<String>,
}

pub struct Shared {
    pub inner: Mutex<Inner>,
    pub config: Mutex<Config>,
    pub client: reqwest::Client,
    wake: Notify,
    pub fx_main: AtomicBool,
    /// 雲端 Worker 的版本；0 表示還不知道
    pub cloud_version: AtomicU32,
}

impl Shared {
    pub fn new() -> Self {
        let cache = config::load_cache().unwrap_or_default();
        Self {
            inner: Mutex::new(Inner::new(cache)),
            config: Mutex::new(Config::load()),
            client: reqwest::Client::new(),
            wake: Notify::new(),
            fx_main: AtomicBool::new(false),
            cloud_version: AtomicU32::new(0),
        }
    }

    pub fn config(&self) -> Config {
        self.config.lock().unwrap().clone()
    }

    /// 立即同步一次；force 會忽略 ETag 重新下載
    pub fn wake(&self, force: bool) {
        let mut g = self.inner.lock().unwrap();
        if force {
            g.force_next = true;
            g.etag = None;
        }
        drop(g);
        self.wake.notify_one();
    }
}

pub fn shared(app: &AppHandle) -> Arc<Shared> {
    app.state::<Arc<Shared>>().inner().clone()
}

fn local_today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

impl Inner {
    fn new(cache: Cache) -> Self {
        Self {
            todos: cache.todos,
            folders: cache.folders,
            countdowns: None,
            server_today: cache.today,
            status: "syncing",
            message: String::new(),
            last_sync: None,
            etag: None,
            pending: 0,
            changes: 0,
            fetching: false,
            refetch_after: false,
            force_next: false,
            hidden: HashSet::new(),
        }
    }

    /// 開始一個修改請求；完成時呼叫 finish
    fn begin(&mut self) {
        self.pending += 1;
        self.changes += 1;
    }

    /// 抓清單的請求完成了；seen 是送出時的 changes。回傳有沒有換成新的資料
    fn fetched(&mut self, seen: u64, r: &ApiResult) -> bool {
        self.fetching = false;
        let stale = seen != self.changes;
        if stale && self.pending > 0 {
            self.refetch_after = true;
        }
        if let Some(err) = &r.error {
            self.status = if r.offline() { "offline" } else { "error" };
            self.message = err.clone();
            return false;
        }
        let mut updated = false;
        if r.status == 200 {
            let field = |key: &str| r.data.as_ref().and_then(|d| d.get(key)).cloned();
            let Some(todos) = field("todos").and_then(|v| serde_json::from_value(v).ok()) else {
                // 不是清單（例如公用 Wi-Fi 的登入頁）：留著原本的資料
                self.status = "error";
                self.message = tr("伺服器回應格式錯誤", "Unexpected server response").into();
                return false;
            };
            if !stale {
                self.etag = r.etag.clone();
                self.server_today = field("today").and_then(|v| v.as_str().map(String::from));
                self.todos = todos;
                // 雲端版本 4 起才有資料夾；舊版沒有這個欄位就當作沒有資料夾
                self.folders = field("folders").and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
                self.countdowns = field("countdowns").filter(Value::is_object);
                updated = true;
            }
        }
        self.last_sync = Some(chrono::Local::now().format("%H:%M").to_string());
        self.status = "ok";
        self.message.clear();
        updated
    }

    /// 伺服器的「今天」（Asia/Taipei）和本機日期取較晚者
    fn today(&self) -> String {
        let local = local_today();
        match &self.server_today {
            Some(s) if s.len() == 10 && *s > local => s.clone(),
            _ => local,
        }
    }

    fn snapshot(&self) -> Snapshot {
        Snapshot {
            todos: self.visible_todos(),
            folders: self.folders.clone(),
            countdowns: self.countdowns.clone(),
            today: self.today(),
            status: self.status,
            message: self.message.clone(),
            last_sync: self.last_sync.clone(),
        }
    }

    /// 去掉等待刪除的項目；接在它們後面的步驟改接到它們的前一步（和雲端真的刪除後一樣）
    fn visible_todos(&self) -> Vec<Todo> {
        let after_of = |id: &str| self.todos.iter().find(|t| t.id == id).and_then(|t| t.after_id.clone());
        self.todos
            .iter()
            .filter(|t| !self.hidden.contains(&t.id))
            .map(|t| {
                let mut t = t.clone().normalized();
                let mut guard = 0;
                while let Some(prev) = t.after_id.clone().filter(|p| self.hidden.contains(p)) {
                    t.after_id = after_of(&prev);
                    guard += 1;
                    if guard > self.hidden.len() {
                        break;
                    }
                }
                t
            })
            .collect()
    }

    fn replace(&mut self, id: &str, new: Option<Todo>) {
        if let Some(i) = self.todos.iter().position(|t| t.id == id) {
            match new {
                Some(t) => self.todos[i] = t,
                None => {
                    self.todos.remove(i);
                }
            }
        }
    }
}

pub fn snapshot(app: &AppHandle) -> Snapshot {
    shared(app).inner.lock().unwrap().snapshot()
}

pub fn emit(app: &AppHandle) {
    let snap = snapshot(app);
    crate::snapshot_changed(app, &snap);
    let _ = app.emit("state", &snap);
}

// ---- 同步 ----

/// 多久檢查一次雲端 Worker 有沒有新版本
const VERSION_CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);

pub fn start_sync(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let s = shared(&app);
        let mut version_checked: Option<(Instant, String)> = None;
        loop {
            refresh(&app).await;
            // 啟動時、換了連線設定（網址或 token）時、之後每 6 小時檢查一次
            let cfg = s.config();
            let conn = format!("{}\n{}", cfg.api_base, cfg.api_token);
            if version_checked.as_ref().is_none_or(|(t, c)| *c != conn || t.elapsed() > VERSION_CHECK_INTERVAL) {
                crate::setup::check_cloud_version(&app).await;
                version_checked = Some((Instant::now(), conn));
            }
            let secs = s.config().poll_seconds.max(10);
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(secs)) => {}
                _ = s.wake.notified() => {}
            }
        }
    });
}

async fn refresh(app: &AppHandle) {
    let s = shared(app);
    let cfg = s.config();
    let (etag, seen) = {
        let mut g = s.inner.lock().unwrap();
        if !cfg.configured() {
            g.status = "error";
            g.message = tr("尚未設定 API", "The API isn't set up yet").into();
            drop(g);
            emit(app);
            return;
        }
        if g.pending > 0 {
            // 修改還沒完成時抓到的資料可能是舊的，等修改完成後再抓
            g.refetch_after = true;
            return;
        }
        if g.fetching {
            return;
        }
        g.fetching = true;
        let force = std::mem::take(&mut g.force_next);
        let etag = if force { None } else { g.etag.clone() };
        let show_syncing = g.status != "ok";
        if show_syncing {
            g.status = "syncing";
        }
        let seen = g.changes;
        drop(g);
        if show_syncing {
            emit(app);
        }
        (etag, seen)
    };

    let path = format!("/api/todos?doneDays={DONE_SYNC_DAYS}");
    let r = api::send(&s.client, &cfg, Method::GET, &path, None, etag.as_deref()).await;
    let stale = {
        let mut g = s.inner.lock().unwrap();
        if g.fetched(seen, &r) {
            config::save_cache(&Cache {
                today: g.server_today.clone(),
                todos: g.todos.clone(),
                folders: g.folders.clone(),
            });
        }
        seen != g.changes && r.error.is_none()
    };
    if stale {
        s.wake(false); // 修改還沒完成的話，refresh 會等它完成
    }
    emit(app);
}

// ---- 修改（先更新畫面，失敗再復原） ----

fn failure(r: &ApiResult) -> Option<String> {
    r.error.as_ref().map(|e| if r.offline() { tr("離線中，修改未儲存", "Offline, the change wasn't saved").to_string() } else { e.clone() })
}

/// 修改請求完成後呼叫。成功時套用伺服器回傳的資料，失敗時復原並回傳錯誤訊息。
fn finish(
    app: &AppHandle,
    fail: Option<(bool, String)>,
    on_ok: impl FnOnce(&mut Inner),
    undo: impl FnOnce(&mut Inner),
) -> Result<(), String> {
    let s = shared(app);
    let ok = fail.is_none();
    let refetch = {
        let mut g = s.inner.lock().unwrap();
        g.pending = g.pending.saturating_sub(1);
        g.changes += 1;
        match &fail {
            None => on_ok(&mut g),
            Some((offline, msg)) => {
                undo(&mut g);
                g.status = if *offline { "offline" } else { "error" };
                g.message = msg.clone();
            }
        }
        g.etag = None; // 確保下一次輪詢拿到最新資料
        let need = g.pending == 0 && (g.refetch_after || ok);
        if need {
            g.refetch_after = false;
        }
        need
    };
    emit(app);
    if refetch {
        s.wake(false);
    }
    match fail {
        None => Ok(()),
        Some((_, msg)) => Err(msg),
    }
}

fn str_field(fields: &Map<String, Value>, key: &str) -> Option<String> {
    fields.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(String::from)
}

#[tauri::command]
pub fn get_state(app: AppHandle) -> Snapshot {
    snapshot(&app)
}

#[tauri::command]
pub fn refresh_now(app: AppHandle) {
    shared(&app).wake(true);
}

#[tauri::command]
pub async fn add_todo(app: AppHandle, mut fields: Map<String, Value>) -> Result<Todo, String> {
    let title = str_field(&fields, "title").ok_or(tr("標題不能是空的", "The title can't be empty"))?;
    pair_tags(&mut fields);
    let s = shared(&app);
    let cfg = s.config();
    let tmp_id = format!("tmp-{:x}", chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default());
    let now = now_iso();
    let local = Todo {
        id: tmp_id.clone(),
        title,
        due: str_field(&fields, "due"),
        due_time: str_field(&fields, "dueTime"),
        tags: fields
            .get("tags")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect())
            .unwrap_or_default(),
        priority: str_field(&fields, "priority").unwrap_or_else(|| "normal".into()),
        note: str_field(&fields, "note"),
        created_at: now.clone(),
        updated_at: now,
        source: "manual".into(),
        after_id: str_field(&fields, "afterId"),
        repeat: str_field(&fields, "repeat"),
        ..Default::default()
    }
    .normalized();
    {
        let mut g = s.inner.lock().unwrap();
        g.todos.push(local);
        g.begin();
    }
    emit(&app);

    let body = Value::Object(fields);
    let r = api::send(&s.client, &cfg, Method::POST, "/api/todos", Some(&body), None).await;
    let created: Option<Todo> = r.data.clone().and_then(|v| serde_json::from_value(v).ok());
    let fail = match (&created, failure(&r)) {
        (_, Some(msg)) => Some((r.offline(), msg)),
        (None, None) => Some((false, tr("伺服器回應格式錯誤", "Unexpected server response").to_string())),
        _ => None,
    };
    let id2 = tmp_id.clone();
    let c2 = created.clone();
    finish(
        &app,
        fail,
        move |g| {
            // 前一步原本就有下一步時，雲端會把新的這筆插在中間；本機先跟著改，下一次同步再確認
            if let Some(c) = &c2 {
                if let Some(prev) = &c.after_id {
                    for t in g.todos.iter_mut().filter(|t| t.after_id.as_ref() == Some(prev) && t.id != tmp_id) {
                        t.after_id = Some(c.id.clone());
                    }
                }
            }
            g.replace(&tmp_id, c2)
        },
        move |g| g.replace(&id2, None),
    )?;
    Ok(created.unwrap_or_default())
}

#[tauri::command]
pub async fn update_todo(app: AppHandle, id: String, patch: Map<String, Value>) -> Result<(), String> {
    const ALLOWED: [&str; 10] = ["title", "due", "dueTime", "tags", "tag", "priority", "note", "done", "afterId", "repeat"];
    let mut patch: Map<String, Value> = patch.into_iter().filter(|(k, _)| ALLOWED.contains(&k.as_str())).collect();
    pair_tags(&mut patch);
    if id.starts_with("tmp-") || patch.is_empty() {
        return Ok(());
    }
    let s = shared(&app);
    let cfg = s.config();
    let old = {
        let mut g = s.inner.lock().unwrap();
        // 不在清單上的（太久以前完成、沒有同步的）直接送出，成功了才放進清單
        let old = match g.todos.iter_mut().find(|t| t.id == id) {
            None => None,
            Some(t) => {
                let old = t.clone();
                let mut v = serde_json::to_value(&*t).map_err(|e| e.to_string())?;
                for (k, val) in &patch {
                    v[k.as_str()] = val.clone();
                }
                if let Some(done) = patch.get("done").and_then(Value::as_bool) {
                    v["doneAt"] = if done { Value::String(now_iso()) } else { Value::Null };
                }
                // 重複從新的期限重新算起；只改期限的話原定的日子不變（和雲端一樣）
                if patch.contains_key("repeat") {
                    v["repeatOn"] = v["due"].clone();
                }
                *t = serde_json::from_value::<Todo>(v).map_err(|e| e.to_string())?.normalized();
                Some(old)
            }
        };
        g.begin();
        old
    };
    emit(&app);

    let body = Value::Object(patch);
    let path = format!("/api/todos/{id}");
    let r = api::send(&s.client, &cfg, Method::PATCH, &path, Some(&body), None).await;
    let server: Option<Todo> = r.data.clone().and_then(|v| serde_json::from_value(v).ok());
    let fail = failure(&r).map(|m| (r.offline(), m));
    let id2 = id.clone();
    finish(
        &app,
        fail,
        move |g| {
            let Some(t) = server else { return };
            if g.todos.iter().any(|x| x.id == id) {
                g.replace(&id, Some(t));
            } else {
                g.todos.push(t);
            }
        },
        move |g| {
            if let Some(old) = old {
                g.replace(&id2, Some(old));
            }
        },
    )
}

/// 最近完成的 limit 筆，不限 30 天；只給「更早完成的」看，不放進清單
#[tauri::command]
pub async fn list_done(app: AppHandle, limit: u32) -> Result<Vec<Todo>, String> {
    let s = shared(&app);
    let path = format!("/api/todos?status=done&limit={limit}");
    let r = api::send(&s.client, &s.config(), Method::GET, &path, None, None).await;
    if let Some(e) = r.error {
        return Err(e);
    }
    let todos = r.data.and_then(|mut d| d.get_mut("todos").map(Value::take));
    let todos: Vec<Todo> = todos
        .and_then(|v| serde_json::from_value(v).ok())
        .ok_or(tr("伺服器回應格式錯誤", "Unexpected server response"))?;
    Ok(todos.into_iter().map(Todo::normalized).collect())
}

/// 整份取代標籤資料夾
#[tauri::command]
pub async fn set_folders(app: AppHandle, folders: Vec<Folder>) -> Result<(), String> {
    let s = shared(&app);
    let cfg = s.config();
    let old = {
        let mut g = s.inner.lock().unwrap();
        g.begin();
        std::mem::replace(&mut g.folders, folders.clone())
    };
    emit(&app);

    let body = serde_json::json!({ "folders": folders });
    let r = api::send(&s.client, &cfg, Method::PUT, "/api/folders", Some(&body), None).await;
    let server: Option<Vec<Folder>> = r.data.as_ref().and_then(|v| v.get("folders")).cloned().and_then(|v| serde_json::from_value(v).ok());
    let fail = failure(&r).map(|m| (r.offline(), m));
    finish(
        &app,
        fail,
        move |g| {
            if let Some(f) = server {
                g.folders = f;
            }
        },
        move |g| g.folders = old,
    )
}

/// 倒數日的修改；畫面由 core/src/countdowns.svelte.ts 管，失敗時它會再試，所以不改同步狀態
#[tauri::command]
pub async fn save_countdowns(app: AppHandle, db: String, set: Value, remove: Vec<String>) -> Result<Value, String> {
    let s = shared(&app);
    let cfg = s.config();
    let body = serde_json::json!({ "db": db, "set": set, "remove": remove });
    let r = api::send(&s.client, &cfg, Method::POST, "/api/countdowns", Some(&body), None).await;
    if let Some(e) = r.error {
        return Err(e);
    }
    let saved = r
        .data
        .and_then(|mut d| d.get_mut("countdowns").map(Value::take))
        .filter(Value::is_object)
        .ok_or(tr("伺服器回應格式錯誤", "Unexpected server response"))?;
    let mut g = s.inner.lock().unwrap();
    g.changes += 1; // 抓到一半的清單是舊的
    g.countdowns = Some(saved.clone());
    Ok(saved)
}

/// 一筆待辦、一個資料夾的標籤：from 換成 to，位置不變；本來就有 to 就只留一個。和 core/src/tags.ts 一樣
fn rename_in(tags: &[String], from: &str, to: Option<&str>) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(tags.len());
    for t in tags {
        let t = if t == from { to } else { Some(t.as_str()) };
        if let Some(t) = t.filter(|t| !out.iter().any(|x| x == t)) {
            out.push(t.into());
        }
    }
    out
}

fn rename_in_folders(folders: &[Folder], from: &str, to: Option<&str>) -> Vec<Folder> {
    // 合併：另一個標籤已經在某個資料夾裡，就留在原本的地方
    let to = to.filter(|to| !folders.iter().any(|f| f.tags.iter().any(|t| t == to)));
    folders
        .iter()
        .map(|f| Folder { tags: if f.tags.iter().any(|t| t == from) { rename_in(&f.tags, from, to) } else { f.tags.clone() }, ..f.clone() })
        .collect()
}

/// 所有待辦（包含已完成的）和資料夾裡的標籤一起改；to 是 None 表示拿掉
#[tauri::command]
pub async fn rename_tag(app: AppHandle, from: String, to: Option<String>) -> Result<(), String> {
    let s = shared(&app);
    let cfg = s.config();
    let (old_folders, old_todos) = {
        let mut g = s.inner.lock().unwrap();
        let folders = rename_in_folders(&g.folders, &from, to.as_deref());
        let old_folders = std::mem::replace(&mut g.folders, folders);
        let mut old = Vec::new();
        for t in g.todos.iter_mut().filter(|t| t.tags.contains(&from)) {
            old.push((t.id.clone(), t.tags.clone()));
            t.tags = rename_in(&t.tags, &from, to.as_deref());
            t.tag = t.tags.first().cloned();
        }
        g.begin();
        (old_folders, old)
    };
    emit(&app);

    let body = serde_json::json!({ "from": from, "to": to });
    let r = api::send(&s.client, &cfg, Method::POST, "/api/tags/rename", Some(&body), None).await;
    let fail = failure(&r).map(|m| (r.offline(), m));
    finish(&app, fail, |_| {}, move |g| {
        g.folders = old_folders;
        for (id, tags) in old_todos {
            if let Some(t) = g.todos.iter_mut().find(|t| t.id == id) {
                t.tag = tags.first().cloned();
                t.tags = tags;
            }
        }
    })
}

/// 先從畫面上隱藏；DELETE_DELAY 之內呼叫 undo_delete 就不會真的刪除
#[tauri::command]
pub async fn delete_todo(app: AppHandle, id: String) -> Result<(), String> {
    if id.starts_with("tmp-") {
        return Ok(());
    }
    let s = shared(&app);
    s.inner.lock().unwrap().hidden.insert(id.clone());
    emit(&app);

    tokio::time::sleep(DELETE_DELAY).await;

    let (idx, todo, relinked) = {
        let mut g = s.inner.lock().unwrap();
        if !g.hidden.remove(&id) {
            return Ok(()); // 已復原
        }
        let Some(idx) = g.todos.iter().position(|t| t.id == id) else {
            return Ok(());
        };
        let t = g.todos.remove(idx);
        // 刪掉中間一步時，雲端會把前後接起來；本機先跟著改，失敗時再改回來
        let mut relinked = Vec::new();
        for next in g.todos.iter_mut().filter(|n| n.after_id.as_ref() == Some(&t.id)) {
            next.after_id = t.after_id.clone();
            relinked.push(next.id.clone());
        }
        g.begin();
        (idx, t, relinked)
    };
    emit(&app);

    let cfg = s.config();
    let path = format!("/api/todos/{id}");
    let r = api::send(&s.client, &cfg, Method::DELETE, &path, None, None).await;
    // 404：別處已經刪掉了，也算成功
    let fail = if r.status == 404 { None } else { failure(&r).map(|m| (r.offline(), m)) };
    finish(&app, fail, |_| {}, move |g| {
        for next in g.todos.iter_mut().filter(|n| relinked.contains(&n.id)) {
            next.after_id = Some(todo.id.clone());
        }
        let i = idx.min(g.todos.len());
        g.todos.insert(i, todo);
    })
}

#[tauri::command]
pub fn undo_delete(app: AppHandle, id: String) {
    shared(&app).inner.lock().unwrap().hidden.remove(&id);
    emit(&app);
}

/// 結束程式前，把還在等待復原期限的刪除送出去
pub async fn flush_deletes(app: &AppHandle) {
    let s = shared(app);
    let ids: Vec<String> = s.inner.lock().unwrap().hidden.drain().collect();
    let cfg = s.config();
    for id in ids {
        let path = format!("/api/todos/{id}");
        let _ = tokio::time::timeout(
            Duration::from_secs(5),
            api::send(&s.client, &cfg, Method::DELETE, &path, None, None),
        )
        .await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn todo(v: Value) -> Todo {
        serde_json::from_value::<Todo>(v).unwrap().normalized()
    }

    #[test]
    fn renaming_a_tag() {
        let v = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(rename_in(&v(&["a", "b", "c"]), "b", Some("x")), ["a", "x", "c"]);
        assert_eq!(rename_in(&v(&["a", "b", "c"]), "a", Some("c")), ["c", "b"]);
        assert_eq!(rename_in(&v(&["a", "b"]), "a", None), ["b"]);
        let f = [Folder { name: "課".into(), tags: v(&["a", "b"]) }, Folder { name: "工作".into(), tags: v(&["c"]) }];
        let tags = |to| rename_in_folders(&f, "a", to).into_iter().map(|f| f.tags).collect::<Vec<_>>();
        assert_eq!(tags(Some("x")), [v(&["x", "b"]), v(&["c"])]);
        assert_eq!(tags(Some("c")), [v(&["b"]), v(&["c"])]);
    }

    #[test]
    fn repeating_needs_a_due_date() {
        let t = todo(json!({ "id": "a", "due": "2030-01-07", "repeat": "weekly" }));
        assert_eq!((t.repeat.as_deref(), t.repeat_on.as_deref()), (Some("weekly"), Some("2030-01-07")));
        // 只延後這一次
        let t = todo(json!({ "id": "a", "due": "2030-01-08", "repeat": "weekly", "repeatOn": "2030-01-07" }));
        assert_eq!(t.repeat_on.as_deref(), Some("2030-01-07"));
        let t = todo(json!({ "id": "a", "due": null, "repeat": "weekly", "repeatOn": "2030-01-07" }));
        assert_eq!((t.repeat, t.repeat_on), (None, None));
    }

    fn list(titles: &[&str]) -> ApiResult {
        let todos: Vec<Value> = titles.iter().map(|t| json!({ "id": t, "title": t })).collect();
        ApiResult { status: 200, data: Some(json!({ "today": "2030-01-01", "todos": todos })), error: None, etag: Some("e".into()) }
    }

    fn titles(g: &Inner) -> Vec<&str> {
        g.todos.iter().map(|t| t.title.as_str()).collect()
    }

    #[test]
    fn list_fetched_before_a_change_is_ignored() {
        let mut g = Inner::new(Cache::default());
        assert!(g.fetched(g.changes, &list(&["a"])));
        assert_eq!(titles(&g), ["a"]);

        // 抓的途中修改開始又完成：抓到的可能是修改前的資料
        let seen = g.changes;
        g.begin();
        g.pending -= 1;
        g.changes += 1;
        assert!(!g.fetched(seen, &list(&["old"])));
        assert_eq!(titles(&g), ["a"]);

        // 修改還沒完成：等完成後再抓
        let seen = g.changes;
        g.begin();
        assert!(!g.fetched(seen, &list(&["old"])));
        assert_eq!(titles(&g), ["a"]);
        assert!(g.refetch_after);
    }

    #[test]
    fn a_response_that_is_not_a_list_keeps_the_todos() {
        let mut g = Inner::new(Cache::default());
        g.fetched(g.changes, &list(&["a"]));
        let html = ApiResult { status: 200, data: None, error: None, etag: None };
        assert!(!g.fetched(g.changes, &html));
        assert_eq!(titles(&g), ["a"]);
        assert_eq!(g.status, "error");
    }

    #[test]
    fn old_cloud_tag_becomes_tags() {
        let t = todo(json!({ "id": "a", "tag": "微積分", "due": null, "dueTime": "09:00" }));
        assert_eq!(t.tags, ["微積分"]);
        assert_eq!(t.tag.as_deref(), Some("微積分"));
        assert_eq!(t.due_time, None);
    }

    #[test]
    fn a_time_that_has_passed_today_counts_as_overdue() {
        let mut g = Inner::new(Cache::default());
        g.todos = vec![
            todo(json!({ "id": "a", "due": "2030-01-09" })),
            todo(json!({ "id": "b", "due": "2030-01-10", "dueTime": "09:00" })),
            todo(json!({ "id": "c", "title": "開會", "due": "2030-01-10", "dueTime": "14:00" })),
            todo(json!({ "id": "d", "title": "晚餐", "due": "2030-01-10", "dueTime": "18:00" })),
            todo(json!({ "id": "e", "due": "2030-01-10" })),
            todo(json!({ "id": "f", "due": "2030-01-10", "afterId": "e" })),
            todo(json!({ "id": "g" })),
            todo(json!({ "id": "h", "due": "2030-01-01", "done": true })),
        ];
        let mut snap = g.snapshot();
        snap.today = "2030-01-10".into();
        let want = DueCounts { open: 6, today: 3, overdue: 2, next: Some(("14:00".into(), "開會".into())) };
        assert_eq!(snap.due_counts_at("12:00"), want);
    }

    #[test]
    fn tag_is_first_of_tags() {
        let t = todo(json!({ "id": "a", "tags": ["考試", "微積分"], "tag": "微積分", "due": "2030-01-02", "dueTime": "09:00" }));
        assert_eq!(t.tag.as_deref(), Some("考試"));
        assert_eq!(t.due_time.as_deref(), Some("09:00"));
    }

    #[test]
    fn pair_tags_fills_the_other_field() {
        let mut m = json!({ "tags": ["a", "b"] }).as_object().unwrap().clone();
        pair_tags(&mut m);
        assert_eq!(m["tag"], json!("a"));
        let mut m = json!({ "tags": [] }).as_object().unwrap().clone();
        pair_tags(&mut m);
        assert_eq!(m["tag"], Value::Null);
        let mut m = json!({ "tag": "x" }).as_object().unwrap().clone();
        pair_tags(&mut m);
        assert_eq!(m["tags"], json!(["x"]));
        let mut m = json!({ "tag": null }).as_object().unwrap().clone();
        pair_tags(&mut m);
        assert_eq!(m["tags"], json!([]));
        let mut m = json!({ "title": "t" }).as_object().unwrap().clone();
        pair_tags(&mut m);
        assert!(!m.contains_key("tags") && !m.contains_key("tag"));
    }
}
