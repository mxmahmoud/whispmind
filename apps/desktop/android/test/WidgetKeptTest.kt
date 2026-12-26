package app.whispmind.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetKeptTest {
  private val now = 1_798_200_000_000L // 2026-12-25, 12:00 UTC
  private val day = 86_400_000L
  private val home = "https://home.example"
  private val work = "https://work.example"

  private fun todo(title: String) = Item("task", title, "Money", "/page/1#task-0", task = Item.Task("1", "i:0", title))

  private fun answer(vararg items: Item, asked: Long = now) = Answer(asked, asked, items.toList())

  private fun given(vararg answers: Pair<Wish, Answer>, user: String = "alex") = Reply.Given(user, answers.toMap())

  /** Widget 1 is "Today" and 2 is "Tasks", both of one server. */
  private val both = mapOf(1 to Kind.TODAY, 2 to Kind.TASKS)
  private val a = todo("a")
  private val kept = Kept(mapOf(1 to home, 2 to home), mapOf(home to Shown(now, answers = mapOf(Kind.TODAY to answer(a), Kind.TASKS to answer(a)))))

  private fun Kept.taking(reply: Reply, signedIn: String? = "alex", there: Map<Int, Kind> = both, at: Long = now + 1000) =
    taken(home, "alex", at, reply, at, signedIn, there)

  @Test
  fun `an answer takes the place of the one before, and settles what was pressed`() {
    val (b, at) = todo("b") to now + 1000
    val pressed = Mark(a, 0, true, How.DONE, now - 120_000)
    val after = kept.with(home, kept.shown.getValue(home).copy(asking = now, old = true, marks = listOf(pressed))).taking(given(Kind.TASKS to answer(b, asked = at)))
    assertEquals(mapOf(Kind.TODAY to answer(a), Kind.TASKS to answer(b, asked = at)), after.shown.getValue(home).answers)
    assertEquals(Shown(now, answers = after.shown.getValue(home).answers), after.shown.getValue(home))
    // One that was asked for earlier and came later changes nothing.
    assertEquals(after.shown.getValue(home).answers, after.taking(given(Kind.TASKS to answer(a)), at = now).shown.getValue(home).answers)
  }

  @Test
  fun `an answer to an earlier question doesn't end the wait for a refresh`() {
    // Asked in a round, then "Refresh" is pressed: what comes of the round, an answer or none, isn't what is waited for.
    val pressed = kept.with(home, kept.shown.getValue(home).copy(asking = now + 5000))
    for (reply in listOf(Reply.None, given(Kind.TASKS to answer(a, asked = now + 1000)))) assertEquals(now + 5000, pressed.taking(reply).shown.getValue(home).asking)
    for (reply in listOf(Reply.None, given(Kind.TASKS to answer(a, asked = now + 5000)))) assertNull(pressed.taking(reply, at = now + 5000).shown.getValue(home).asking)
  }

  @Test
  fun `who signed out while it was asked gets nothing written down again`() {
    val gone = kept.without(home)
    for (signedIn in listOf(null, "kim")) assertEquals(gone, gone.taking(given(Kind.TASKS to answer(a)), signedIn))
    // Somebody else is signed in, and has contents of their own by now.
    val theirs = kept.with(home, Shown(now, answers = mapOf(Kind.TASKS to answer(todo("Kim's")))))
    assertEquals(theirs, theirs.taking(given(Kind.TASKS to answer(a)), "kim"))
    // The server says that it is another person's, before their page did.
    assertEquals(gone, kept.taking(given(Kind.TASKS to answer(a), user = "kim")))
  }

  @Test
  fun `what no widget shows any more isn't written down, nor kept`() {
    val none = kept.adopted(emptyMap(), home) { true }
    assertEquals(Kept(), none)
    assertEquals(Kept(), none.taking(given(Kind.TASKS to answer(a)), there = emptyMap()))
    // "Today" is taken off the home screen while an answer is on its way.
    val tasks = mapOf(2 to Kind.TASKS)
    val left = kept.adopted(tasks, home) { true }
    assertEquals(setOf(Kind.TASKS), left.shown.getValue(home).answers.keys)
    val after = left.taking(given(Kind.TODAY to answer(a, asked = now + 1000), Kind.TASKS to answer(asked = now + 1000)), there = tasks)
    assertEquals(mapOf(Kind.TASKS to answer(asked = now + 1000)), after.shown.getValue(home).answers)
  }

  @Test
  fun `each kind grows too old by itself`() {
    val mark = Mark(a, 0, true, How.DONE, now)
    val old = kept.with(home, Shown(now, answers = mapOf(Kind.TODAY to answer(a), Kind.TASKS to answer(a, asked = now + 6 * day)), marks = listOf(mark)))
    assertEquals(old, old.withoutOld(now + 6 * day))
    val after = old.withoutOld(now + 7 * day)
    assertEquals(Shown(now, answers = mapOf(Kind.TASKS to answer(a, asked = now + 6 * day)), marks = listOf(mark)), after.shown.getValue(home))
    assertEquals(Shown(now), after.withoutOld(now + 13 * day).shown.getValue(home))
  }

  @Test
  fun `only Whispmind itself says that a server is too old`() {
    val some = given(Kind.TASKS to answer(a))
    assertEquals(some, Reply.of(200, null) { some })
    assertEquals(Reply.TooOld, Reply.of(404, "not_found") { some })
    // A proxy before it, while the server is starting again; or no answer at all.
    for ((status, error) in listOf(404 to null, 404 to "", 404 to "Not Found", 502 to null, 429 to "rate_limited", 401 to null, null to null)) assertEquals(Reply.None, Reply.of(status, error) { some })
    assertEquals(Reply.None, Reply.of(200, null) { null })
    assertEquals(Reply.None, Reply.of(200, null) { some.copy(user = "") })
    val waiting = kept.with(home, kept.shown.getValue(home).copy(asking = now))
    assertEquals(kept, waiting.taking(Reply.None))
    assertEquals(Shown(now, old = true), waiting.taking(Reply.TooOld).shown.getValue(home))
  }

  @Test
  fun `a widget keeps its server, unless that is gone or too old`() {
    val two = Kept(mapOf(1 to home, 2 to work), mapOf(home to Shown(1), work to Shown(2)))
    assertEquals(two, two.adopted(both, home) { true })
    assertEquals(Kept(mapOf(1 to home, 2 to home), mapOf(home to Shown(1))), two.adopted(both, home) { it != work })
    assertEquals(mapOf(1 to work, 2 to work), two.with(home, Shown(1, old = true)).adopted(both, work) { true }.widgets)
    // Nothing better is there.
    assertEquals(two.widgets, two.adopted(both, null) { false }.widgets)
    assertEquals(mapOf(1 to home, 2 to work, 3 to home), two.adopted(both + (3 to Kind.TASKS), home) { true }.widgets)
    // An answer of one server leaves the other alone.
    assertEquals(two.shown[work], two.taking(given(Kind.TODAY to answer(a)), there = both).shown[work])
  }

  private fun Kept.lines(kind: Kind, at: Long) = shown.getValue(home).let { WidgetRows.linesOf(kind, it.answers.getValue(kind), it.marks, at, "2026-12-25") }

  @Test
  fun `a press shows at once, is sent, and says what became of it`() {
    val tasks = kept.with(home, Shown(now, answers = mapOf(Kind.TODAY to answer(), Kind.TASKS to answer(a))))
    val row = Line.Entry(a, false)
    val sending = tasks.pressed(home, Kind.TASKS, row, true, now + 1000)
    val mark = Mark(a, 0, true, How.SENDING, now + 1000, setOf(Kind.TASKS))
    assertEquals(listOf(mark), sending.shown.getValue(home).marks)
    assertEquals(listOf(Line.Entry(a, true)), sending.lines(Kind.TASKS, now + 1000))
    // "Today" never listed it.
    assertEquals(emptyList<Line>(), sending.lines(Kind.TODAY, now + 1000))
    val done = sending.sent(home, mark, How.DONE, now + 2000, true)
    assertEquals(Shown(now, answers = tasks.shown.getValue(home).answers, marks = listOf(mark.copy(how = How.DONE, at = now + 2000))), done.shown.getValue(home))
    val locked = sending.sent(home, mark, How.CHANGED, now + 2000, true)
    assertEquals(listOf(Line.Entry(a, false, How.CHANGED)), locked.lines(Kind.TASKS, now + 2000))
    assertEquals(now + 2000, locked.shown.getValue(home).asking)
    // Pressed again before the answer came, the later press counts.
    val again = sending.pressed(home, Kind.TASKS, Line.Entry(a, true), true, now + 1500)
    assertEquals(again.shown.getValue(home).marks, again.sent(home, mark, How.DONE, now + 2000, true).shown.getValue(home).marks)
    // Emptied meanwhile, nothing of it comes back.
    assertEquals(Kept(), Kept().pressed(home, Kind.TASKS, row, true, now))
    assertEquals(Kept(), Kept().sent(home, mark, How.FAILED, now, true))
  }

  @Test
  fun `taking a tick back without a connection leaves it ticked, and says so`() {
    val done = kept.with(home, kept.shown.getValue(home).copy(marks = listOf(Mark(a, 0, true, How.DONE, now + 1000))))
    val still = listOf(Line.Entry(a, true, How.FAILED))
    val offline = done.pressed(home, Kind.TASKS, Line.Entry(a, true), false, now + 5000)
    assertEquals(still, offline.lines(Kind.TASKS, now + 5000))
    val sending = done.pressed(home, Kind.TASKS, Line.Entry(a, true), true, now + 5000)
    val lost = sending.sent(home, sending.shown.getValue(home).marks.single(), How.FAILED, now + 6000, true)
    assertEquals(still, lost.lines(Kind.TASKS, now + 6000))
    // An answer that no longer lists it leaves it there for the rest of the minute.
    for (undo in listOf(offline, lost)) {
      val newer = undo.taking(given(Kind.TASKS to answer(asked = now + 9000)), at = now + 9000)
      assertEquals(still, newer.lines(Kind.TASKS, now + 10_000))
      assertEquals(emptyList<Line>(), newer.lines(Kind.TASKS, now + 70_000))
    }
    // It did reach the server: the answer lists it as open.
    assertEquals(listOf(Line.Entry(a, false)), lost.taking(given(Kind.TASKS to answer(a, asked = now + 9000)), at = now + 9000).lines(Kind.TASKS, now + 10_000))
  }

  @Test
  fun `a run takes up each press and each wish once, even when nothing can be written down`() {
    val (first, second) = Mark(a, 0, true, How.SENDING, now + 1) to Mark(todo("b"), 1, true, How.SENDING, now + 2)
    val full = Kept(mapOf(1 to home, 2 to work), mapOf(home to Shown(asking = now, marks = listOf(second)), work to Shown(asking = now, marks = listOf(first, Mark(a, 0, true, How.DONE, now)))))
    val run = Run()
    assertFalse(run.isOver(full))
    assertEquals(listOf(work to first, home to second, null), List(3) { run.nextTick(full) })
    assertFalse(run.isOver(full))
    assertEquals(listOf(true, false), List(2) { run.isAsked(full) })
    assertTrue(run.isOver(full))
    // What is pressed after that is something new.
    assertFalse(run.isOver(full.with(home, Shown(asking = now + 5))))
    assertEquals(now + 9, run.nextTick(full.with(home, Shown(marks = listOf(second.copy(at = now + 9)))))?.second?.at)
    assertNull(Run().nextTick(Kept()))
  }

  private val open = ListWish("alex", "d1", "v1", listOf("c1"), "bought")
  private val ideas = ListWish("alex", "d2", "v2")

  private fun row(title: String, tick: Tick? = Tick("d1", title, "bought", status = false, on = false), vararg cells: String) = Item("row", title, url = "/page/$title", tick = tick, cells = cells.map { Cell(text = it) })

  /** Two lists of one server beside "Tasks", and one that wasn't set up. */
  private val four = mapOf(2 to Kind.TASKS, 3 to Kind.LIST, 4 to Kind.LIST, 5 to Kind.LIST)
  private val lists = Kept(mapOf(2 to home), mapOf(home to Shown(now, answers = mapOf(Kind.TASKS to answer(a), open to answer(row("Milk")), ideas to answer(row("Boat", null)))))).choosing(3, home, Chosen(open, "Food")).choosing(4, home, Chosen(ideas))

  @Test
  fun `each list has an answer of its own, on the server where it was chosen`() {
    assertEquals(setOf(Kind.TASKS, open, ideas), lists.kindsOf(home, four))
    assertEquals(5, setOf(open, open.copy(user = "kim"), open.copy(view = "v2"), open.copy(columns = listOf("c1", "bought"), tick = null), open.copy(tick = "state")).map { it.word }.toSet().size)
    assertEquals(open.word, open.copy().word)
    // Another server was opened since, and theirs is off the list or too old: they don't move there.
    val moved = lists.adopted(four, work) { false }
    assertEquals(mapOf(2 to work, 3 to home, 4 to home), moved.widgets)
    assertEquals(setOf(open, ideas), moved.shown.getValue(home).answers.keys)
    assertEquals(lists, lists.adopted(four, home) { true })
    val newer = lists.taking(given(open to answer(row("Bread"), asked = now + 500)), there = four)
    assertEquals(listOf("Bread"), newer.shown.getValue(home).answers.getValue(open).items.map { it.title })
    assertEquals(lists.shown.getValue(home).answers[ideas], newer.shown.getValue(home).answers[ideas])
  }

  @Test
  fun `another choice, or a widget that is gone, leaves nothing of the list behind`() {
    val ticked = lists.pressed(home, open, Line.Entry(row("Milk"), false), true, now + 1000)
    val mark = ticked.shown.getValue(home).marks.single()
    val done = ticked.sent(home, mark, How.DONE, now + 2000, true)
    val other = done.choosing(3, home, Chosen(open.copy(view = "v9"))).adopted(four, home) { true }
    val gone = done.adopted(four - 3, home) { true }
    for (after in listOf(other, gone)) {
      assertEquals(setOf(Kind.TASKS, ideas), after.shown.getValue(home).answers.keys)
      assertEquals(emptyList<Mark>(), after.shown.getValue(home).marks)
    }
    assertEquals(mapOf(4 to Chosen(ideas)), gone.lists)
    // What was pressed just before is still sent.
    assertEquals(listOf(mark), ticked.adopted(four - 3, home) { true }.shown.getValue(home).marks)
    // Signing out deletes what it showed, and leaves what was chosen.
    assertEquals(lists.lists to emptyMap<String, Shown>(), lists.without(home).let { it.lists to it.shown })
    // The widgets of the app before this one had no lists.
    assertEquals(Kept(mapOf(1 to home)), Kept(mapOf(1 to home)).adopted(mapOf(1 to Kind.TODAY), home) { true })
  }

  @Test
  fun `a status goes back to what it was, also when a newer answer no longer says that`() {
    val asked = Tick("d1", "Milk", "bought", status = true, on = false, from = "asked", to = "got")
    val before = lists.with(home, Shown(now, answers = mapOf(open to answer(row("Milk", asked)))))
    val ticked = before.pressed(home, open, Line.Entry(row("Milk", asked), false), true, now + 1000)
    val mark = ticked.shown.getValue(home).marks.single()
    assertEquals(listOf("asked", "got"), listOf(!mark.on, mark.on).map { mark.item.tick!!.optionAt(it) })
    val done = ticked.sent(home, mark, How.DONE, now + 2000, true)
    // Asked again, the server only knows that it is done, and would begin anew.
    val newer = row("Milk", asked.copy(on = true, from = "got", to = "open")).copy(title = "Milk again")
    val after = done.taking(given(open to answer(newer, asked = now + 5000)), at = now + 5000, there = four)
    val back = after.pressed(home, open, Line.Entry(newer, true), true, now + 6000).shown.getValue(home).marks.single()
    assertEquals(listOf(false, "Milk again", "got", "asked"), listOf(back.on, back.item.title, back.item.tick!!.optionAt(true), back.item.tick!!.optionAt(false)))
    // Somebody chose something else since: then that is what it was.
    val dropped = row("Milk", asked.copy(on = true, from = "dropped", to = "open"))
    val other = after.pressed(home, open, Line.Entry(dropped, true), true, now + 6000).shown.getValue(home).marks.single()
    assertEquals(listOf("dropped", "open"), listOf(true, false).map { other.item.tick!!.optionAt(it) })
  }

  /** The first line of the list is pressed, and what is sent becomes `how`. */
  private fun Kept.press(at: Long, how: How): Kept {
    val server = shown.getValue(home)
    val entry = WidgetRows.linesOf(open, server.answers.getValue(open), server.marks, at, "2026-12-25").first() as Line.Entry
    val pressed = pressed(home, open, entry, true, at)
    return pressed.sent(home, pressed.shown.getValue(home).marks.last(), how, at + 1000, true)
  }

  /** What the last press sent: what the status was, and what it becomes. */
  private fun Kept.sentLast() = shown.getValue(home).marks.last().let { mark -> listOf(!mark.on, mark.on).map { mark.item.tick!!.optionAt(it) } }

  private fun status(on: Boolean, from: String?, to: String?) = row("Milk", Tick("d1", "Milk", "bought", status = true, on = on, from = from, to = to))

  @Test
  fun `what a status becomes is what the last answer says, not an option that was deleted since`() {
    val before = lists.with(home, Shown(now, answers = mapOf(open to answer(status(false, "asked", "got")))))
    val refused = before.press(now + 1000, How.CHANGED)
    // Without a newer answer there is nothing else to send.
    assertEquals(listOf("asked", "got"), refused.press(now + 2500, How.DONE).sentLast())
    val asked = refused.taking(given(open to answer(status(false, "asked", "bought"), asked = now + 3000)), at = now + 3000, there = four)
    val again = asked.press(now + 4000, How.DONE)
    assertEquals(listOf("asked", "bought"), again.sentLast())
    assertEquals(listOf("bought", "asked"), again.press(now + 6000, How.DONE).sentLast())
  }

  @Test
  fun `a status can be ticked again after that was taken back, also with an answer in between`() {
    val before = lists.with(home, Shown(now, answers = mapOf(open to answer(status(false, "asked", "got")))))
    val ticked = before.press(now + 1000, How.DONE).taking(given(open to answer(status(true, "got", "open"), asked = now + 3000)), at = now + 3000, there = four)
    val back = ticked.press(now + 4000, How.DONE)
    assertEquals(listOf("got", "asked"), back.sentLast())
    // The last answer is from before it was taken back.
    assertEquals(listOf("asked", "got"), back.press(now + 6000, How.DONE).sentLast())
    // With a newer one, by which somebody chose something else, that counts.
    val newer = back.taking(given(open to answer(status(false, "open", "got"), asked = now + 6000)), at = now + 6000, there = four)
    assertEquals(listOf("open", "got"), newer.press(now + 7000, How.DONE).sentLast())
  }

  @Test
  fun `a row that was ticked stays in its own list for a moment, and shows ticked in the others`() {
    val second = open.copy(view = "v3", columns = listOf("c2"))
    val both = lists.with(home, Shown(now, answers = mapOf(open to answer(row("Milk", cells = arrayOf("Market"))), second to answer(row("Milk", cells = arrayOf("2 l"))))))
    val pressed = both.pressed(home, open, Line.Entry(row("Milk", cells = arrayOf("Market")), false), true, now + 1000)
    val done = pressed.sent(home, pressed.shown.getValue(home).marks.single(), How.DONE, now + 2000, true).shown.getValue(home)
    val lines = { wish: Wish, given: Answer -> WidgetRows.linesOf(wish, given, done.marks, now + 6000, "2026-12-25").map { (it as Line.Entry).let { line -> Triple(line.item.title, line.ticked, line.item.cells.single().text) } } }
    assertEquals(listOf(Triple("Milk", true, "2 l")), lines(second, done.answers.getValue(second)))
    // Neither view keeps it any more.
    val without = answer(asked = now + 5000)
    assertEquals(listOf(Triple("Milk", true, "Market")), lines(open, without))
    assertEquals(emptyList<Any>(), lines(second, without))
  }

  @Test
  fun `waits no longer than it takes`() {
    val waiting = listOf(kept.with(home, Shown(asking = now)), kept.with(home, Shown(marks = listOf(Mark(a, 0, true, How.SENDING, now)))))
    for (some in waiting) assertEquals(listOf(true, true, false, false), listOf(now, now + 89_000, now + 90_000, now - 1).map(some::waits))
    assertFalse(kept.waits(now))
  }
}
