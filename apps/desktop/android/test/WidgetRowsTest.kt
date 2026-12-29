package app.whispmind.android

import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WidgetRowsTest {
  private val now = 1_798_200_000_000L // 2026-12-25, 12:00 UTC
  private val today = "2026-12-25"

  private fun todo(title: String, day: String? = null, time: String? = null, url: String = "/page/$title#task-0", mine: Boolean = true) =
    Item("task", title, "Money", url, day, time = time, task = if (mine) Item.Task(title, "i:0", title, day) else null)

  private fun event(title: String, day: String, last: String? = null, time: String? = null, open: Boolean = false) =
    Item("event", title, "Family", "/page/$title", day, last, time, open)

  private fun answer(vararg items: Item, asked: Long = now, more: Int = 0, unplanned: Int = 0) = Answer(asked, asked, items.toList(), more, unplanned)

  private fun lines(kind: Kind, answer: Answer, marks: List<Mark> = emptyList(), at: Long = now, day: String = today) =
    WidgetRows.linesOf(kind, answer, marks, at, day).map {
      when (it) {
        is Line.Heading -> it.group.name
        is Line.Entry -> it.item.title + (when (it.ticked) { true -> " x"; false -> " o"; null -> "" }) + (it.note?.let { note -> " $note" } ?: "")
        is Line.More -> "+${it.more} +${it.unplanned}"
        is Line.Missing -> if (it.today) "NOT TODAY" else "NOT TOMORROW"
      }
    }

  @Test
  fun `one state at a time`() {
    val some = listOf(Line.Entry(todo("a"), false))
    val screen = { opened: Boolean, gone: Boolean, signedIn: Boolean, old: Boolean, asking: Boolean, lines: List<Line>? -> WidgetRows.screenOf(opened, gone, signedIn, old, asking, lines) }
    assertEquals(Screen.CONTENT, screen(true, false, true, false, false, some))
    assertEquals(Screen.EMPTY, screen(true, false, true, false, false, listOf(Line.More(0, 3))))
    // Nothing for these days, or nothing known of them.
    assertEquals(Screen.NEVER, screen(true, false, true, false, false, listOf(Line.Missing(true), Line.More(1, 0))))
    assertEquals(Screen.WAITING, screen(true, false, true, false, true, listOf(Line.Missing(false))))
    assertEquals(Screen.CONTENT, screen(true, false, true, false, false, some + Line.Missing(true)))
    assertEquals(Screen.WAITING, screen(true, false, true, false, true, null))
    assertEquals(Screen.NEVER, screen(true, false, true, false, false, null))
    assertEquals(Screen.NOT_OPENED, screen(false, false, false, false, true, null))
    // Whatever is still kept, nothing of it shows.
    assertEquals(Screen.SIGNED_OUT, screen(true, false, false, false, true, some))
    assertEquals(Screen.SERVER_GONE, screen(true, true, true, false, false, some))
    assertEquals(Screen.OLD_SERVER, screen(true, false, false, true, false, null))
  }

  @Test
  fun `a list has its own states, and shows nothing of somebody else's`() {
    val some = listOf(Line.Entry(row("Milk"), false))
    val screen = { gone: Boolean, signedIn: Boolean, isSetUp: Boolean, isTheirs: Boolean, lost: Boolean -> WidgetRows.screenOf(true, gone, signedIn, false, false, some, isSetUp, isTheirs, lost) }
    assertEquals(Screen.CONTENT, screen(false, true, true, true, false))
    assertEquals(Screen.GONE, screen(false, true, true, true, true))
    assertEquals(Screen.OTHER_PERSON, screen(false, true, true, false, true))
    // Who signs in will show; until then nobody is there.
    assertEquals(Screen.SIGNED_OUT, screen(false, false, true, false, false))
    assertEquals(Screen.SERVER_GONE, screen(true, true, true, true, false))
    assertEquals(Screen.NOT_SET_UP, screen(false, true, false, true, false))
    // Before any server was opened, or restored to a new phone.
    assertEquals(Screen.NOT_SET_UP, WidgetRows.screenOf(false, false, false, false, false, null, isSetUp = false))
    assertEquals(listOf(Screen.NOT_SET_UP, Screen.OTHER_PERSON, Screen.GONE), Screen.entries.filter { it.leadsToSetup })
  }

  private fun row(title: String, on: Boolean? = false, of: String = "bought") = Item("row", title, url = "/page/$title", tick = on?.let { Tick("d", title, of, status = false, on = it) })

  @Test
  fun `the rows of a list stay in the order of the view, with a box where there is one`() {
    val wish = ListWish("alex", "d", "v")
    val shown = { answer: Answer, marks: List<Mark>, at: Long -> WidgetRows.linesOf(wish, answer, marks, at, today).map { if (it is Line.Entry) it.item.title + (it.ticked?.let { on -> if (on) " x" else " o" } ?: "") + (it.note?.let { note -> " $note" } ?: "") else "+${(it as Line.More).more}" } }
    val given = answer(row("b"), row("a", true), row("c", null), more = 7)
    assertEquals(listOf("b o", "a x", "c", "+7"), shown(given, emptyList(), now))
    // Taking back a tick that the server gave.
    val back = Mark(row("a", true), 1, false, How.SENDING, now, setOf(wish))
    assertEquals(listOf("b o", "a o", "c", "+7"), shown(given, listOf(back), now))
    // Somebody was faster, whichever way it was pressed: the row says so until the server was asked again, and a moment longer.
    for (on in listOf(true, false)) {
      val late = Mark(row("a", !on), 1, !on, How.CHANGED, now + 1000, setOf(wish))
      val newer = answer(row("a", on), asked = now + 2000)
      assertEquals("$on", listOf("a ${if (on) "x" else "o"} CHANGED"), shown(newer, listOf(late), now + 3000))
      assertEquals("$on", listOf("a ${if (on) "x" else "o"}"), shown(newer, listOf(late), now + 70_000))
    }
  }

  @Test
  fun `a row is the same whatever it is called, but not for another box`() {
    assertEquals(row("a").key, row("a", true).copy(title = "A", cells = listOf(Cell(text = "new"))).key)
    assertEquals(3, setOf(row("a").key, row("a", of = "state").key, row("b").key).size)
  }

  @Test
  fun `a row that lost its box right after a press stands there once, without it`() {
    val wish = ListWish("alex", "d", "v")
    val pressed = Mark(row("a"), 0, true, How.DONE, now + 1000, setOf(wish))
    val shown = { answer: Answer -> WidgetRows.linesOf(wish, answer, listOf(pressed), now + 3000, today).map { it as Line.Entry }.map { it.item.title to it.ticked } }
    assertEquals(listOf("a" to null, "b" to false), shown(answer(row("a", null), row("b"), asked = now + 2000)))
    // Gone from the view, it stays for a moment as before; and another box of the same row is something else.
    assertEquals(listOf("a" to true, "b" to false), shown(answer(row("b"), asked = now + 2000)))
    assertEquals(listOf("a" to true, "a" to false), shown(answer(row("a", of = "packed"), asked = now + 2000)))
  }

  @Test
  fun `today has its groups, in order, and none that is empty`() {
    val given = answer(
      todo("late", "2026-12-20"), event("done", "2026-12-24"), event("open", "2026-12-24", open = true), event("trip", "2026-12-23", "2026-12-28", "18:00"),
      event("dentist", today, time = "10:30"), todo("plants", today), todo("bank", "2026-12-26", "09:00"), todo("later", "2026-12-27"), more = 2,
    )
    assertEquals(listOf("OVERDUE", "late o", "open", "TODAY", "trip", "plants o", "dentist", "TOMORROW", "bank o", "+2 +0"), lines(Kind.TODAY, given))
    // Without a connection it goes on after midnight.
    assertEquals(
      listOf("OVERDUE", "late o", "open", "plants o", "TODAY", "trip", "bank o", "TOMORROW", "later o", "+2 +0"),
      lines(Kind.TODAY, given, day = "2026-12-26"),
    )
    assertEquals(listOf("TODAY", "a"), lines(Kind.TODAY, answer(todo("a", today, mine = false))))
    assertEquals(emptyList<String>(), lines(Kind.TODAY, answer(event("old", "2026-12-01"))))
  }

  @Test
  fun `without a connection the days ahead come from the last answer, and it never says that a day is empty unless it knows`() {
    // From the 25th, whole up to the 30th: the 31st didn't fit any more.
    val given = answer(event("dentist", "2026-12-26", time = "10:30"), event("trip", "2026-12-27", "2026-12-28"), todo("bank", "2026-12-31")).copy(until = "2026-12-30")
    val on = { day: String -> lines(Kind.TODAY, given, day = day) }
    assertEquals(listOf("TOMORROW", "dentist"), on("2026-12-25"))
    assertEquals(listOf("TODAY", "dentist", "TOMORROW", "trip"), on("2026-12-26"))
    assertEquals(listOf("TODAY", "trip"), on("2026-12-27"))
    assertEquals(emptyList<String>(), on("2026-12-29"))
    assertEquals(listOf("TOMORROW", "bank o", "NOT TOMORROW"), on("2026-12-30"))
    assertEquals(listOf("TODAY", "bank o", "NOT TODAY"), on("2026-12-31"))
    // An answer that reaches to tomorrow only.
    val short = answer(event("dentist", today)).copy(until = "2026-12-26")
    val shown = { days: Int -> WidgetRows.dayAfter(today, days).let { day -> WidgetRows.screenOf(true, false, true, false, false, WidgetRows.linesOf(Kind.TODAY, short, emptyList(), now, day)) to lines(Kind.TODAY, short, day = day) } }
    assertEquals(Screen.CONTENT to listOf("TODAY", "dentist"), shown(0))
    assertEquals(Screen.NEVER to listOf("NOT TOMORROW"), shown(1))
    for (days in listOf(2, 3, 6)) assertEquals(Screen.NEVER to listOf("NOT TODAY"), shown(days))
    // What the server sends reaches as far as it is kept: nothing is missing on any of these days.
    val whole = answer(event("dentist", today), todo("bank", "2026-12-31")).copy(until = WidgetRows.dayAfter(today, 8))
    for (days in 0..7) assertEquals("$days", emptyList<String>(), lines(Kind.TODAY, whole, day = WidgetRows.dayAfter(today, days)).filter { it.startsWith("NOT") })
    assertEquals(listOf("TODAY", "bank o"), lines(Kind.TODAY, whole, day = "2026-12-31"))
  }

  @Test
  fun `to-dos with the same text are told apart by their date`() {
    val training = listOf("2026-12-26", "2026-12-28", "2026-12-30").mapIndexed { n, day -> Item("task", "Training", "Sport", "/page/1#task-$n", day, task = Item.Task("1", "i:$n", "Training", day)) }
    // The first is deleted: the one of the 30th now stands where the one of the 28th stood.
    val after = training.drop(1).mapIndexed { n, item -> item.copy(url = "/page/1#task-$n", task = item.task!!.copy(key = "i:$n")) }
    assertEquals(training[1].url, after[1].url)
    assertNotEquals(training[1].key, after[1].key)
    assertEquals(listOf("Training o", "Training o"), lines(Kind.TASKS, answer(*after.toTypedArray()), listOf(Mark(training[1], 1, true, How.CHANGED, now - 100_000))))
    // The same to-do in both widgets, though "Today" says when its reminder comes.
    assertEquals(training[0].key, training[0].copy(time = "08:30", bell = true).key)
    val dentist = event("dentist", today, time = "10:30")
    assertEquals(3, setOf(dentist.key, dentist.copy(time = "11:30").key, dentist.copy(day = "2026-12-26").key).size)
  }

  @Test
  fun `knows what an answer to a press means`() {
    val how = { status: Int?, error: String? -> WidgetRows.howOf(status, error, false) }
    assertEquals(How.DONE, WidgetRows.howOf(200, null, true))
    assertEquals(How.FAILED, how(null, null))
    for ((status, error) in listOf(409 to "task_changed", 423 to "locked", 404 to "not_found", 403 to "forbidden", 409 to "cells_changed", 400 to "unknown_property")) assertEquals("$status", How.CHANGED, how(status, error))
    // There was a connection; or a proxy before the server spoke.
    for ((status, error) in listOf(429 to "rate_limited", 500 to "internal", 502 to null, 404 to null, 404 to "Not Found", 400 to null, 423 to null, 403 to "", 200 to null, 302 to null)) assertEquals("$status", How.REFUSED, how(status, error))
  }

  @Test
  fun `tasks stay as the server put them, and say how many there are besides`() =
    assertEquals(listOf("b o", "a o", "+3 +12"), lines(Kind.TASKS, answer(todo("b", "2026-12-20"), todo("a"), more = 3, unplanned = 12)))

  @Test
  fun `a ticked entry stays where it is for a moment, whatever the next answer says`() {
    val (a, b, c) = listOf(todo("a"), todo("b"), todo("c"))
    val before = answer(a, b, c, asked = now - 60_000)
    val sending = listOf(Mark(b, 1, true, How.SENDING, now))
    assertEquals(listOf("a o", "b x", "c o"), lines(Kind.TASKS, before, sending))
    val done = listOf(Mark(b, 1, true, How.DONE, now + 1000))
    assertEquals(listOf("a o", "b x", "c o"), lines(Kind.TASKS, before, done, now + 2000))
    // The old answer still lists it an hour later, and it still counts as ticked.
    assertEquals(listOf("a o", "b x", "c o"), lines(Kind.TASKS, before, done, now + 3_600_000))
    val after = answer(a, c, asked = now + 5000)
    assertEquals(listOf("a o", "b x", "c o"), lines(Kind.TASKS, after, done, now + 6000))
    assertEquals(listOf("a o", "c o"), lines(Kind.TASKS, after, done, now + 70_000))
    // Pressed again it is open again, and there although the answer no longer lists it.
    assertEquals(listOf("a o", "b o", "c o"), lines(Kind.TASKS, after, listOf(Mark(b, 1, false, How.DONE, now + 7000)), now + 8000))
    // One that repeats is open again in the next answer.
    assertEquals(listOf("a o", "b o"), lines(Kind.TASKS, answer(a, b, asked = now + 5000), done, now + 6000))
    // The list became shorter meanwhile.
    assertEquals(listOf("b x"), lines(Kind.TASKS, answer(asked = now), listOf(Mark(b, 9, true, How.SENDING, now))))
  }

  @Test
  fun `says what became of a tick that didn't work`() {
    val a = todo("a", url = "/page/1#task-0")
    val failed = listOf(Mark(a, 0, false, How.FAILED, now + 1000))
    assertEquals(listOf("a o FAILED"), lines(Kind.TASKS, answer(a), failed))
    assertEquals(listOf("a o"), lines(Kind.TASKS, answer(a, asked = now + 2000), failed, now + 3000))
    // The to-do at that place has another text by now.
    val changed = listOf(Mark(a, 0, false, How.CHANGED, now + 1000))
    val other = todo("a and b", url = "/page/1#task-0")
    assertEquals(listOf("a and b o CHANGED"), lines(Kind.TASKS, answer(other, asked = now + 2000), changed, now + 3000))
    assertEquals(listOf("a and b o"), lines(Kind.TASKS, answer(other, asked = now + 2000), changed, now + 70_000))
    assertNotEquals(a.key, other.key)
  }

  @Test
  fun `gives up what was never answered, and forgets what a newer answer settles`() {
    val mark = Mark(todo("a"), 0, true, How.SENDING, now)
    assertEquals(listOf(mark), WidgetRows.givenUp(listOf(mark), now + 60_000))
    assertEquals(listOf(mark.copy(on = false, how = How.FAILED)), WidgetRows.givenUp(listOf(mark), now + 90_000))
    val done = mark.copy(how = How.DONE)
    assertEquals(listOf(mark, done), WidgetRows.stillNeeded(listOf(mark, done), now + 5000, now + 6000))
    assertEquals(listOf(mark), WidgetRows.stillNeeded(listOf(mark, done), now + 5000, now + 60_000))
  }

  @Test
  fun `keeps an answer for seven days, and none from a clock that was wrong`() {
    val day = 86_400_000L
    assertEquals(listOf(true, false, false), listOf(now + 6 * day, now + 7 * day, now - 2 * day).map { WidgetRows.isFresh(answer(), it) })
  }

  @Test
  fun `opens places on the server and no others`() {
    val origin = "http://192.168.1.20:3000"
    assertEquals("$origin/page/1#block-2", WidgetRows.addressOf(origin, "/page/1#block-2"))
    for (url in listOf("//other.example", "@other.example", ".other.example", ":8080/", "https://other.example", "", "/\\other.example")) assertNull(url, WidgetRows.addressOf(origin, url))
    assertEquals(listOf("/", "/tasks", "/?capture", "/?search", "/?panel=assistant"), listOf("today", "tasks", "note", "search", "assistant").map(WidgetRows::placeOf))
    assertNull(WidgetRows.placeOf("/admin"))
  }

  @Test
  fun `reads and counts days`() {
    assertEquals(listOf("2027-01-01", "2026-03-30", "2028-02-29", "2026-02-28"), listOf("2026-12-31", "2026-03-29", "2028-02-28", "2026-02-27").map { WidgetRows.dayAfter(it, 1) })
    assertEquals("2026-12-26", WidgetRows.dayOf(now, TimeZone.getTimeZone("Pacific/Auckland")))
    assertEquals(today, WidgetRows.dayOf(now, TimeZone.getTimeZone("America/Los_Angeles")))
    assertEquals(today, WidgetRows.dayOf(WidgetRows.noonOf(today), TimeZone.getTimeZone("UTC")))
    for (wrong in listOf("", "2026-13-01", "2026-1-1", "2026-12-32", "2026-12-25T10:00")) assertNull(wrong, WidgetRows.dayFrom(wrong))
    assertEquals(listOf("09:30", null, null), listOf("09:30", "24:00", "9:30").map(WidgetRows::timeFrom))
  }
}
