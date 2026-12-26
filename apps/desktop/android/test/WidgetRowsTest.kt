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
    Item("task", title, "Money", url, day, time = time, task = if (mine) Item.Task(title, "i:0", title) else null)

  private fun event(title: String, day: String, last: String? = null, time: String? = null, open: Boolean = false) =
    Item("event", title, "Family", "/page/$title", day, last, time, open)

  private fun answer(vararg items: Item, asked: Long = now, more: Int = 0, unplanned: Int = 0) = Answer(asked, asked, items.toList(), more, unplanned)

  private fun lines(kind: Kind, answer: Answer, marks: List<Mark> = emptyList(), at: Long = now, day: String = today) =
    WidgetRows.linesOf(kind, answer, marks, at, day).map {
      when (it) {
        is Line.Heading -> it.group.name
        is Line.Entry -> it.item.title + (when (it.ticked) { true -> " x"; false -> " o"; null -> "" }) + (it.note?.let { note -> " $note" } ?: "")
        is Line.More -> "+${it.more} +${it.unplanned}"
      }
    }

  @Test
  fun `one state at a time`() {
    val some = listOf(Line.Entry(todo("a"), false))
    val screen = { opened: Boolean, gone: Boolean, signedIn: Boolean, old: Boolean, asking: Boolean, lines: List<Line>? -> WidgetRows.screenOf(opened, gone, signedIn, old, asking, lines) }
    assertEquals(Screen.CONTENT, screen(true, false, true, false, false, some))
    assertEquals(Screen.EMPTY, screen(true, false, true, false, false, listOf(Line.More(0, 3))))
    assertEquals(Screen.WAITING, screen(true, false, true, false, true, null))
    assertEquals(Screen.NEVER, screen(true, false, true, false, false, null))
    assertEquals(Screen.NOT_OPENED, screen(false, false, false, false, true, null))
    // Whatever is still kept, nothing of it shows.
    assertEquals(Screen.SIGNED_OUT, screen(true, false, false, false, true, some))
    assertEquals(Screen.SERVER_GONE, screen(true, true, true, false, false, some))
    assertEquals(Screen.OLD_SERVER, screen(true, false, false, true, false, null))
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
