package app.whispmind.android

import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

// What a widget shows, worked out from what is kept, without anything of Android's: the tests go through it on their own
// (test/WidgetRowsTest.kt).

/** What a widget with a list shows; the words are those of the server (apps/server/src/device-widgets.ts). */
internal enum class Kind(val word: String) {
  TODAY("today"),
  TASKS("tasks"),
}

/** An entry as the server gave it. Days are "2026-12-25", times "10:30". */
internal data class Item(
  val what: String,
  val title: String,
  val from: String = "",
  val url: String = "/",
  val day: String? = null,
  val last: String? = null,
  val time: String? = null,
  /** An appointment that isn't done by itself when its day is over. */
  val open: Boolean = false,
  val color: String = "",
  val bell: Boolean = false,
  /** What ticks it off; none where the person may not. */
  val task: Task? = null,
) {
  /** `date` is the one that the page holds, day and time or none: to-dos often have the same text. */
  data class Task(val pageId: String, val key: String, val text: String, val date: String? = null)

  /**
   * Names the entry in a press. A place in the page may hold another to-do by now, so its text and when it is are part of it.
   * A to-do goes by its own date: "Today" gives it the time of its reminder, "Tasks" doesn't, and it is the same one.
   */
  val key: String by lazy {
    val whenIs = if (task != null) task.date.orEmpty() else "${day.orEmpty()} ${time.orEmpty()}"
    val hash = MessageDigest.getInstance("SHA-256").digest(listOf(what, url, title, whenIs).joinToString("\u0000").toByteArray(Charsets.UTF_8))
    hash.take(8).joinToString("") { "%02x".format(it) }
  }
}

/** What became of the last press on a box. FAILED: no answer came, REFUSED: one that says neither yes nor why not. */
internal enum class How { SENDING, DONE, CHANGED, FAILED, REFUSED }

/**
 * A box that was pressed: `on` is how it shall be since then, or still is where that didn't work, `place` where the entry
 * stood, `at` when that was or was done, `kinds` which widgets listed it.
 */
internal data class Mark(val item: Item, val place: Int, val on: Boolean, val how: How, val at: Long, val kinds: Set<Kind> = Kind.entries.toSet())

/** What a server said: `asked` is when it was asked, `at` when it answered, `until` the last day that "Today" has whole. */
internal data class Answer(
  val asked: Long,
  val at: Long,
  val items: List<Item>,
  val more: Int = 0,
  val unplanned: Int = 0,
  val calendars: Int = 0,
  val until: String? = null,
)

internal enum class Group { OVERDUE, TODAY, TOMORROW }

internal sealed interface Line {
  data class Heading(val group: Group) : Line

  /** `ticked` is null where there is no box to press. */
  data class Entry(val item: Item, val ticked: Boolean?, val note: How? = null) : Line

  /** The last line: how many there are besides. */
  data class More(val more: Int, val unplanned: Int) : Line

  /** The answer doesn't reach that far: tomorrow is missing, or today as well. */
  data class Missing(val today: Boolean) : Line
}

/** What stands in the widget instead of a list, or the list. */
internal enum class Screen { CONTENT, EMPTY, WAITING, NEVER, NOT_OPENED, SIGNED_OUT, SERVER_GONE, OLD_SERVER }

internal object WidgetRows {
  /** For so long a ticked entry stays where it is, to be pressed again. */
  const val UNDO_MS = 60_000L
  /** After that, what was begun isn't waited for any more. */
  const val WAIT_MS = 90_000L
  /** A stolen or forgotten phone doesn't show last month's appointments. */
  const val KEPT_MS = 7 * 86_400_000L

  fun screenOf(opened: Boolean, gone: Boolean, signedIn: Boolean, old: Boolean, asking: Boolean, lines: List<Line>?): Screen =
    when {
      gone -> Screen.SERVER_GONE
      !opened -> Screen.NOT_OPENED
      old -> Screen.OLD_SERVER
      !signedIn -> Screen.SIGNED_OUT
      // Nothing is known, which isn't the same as nothing being there.
      lines == null || lines.none { it is Line.Entry } && lines.any { it is Line.Missing } -> if (asking) Screen.WAITING else Screen.NEVER
      lines.none { it is Line.Entry } -> Screen.EMPTY
      else -> Screen.CONTENT
    }

  /** Whether the answer still holds, by the phone's clock, which may have been set back. */
  fun isFresh(answer: Answer, now: Long) = now - answer.at < KEPT_MS && answer.at - now < 86_400_000L

  fun linesOf(kind: Kind, answer: Answer, marks: List<Mark>, now: Long, today: String): List<Line> {
    val entries = entriesOf(kind, answer, marks, now)
    val more = Line.More(answer.more, answer.unplanned).takeIf { it.more > 0 || it.unplanned > 0 }
    if (kind == Kind.TASKS) return entries + listOfNotNull(more)
    val missing = answer.until?.takeIf { it < dayAfter(today, 1) }?.let { Line.Missing(it < today) }
    val groups = entries.groupBy { groupOf(it.item, today) }
    return Group.entries.flatMap { group ->
      val inIt = groups[group].orEmpty().sortedWith(if (group == Group.OVERDUE) compareBy({ endOf(it.item) }, { it.item.time.orEmpty() }) else compareBy { timeIn(it.item, group, today).orEmpty() })
      if (inIt.isEmpty()) emptyList() else listOf(Line.Heading(group)) + inIt
    } + listOfNotNull(missing, more)
  }

  /** The answer with what was pressed since. */
  private fun entriesOf(kind: Kind, answer: Answer, marks: List<Mark>, now: Long): List<Line.Entry> {
    val entries = answer.items.mapTo(mutableListOf()) { item ->
      val mark = marks.find { it.item.key == item.key }?.takeIf { it.how == How.SENDING || it.at >= answer.asked }
      // What wasn't ticked is said of whatever stands at its place by now.
      val changed = marks.any { it.how == How.CHANGED && !it.on && it.item.url == item.url && now - it.at < UNDO_MS }
      val ticked = (mark?.on ?: false).takeIf { item.task != null }
      Line.Entry(item, ticked, if (changed) How.CHANGED else mark?.let(::noteOf))
    }
    // Ticked, it is no longer in the next answer, but can be pressed again for a moment. So it is where taking that back
    // didn't work: gone from the list, it would seem to be open again.
    for (mark in marks.filter { kind in it.kinds }.sortedBy { it.place }) {
      val stays = mark.how == How.SENDING || (mark.how == How.DONE || mark.on) && (mark.at >= answer.asked || now - mark.at < UNDO_MS)
      if (stays && entries.none { it.item.key == mark.item.key }) entries.add(mark.place.coerceIn(0, entries.size), Line.Entry(mark.item, mark.on, noteOf(mark)))
    }
    return entries
  }

  private fun noteOf(mark: Mark) = mark.how.takeUnless { it == How.SENDING || it == How.DONE }

  /** What the answer to a press means. `error` is Whispmind's own word, `ok` its yes: a proxy before it may answer too. */
  fun howOf(status: Int?, error: String?, ok: Boolean): How =
    when (status) {
      null -> How.FAILED
      200 -> if (ok) How.DONE else How.REFUSED
      // The page is gone, or no longer the person's to change.
      404 -> if (error == "not_found") How.CHANGED else How.REFUSED
      // The to-do has another text or date by now, or the page is locked.
      403, 409, 423 -> if (error.isNullOrEmpty()) How.REFUSED else How.CHANGED
      else -> How.REFUSED
    }

  /** Those that still say something once there is a newer answer. */
  fun stillNeeded(marks: List<Mark>, asked: Long, now: Long) = marks.filter { it.how == How.SENDING || it.at >= asked || now - it.at < UNDO_MS }

  /** What was sent and never answered counts as not done: Android may have ended the app meanwhile. */
  fun givenUp(marks: List<Mark>, now: Long) =
    marks.map { if (it.how == How.SENDING && now - it.at !in 0 until WAIT_MS) it.copy(on = !it.on, how = How.FAILED) else it }

  private fun endOf(item: Item) = item.last ?: item.day.orEmpty()

  /** Null for what isn't shown: an appointment that is over, or that begins after tomorrow. */
  fun groupOf(item: Item, today: String): Group? {
    val day = item.day ?: return null
    return when {
      endOf(item) < today -> Group.OVERDUE.takeIf { item.what != "event" || item.open }
      day <= today -> Group.TODAY
      day == dayAfter(today, 1) -> Group.TOMORROW
      else -> null
    }
  }

  /** The time that counts in this group: one that began on another day lasts all of this one. */
  fun timeIn(item: Item, group: Group, today: String) = item.time?.takeUnless { group == Group.TODAY && item.day != today }

  /** A calendar of its own, whatever zone the phone is in: a day there has 24 hours. */
  private fun calendar(day: String): Calendar {
    val (y, m, d) = day.split('-').map(String::toInt)
    return Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.ROOT).apply {
      clear()
      set(y, m - 1, d)
    }
  }

  fun dayAfter(day: String, days: Int): String = calendar(day).apply { add(Calendar.DATE, days) }.let { "%tF".format(Locale.ROOT, it) }

  /** The middle of a day in UTC (ms), to be written in UTC. */
  fun noonOf(day: String): Long = calendar(day).timeInMillis + 43_200_000L

  /** The day it is on the phone. */
  fun dayOf(at: Long, zone: TimeZone = TimeZone.getDefault()): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply { timeZone = zone }.format(at)

  private val DAY = Regex("""\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])""")
  private val TIME = Regex("""([01]\d|2[0-3]):[0-5]\d""")

  fun dayFrom(text: String): String? = text.takeIf(DAY::matches)

  fun timeFrom(text: String): String? = text.takeIf(TIME::matches)

  /** What a press opens: a place on the server and nowhere else, whatever its answer said. */
  fun addressOf(origin: String, url: String): String? = (origin + url).takeIf { url.startsWith("/") && !url.startsWith("//") && '\\' !in url }

  /** The places that a title, "Quick" and the app's icon open: the only ones another app can ask for as well. */
  fun placeOf(word: String): String? =
    when (word) {
      "today" -> "/"
      "tasks" -> "/tasks"
      "note" -> "/?capture"
      "search" -> "/?search"
      "assistant" -> "/?panel=assistant"
      else -> null
    }
}
