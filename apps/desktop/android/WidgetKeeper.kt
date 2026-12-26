package app.whispmind.android

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import java.util.Calendar
import java.util.TimeZone
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

// What the widgets on the home screen know, and how they come by it. They are asked for in the round of the notifications
// (NoticeKeeper.kt), one request for all widgets of a server: POST /api/device/widgets. Ticking a to-do off is the app's
// own POST /api/tasks/check. What is worked out from it is in WidgetRows.kt, how it is drawn in Widgets.kt.
//
// What is kept lies in the app's own folder, left out of backups. It holds no cookie. The contents go as soon as the app
// learns that the person is signed out or that somebody else is signed in, when the server is taken off the list, and after
// seven days. Nothing is logged.
internal object WidgetKeeper {
  private const val PATH = "/api/device/widgets"
  /** One occasion to look after another isn't a reason to ask again. */
  private const val AGAIN_MS = 10_000L
  private const val JOB_NOW = 3
  private const val ITEMS_MAX = 60
  private const val MARKS_MAX = 50
  private const val TITLE_MAX = 200
  private const val TEXT_MAX = 2000

  const val WIDGET = "app.whispmind.widget"
  const val ROW = "app.whispmind.row"
  const val PLACE = "app.whispmind.place"

  // --- What is kept ---
  //
  // `widgets`: by Android's number, the server each is for. `shown`: by the server's origin, `asked` and `asking` (when it
  // was asked last, and since when an answer is waited for), `old` (it doesn't know the route), `answers` by kind, and
  // `marks`, the boxes that were pressed.

  private fun file(context: Context) = Servers.fileOf(context, "widgets.json")

  private fun read(context: Context) = Servers.read(file(context))

  private fun <T> change(context: Context, how: (JSONObject) -> T): T =
    synchronized(this) {
      val kept = read(context)
      how(kept).also { Servers.write(file(context), kept) }
    }

  private fun JSONObject.part(name: String): JSONObject = optJSONObject(name) ?: JSONObject().also { put(name, it) }

  private fun JSONObject.server(origin: String) = part("shown").part(origin)

  private fun JSONObject.allNames() = keys().asSequence().toList()

  private fun JSONArray?.objects() = if (this == null) emptyList() else (0 until length()).mapNotNull(::optJSONObject)

  private fun JSONObject.text(name: String) = optString(name).takeIf { !isNull(name) }.orEmpty()

  /** A server isn't trusted to send only what fits. */
  private fun itemFrom(json: JSONObject): Item? {
    val url = json.text("url").takeIf { it.length <= TEXT_MAX && WidgetRows.addressOf("", it) != null } ?: return null
    val task = json.optJSONObject("task")?.let { Item.Task(it.text("pageId"), it.text("key"), it.text("text")) }
    return Item(
      what = json.text("what"),
      title = json.text("title").take(TITLE_MAX),
      from = json.text("from").take(TITLE_MAX),
      url = url,
      day = WidgetRows.dayFrom(json.text("day")),
      last = WidgetRows.dayFrom(json.text("last")),
      time = WidgetRows.timeFrom(json.text("time")),
      open = json.optBoolean("open"),
      color = json.text("color").take(TITLE_MAX),
      bell = json.optBoolean("bell"),
      task = task?.takeIf { it.pageId.length in 1..TITLE_MAX && it.key.length in 1..TITLE_MAX && it.text.length <= TEXT_MAX },
    )
  }

  private fun jsonOf(item: Item) =
    JSONObject().put("what", item.what).put("title", item.title).put("from", item.from).put("url", item.url).put("day", item.day).put("last", item.last)
      .put("time", item.time).put("open", item.open).put("color", item.color).put("bell", item.bell)
      .put("task", item.task?.let { JSONObject().put("pageId", it.pageId).put("key", it.key).put("text", it.text) })

  private fun marksOf(server: JSONObject): List<Mark> =
    server.optJSONArray("marks").objects().mapNotNull { mark ->
      val how = How.entries.find { it.name == mark.optString("how") } ?: return@mapNotNull null
      val item = mark.optJSONObject("item")?.let(::itemFrom) ?: return@mapNotNull null
      Mark(item, mark.optInt("place"), mark.optBoolean("on"), how, mark.optLong("at"))
    }

  private fun JSONObject.putMarks(marks: List<Mark>) =
    put(
      "marks",
      JSONArray(
        marks.takeLast(MARKS_MAX).map {
          JSONObject().put("item", jsonOf(it.item)).put("place", it.place).put("on", it.on).put("how", it.how.name).put("at", it.at)
        }
      ),
    )

  private fun answerOf(server: JSONObject, kind: Kind): Answer? {
    val json = server.optJSONObject("answers")?.optJSONObject(kind.word) ?: return null
    val items = json.optJSONArray("items").objects().take(ITEMS_MAX).mapNotNull(::itemFrom)
    return Answer(json.optLong("asked"), json.optLong("at"), items, json.optInt("more"), json.optInt("unplanned"), json.optInt("calendars"))
  }

  // --- What there is to draw ---

  /** All that a widget shows. `lines` are there with Screen.CONTENT alone. */
  class View(
    val screen: Screen,
    val origin: String?,
    val lines: List<Line> = emptyList(),
    val at: Long = 0,
    val asking: Boolean = false,
    val answer: Answer? = null,
  )

  fun viewOf(context: Context, id: Int, kind: Kind, now: Long = System.currentTimeMillis()): View {
    val kept = synchronized(this) { read(context) }
    val origin = kept.optJSONObject("widgets")?.optString(id.toString())?.ifEmpty { null }
    val server = origin?.let { kept.optJSONObject("shown")?.optJSONObject(it) }
    val asking = now - (server?.optLong("asking") ?: 0) in 0 until WidgetRows.WAIT_MS
    val answer = server?.let { answerOf(it, kind) }?.takeIf { WidgetRows.isFresh(it, now) }
    val lines = answer?.let { WidgetRows.linesOf(kind, it, WidgetRows.givenUp(marksOf(server), now), now, WidgetRows.dayOf(now)) }
    val screen =
      WidgetRows.screenOf(
        opened = origin != null,
        gone = origin != null && !Servers.has(context, origin),
        signedIn = origin != null && Servers.userOf(context, origin) != null,
        old = origin != null && Servers.isOld(context, origin) || server?.optBoolean("old") == true,
        asking = asking,
        lines = lines,
      )
    // Never drawn from an answer that is no longer the person's, even if it were still there.
    val mine = screen == Screen.CONTENT || screen == Screen.EMPTY
    return View(screen, origin, if (mine) lines.orEmpty() else emptyList(), if (mine) answer!!.at else 0, asking, answer.takeIf { mine })
  }

  /** What is too old to be shown isn't kept either. */
  fun dropOld(context: Context) {
    val now = System.currentTimeMillis()
    val old = synchronized(this) { read(context) }.optJSONObject("shown")?.let { shown ->
      shown.allNames().filter { origin -> Kind.entries.any { kind -> answerOf(shown.getJSONObject(origin), kind)?.let { !WidgetRows.isFresh(it, now) } == true } }
    }
    if (!old.isNullOrEmpty()) change(context) { kept -> old.forEach { kept.server(it).apply { remove("answers") }.remove("marks") } }
  }

  // --- Which there are ---

  private fun listed(context: Context): Map<Int, Kind> = Widgets.lists(context)

  /** Whether there is any that wants to be asked for. */
  fun any(context: Context) = listed(context).isNotEmpty()

  /** Put on the home screen, there again after a restart, or restored to a new phone: each is for the server opened last. */
  fun placed(context: Context) {
    adopt(context)
    Widgets.draw(context, anew = true)
    val kept = synchronized(this) { read(context) }
    val new = originsOf(context, kept).filter { (origin, kinds) -> kinds.any { kept.optJSONObject("shown")?.optJSONObject(origin)?.optJSONObject("answers")?.has(it.word) != true } }
    if (new.isNotEmpty()) wantNow(context, new.keys)
    NoticeKeeper.arrange(context)
  }

  /** One without a server, or whose server is off the list or too old, takes the one opened last. */
  fun adopt(context: Context) {
    val last = Servers.openedLast(context)
    val ids = listed(context).keys.map(Int::toString)
    change(context) { kept ->
      val widgets = kept.part("widgets")
      widgets.allNames().filterNot(ids::contains).forEach(widgets::remove)
      if (last != null) ids.filter { !widgets.has(it) || !Servers.has(context, widgets.getString(it)) || Servers.isOld(context, widgets.getString(it)) }.forEach { widgets.put(it, last) }
      // Nothing is kept of a server that no widget is for.
      val shown = kept.part("shown")
      val used = widgets.allNames().map(widgets::getString)
      shown.allNames().filterNot(used::contains).forEach(shown::remove)
    }
  }

  private fun originsOf(context: Context, kept: JSONObject): Map<String, Set<Kind>> {
    val widgets = kept.optJSONObject("widgets") ?: return emptyMap()
    return listed(context).entries.filter { widgets.has(it.key.toString()) }.groupBy({ widgets.getString(it.key.toString()) }, { it.value }).mapValues { it.value.toSet() }
  }

  fun removed(context: Context) {
    adopt(context)
    NoticeKeeper.arrange(context)
  }

  // --- Whose they are ---

  /** A page of the server says who is signed in there: `before` was the last one. */
  fun signedIn(context: Context, origin: String, before: String?, user: String) {
    change(context) { if (before != user) it.optJSONObject("shown")?.remove(origin) else it.optJSONObject("shown")?.optJSONObject(origin)?.remove("old") }
    adopt(context)
    Widgets.draw(context)
  }

  /** Empties what is of a server whose sign-in the web view no longer has. Turning notifications off alone changes nothing. */
  fun check(context: Context) {
    val origins = synchronized(this) { originsOf(context, read(context)) }.keys
    val out = origins.filter { Servers.userOf(context, it) != null && !Servers.hasSignIn(it) }
    out.forEach { empty(context, it) }
    if (out.isNotEmpty()) Widgets.draw(context)
  }

  private fun empty(context: Context, origin: String) {
    Servers.left(context, origin)
    change(context) { it.optJSONObject("shown")?.remove(origin) }
  }

  /** The app's list of servers was opened or changed. */
  fun serversChanged(context: Context) {
    val gone = change(context) { kept ->
      val shown = kept.part("shown")
      shown.allNames().filterNot { Servers.has(context, it) }.onEach(shown::remove)
    }
    if (gone.isNotEmpty() || any(context)) Widgets.draw(context)
  }

  // --- Asking ---

  /** One request for each server that has a widget. `force`: also when it was asked a moment ago. */
  fun round(context: Context, force: Boolean) {
    if (!any(context)) return
    check(context)
    for ((origin, kinds) in synchronized(this) { originsOf(context, read(context)) }) {
      runCatching { ask(context, origin, kinds, force) }
    }
    Widgets.draw(context)
  }

  private fun ask(context: Context, origin: String, kinds: Set<Kind>, force: Boolean) {
    val user = Servers.userOf(context, origin) ?: return
    val now = System.currentTimeMillis()
    val wanted = change(context) {
      val server = it.server(origin)
      (force || now - server.optLong("asked") !in 0 until AGAIN_MS).also { yes -> if (yes) server.put("asked", now) }
    }
    if (!wanted) return
    val wishes = JSONArray(kinds.map { JSONObject().put("id", it.word).put("kind", it.word) })
    val answer = Servers.ask(context, origin, PATH, JSONObject().put("tz", TimeZone.getDefault().id).put("widgets", wishes))
    take(context, origin, user, now, answer)
  }

  /** `user`: who was signed in when it was asked. Whatever ended or changed that meanwhile, the answer is no longer theirs. */
  private fun take(context: Context, origin: String, user: String, asked: Long, answer: Servers.Answer?) {
    if (Servers.userOf(context, origin) != user) return
    if (answer?.signedOut == true) return empty(context, origin)
    change(context) { kept ->
      val server = kept.server(origin)
      server.remove("asking")
      if (answer?.status == 404) {
        server.put("old", true).remove("answers")
        return@change
      }
      val body = answer?.takeIf { it.status == 200 }?.body ?: return@change
      // Somebody else signed in there, and their page hasn't said so yet: what is kept goes, and that page brings theirs.
      if (body.optString("user") != user) {
        kept.part("shown").remove(origin)
        return@change
      }
      server.remove("old")
      val now = System.currentTimeMillis()
      for (given in body.optJSONArray("widgets").objects()) {
        val kind = Kind.entries.find { it.word == given.optString("id") } ?: continue
        val items = given.optJSONArray("items").objects().take(ITEMS_MAX).mapNotNull(::itemFrom).map(::jsonOf)
        val shown = JSONObject().put("asked", asked).put("at", now).put("items", JSONArray(items))
        for (count in listOf("more", "unplanned", "calendars")) shown.put(count, given.optInt(count))
        if ((server.optJSONObject("answers")?.optJSONObject(kind.word)?.optLong("asked") ?: 0) <= asked) server.part("answers").put(kind.word, shown)
      }
      server.putMarks(WidgetRows.stillNeeded(WidgetRows.givenUp(marksOf(server), now), asked, now))
    }
  }

  // --- Presses ---

  /** "Refresh", and a widget without anything to show. */
  fun refresh(context: Context, id: Int) {
    val origin = synchronized(this) { read(context) }.optJSONObject("widgets")?.optString(id.toString())?.ifEmpty { null } ?: return
    wantNow(context, setOf(origin))
  }

  private fun wantNow(context: Context, origins: Collection<String>) {
    // Without a network the job would wait for one, and the widget with it.
    val reached = if (Servers.hasNetwork(context)) origins.filter { Servers.userOf(context, it) != null } else emptyList()
    if (reached.isNotEmpty()) {
      change(context) { kept -> reached.forEach { kept.server(it).put("asking", System.currentTimeMillis()) } }
      start(context)
    }
    Widgets.draw(context)
  }

  /** The box of a row: ticks it, or takes that back. It shows at once, and is sent by the job. */
  fun tick(context: Context, id: Int, kind: Kind, key: String) {
    val view = viewOf(context, id, kind)
    val origin = view.origin ?: return
    val entry = view.lines.filterIsInstance<Line.Entry>().find { it.item.key == key } ?: return
    val ticked = entry.ticked ?: return
    val now = System.currentTimeMillis()
    val reached = Servers.hasNetwork(context)
    change(context) { kept ->
      val server = kept.server(origin)
      val place = answerOf(server, kind)?.items?.indexOfFirst { it.key == key }?.takeIf { it >= 0 }
      val marks = marksOf(server)
      val before = marks.find { it.item.key == key }
      val mark =
        if (reached) Mark(entry.item, place ?: before?.place ?: 0, !ticked, How.SENDING, now)
        else Mark(entry.item, place ?: before?.place ?: 0, ticked, How.FAILED, now)
      server.putMarks(marks - setOfNotNull(before) + mark)
    }
    Widgets.draw(context)
    if (reached) start(context)
  }

  private val worker = Executors.newSingleThreadExecutor()
  /** Whether the job is at work: set anew, Android would end the one that runs. */
  private var working = false

  private fun start(context: Context) {
    synchronized(worker) { if (working) return }
    val job = JobInfo.Builder(JOB_NOW, ComponentName(context, NoticesJob::class.java))
    val jobs = context.getSystemService(JobScheduler::class.java)
    // Only for so many minutes a day may an app have its work begun at once.
    if (Build.VERSION.SDK_INT >= 31 && jobs.schedule(NoticeKeeper.onAnyNetwork(job).setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS) return
    jobs.schedule(NoticeKeeper.onAnyNetwork(JobInfo.Builder(JOB_NOW, ComponentName(context, NoticesJob::class.java))).build())
  }

  fun isMine(job: Int) = job == JOB_NOW

  /** What was pressed, in the order it was, until there is no more of it. */
  fun work(context: Context, done: () -> Unit) {
    val app = context.applicationContext
    synchronized(worker) { working = true }
    worker.execute {
      try {
        while (true) {
          check(app)
          val next = nextTick(app)
          if (next != null) {
            runCatching { send(app, next.first, next.second) }
            Widgets.draw(app)
            continue
          }
          if (synchronized(this) { asked(read(app)) }) {
            round(app, true)
            // Whatever came of it, it was asked: else this would never end.
            change(app) { kept ->
              val shown = kept.part("shown")
              shown.allNames().forEach { shown.getJSONObject(it).remove("asking") }
            }
            Widgets.draw(app)
            continue
          }
          // Pressed in this very moment, it is seen here, or it starts a job of its own.
          val over = synchronized(worker) { (nextTick(app) == null && !synchronized(this) { asked(read(app)) }).also { if (it) working = false } }
          if (over) break
        }
      } finally {
        synchronized(worker) { working = false }
        done()
      }
    }
  }

  private fun asked(kept: JSONObject) = kept.optJSONObject("shown")?.let { shown -> shown.allNames().any { shown.getJSONObject(it).has("asking") } } == true

  private fun nextTick(context: Context): Pair<String, Mark>? {
    val shown = synchronized(this) { read(context) }.optJSONObject("shown") ?: return null
    return shown.allNames().flatMap { origin -> marksOf(shown.getJSONObject(origin)).filter { it.how == How.SENDING }.map { origin to it } }.minByOrNull { it.second.at }
  }

  private fun send(context: Context, origin: String, mark: Mark) {
    val task = mark.item.task
    val late = System.currentTimeMillis() - mark.at !in 0 until WidgetRows.WAIT_MS
    val wish = JSONObject().put("pageId", task?.pageId).put("key", task?.key).put("text", task?.text).put("checked", mark.on).put("today", WidgetRows.dayOf(mark.at))
    val answer = if (task == null || late || Servers.userOf(context, origin) == null) null else Servers.ask(context, origin, "/api/tasks/check", wish)
    if (answer?.signedOut == true) return empty(context, origin)
    val how = when (answer?.status) {
      200 -> How.DONE
      // The to-do has another text by now, or the page is locked, gone or no longer the person's to change.
      403, 404, 409 -> How.CHANGED
      else -> How.FAILED
    }
    val now = System.currentTimeMillis()
    change(context) { kept ->
      val server = kept.optJSONObject("shown")?.optJSONObject(origin) ?: return@change
      // Pressed again meanwhile, the later press counts.
      server.putMarks(marksOf(server).map { if (it.item.key == mark.item.key && it.at == mark.at) it.copy(on = if (how == How.DONE) it.on else !it.on, how = how, at = now) else it })
      // How it really is, also when an answer got lost.
      if (how != How.DONE && Servers.isInReach(context, origin)) server.put("asking", now)
    }
  }

  // --- Opening a place ---

  /**
   * The address that a pressed row, a title, a button or the icon's shortcut opens. Any app may start the activity: so a row
   * is looked up in what the widget shows, and the rest are fixed places.
   */
  fun pressed(context: Context, intent: Intent?): String? {
    if (intent == null) return null
    val id = intent.getIntExtra(WIDGET, 0)
    val row = intent.getStringExtra(ROW)
    if (row != null) {
      val view = viewOf(context, id, listed(context)[id] ?: return null)
      val item = view.lines.filterIsInstance<Line.Entry>().find { it.item.key == row }?.item ?: return null
      return WidgetRows.addressOf(view.origin ?: return null, item.url)
    }
    val place = intent.getStringExtra(PLACE)?.let(WidgetRows::placeOf) ?: return null
    val origin = synchronized(this) { read(context) }.optJSONObject("widgets")?.optString(id.toString())?.ifEmpty { null }?.takeIf { Servers.has(context, it) }
    return WidgetRows.addressOf(origin ?: Servers.openedLast(context) ?: return null, place)
  }

  // --- Drawing again by itself ---

  /** At midnight "tomorrow" becomes "today"; and what is waited for doesn't wait for ever. It wakes no phone. */
  fun drawLater(context: Context) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    val intent = Intent(context, NoticesReceiver::class.java).setData(Uri.fromParts("widget", "draw", null))
    val draw = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    if (!any(context)) return alarms.cancel(draw)
    val midnight = Calendar.getInstance().apply {
      add(Calendar.DATE, 1)
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 1)
    }
    val waits = synchronized(this) { read(context) }.let { nextTick(context) != null || asked(it) }
    alarms.set(AlarmManager.RTC, if (waits) System.currentTimeMillis() + WidgetRows.WAIT_MS + 1000 else midnight.timeInMillis, draw)
  }
}
