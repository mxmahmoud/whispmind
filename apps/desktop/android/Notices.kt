package app.whispmind.android

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.webkit.WebView
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

// Lets the web app turn on notifications on this phone: Android's web view has no Web Push. What is shown, and when, is
// NoticeKeeper.kt's matter. The Android build puts both files beside the activity (scripts/prepare-android-project.sh).
//
// A page asks in small JSON messages (apps/web/src/lib/appNotices.ts), each with a number that its answer carries:
//   can {user}     how it stands for the person who is signed in; what another person had turned on here ends with it
//   on {user}      turns it on; Android asks the person the first time
//   off            turns it off, and forgets all that was kept of this server
//   look           something may have changed: the server is asked at once
//   here           the server has just answered in the network the phone is in: without HTTPS, the app asks it only there
//   settings {of}  opens Android's settings for the app ("app"), or for its notifications alone ("notices")
// The answers say {state}: on, held (on, though Android may hold the app back to save battery), off or denied.
//
// The widgets on the home screen go by the same messages (WidgetKeeper.kt): the page doesn't learn that there is one.
//
// A page can't hand over any text to show, and learns nothing of what was shown. As with Speech.kt, it is the web view that
// says which origin a message is from and whether the main frame sent it, and every message is held to the rule for the
// phone's speech, in Rust (`may_speak` in src-tauri/src/lib.rs). Whoever may not use it gets no answer.
internal class Notices private constructor(private val activity: WryActivity) : WebViewCompat.WebMessageListener {
  /** Android has said no without asking, or after asking once more: it doesn't ask again. Its settings are the only way. */
  private var refused = false

  override fun onPostMessage(
    view: WebView,
    message: WebMessageCompat,
    sourceOrigin: Uri,
    isMainFrame: Boolean,
    replyProxy: JavaScriptReplyProxy,
  ) {
    if (!isMainFrame || !mayAsk(sourceOrigin.toString(), view.url.orEmpty())) return
    if (message.type != WebMessageCompat.TYPE_STRING) return
    val asked =
      try {
        JSONObject(message.data.orEmpty())
      } catch (_: Throwable) {
        // Not only exceptions: see `ask` in NoticeKeeper.kt.
        return
      }
    val origin = sourceOrigin.toString()
    val user = asked.optString("user").takeIf { it.length <= 100 }.orEmpty()
    val answer = { state: String ->
      replyProxy.postMessage(JSONObject().put("id", asked.optInt("id")).put("state", state).toString())
    }
    when (asked.optString("do")) {
      "can" -> {
        if (user.isNotEmpty()) signedIn(origin, user)
        answer(stateOf(origin, user))
      }
      "on" -> if (user.isNotEmpty()) allow { allowed ->
        // In the network of this moment, whichever it was when the page was opened.
        Servers.opened(activity, origin, user)
        if (allowed) NoticeKeeper.turnOn(activity, origin, user)
        refused = !allowed && !ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.POST_NOTIFICATIONS)
        answer(stateOf(origin, user))
      }
      "off" -> {
        NoticeKeeper.turnOff(activity, origin)
        // The page says it twice when somebody signs out, the second time once the sign-in is gone: the widgets go then.
        WidgetKeeper.check(activity)
        answer("off")
      }
      "look" -> NoticeKeeper.look(activity)
      "here" -> if (Servers.answered(activity, origin)) NoticeKeeper.look(activity)
      "settings" -> openSettings(asked.optString("of") == "app")
    }
  }

  private fun signedIn(origin: String, user: String) {
    val before = Servers.userOf(activity, origin)
    Servers.opened(activity, origin, user)
    WidgetKeeper.signedIn(activity, origin, before, user)
    NoticeKeeper.signedIn(activity, origin, user)
  }

  /** Whether a page may use this at all: `origin` and the address shown in the window are the web view's word. */
  private external fun mayAsk(origin: String, page: String): Boolean

  private fun mayShow() = NotificationManagerCompat.from(activity).areNotificationsEnabled()

  private fun stateOf(origin: String, user: String): String {
    val on = NoticeKeeper.isOn(activity, origin, user)
    // Before Android 13 nobody is asked: then it was turned off in the settings, as it was when it had been on.
    if (!mayShow()) return if (on || refused || Build.VERSION.SDK_INT < 33) "denied" else "off"
    val power = activity.getSystemService(PowerManager::class.java)
    return if (!on) "off" else if (power.isIgnoringBatteryOptimizations(activity.packageName)) "on" else "held"
  }

  private fun allow(then: (Boolean) -> Unit) {
    if (mayShow() || Build.VERSION.SDK_INT < 33) return then(mayShow())
    // What the callback is told is true also when Android put the question away unanswered: it is looked at anew.
    activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS)) { then(mayShow()) }
  }

  private fun openSettings(ofApp: Boolean) {
    val intent =
      if (ofApp || Build.VERSION.SDK_INT < 26) {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", activity.packageName, null))
      } else {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
      }
    try {
      activity.startActivity(intent)
    } catch (_: ActivityNotFoundException) {
      // Some devices, televisions among them, have no such page.
    }
  }

  companion object {
    /**
     * To be called before the web view loads its first page. In a web view that is too old for it the web app finds nothing,
     * and says so.
     */
    fun offer(activity: WryActivity, page: WebView) {
      if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
      WebViewCompat.addWebMessageListener(page, "whispmindNotices", setOf("*"), Notices(activity))
    }
  }
}
