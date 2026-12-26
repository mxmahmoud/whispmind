package app.whispmind.android

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import android.os.Build
import android.util.AtomicFile
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

// Notifications without a push service: nothing goes to Google or anyone else, only to the person's own servers. For each
// server on which the person turned them on (Notices.kt), the app
//   - asks the server what there is, about every quarter of an hour, when Android lets it and there is a network, and at once
//     when the app comes to the front (GET /api/reminders/device, apps/server/src/device-notices.ts);
//   - keeps the reminders of the days ahead and has Android wake it for the next one, so that they come on time without a
//     connection and with the app closed. A restart of the phone, an update of the app and a new time or time zone set that
//     alarm anew;
//   - shows each of them once, and takes away what was read or done elsewhere.
//
// It asks as the person signed in there: with the cookies of the web view and under the network settings of the pages, so an
// authority that the pages don't trust isn't trusted here either. A redirect is not followed, as it could lead the cookies
// elsewhere. What is kept lies in the app's own folder, left out of backups, and holds no cookie. It goes when the person
// turns this off or signs out, when somebody else signs in, and when the server is taken off the list; its texts also when
// the server says that nobody is signed in. Nothing is logged.
//
// All of this runs without a window, in a process that Android may have started for it alone: Tauri's side isn't there then.
internal object NoticeKeeper {
  private const val EVERY_MS = 15 * 60_000L
  /** Once the app has left the screen, what was written last has reached the server by then. */
  private const val SOON_MS = 30_000L
  private const val DAY_MS = 86_400_000L
  /** For each step of a request, and for the whole of an answer. */
  private const val PATIENCE_MS = 20_000
  private const val ANSWER_MS = 60_000L
  /** The most that is read of an answer (bytes), far more than the server ever sends. */
  private const val ANSWER_MAX = 512 * 1024
  /** What is taken of it: as many as a server sends (apps/server/src/device-notices.ts), and nothing Android can't carry. */
  private const val REMINDERS_MAX = 100
  private const val NEWS_MAX = 20
  private const val ID_MAX = 100
  private const val TEXT_MAX = 2000
  /** How many of those shown are remembered for each server: more than one answer can hold. */
  private const val SHOWN_MAX = 400
  private const val PLACES_MAX = 60

  private const val JOB_EVERY = 1
  private const val JOB_SOON = 2
  private const val REMINDER = "reminders"
  private const val MESSAGE = "messages"
  private const val KIND = "app.whispmind.kind"
  private const val PRESSED = "app.whispmind.notice"
  /** The id under which every notification is shown: their tags tell them apart. */
  private const val ID = 1
  private const val COLOR = 0xFF2F8FBF.toInt()

  // --- What is kept ---
  //
  // By the server's origin: `user`, `since` (when it was turned on, by this phone's clock), `newsSince` (the same by the
  // server's), `reminders` (as the server gave them), `shown` ("<id>@<time>"), `places` (what a notification opens, by its
  // tag), and `ended` once the server said that nobody is signed in.

  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "notices.json"))

  private fun read(context: Context): JSONObject =
    try {
      JSONObject(String(file(context).readFully(), Charsets.UTF_8))
    } catch (_: IOException) {
      JSONObject()
    } catch (_: JSONException) {
      JSONObject()
    }

  private fun write(context: Context, kept: JSONObject) {
    val file = file(context)
    if (kept.length() == 0) return file.delete()
    var stream: java.io.FileOutputStream? = null
    try {
      stream = file.startWrite()
      stream.write(kept.toString().toByteArray(Charsets.UTF_8))
      file.finishWrite(stream)
    } catch (_: IOException) {
      // No room left: what was there before stays.
      stream?.let(file::failWrite)
    }
  }

  private fun JSONObject.allKeys(): List<String> = keys().asSequence().toList()

  private fun JSONObject.items(name: String): List<JSONObject> {
    val list = optJSONArray(name) ?: return emptyList()
    return (0 until list.length()).mapNotNull(list::optJSONObject)
  }

  private fun JSONObject.shown(): MutableSet<String> {
    val list = optJSONArray("shown") ?: JSONArray()
    return (0 until list.length()).mapTo(LinkedHashSet()) { list.getString(it) }
  }

  private fun keyOf(item: JSONObject) = "${item.optString("id")}@${item.optLong("at")}"

  private fun tagOf(origin: String, id: String) = "$origin $id"

  @Synchronized
  fun isOn(context: Context, origin: String, user: String): Boolean {
    val server = read(context).optJSONObject(origin) ?: return false
    return server.optString("user") == user && !server.optBoolean("ended")
  }

  fun turnOn(context: Context, origin: String, user: String) {
    synchronized(this) {
      val kept = read(context)
      kept.put(origin, JSONObject().put("user", user).put("since", System.currentTimeMillis()))
      write(context, kept)
    }
    arrange(context)
    look(context)
  }

  fun turnOff(context: Context, origin: String) = forget(context) { it == origin }

  /** The servers that are no longer in the app's list. */
  fun keepOnly(context: Context, known: (String) -> Boolean) = forget(context) { !known(it) }

  private fun forget(context: Context, which: (String) -> Boolean) {
    synchronized(this) {
      val kept = read(context)
      val gone = kept.allKeys().filter(which)
      if (gone.isEmpty()) return
      gone.forEach {
        kept.remove(it)
        clear(context, it)
      }
      write(context, kept)
    }
    arrange(context)
  }

  /** A page of the server says who is signed in there now. After a sign-in that had ended, the same person goes on. */
  fun signedIn(context: Context, origin: String, user: String) {
    synchronized(this) {
      val kept = read(context)
      val server = kept.optJSONObject(origin) ?: return
      if (server.optString("user") == user && server.optBoolean("ended")) {
        server.remove("ended")
        clear(context, origin)
        write(context, kept)
      }
    }
    forget(context) { it == origin && !isOn(context, origin, user) }
    look(context)
  }

  // --- Asking the servers ---

  private val worker = Executors.newSingleThreadExecutor()
  private val waiting = mutableListOf<() -> Unit>()

  /** Asks every server, off the main thread; `done` follows. Who asks before it has begun shares the answer. */
  fun look(context: Context, done: () -> Unit = {}) {
    val app = context.applicationContext
    synchronized(waiting) {
      waiting += done
      if (waiting.size > 1) return
    }
    worker.execute {
      val told = synchronized(waiting) { waiting.toList().also { waiting.clear() } }
      try {
        // While Android shows nothing of the app, nothing is asked: what is new then still is once it is allowed again.
        val asked = if (manager(app).areNotificationsEnabled()) synchronized(this) { read(app) } else JSONObject()
        // Whatever comes from one server, it ends neither the app nor the look at the others.
        for (origin in asked.allKeys()) runCatching { lookAt(app, origin, asked.getJSONObject(origin)) }
        arrange(app)
      } finally {
        told.forEach { it() }
      }
    }
  }

  private fun lookAt(context: Context, origin: String, before: JSONObject) {
    if (before.optBoolean("ended")) return
    val answer = ask(origin) ?: return
    synchronized(this) { take(context, origin, before, answer) }
  }

  /** The app has left the screen: Android may end it at any time, and the web view writes its cookies only now and then. */
  fun left(context: Context) {
    look(context)
    lookSoon(context)
    worker.execute { runCatching { CookieManager.getInstance().flush() } }
  }

  /** Asks once more in a moment, also when Android has ended the app by then. */
  fun lookSoon(context: Context) {
    if (synchronized(this) { read(context) }.length() == 0) return
    val job = JobInfo.Builder(JOB_SOON, ComponentName(context, NoticesJob::class.java)).setMinimumLatency(SOON_MS)
    context.getSystemService(JobScheduler::class.java).schedule(job.onAnyNetwork().build())
  }

  /**
   * Also on a network where Android finds no internet: at home there may be none, or a filter that blocks Android's test for
   * it, and the server is there all the same. Before Android 9 an app can't ask for that.
   */
  private fun JobInfo.Builder.onAnyNetwork(): JobInfo.Builder {
    if (Build.VERSION.SDK_INT < 28) return setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
    // Such a request asks for no internet by itself, but leaves out a VPN.
    return setRequiredNetwork(NetworkRequest.Builder().removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN).build())
  }

  /** What the server says: its answer, one without anything when nobody is signed in, or null when it can't be told. */
  private fun ask(origin: String): JSONObject? {
    var connection: HttpURLConnection? = null
    val until = System.nanoTime() + ANSWER_MS * 1_000_000
    try {
      val address = "$origin/api/reminders/device"
      connection = URL(address).openConnection() as HttpURLConnection
      connection.instanceFollowRedirects = false
      connection.useCaches = false
      connection.connectTimeout = PATIENCE_MS
      connection.readTimeout = PATIENCE_MS
      connection.setRequestProperty("Accept", "application/json")
      // Fails while Android is updating its web view.
      CookieManager.getInstance().getCookie(address)?.let { connection.setRequestProperty("Cookie", it) }
      val status = connection.responseCode
      if (status == 200) return textOf(connection.inputStream, until)?.let(::JSONObject)?.takeIf { it.has("user") }
      // Only when Whispmind itself says so, not a proxy before it.
      if (status != 401 || textOf(connection.errorStream, until)?.let(::JSONObject)?.optString("error") != "unauthorized") return null
      return JSONObject()
    } catch (_: Throwable) {
      // Not only exceptions: lists nested deeply enough are more than the parser's stack holds, which is an Error.
      return null
    } finally {
      connection?.disconnect()
    }
  }

  private fun textOf(stream: InputStream?, until: Long): String? {
    val read = ByteArrayOutputStream()
    stream?.use {
      val part = ByteArray(8192)
      while (true) {
        val length = it.read(part)
        if (length < 0) break
        read.write(part, 0, length)
        if (read.size() > ANSWER_MAX || System.nanoTime() > until) return null
      }
    }
    return read.toString("UTF-8")
  }

  /** What an answer lists, as far as it can be kept and shown: a server is not trusted to send only that. */
  private fun JSONObject.entries(name: String, most: Int): List<JSONObject> =
    items(name).filter { it.optString("id").length in 1..ID_MAX }.take(most).map { item ->
      val entry = JSONObject().put("id", item.optString("id")).put("at", item.optLong("at"))
      for (text in listOf("title", "body")) entry.put(text, item.optString(text).take(TEXT_MAX))
      // An address that is cut leads nowhere.
      entry.put("url", item.optString("url").takeIf { it.startsWith("/") && it.length <= TEXT_MAX } ?: "/reminders")
    }

  /** `before`: the server as it was when it was asked. What was turned off or on anew meanwhile goes by the next answer. */
  private fun take(context: Context, origin: String, before: JSONObject, answer: JSONObject) {
    val kept = read(context)
    val server = kept.optJSONObject(origin) ?: return
    if (server.optString("user") != before.optString("user") || server.optLong("since") != before.optLong("since")) return
    if (!answer.has("user")) {
      clear(context, origin)
      // Who it was, and which were shown, by their ids: should the same person sign in again, none comes a second time.
      server.remove("reminders")
      server.remove("places")
      server.put("ended", true)
      remember(server, origin, "/")
      write(context, kept)
      return sayEnded(context, origin)
    }
    if (answer.optString("user") != server.optString("user")) {
      kept.remove(origin)
      clear(context, origin)
      return write(context, kept)
    }
    val reminders = answer.entries("reminders", REMINDERS_MAX)
    val news = answer.entries("news", NEWS_MAX)
    server.put("reminders", JSONArray(reminders))
    // The first answer says what there was before: none of it is new.
    if (!server.has("newsSince")) server.put("newsSince", answer.optLong("now"))
    val shown = server.shown()
    val fresh = news.filter { it.optLong("at") > server.optLong("newsSince") && shown.add(keyOf(it)) }
    // What a full list has no room for is not new either when it moves up later, as others are read.
    server.put("newsSince", maxOf(server.optLong("newsSince"), answer.optLong("newsFrom")))
    server.put("shown", JSONArray(shown.toList().takeLast(SHOWN_MAX)))
    // Read, done or put off elsewhere. What is too old to be listed says nothing, and stays.
    val now = System.currentTimeMillis()
    val still = (news + reminders.filter { it.optLong("at") <= now }).mapTo(HashSet()) { tagOf(origin, it.optString("id")) }
    val from = mapOf(MESSAGE to answer.optLong("newsFrom"), REMINDER to answer.optLong("remindersFrom"))
    for (standing in standing(context, origin)) {
      // With the line above them, Android would take away all of them.
      if (standing.tag == origin) continue
      val kind = standing.notification.extras.getString(KIND) ?: continue
      if (standing.tag !in still && standing.notification.`when` >= from.getValue(kind)) manager(context).cancel(standing.tag, ID)
    }
    tidy(context, origin)
    fresh.asReversed().forEach { runCatching { show(context, kept, origin, MESSAGE, it) } }
    write(context, kept)
  }

  // --- Reminders at their time ---

  /** Shows the reminders whose time has come, and has Android wake the app for the next one and for the next look. */
  @Synchronized
  fun arrange(context: Context) {
    val kept = read(context)
    val now = System.currentTimeMillis()
    val allowed = manager(context).areNotificationsEnabled()
    var next = Long.MAX_VALUE
    var changed = false
    for (origin in kept.allKeys()) {
      val server = kept.getJSONObject(origin)
      val shown = server.shown()
      for (item in server.items("reminders")) {
        val at = item.optLong("at")
        if (at > now) next = minOf(next, at)
        else if (allowed && at > now - DAY_MS && at > server.optLong("since") && shown.add(keyOf(item))) {
          // One that Android won't take counts as shown too: else it would come back at every start.
          runCatching { show(context, kept, origin, REMINDER, item) }
          changed = true
        }
      }
      server.put("shown", JSONArray(shown.toList()))
    }
    if (changed) write(context, kept)
    wakeAt(context, next)
    lookEvery(context, kept.allKeys().any { !kept.getJSONObject(it).optBoolean("ended") })
  }

  @SuppressLint("MissingPermission") // looked at just before
  private fun wakeAt(context: Context, at: Long) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    val intent = Intent(context, NoticesReceiver::class.java)
    val wake = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    if (at == Long.MAX_VALUE) return alarms.cancel(wake)
    val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
    if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, wake)
    else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, wake)
  }

  private fun lookEvery(context: Context, wanted: Boolean) {
    val jobs = context.getSystemService(JobScheduler::class.java)
    if (!wanted) return jobs.cancel(JOB_EVERY)
    // Set anew each time, it would never come.
    if (jobs.getPendingJob(JOB_EVERY) != null) return
    val job = JobInfo.Builder(JOB_EVERY, ComponentName(context, NoticesJob::class.java)).setPeriodic(EVERY_MS)
    jobs.schedule(job.onAnyNetwork().setPersisted(true).build())
  }

  // --- Showing ---

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  private fun hostOf(origin: String) = Uri.parse(origin).host.orEmpty()

  /** The notifications of a server that are on the phone now. */
  private fun standing(context: Context, origin: String) =
    manager(context).activeNotifications.filter { it.tag == origin || it.tag?.startsWith("$origin ") == true }

  private fun clear(context: Context, origin: String) = standing(context, origin).forEach { manager(context).cancel(it.tag, it.id) }

  /** The line above a server's notifications goes with the last of them. */
  private fun tidy(context: Context, origin: String) {
    val left = standing(context, origin)
    if (left.size == 1 && left[0].tag == origin) manager(context).cancel(origin, ID)
  }

  private fun show(context: Context, kept: JSONObject, origin: String, kind: String, item: JSONObject) {
    val tag = tagOf(origin, item.optString("id"))
    val text = item.optString("body")
    val notice =
      builder(context, origin, kind)
        .setContentTitle(item.optString("title"))
        .setContentText(text)
        .setStyle(NotificationCompat.BigTextStyle().bigText(text))
        .setWhen(item.optLong("at"))
        .setContentIntent(opening(context, tag))
    // Whose it is, for who has more than one server.
    if (kept.length() > 1) notice.setSubText(hostOf(origin))
    remember(kept.getJSONObject(origin), tag, item.optString("url"))
    manager(context).notify(tag, ID, notice.build())
    remember(kept.getJSONObject(origin), origin, "/reminders")
    val group = builder(context, origin, kind).setContentTitle(APP).setGroupSummary(true).setContentIntent(opening(context, origin))
    manager(context).notify(origin, ID, group.build())
  }

  private fun sayEnded(context: Context, origin: String) {
    val text = tr(
      "You are signed out there. Sign in again to get notifications.",
      "Vous y êtes déconnecté. Reconnectez-vous pour recevoir les notifications.",
      "Du bist dort abgemeldet. Melde dich wieder an, um Benachrichtigungen zu erhalten.",
      "Has cerrado sesión ahí. Inicia sesión de nuevo para recibir notificaciones.",
      "Sei disconnesso da lì. Accedi di nuovo per ricevere le notifiche.",
    )
    val outside = tr("Sign in again", "Reconnectez-vous", "Melde dich wieder an", "Inicia sesión de nuevo", "Accedi di nuovo")
    val notice = builder(context, origin, MESSAGE, outside).setContentTitle(hostOf(origin)).setContentText(text)
    notice.setStyle(NotificationCompat.BigTextStyle().bigText(text)).setContentIntent(opening(context, origin))
    manager(context).notify(origin, ID, notice.build())
  }

  /** `said`: what the lock screen says where Android is set to hide what is private, if not the kind. */
  private fun builder(context: Context, origin: String, kind: String, said: String? = null): NotificationCompat.Builder {
    channels(context)
    val outside =
      NotificationCompat.Builder(context, kind)
        .setSmallIcon(R.drawable.ic_notice)
        .setColor(COLOR)
        .setContentTitle(APP)
        .setContentText(
          said ?: if (kind == REMINDER) tr("Reminder", "Rappel", "Erinnerung", "Recordatorio", "Promemoria")
          else tr("New message", "Nouveau message", "Neue Nachricht", "Mensaje nuevo", "Nuovo messaggio")
        )
    val builder =
      NotificationCompat.Builder(context, kind)
        .setSmallIcon(R.drawable.ic_notice)
        .setColor(COLOR)
        .setAutoCancel(true)
        .setGroup(origin)
        .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
        .setCategory(if (kind == REMINDER) NotificationCompat.CATEGORY_REMINDER else NotificationCompat.CATEGORY_MESSAGE)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setPublicVersion(outside.build())
        // Before Android 8, which has no channels.
        .setPriority(if (kind == REMINDER) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT)
        .setDefaults(Notification.DEFAULT_ALL)
    builder.extras.putString(KIND, kind)
    return builder
  }

  /** What Android's settings list for the app: each can be silenced there on its own. */
  private fun channels(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val reminders = tr("Reminders", "Rappels", "Erinnerungen", "Recordatorios", "Promemoria")
    val messages = tr(
      "Mentions, replies, routines",
      "Mentions, réponses, routines",
      "Erwähnungen, Antworten, Routinen",
      "Menciones, respuestas, rutinas",
      "Menzioni, risposte, routine",
    )
    manager(context).createNotificationChannels(
      listOf(
        NotificationChannel(REMINDER, reminders, NotificationManager.IMPORTANCE_HIGH),
        NotificationChannel(MESSAGE, messages, NotificationManager.IMPORTANCE_DEFAULT),
      )
    )
  }

  // --- Pressing one ---

  private fun remember(server: JSONObject, tag: String, url: String) {
    val places = server.optJSONObject("places") ?: JSONObject()
    places.remove(tag)
    places.put(tag, url)
    places.allKeys().dropLast(PLACES_MAX).forEach(places::remove)
    server.put("places", places)
  }

  private fun opening(context: Context, tag: String): PendingIntent {
    // The data tells one from another for Android; the activity goes by the extra.
    val intent = Intent(context, MainActivity::class.java).setAction(Intent.ACTION_VIEW).setData(Uri.fromParts("notice", tag, null))
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(PRESSED, tag)
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  /**
   * The address of the page that a pressed notification opens, once. Any app may start the activity: so it goes by what was
   * kept when the notification was shown, and not by an address in the intent.
   */
  @Synchronized
  fun pressed(context: Context, intent: Intent?): String? {
    val tag = intent?.getStringExtra(PRESSED) ?: return null
    val kept = read(context)
    val origin = kept.allKeys().find { kept.getJSONObject(it).optJSONObject("places")?.has(tag) == true } ?: return null
    val places = kept.getJSONObject(origin).getJSONObject("places")
    val url = places.getString(tag)
    places.remove(tag)
    write(context, kept)
    tidy(context, origin)
    return origin + url
  }

  private const val APP = "Whispmind"

  /** In the phone's language, as the list of servers is (src-tauri/src/i18n.rs), in the same order. */
  private fun tr(en: String, fr: String, de: String, es: String, it: String) =
    when (Locale.getDefault().language) {
      "fr" -> fr
      "de" -> de
      "es" -> es
      "it" -> it
      else -> en
    }
}

/** A reminder's time has come, or Android has forgotten its alarms or the time is another: see the manifest. */
class NoticesReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    NoticeKeeper.arrange(context)
    if (intent.action != null) NoticeKeeper.lookSoon(context)
  }
}

/** The look at the servers that Android starts by itself. */
class NoticesJob : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    NoticeKeeper.look(this) { jobFinished(params, false) }
    return true
  }

  // The network went away, for example: the next one comes by itself.
  override fun onStopJob(params: JobParameters) = false
}
