package dev.deskdo.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * 長按 App 圖示的捷徑先到這裡，再轉給 MainActivity。
 * 系統打開捷徑時會清掉它所在的 task：直接指向 MainActivity 的話，已經開著的 App 會整個重開、打到一半的字會不見。
 * 沒有畫面，自己一個 task，轉完就關掉。
 */
class ShortcutActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    startActivity(
      Intent(this, MainActivity::class.java).setAction(MainActivity.ACTION_OPEN)
        .putExtra(MainActivity.EXTRA_VIEW, intent.getStringExtra(MainActivity.EXTRA_VIEW))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    )
    finish()
  }
}
