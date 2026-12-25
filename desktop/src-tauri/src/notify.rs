//! 到了時間跳出 Windows 通知（番茄鐘、待辦到期）。前端排好時間後，視窗藏起來也會準時跳。

use crate::windows;
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{async_runtime::JoinHandle, AppHandle, Manager};

/// 還沒跳出來的通知，id → 等時間到的工作
#[derive(Default)]
pub struct Notices(Mutex<HashMap<String, JoinHandle<()>>>);

fn now_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs_f64() * 1000.0
}

/// at 是毫秒的時間戳；同一個 id 只留最後一次排的，已經過去的不跳
#[tauri::command]
pub fn notify_at(app: AppHandle, id: String, at: f64, title: String, body: String) {
    notify_cancel(app.clone(), id.clone());
    if at < now_ms() {
        return;
    }
    let (handle, key) = (app.clone(), id.clone());
    let task = tauri::async_runtime::spawn(async move {
        // 一次最多等 30 秒再對一次時間：電腦睡過之後才不會晚跳
        loop {
            let left = at - now_ms();
            if left <= 0.0 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(left.min(30_000.0) as u64 + 1)).await;
        }
        handle.state::<Notices>().0.lock().unwrap().remove(&key);
        // 睡醒才發現過了很久的就算了
        if now_ms() - at < 10.0 * 60_000.0 {
            show(&handle, &key, &title, &body);
        }
    });
    app.state::<Notices>().0.lock().unwrap().insert(id, task);
}

#[tauri::command]
pub fn notify_cancel(app: AppHandle, id: String) {
    if let Some(task) = app.state::<Notices>().0.lock().unwrap().remove(&id) {
        task.abort();
    }
}

/// Windows 不用先問；使用者可以在系統設定裡關掉
#[tauri::command]
pub fn notify_allow() -> bool {
    true
}

#[cfg(windows)]
fn show(app: &AppHandle, id: &str, title: &str, body: &str) {
    use tauri_winrt_notification::Toast;
    // 通知要掛在開始功能表裡有登記的 App 底下（安裝程式會登記）；開發版沒有安裝，借 PowerShell 的
    let app_id = if cfg!(debug_assertions) { Toast::POWERSHELL_APP_ID.to_string() } else { app.config().identifier.clone() };
    let (handle, view) = (app.clone(), id.to_string());
    let _ = Toast::new(&app_id)
        .title(title)
        .text1(body)
        .on_activated(move |_| {
            // 番茄鐘打開番茄鐘頁；待辦（due:<id>）打開那一筆；每天的摘要打開主頁
            let go = match view.strip_prefix("due:") {
                Some(todo) => format!("todo:{todo}"),
                None if view == "focus" => "focus".into(),
                None => "home".into(),
            };
            windows::show_main(&handle, Some(&go));
            Ok(())
        })
        .show();
}

#[cfg(not(windows))]
fn show(_: &AppHandle, _: &str, _: &str, _: &str) {}
