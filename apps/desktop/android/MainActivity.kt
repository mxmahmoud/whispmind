package app.whispmind.android

import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.annotation.Keep
import androidx.core.graphics.Insets
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

// The app's one window. The Android build puts this file in place of the activity that `tauri android init` generates
// (apps/desktop/scripts/prepare-android-project.sh), and adds to it what is below. What is pressed in a notification, a widget
// or a shortcut opens here.
class MainActivity : TauriActivity() {
  // Hearing and reading aloud for the pages of the person's servers (Speech.kt).
  private var speech: Speech? = null
  private var page: WebView? = null
  /** Since when the page in the window has been there. */
  private var pageSince = 0L

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    keepClearOfBars()
    requestHomeNetwork()
    // Android gives an activity its old intent again when it is made anew, or comes back from the list of recent apps.
    val again = savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
    if (!again) openPressed(intent)
  }

  // A notification, a widget or a shortcut was pressed while the app was there already.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    openPressed(intent)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    page = webView
    speech = Speech.offer(this, webView)
    Notices.offer(this, webView)
    Links.offer(this, webView)
  }

  // Another page takes the place of the one in the window: called by name from src-tauri/src/lib.rs, so the build must
  // not shorten it.
  @Keep
  fun pageLeft() {
    speech?.quiet()
    pageSince = SystemClock.elapsedRealtime()
  }

  // The list of servers was opened or changed: called as the one above. Nothing is kept of a server that is no longer there.
  @Keep
  fun serversChanged() {
    NoticeKeeper.keepOnly(this, ::knowsServer)
    Servers.keepOnly(this, ::knowsServer)
    WidgetKeeper.serversChanged(this)
  }

  // Whether a server is in the app's list, and the page that a press leads to: both in src-tauri/src/lib.rs.
  private external fun knowsServer(origin: String): Boolean

  private external fun openPage(address: String)

  private fun openPressed(intent: Intent?) {
    (NoticeKeeper.pressed(this, intent) ?: WidgetKeeper.pressed(this, intent))?.let(::openPage)
  }

  // A server from before widgets and notifications tells the app nothing: after a while that is how it shows.
  private fun noticeOldServer() {
    val shown = page?.url?.toUri() ?: return
    if (SystemClock.elapsedRealtime() - pageSince < PATIENCE_MS) return
    val origin = "${shown.scheme}://${shown.encodedAuthority}"
    if (Servers.has(this, origin) || !knowsServer(origin) || !Servers.saysNothing(this, origin)) return
    WidgetKeeper.adopt(this)
    Widgets.draw(this)
  }

  override fun onStart() {
    super.onStart()
    NoticeKeeper.look(this)
  }

  // The app is no longer on screen, or the screen is locked. A question of Android's over the app stops nothing.
  override fun onStop() {
    speech?.quiet()
    noticeOldServer()
    WidgetKeeper.check(this)
    NoticeKeeper.left(this)
    super.onStop()
  }

  override fun onDestroy() {
    speech?.close()
    super.onDestroy()
  }

  // Android draws the app behind the status bar, the navigation bar and the camera cutout, and the keyboard over it.
  // The page is given the space between them. The insets used here are passed on as zero, so that the web view does
  // not make room for the same bars a second time.
  private fun keepClearOfBars() {
    val page = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(page) { view, insets ->
      val around =
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
      val room = insets.getInsets(around)
      view.setPadding(room.left, room.top, room.right, room.bottom)
      WindowInsetsCompat.Builder(insets).setInsets(around, Insets.NONE).build()
    }
  }

  // The phone went over to light or dark while the app is open: Android doesn't make the activity anew for it. The strips
  // behind the bars take the new colour, and the signs and buttons in them the one that is seen on it.
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    val ground = obtainStyledAttributes(intArrayOf(android.R.attr.windowBackground))
    window.setBackgroundDrawable(ground.getDrawable(0))
    ground.recycle()
    enableEdgeToEdge()
  }

  // From Android 17 on, an app reaches devices on the local network (a Whispmind server at home) only with this
  // permission, which the person grants. It is asked for at each start until it is granted, and nothing is remembered
  // here: Android stops showing the question once it was refused twice, and takes the permission back from an app
  // that was not used for months.
  private fun requestHomeNetwork() {
    if (Build.VERSION.SDK_INT < 37) return
    val granted = checkSelfPermission(HOME_NETWORK) == PackageManager.PERMISSION_GRANTED
    if (!granted) requestPermissions(arrayOf(HOME_NETWORK), 1)
  }

  private companion object {
    const val PATIENCE_MS = 10_000L
    const val HOME_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK"
  }
}
