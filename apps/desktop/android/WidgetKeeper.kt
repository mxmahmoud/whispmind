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
// own POST /api/tasks/check. What becomes of what is kept is decided in WidgetKept.kt, what a widget shows of it in
// WidgetRows.kt, and how it is drawn in Widgets.kt.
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
  private const val TITLE_MAX = 200
  private const val TEXT_MAX = 2000
  private const val DATE_MAX = 40

  const val WIDGET = "app.whispmind.widget"
  const val ROW = "app.whispmind.row"
  const val PLACE = "app.whispmind.place"

  // --- What is kept ---
  //
  // One file, as WidgetKept.kt has it: `widgets` by Android's number, `shown` by the server's origin.

  private fun file(context: Context) = Servers.fileOf(context, "widgets.json")

  private fun read(context: Context): Kept = synchronized(this) { keptFrom(Servers.read(file(context))) }

  private fun change(context: Context, how: (Kept) -> Kept): Kept =
    synchronized(this) {
      val before = read(context)
      how(before).also { if (it != before) Servers.write(file(context), jsonOf(it)) }
    }

  private fun JSONObject.allNames() = keys().asSequence().toList()

  private fun JSONArray?.objects() = if (this == null) emptyList() else (0 until length()).mapNotNull(::optJSONObject)

  private fun JSONObject.text(name: String) = optString(name).takeIf { !isNull(name) }.orEmpty()

  /** A server isn't trusted to send only what fits. */
  private fun itemFrom(json: JSONObject): Item? {
    val url = json.text("url").takeIf { it.length <= TEXT_MAX && WidgetRows.addressOf("", it) != null } ?: return null
    val task = json.optJSONObject("task")?.let { Item.Task(it.text("pageId"), it.text("key"), it.text("text"), it.text("date").ifEmpty { null }) }
    return Item(
      what = json.text("what").take(TITLE_MAX),
      title = json.text("title").take(TITLE_MAX),
      from = json.text("from").take(TITLE_MAX),
      url = url,
      day = WidgetRows.dayFrom(json.text("day")),
      last = WidgetRows.dayFrom(json.text("last")),
      time = WidgetRows.timeFrom(json.text("time")),
      open = json.optBoolean("open"),
      color = json.text("color").take(TITLE_MAX),
      bell = json.optBoolean("bell"),
      task = task?.takeIf { it.pageId.length in 1..TITLE_MAX && it.key.length in 1..TITLE_MAX && it.text.length <= TEXT_MAX && it.date.orEmpty().length <= DATE_MAX },
    )
  }

  private fun jsonOf(item: Item) =
    JSONObject().put("what", item.what).put("title", item.title).put("from", item.from).put("url", item.url).put("day", item.day).put("last", item.last)
      .put("time", item.time).put("open", item.open).put("color", item.color).put("bell", item.bell)
      .put("task", item.task?.let { JSONObject().put("pageId", it.pageId).put("key", it.key).put("text", it.text).put("date", it.date) })

  private fun marksFrom(list: JSONArray?): List<Mark> =
    list.objects().mapNotNull { mark ->
      val how = How.entries.find { it.name == mark.optString("how") } ?: return@mapNotNull null
      val item = mark.optJSONObject("item")?.let(::itemFrom) ?: return@mapNotNull null
      val kinds = mark.optString("kinds").split(' ').mapNotNullTo(HashSet(), ::kindOf)
      Mark(item, mark.optInt("place"), mark.optBoolean("on"), how, mark.optLong("at"), kinds)
    }

  private fun jsonOf(mark: Mark) =
    JSONObject().put("item", jsonOf(mark.item)).put("place", mark.place).put("on", mark.on).put("how", mark.how.name).put("at", mark.at)
      .put("kinds", mark.kinds.joinToString(" ") { it.word })

  private fun kindOf(word: String) = Kind.entries.find { it.word == word }

  /** An answer as the server gave it, or as it is kept. */
  private fun answerFrom(json: JSONObject, asked: Long, at: Long): Answer {
    val items = json.optJSONArray("items").objects().take(ITEMS_MAX).mapNotNull(::itemFrom)
    return Answer(asked, at, items, json.optInt("more"), json.optInt("unplanned"), json.optInt("calendars"), WidgetRows.dayFrom(json.text("until")))
  }

  private fun jsonOf(answer: Answer) =
    JSONObject().put("asked", answer.asked).put("at", answer.at).put("items", JSONArray(answer.items.map(::jsonOf))).put("more", answer.more)
      .put("unplanned", answer.unplanned).put("calendars", answer.calendars).put("until", answer.until)

  private fun shownFrom(json: JSONObject): Shown {
    val answers = json.optJSONObject("answers")
    return Shown(
      asked = json.optLong("asked"),
      asking = if (json.has("asking")) json.optLong("asking") else null,
      old = json.optBoolean("old"),
      answers = Kind.entries.mapNotNull { kind -> answers?.optJSONObject(kind.word)?.let { kind to answerFrom(it, it.optLong("asked"), it.optLong("at")) } }.toMap(),
      marks = marksFrom(json.optJSONArray("marks")),
    )
  }

  private fun jsonOf(server: Shown): JSONObject {
    val answers = JSONObject().apply { server.answers.forEach { (kind, answer) -> put(kind.word, jsonOf(answer)) } }
    return JSONObject().put("asked", server.asked).put("asking", server.asking).put("old", server.old).put("answers", answers).put("marks", JSONArray(server.marks.map(::jsonOf)))
  }

  private fun keptFrom(json: JSONObject): Kept {
    val (widgets, shown) = json.optJSONObject("widgets") to json.optJSONObject("shown")
    return Kept(
      widgets?.allNames().orEmpty().mapNotNull { id -> id.toIntOrNull()?.let { it to widgets!!.optString(id) } }.toMap(),
      shown?.allNames().orEmpty().mapNotNull { origin -> shown!!.optJSONObject(origin)?.let { origin to shownFrom(it) } }.toMap(),
    )
  }

  private fun jsonOf(kept: Kept): JSONObject {
    if (kept == Kept()) return JSONObject()
    val widgets = JSONObject().apply { kept.widgets.forEach { (id, origin) -> put(id.toString(), origin) } }
    val shown = JSONObject().apply { kept.shown.forEach { (origin, server) -> put(origin, jsonOf(server)) } }
    return JSONObject().put("widgets", widgets).put("shown", shown)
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
    val kept = read(context)
    val origin = kept.widgets[id]
    val server = origin?.let(kept.shown::get)
    val asking = now - (server?.asking ?: 0) in 0 until WidgetRows.WAIT_MS
    val answer = server?.answers?.get(kind)?.takeIf { WidgetRows.isFresh(it, now) }
    val lines = answer?.let { WidgetRows.linesOf(kind, it, WidgetRows.givenUp(server.marks, now), now, WidgetRows.dayOf(now)) }
    val screen =
      WidgetRows.screenOf(
        opened = origin != null,
        gone = origin != null && !Servers.has(context, origin),
        signedIn = origin != null && Servers.userOf(context, origin) != null,
        old = origin != null && Servers.isOld(context, origin) || server?.old == true,
        asking = asking,
        lines = lines,
      )
    // Never drawn from an answer that is no longer the person's, even if it were still there.
    val mine = screen == Screen.CONTENT || screen == Screen.EMPTY
    return View(screen, origin, if (mine) lines.orEmpty() else emptyList(), if (mine) answer!!.at else 0, asking, answer.takeIf { mine })
  }

  /** What is too old to be shown isn't kept either. */
  fun dropOld(context: Context) {
    change(context) { it.withoutOld(System.currentTimeMillis()) }
  }

  // --- Which there are ---

  private fun listed(context: Context): Map<Int, Kind> = Widgets.lists(context)

  /** Whether there is any that wants to be asked for. */
  fun any(context: Context) = listed(context).isNotEmpty()

  /** Put on the home screen, there again after a restart, or restored to a new phone: each is for the server opened last. */
  fun placed(context: Context) {
    adopt(context)
    Widgets.draw(context, anew = true)
    val (kept, there) = read(context) to listed(context)
    val new = kept.widgets.values.toSet().filter { origin -> kept.kindsOf(origin, there).any { it !in kept.shown[origin]?.answers.orEmpty() } }
    if (new.isNotEmpty()) wantNow(context, new)
    NoticeKeeper.arrange(context)
  }

  /** Each widget gets its server, and what no widget shows any more goes. */
  fun adopt(context: Context) {
    val last = Servers.openedLast(context)
    change(context) { kept -> kept.adopted(listed(context), last) { Servers.has(context, it) && !Servers.isOld(context, it) } }
  }

  fun removed(context: Context) {
    adopt(context)
    NoticeKeeper.arrange(context)
  }

  // --- Whose they are ---

  /** A page of the server says who is signed in there: `before` was the last one. */
  fun signedIn(context: Context, origin: String, before: String?, user: String) {
    change(context) { kept -> if (before != user) kept.without(origin) else kept.shown[origin]?.let { kept.with(origin, it.copy(old = false)) } ?: kept }
    adopt(context)
    Widgets.draw(context)
  }

  /** Empties what is of a server whose sign-in the web view no longer has. Turning notifications off alone changes nothing. */
  fun check(context: Context) {
    // Also where no widget is left: nothing of theirs stays behind.
    val origins = read(context).let { it.widgets.values + it.shown.keys }
    val out = origins.toSet().filter { Servers.userOf(context, it) != null && !Servers.hasSignIn(it) }
    out.forEach { empty(context, it) }
    if (out.isNotEmpty()) Widgets.draw(context)
  }

  private fun empty(context: Context, origin: String) {
    Servers.left(context, origin)
    change(context) { it.without(origin) }
  }

  /** The app's list of servers was opened or changed. */
  fun serversChanged(context: Context) {
    val before = read(context)
    val after = change(context) { kept -> kept.shown.keys.filterNot { Servers.has(context, it) }.fold(kept, Kept::without) }
    if (after != before || any(context)) Widgets.draw(context)
  }

  // --- Asking ---

  /** One request for each server that has a widget. `force`: also when it was asked a moment ago. */
  fun round(context: Context, force: Boolean) {
    if (!any(context)) return
    check(context)
    val (kept, there) = read(context) to listed(context)
    for (origin in kept.widgets.values.toSet()) runCatching { ask(context, origin, kept.kindsOf(origin, there), force) }
    Widgets.draw(context)
  }

  /** The same on a thread of its own: a server that takes its time holds up neither the notifications nor a press. */
  fun roundBeside(context: Context, force: Boolean, done: () -> Unit) =
    rounds.execute {
      try {
        runCatching { round(context, force) }
      } finally {
        done()
      }
    }

  private val rounds = Executors.newSingleThreadExecutor()

  private fun ask(context: Context, origin: String, kinds: Set<Kind>, force: Boolean) {
    val user = Servers.userOf(context, origin) ?: return
    val now = System.currentTimeMillis()
    var wanted = false
    change(context) { kept ->
      val server = kept.shown[origin] ?: Shown()
      wanted = kinds.isNotEmpty() && (force || now - server.asked !in 0 until AGAIN_MS)
      if (wanted) kept.with(origin, server.copy(asked = now)) else kept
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
    val now = System.currentTimeMillis()
    val reply = Reply.of(answer?.status, answer?.error) { answer?.body?.let { givenBy(it, asked, now) } }
    // Looked at once more in here: whoever signs out in this moment empties it before or after, but not in between.
    change(context) { it.taken(origin, user, asked, reply, now, Servers.userOf(context, origin), listed(context)) }
  }

  private fun givenBy(body: JSONObject, asked: Long, now: Long): Reply.Given {
    val answers = body.optJSONArray("widgets").objects().mapNotNull { given ->
      val kind = kindOf(given.text("id")) ?: return@mapNotNull null
      val answer = answerFrom(given, asked, now)
      // Without that word of the server's, it can't be told what is missing later.
      kind to if (kind == Kind.TODAY && answer.until == null) answer.copy(until = WidgetRows.dayAfter(WidgetRows.dayOf(asked), 1)) else answer
    }
    return Reply.Given(body.text("user"), answers.toMap())
  }

  // --- Presses ---

  /** "Refresh", and a widget without anything to show. */
  fun refresh(context: Context, id: Int) {
    wantNow(context, setOf(read(context).widgets[id] ?: return))
  }

  private fun wantNow(context: Context, origins: Collection<String>) {
    // Without a network the job would wait for one, and the widget with it.
    val reached = if (Servers.hasNetwork(context)) origins.filter { Servers.userOf(context, it) != null } else emptyList()
    if (reached.isNotEmpty()) {
      val now = System.currentTimeMillis()
      change(context) { reached.fold(it) { kept, origin -> kept.with(origin, (kept.shown[origin] ?: Shown()).copy(asking = now)) } }
      start(context)
    }
    Widgets.draw(context)
  }

  /** The box of a row: ticks it, or takes that back. It shows at once, and is sent by the job. */
  fun tick(context: Context, id: Int, kind: Kind, key: String) {
    val view = viewOf(context, id, kind)
    val origin = view.origin ?: return
    val entry = view.lines.filterIsInstance<Line.Entry>().find { it.item.key == key } ?: return
    val reached = Servers.hasNetwork(context)
    change(context) { it.pressed(origin, kind, entry, reached, System.currentTimeMillis()) }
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
        val run = Run()
        while (true) {
          check(app)
          val kept = read(app)
          val next = run.nextTick(kept)
          if (next != null) {
            runCatching { send(app, next.first, next.second) }
            Widgets.draw(app)
            continue
          }
          if (run.isAsked(kept)) {
            round(app, true)
            // Whatever came of it, it was asked.
            change(app) { after -> after.copy(shown = after.shown.mapValues { it.value.copy(asking = null) }) }
            Widgets.draw(app)
            continue
          }
          // Pressed in this very moment, it is seen here, or it starts a job of its own.
          val over = synchronized(worker) { run.isOver(read(app)).also { if (it) working = false } }
          if (over) break
        }
      } finally {
        synchronized(worker) { working = false }
        done()
      }
    }
  }

  private fun send(context: Context, origin: String, mark: Mark) {
    val task = mark.item.task
    val late = System.currentTimeMillis() - mark.at !in 0 until WidgetRows.WAIT_MS
    val wish = JSONObject().put("pageId", task?.pageId).put("key", task?.key).put("text", task?.text).put("date", task?.date ?: JSONObject.NULL).put("checked", mark.on).put("today", WidgetRows.dayOf(mark.at))
    val answer = if (task == null || late || Servers.userOf(context, origin) == null) null else Servers.ask(context, origin, "/api/tasks/check", wish)
    if (answer?.signedOut == true) return empty(context, origin)
    val how = WidgetRows.howOf(answer?.status, answer?.error, answer?.body?.optBoolean("ok") == true)
    // How it really is, also when an answer got lost.
    change(context) { it.sent(origin, mark, how, System.currentTimeMillis(), Servers.isInReach(context, origin)) }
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
    val origin = read(context).widgets[id]?.takeIf { Servers.has(context, it) }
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
    val now = System.currentTimeMillis()
    alarms.set(AlarmManager.RTC, if (read(context).waits(now)) now + WidgetRows.WAIT_MS + 1000 else midnight.timeInMillis, draw)
  }
}
