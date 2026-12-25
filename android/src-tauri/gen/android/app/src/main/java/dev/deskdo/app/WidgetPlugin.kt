package dev.deskdo.app

import android.Manifest
import android.app.Activity
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import app.tauri.annotation.Command
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

/**
 * Rust（src/mobile.rs）每次資料變動時呼叫 update，把小工具要顯示的清單和連線設定整份交過來。
 * 存起來之後，就算 App 沒在執行（例如重新開機後），小工具也能顯示、勾選完成。
 */
@TauriPlugin(permissions = [Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notify")])
class WidgetPlugin(private val activity: Activity) : Plugin(activity) {
  /** Tauri 在主執行緒呼叫外掛：寫檔、重建小工具會讓畫面卡一下，所以交給背景執行緒 */
  private val worker = Executors.newSingleThreadExecutor()

  /** 還沒處理的最新一份；連續改了好幾次時只處理最後一份 */
  private val latest = AtomicReference<String?>(null)

  @Command
  fun update(invoke: Invoke) {
    if (latest.getAndSet(invoke.getRawArgs()) == null) {
      worker.execute {
        val json = latest.getAndSet(null) ?: return@execute
        WidgetStore.saveFromApp(activity, json)
        DeskdoWidget.refreshAll(activity)
        DeskdoWidget.scheduleTick(activity)
        Reminders.schedule(activity)
      }
    }
    invoke.resolve()
  }

  /** 小工具、通知上點了什麼（App 打開後展開它）；拿過就清掉 */
  @Command
  fun takeOpen(invoke: Invoke) {
    val r = JSObject()
    if (OpenRequest.view == "add") (activity as? MainActivity)?.showKeyboard()
    r.put("id", OpenRequest.todo)
    r.put("view", OpenRequest.view)
    r.put("tag", OpenRequest.tag)
    r.put("today", OpenRequest.today)
    r.put("subject", OpenRequest.subject)
    r.put("text", OpenRequest.text)
    OpenRequest.clear()
    invoke.resolve(r)
  }

  // ── 通知（Reminders.kt） ──

  @Command
  fun reminders(invoke: Invoke) = inBackground(invoke) { Reminders.configure(activity, it) }

  @Command
  fun notifyAt(invoke: Invoke) = inBackground(invoke) { Reminders.setNotice(activity, it.getString("id"), it) }

  @Command
  fun notifyCancel(invoke: Invoke) = inBackground(invoke) { Reminders.cancelNotice(activity, it.getString("id")) }

  private fun inBackground(invoke: Invoke, run: (JSONObject) -> Unit) {
    val args = invoke.getRawArgs()
    worker.execute { run(JSONObject(args)) }
    invoke.resolve()
  }

  /** 問使用者能不能通知（Android 13 起要問；已經答過「不要」兩次的，系統不會再跳出來） */
  @Command
  fun notifyAllow(invoke: Invoke) {
    if (NotificationManagerCompat.from(activity).areNotificationsEnabled() || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) allowed(invoke)
    else requestPermissionForAlias("notify", invoke, "allowed")
  }

  @PermissionCallback
  fun allowed(invoke: Invoke) {
    invoke.resolve(JSObject().put("ok", NotificationManagerCompat.from(activity).areNotificationsEnabled()))
  }
}

/** 小工具（DeskdoWidget）、通知和 App 在同一個 process，點了什麼就記在這裡，App 前端回到前景時來拿 */
object OpenRequest {
  @Volatile var todo: String? = null
  /** 要打開哪一頁（home、focus）；add 是新增面板 */
  @Volatile var view: String? = null
  /** 新增面板預設的標籤、要不要放在今天 */
  @Volatile var tag: String? = null
  @Volatile var today = false
  /** 從別的 App 分享過來的標題（不一定有）和文字 */
  @Volatile var subject: String? = null
  @Volatile var text: String? = null

  fun clear() {
    todo = null
    view = null
    tag = null
    today = false
    subject = null
    text = null
  }
}
