package app.whispmind.android

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

// Opens links to other websites in the phone's browser, and mail addresses in its mail app: the app's window has no tabs and
// no address bar. The Android build puts this file beside the activity (scripts/prepare-android-project.sh).
//
// The app's script on the page (src-tauri/src/links.js) says what was pressed, in one of two messages:
//   ask         whether this is a page of a server in the list: the answer is "yes", or there is none
//   an address  opens it: http, https or mailto, and nothing else, so that no page reaches into the phone or another app
//
// As with Speech.kt, it is the web view that says which origin a message is from and whether the main frame sent it, and
// every message is held to the rule in Rust (`may_lead_out` in src-tauri/src/lib.rs). Whoever may not use it gets no
// answer: a sign-in service in the window keeps its links, and what it opens, there.
internal class Links private constructor(private val activity: WryActivity) : WebViewCompat.WebMessageListener {
  override fun onPostMessage(
    view: WebView,
    message: WebMessageCompat,
    sourceOrigin: Uri,
    isMainFrame: Boolean,
    replyProxy: JavaScriptReplyProxy,
  ) {
    if (!isMainFrame || !mayOpen(sourceOrigin.toString(), view.url.orEmpty())) return
    if (message.type != WebMessageCompat.TYPE_STRING) return
    val address = message.data.orEmpty()
    if (address == "ask") replyProxy.postMessage("yes") else if (leadsOut(address)) open(address)
  }

  /** Whether the links of a page may do that: `origin` and the address shown in the window are the web view's word. */
  private external fun mayOpen(origin: String, page: String): Boolean

  private fun open(address: String) {
    // Only what other apps offer for links on a web page, and beside this app rather than in it.
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(address)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      activity.startActivity(intent)
    } catch (_: ActivityNotFoundException) {
      // No browser or no mail app: a television may have neither.
    } catch (_: SecurityException) {
      // An app that offers itself for links and then lets nobody start it.
    }
  }

  companion object {
    /** To be called before the web view loads its first page. In a web view that is too old for it, links open in the window. */
    fun offer(activity: WryActivity, page: WebView) {
      if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
      WebViewCompat.addWebMessageListener(page, "whispmindLinks", setOf("*"), Links(activity))
    }
  }
}

// What Android hands from one app to another has to be far shorter than a megabyte, or it ends the app that sends it.
private const val LONGEST = 100_000
private val WEBSITE_OR_MAIL = Regex("(https?://[^/?#\\\\]|mailto:).+", RegexOption.IGNORE_CASE)

/** Whether an address is that of a website or of a mail, written as a web view writes it: without spaces and line breaks. */
internal fun leadsOut(address: String): Boolean = address.length <= LONGEST && address.none { it <= ' ' } && WEBSITE_OR_MAIL.matches(address)
