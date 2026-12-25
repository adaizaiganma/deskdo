//! 手機版和 Android 原生程式（Kotlin）之間的橋：資料變動時把清單交給主畫面小工具。
//!
//! 小工具（DeskdoWidget.kt）不一定在 App 執行時才更新（例如重新開機後），
//! 所以每次都把要顯示的待辦、連線設定整份寫給它，它自己存起來；
//! 在小工具上勾選完成時，它直接呼叫雲端的 API，App 下次回到前景時再同步。

use crate::store::{self, Folder, Snapshot, Todo};
use serde::Serialize;
use serde_json::json;
use std::{collections::HashSet, sync::Mutex};
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    AppHandle, Manager, Wry,
};

/// 最多交給小工具幾筆（太多也捲不完，完整清單在 App 裡）
const WIDGET_LIMIT: usize = 300;

struct Widget(PluginHandle<Wry>);

/// 上次送給小工具的內容；一樣就不再送
static LAST: Mutex<String> = Mutex::new(String::new());

pub fn init() -> TauriPlugin<Wry> {
    Builder::new("deskdo")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle = api.register_android_plugin("dev.deskdo.app", "WidgetPlugin")?;
                app.manage(Widget(handle));
            }
            #[cfg(not(target_os = "android"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WidgetData<'a> {
    api_base: &'a str,
    api_token: &'a str,
    today: &'a str,
    /// 介面語言（zh／en），小工具的文字跟著換
    lang: &'static str,
    configured: bool,
    folders: &'a [Folder],
    items: Vec<Item<'a>>,
}

#[derive(Serialize)]
struct Item<'a> {
    id: &'a str,
    title: &'a str,
    due: Option<&'a str>,
    /// 期限的時間 HH:MM；沒有就是一整天
    #[serde(rename = "dueTime")]
    due_time: Option<&'a str>,
    tags: &'a [String],
    priority: &'a str,
    /// 還沒完成的前一步的 id；有的話這一步還沒輪到（只在依標籤、資料夾篩選時顯示，淡色）
    after: Option<&'a str>,
    mail: bool,
    note: bool,
}

/// 小工具要的：所有還沒完成的，依期限排好（沒有期限的放最後，同一天有時間的照時間在前，再來高優先在前、低優先在後），
/// 分組由小工具自己做。每一筆附上它在等的前一步（還沒輪到的步驟只在篩選時顯示）
fn widget_items(todos: &[Todo]) -> Vec<Item<'_>> {
    let open: HashSet<&str> = todos.iter().filter(|t| !t.done).map(|t| t.id.as_str()).collect();
    let rank = |p: &str| match p {
        "high" => 0,
        "low" => 2,
        _ => 1,
    };
    let mut sorted: Vec<&Todo> = todos.iter().filter(|t| !t.done).collect();
    sorted.sort_by(|a, b| {
        let key = |t: &'_ Todo| {
            (t.due.is_none(), t.due.clone(), t.due_time.is_none(), t.due_time.clone(), rank(&t.priority), t.created_at.clone())
        };
        key(a).cmp(&key(b))
    });
    sorted.truncate(WIDGET_LIMIT);
    sorted
        .into_iter()
        .map(|t| Item {
            id: &t.id,
            title: &t.title,
            due: t.due.as_deref(),
            due_time: t.due.as_ref().and(t.due_time.as_deref()),
            tags: &t.tags,
            priority: &t.priority,
            after: t.after_id.as_deref().filter(|a| open.contains(a)),
            mail: t.source == "email",
            note: t.note.as_deref().is_some_and(|n| !n.trim().is_empty()),
        })
        .collect()
}

/// 從小工具、通知點進來時要打開什麼
#[derive(serde::Deserialize, Serialize)]
pub struct Open {
    /// 待辦的 id
    id: Option<String>,
    /// 哪一頁；add 是新增面板
    view: Option<String>,
    /// 新增面板預設的標籤、要不要放在今天
    tag: Option<String>,
    #[serde(default)]
    today: bool,
    /// 從別的 App 分享過來的標題和文字
    subject: Option<String>,
    text: Option<String>,
}

/// 小工具、通知上點了什麼（WidgetPlugin.takeOpen）；要在非主執行緒呼叫，Kotlin 端在主執行緒執行
pub fn take_open(app: &AppHandle) -> Option<Open> {
    let widget = app.try_state::<Widget>()?;
    call(&widget.0, "takeOpen", ())
}

// ---- 通知（Reminders.kt）。都是 async：等 Kotlin 回覆時不要卡住主執行緒 ----

/// 到了 at（毫秒）跳出通知；id 一樣的會蓋掉前一個
#[tauri::command]
pub async fn notify_at(app: AppHandle, id: String, at: i64, title: String, body: String) {
    if let Some(w) = app.try_state::<Widget>() {
        call::<serde_json::Value>(&w.0, "notifyAt", json!({ "id": id, "at": at, "title": title, "body": body }));
    }
}

#[tauri::command]
pub async fn notify_cancel(app: AppHandle, id: String) {
    if let Some(w) = app.try_state::<Widget>() {
        call::<serde_json::Value>(&w.0, "notifyCancel", json!({ "id": id }));
    }
}

/// 問使用者能不能通知；回傳現在能不能
#[tauri::command]
pub async fn notify_allow(app: AppHandle) -> bool {
    #[derive(serde::Deserialize)]
    struct Allowed {
        ok: bool,
    }
    let Some(w) = app.try_state::<Widget>() else { return false };
    call::<Allowed>(&w.0, "notifyAllow", ()).is_some_and(|a| a.ok)
}

/// 到期提醒的設定；要跳哪些由 Kotlin 自己算，App 沒開也會跳
#[tauri::command]
pub async fn set_reminders(app: AppHandle, config: serde_json::Value) {
    if let Some(w) = app.try_state::<Widget>() {
        call::<serde_json::Value>(&w.0, "reminders", config);
    }
}

/// 換了語言：用目前的清單重送一次
pub fn refresh_widget(app: &AppHandle) {
    let snap = store::snapshot(app);
    update_widget(app, &snap);
}

pub fn update_widget(app: &AppHandle, snap: &Snapshot) {
    let Some(widget) = app.try_state::<Widget>() else { return };
    let cfg = store::shared(app).config();
    let data = WidgetData {
        api_base: &cfg.api_base,
        api_token: &cfg.api_token,
        today: &snap.today,
        lang: if deskdo_core::i18n::en() { "en" } else { "zh" },
        configured: cfg.configured(),
        folders: &snap.folders,
        items: widget_items(&snap.todos),
    };
    let Ok(json) = serde_json::to_string(&data) else { return };
    {
        let mut last = LAST.lock().unwrap();
        if *last == json {
            return;
        }
        *last = json.clone();
    }
    // 呼叫 Kotlin 會等它回覆，不要卡住同步的流程
    let handle = widget.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let payload: serde_json::Value = serde_json::from_str(&json).unwrap_or_default();
        let _ = call::<serde_json::Value>(&handle, "update", payload);
    });
}

/// 呼叫 Kotlin 的 WidgetPlugin。只有 Android 有；在電腦上 cargo check／test 時什麼都不做
fn call<T: serde::de::DeserializeOwned>(handle: &PluginHandle<Wry>, method: &str, payload: impl Serialize) -> Option<T> {
    #[cfg(mobile)]
    return handle.run_mobile_plugin(method, payload).ok();
    #[cfg(not(mobile))]
    {
        let _ = (handle, method, payload);
        None
    }
}
