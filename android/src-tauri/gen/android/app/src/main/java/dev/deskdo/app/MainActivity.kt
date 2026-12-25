package dev.deskdo.app

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private var webView: WebView? = null

  /** 系統導覽列的高度（CSS px）；鍵盤打開時是 0 */
  @Volatile private var navInset = 0f

  /** 網頁啟動時用 window.DeskdoInsets.navInset() 拿目前的值，之後有變化由 pushInset() 通知 */
  inner class Insets {
    @JavascriptInterface
    fun navInset(): Float = this@MainActivity.navInset
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    // 從「最近使用」回來、畫面重建時會拿到舊的 intent，不要再打開一次
    if (savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) take(intent)
    super.onCreate(savedInstanceState)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    take(intent)
  }

  /** 通知、小工具點進來的：記下要打開什麼，網頁再來拿（onResume） */
  private fun take(intent: Intent) {
    if (intent.action == Intent.ACTION_SEND) {
      // 別的 App 分享過來的；怎麼拆成標題和備註由網頁決定（core/src/share.ts）
      val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: return
      OpenRequest.clear()
      OpenRequest.view = "add"
      OpenRequest.text = text.take(MAX_SHARED)
      OpenRequest.subject = (intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT) ?: intent.getCharSequenceExtra(Intent.EXTRA_TITLE))?.toString()?.take(500)
      return
    }
    if (intent.action != ACTION_OPEN) return
    OpenRequest.clear()
    OpenRequest.todo = intent.getStringExtra(EXTRA_TODO)
    OpenRequest.view = intent.getStringExtra(EXTRA_VIEW)
    OpenRequest.tag = intent.getStringExtra(EXTRA_TAG)
    OpenRequest.today = intent.getBooleanExtra(EXTRA_TODAY, false)
  }

  companion object {
    const val ACTION_OPEN = "dev.deskdo.app.OPEN"
    const val EXTRA_TODO = "todo"
    const val EXTRA_VIEW = "view"
    const val EXTRA_TAG = "tag"
    const val EXTRA_TODAY = "today"
    private const val MAX_SHARED = 20_000
  }

  /**
   * Android 15 起 App 一定畫到狀態列和導覽列底下。這裡把網頁內容往內縮，讓出狀態列和鍵盤的空間
   * （露出來的部分是主題的背景色）。導覽列不縮：網頁畫到它底下，底部導覽列和面板自己讓開這段高度（CSS 的 --nav-inset），
   * 顏色才會和網頁底部連在一起。
   */
  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    webView.addJavascriptInterface(Insets(), "DeskdoInsets")
    val content = findViewById<View>(android.R.id.content)
    content.setBackgroundColor(getColor(R.color.app_bg))
    ViewCompat.setOnApplyWindowInsetsListener(content) { v, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      val keyboard = ime.bottom > bars.bottom
      v.setPadding(bars.left, bars.top, bars.right, if (keyboard) ime.bottom else 0)
      val inset = if (keyboard) 0f else bars.bottom / resources.displayMetrics.density
      if (inset != navInset) {
        navInset = inset
        pushInset()
      }
      WindowInsetsCompat.CONSUMED
    }
    ViewCompat.requestApplyInsets(content)
  }

  /** 從外面直接開到新增面板：網頁自己 focus 輸入框不會跳出鍵盤（要有人點），幫它叫出來 */
  fun showKeyboard() {
    webView?.postDelayed({
      webView?.requestFocus()
      WindowCompat.getInsetsController(window, webView ?: return@postDelayed).show(WindowInsetsCompat.Type.ime())
    }, 500)
  }

  private fun pushInset() {
    webView?.evaluateJavascript("document.documentElement.style.setProperty('--nav-inset','${navInset}px')", null)
  }

  /**
   * 從主畫面小工具、通知點了某一筆，App 原本就在背景時：通知網頁去拿（Main.svelte 的 deskdo-open），
   * 網頁會打開那一筆。App 剛啟動、網頁還沒載入時，網頁載入後自己會拿。
   */
  override fun onResume() {
    super.onResume()
    pushInset()
    if (OpenRequest.todo != null || OpenRequest.view != null) {
      webView?.evaluateJavascript("window.dispatchEvent(new Event('deskdo-open'))", null)
    }
  }
}
