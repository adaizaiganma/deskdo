package dev.deskdo.app

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import kotlin.concurrent.thread

/**
 * 系統通知：待辦到期前的提醒、每天的摘要，以及 App 自己排的（番茄鐘）。
 *
 * App 沒在執行時也要會跳，所以不靠網頁算，直接從小工具那份清單（WidgetStore）算出接下來要跳的，
 * 只排最近的一個鬧鐘，跳了再排下一個。規則和電腦版的 core/src/reminders.ts 一樣：
 * 提前的時間還沒到就提前提醒，已經過了就到期時提醒，每一筆只提醒一次；期限改了算新的一次。
 */
object Reminders {
  private const val CHANNEL_DUE = "due"
  private const val CHANNEL_TIMER = "timer"
  /** 晚了這麼久（手機關機）就不補跳了 */
  private const val LATE_MS = 12 * 3600_000L
  private const val DAYS = 7

  private fun prefs(context: Context) = context.getSharedPreferences("reminders", Context.MODE_PRIVATE)

  private fun tr(zh: String, en: String) = if (WidgetStore.en) en else zh

  fun on(context: Context) = prefs(context).getBoolean("on", false)

  // ── App 交來的設定 ──

  /** 設定頁的「提醒」：{ on, lead（分鐘）, daily（HH:mm 或 null） } */
  @Synchronized
  fun configure(context: Context, o: JSONObject) {
    prefs(context).edit()
      .putBoolean("on", o.optBoolean("on"))
      .putInt("lead", o.optInt("lead", 10).coerceIn(0, 24 * 60))
      .putString("daily", if (o.isNull("daily")) null else o.optString("daily"))
      .apply()
    schedule(context)
    DeskdoWidget.scheduleTick(context)
  }

  /** App 自己排的一則（番茄鐘）；id 一樣的蓋掉前一個 */
  @Synchronized
  fun setNotice(context: Context, id: String, o: JSONObject) {
    val all = json(context, "notices").put(id, o)
    prefs(context).edit().putString("notices", all.toString()).apply()
    // 同一個 id 換了時間：已經過了、還沒跳的那次不要了
    save(context, planned(context).apply { remove("n:$id") })
    schedule(context)
  }

  @Synchronized
  fun cancelNotice(context: Context, id: String) {
    val all = json(context, "notices")
    if (!all.has(id)) return
    all.remove(id)
    prefs(context).edit().putString("notices", all.toString()).apply()
    save(context, planned(context).apply { remove("n:$id") })
    schedule(context)
  }

  /** 在通知上按了「完成」 */
  fun dismiss(context: Context, todoId: String) = NotificationManagerCompat.from(context).cancel("due:$todoId", 1)

  // ── 排鬧鐘 ──

  private fun json(context: Context, key: String) = try {
    JSONObject(prefs(context).getString(key, null) ?: "{}")
  } catch (e: Exception) {
    JSONObject()
  }

  /** 已經排好的：key → 時間 */
  private fun planned(context: Context): MutableMap<String, Long> {
    val o = json(context, "planned")
    return o.keys().asSequence().associateWithTo(HashMap()) { o.getLong(it) }
  }

  private fun save(context: Context, plan: Map<String, Long>) {
    prefs(context).edit().putString("planned", JSONObject(plan).toString()).apply()
  }

  /** 已經提醒過的待辦（keyOf），還在清單上的才留著 */
  private fun reminded(context: Context): Set<String> = prefs(context).getStringSet("reminded", null) ?: emptySet()

  private fun keyOf(x: WidgetStore.Item) = "due:${x.id}|${x.due}|${x.dueTime}"

  /** 可以做的（不含還沒輪到的步驟、剛勾完成的） */
  private fun open(context: Context): List<WidgetStore.Item> {
    val items = WidgetStore.load(context)?.takeIf { it.configured }?.items ?: return emptyList()
    val ids = items.map { it.id }.toHashSet()
    return items.filter { !it.completing && (it.after == null || it.after !in ids) }
  }

  private fun day(offset: Int): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().apply { add(Calendar.DAY_OF_MONTH, offset) }.time)

  private fun at(day: String, time: String): Long? = try {
    SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).parse("$day $time")?.time
  } catch (e: Exception) {
    null
  }

  /** 清單、設定變了，或跳過一則之後：重新算，排最近的一個 */
  @Synchronized
  fun schedule(context: Context) {
    val now = System.currentTimeMillis()
    val p = prefs(context)
    val plan = HashMap<String, Long>()
    val notices = json(context, "notices")
    for (id in notices.keys()) plan["n:$id"] = notices.getJSONObject(id).getLong("at")
    if (p.getBoolean("on", false)) {
      val items = open(context)
      val lead = p.getInt("lead", 10) * 60_000L
      val done = reminded(context)
      val today = day(0)
      val until = day(DAYS)
      for (x in items) {
        val due = x.due ?: continue
        if (x.dueTime == null || due < today || due > until || keyOf(x) in done) continue
        val t = at(due, x.dueTime) ?: continue
        if (t - lead > now) plan[keyOf(x)] = t - lead else if (t > now) plan[keyOf(x)] = t
      }
      val keys = items.map { keyOf(it) }.toHashSet()
      p.edit().putStringSet("reminded", done.filter { it in keys }.toSet()).apply()
      p.getString("daily", null)?.let { time ->
        for (i in 0..1) at(day(i), time)?.takeIf { it > now }?.let { plan["day:${day(i)}"] = it }
      }
    }
    // 時間到了但還沒跳的（鬧鐘正要響、剛開機）留著給 fire
    for ((key, t) in planned(context)) if (t <= now) plan[key] = t
    save(context, plan)

    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val intent = PendingIntent.getBroadcast(
      context, 0, Intent(context, ReminderReceiver::class.java).setAction(ReminderReceiver.ACTION_FIRE),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val next = plan.values.minOrNull()
    if (next == null) {
      alarms.cancel(intent)
    } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
      alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, intent)
    } else {
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, intent)
    }
  }

  // ── 時間到了 ──

  /** 把時間到了的跳出來。要在背景執行緒呼叫 */
  fun fire(context: Context) {
    show(context) { it.startsWith("n:") }
    // 可能在別的裝置上完成或改期了，先看一下雲端；沒有網路就照手上的清單
    if (planned(context).any { it.value <= System.currentTimeMillis() } && WidgetStore.fetch(context, 60_000)) DeskdoWidget.refreshAll(context)
    show(context) { true }
    schedule(context)
  }

  @Synchronized
  private fun show(context: Context, which: (String) -> Boolean) {
    val now = System.currentTimeMillis()
    val plan = planned(context)
    val ready = plan.filter { it.value <= now && which(it.key) }
    if (ready.isEmpty()) return
    val items = open(context)
    val notices = json(context, "notices")
    val done = reminded(context).toMutableSet()
    for ((key, t) in ready) {
      plan.remove(key)
      val late = now - t > LATE_MS
      when {
        key.startsWith("n:") -> {
          val id = key.drop(2)
          val n = notices.optJSONObject(id) ?: continue
          notices.remove(id)
          if (!late) notify(context, CHANNEL_TIMER, id, n.optString("title"), n.optString("body"), Intent().putExtra(MainActivity.EXTRA_VIEW, id), null)
        }
        key.startsWith("day:") -> {
          val due = items.filter { it.due == key.drop(4) }
          if (late || due.isEmpty()) continue
          notify(
            context, CHANNEL_DUE, "day",
            tr("今天到期 ${due.size} 項", if (due.size == 1) "1 to-do due today" else "${due.size} to-dos due today"),
            due.take(4).joinToString(tr("、", ", ")) { it.title } + if (due.size > 4) "…" else "",
            Intent().putExtra(MainActivity.EXTRA_VIEW, "home"), null,
          )
        }
        else -> {
          // 期限、時間都還一樣才跳
          val x = items.find { keyOf(it) == key } ?: continue
          done.add(key)
          if (!late) notify(context, CHANNEL_DUE, "due:${x.id}", x.title, dueText(x, now), Intent().putExtra(MainActivity.EXTRA_TODO, x.id), x.id)
        }
      }
    }
    prefs(context).edit().putString("notices", notices.toString()).putStringSet("reminded", done).apply()
    save(context, plan)
  }

  private fun dueText(x: WidgetStore.Item, now: Long): String {
    val left = Math.round(((at(x.due!!, x.dueTime!!) ?: now) - now) / 60_000.0)
    val h = left / 60
    val whenText = when {
      left < 0 -> tr("已經到期・${x.dueTime}", "Was due · ${x.dueTime}")
      left == 0L -> tr("現在到期", "Due now")
      left % 60 == 0L -> tr("$h 小時後・${x.dueTime}", "In $h ${if (h == 1L) "hour" else "hours"} · ${x.dueTime}")
      else -> tr("$left 分鐘後・${x.dueTime}", "In $left min · ${x.dueTime}")
    }
    return (listOf(whenText) + x.tags.map { "#$it" }).joinToString(" ")
  }

  private fun notify(context: Context, channel: String, tag: String, title: String, body: String, open: Intent, completeId: String?) {
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      // 每次都建：已經有的只會更新名稱（換了語言）
      val name = if (channel == CHANNEL_DUE) tr("待辦提醒", "To-do reminders") else tr("番茄鐘", "Focus timer")
      context.getSystemService(NotificationManager::class.java)
        .createNotificationChannel(NotificationChannel(channel, name, NotificationManager.IMPORTANCE_HIGH))
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val tap = PendingIntent.getActivity(
      context, tag.hashCode(),
      open.setClass(context, MainActivity::class.java).setAction(MainActivity.ACTION_OPEN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      flags,
    )
    val n = NotificationCompat.Builder(context, channel)
      .setSmallIcon(R.drawable.ic_notify)
      .setColor(context.getColor(R.color.widget_accent))
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setContentIntent(tap)
      .setAutoCancel(true)
    if (completeId != null) {
      val complete = Intent(context, DeskdoWidget::class.java).setAction(DeskdoWidget.ACTION_ITEM)
        .putExtra(DeskdoWidget.EXTRA_KIND, "complete").putExtra(DeskdoWidget.EXTRA_ID, completeId)
      n.addAction(0, tr("完成", "Complete"), PendingIntent.getBroadcast(context, tag.hashCode(), complete, flags))
    }
    try {
      manager.notify(tag, 1, n.build())
    } catch (e: SecurityException) {
      // 剛好在這時候被關掉權限
    }
  }
}

/** 鬧鐘響了；重新開機、App 更新、改了時間或時區之後鬧鐘會不見或不準，重新排 */
class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val pending = goAsync()
    thread {
      try {
        if (intent.action != ACTION_FIRE) {
          Reminders.schedule(context)
          DeskdoWidget.scheduleTick(context)
        }
        Reminders.fire(context)
      } finally {
        pending.finish()
      }
    }
  }

  companion object {
    const val ACTION_FIRE = "dev.deskdo.app.REMIND"
  }
}
