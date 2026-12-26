package app.whispmind.android

// What is kept for the widgets, and what becomes of it whenever something happens: an answer, a press, a widget put on the
// home screen or taken off it, a sign-out. Without anything of Android's, as WidgetRows.kt: the tests go through it on
// their own (test/WidgetKeptTest.kt). WidgetKeeper.kt writes it down, asks the servers and tells it what it learned.

/** What is kept of a server. `asked`: when it was asked last, `asking`: since when an answer is waited for, `old`: it doesn't know the widgets. */
internal data class Shown(
  val asked: Long = 0,
  val asking: Long? = null,
  val old: Boolean = false,
  val answers: Map<Wish, Answer> = emptyMap(),
  /** The boxes that were pressed. */
  val marks: List<Mark> = emptyList(),
)

/** What came of asking a server for its widgets. */
internal sealed interface Reply {
  /** It wasn't reached, or something else answered in its place. */
  data object None : Reply

  data object TooOld : Reply

  data class Given(val user: String, val answers: Map<Wish, Answer>) : Reply

  companion object {
    /** `error` is Whispmind's own word: a proxy before it answers 404 too, for one while the server is starting again. */
    fun of(status: Int?, error: String?, given: () -> Given?): Reply =
      when {
        status == 200 -> given()?.takeIf { it.user.isNotEmpty() } ?: None
        status == 404 && error == "not_found" -> TooOld
        else -> None
      }
  }
}

/** What was chosen for a widget with a list. `name` is what it shall be called; without one it goes by the names on the server. */
internal data class Chosen(val wish: ListWish, val name: String = "")

/**
 * `widgets`: by Android's number, the origin of the server each is for. `shown`: by origin. `lists`: by Android's number, what
 * was chosen for those with a list. `there` is what is on the home screen now.
 */
internal data class Kept(val widgets: Map<Int, String> = emptyMap(), val shown: Map<String, Shown> = emptyMap(), val lists: Map<Int, Chosen> = emptyMap()) {
  fun with(origin: String, server: Shown) = copy(shown = shown + (origin to server))

  fun without(origin: String) = copy(shown = shown - origin)

  /** What the widgets that are for a server want of it. */
  fun kindsOf(origin: String, there: Map<Int, Kind>): Set<Wish> =
    there.filterKeys { widgets[it] == origin }.mapNotNullTo(LinkedHashSet()) { (id, kind) -> if (kind == Kind.LIST) lists[id]?.wish else kind }

  fun choosing(id: Int, origin: String, chosen: Chosen) = copy(widgets = widgets + (id to origin), lists = lists + (id to chosen))

  /**
   * One without a server, or whose server is off the list or too old, takes the one opened last; a list is on the server where it
   * was chosen, and nowhere else. What no widget shows goes.
   */
  fun adopted(there: Map<Int, Kind>, last: String?, isUsable: (String) -> Boolean): Kept {
    val servers = there.keys.mapNotNull { id ->
      val before = widgets[id]
      val stays = there[id] == Kind.LIST || last == null || before != null && isUsable(before) && shown[before]?.old != true
      (if (stays) before else last)?.let { id to it }
    }
    val next = copy(widgets = servers.toMap(), lists = lists.filterKeys { there[it] == Kind.LIST })
    val used = shown.mapValues { (origin, server) ->
      val kinds = next.kindsOf(origin, there)
      // A press that is on its way is still sent.
      server.copy(answers = server.answers.filterKeys(kinds::contains), marks = server.marks.filter { it.how == How.SENDING || it.kinds.any(kinds::contains) })
    }
    return next.copy(shown = used.filterKeys(next.widgets.values::contains))
  }

  /** What is too old to be shown isn't kept either: each kind by itself. */
  fun withoutOld(now: Long) =
    copy(shown = shown.mapValues { (_, server) ->
      val answers = server.answers.filterValues { WidgetRows.isFresh(it, now) }
      if (answers.size == server.answers.size) server else server.copy(answers = answers, marks = if (answers.isEmpty()) emptyList() else server.marks)
    })

  /** Asked at `asked` as `user`, a server gave this reply. `signedIn` is who is signed in there by now. */
  fun taken(origin: String, user: String, asked: Long, reply: Reply, now: Long, signedIn: String?, there: Map<Int, Kind>): Kept {
    val wanted = kindsOf(origin, there)
    // Signed out meanwhile, or somebody else is there, or no widget is left: what was deleted then doesn't come back.
    if (signedIn != user || wanted.isEmpty()) return this
    // An answer to a question from before "Refresh" was pressed isn't what is waited for.
    val server = (shown[origin] ?: Shown()).let { it.copy(asking = it.asking?.takeIf { since -> since > asked }) }
    return when (reply) {
      Reply.None -> with(origin, server)
      Reply.TooOld -> with(origin, server.copy(old = true, answers = emptyMap()))
      is Reply.Given -> {
        // Somebody else signed in there, and their page hasn't said so yet: what is kept goes, and that page brings theirs.
        if (reply.user != user) return without(origin)
        val newer = reply.answers.filter { (kind, answer) -> kind in wanted && (server.answers[kind]?.asked ?: 0) <= answer.asked }
        val marks = WidgetRows.stillNeeded(WidgetRows.givenUp(server.marks, now), asked, now)
        with(origin, server.copy(old = false, answers = server.answers + newer, marks = marks))
      }
    }
  }

  /** The box of a row was pressed: it is ticked, or that is taken back. Not `reached`, it stays as it is and says why. */
  fun pressed(origin: String, kind: Wish, entry: Line.Entry, reached: Boolean, now: Long): Kept {
    val server = shown[origin] ?: return this
    val ticked = entry.ticked ?: return this
    val key = entry.item.key
    val before = server.marks.find { it.item.key == key }
    val place = server.answers[kind]?.items?.indexOfFirst { it.key == key }?.takeIf { it >= 0 } ?: before?.place ?: 0
    // Another list may show other columns of the row: once it is gone from there, it doesn't come back with those of this one.
    val kinds = if (kind is ListWish) setOf(kind) else server.answers.filterValues { answer -> answer.items.any { it.key == key } }.keys + before?.kinds.orEmpty()
    // A status goes back to what it was before the press, which a newer answer no longer says. To tick it, the later
    // of the two counts: there may be other options by now, or the row may have another one.
    val earlier = before?.item?.tick?.takeIf {
      it.status && if (ticked) it.optionAt(true) == entry.item.tick?.optionAt(true) else before.at >= (server.answers[kind]?.asked ?: 0)
    }
    val mark = Mark(entry.item.copy(tick = earlier ?: entry.item.tick), place, if (reached) !ticked else ticked, if (reached) How.SENDING else How.FAILED, now, kinds)
    return with(origin, server.copy(marks = (server.marks - setOfNotNull(before) + mark).takeLast(MARKS_MAX)))
  }

  /** What became of a press that was sent. `inReach`: whether the server can be asked how it really is. */
  fun sent(origin: String, mark: Mark, how: How, now: Long, inReach: Boolean): Kept {
    val server = shown[origin] ?: return this
    // Pressed again meanwhile, the later press counts.
    val marks = server.marks.map { if (it.item.key == mark.item.key && it.at == mark.at) it.copy(on = if (how == How.DONE) it.on else !it.on, how = how, at = now) else it }
    return with(origin, server.copy(marks = marks, asking = if (how != How.DONE && inReach) now else server.asking))
  }

  /** Whether something is still waited for. */
  fun waits(now: Long) =
    shown.values.any { server ->
      (server.marks.filter { it.how == How.SENDING }.map { it.at } + listOfNotNull(server.asking)).any { now - it in 0 until WidgetRows.WAIT_MS }
    }

  private companion object {
    const val MARKS_MAX = 50
  }
}

/** What a run of the job takes up, each thing once: on a phone without room to note how it went, it would come up for ever. */
internal class Run {
  private val seen = HashSet<List<Any>>()

  private fun ticksIn(kept: Kept) = kept.shown.flatMap { (origin, server) -> server.marks.filter { it.how == How.SENDING }.map { origin to it } }.filter { idOf(it) !in seen }

  private fun wishesIn(kept: Kept) = kept.shown.mapNotNull { (origin, server) -> server.asking?.let { listOf<Any>(origin, it) } }.filter { it !in seen }

  private fun idOf(tick: Pair<String, Mark>) = listOf(tick.first, tick.second.item.key, tick.second.at)

  /** The next press to be sent, with its server, in the order they were made. */
  fun nextTick(kept: Kept): Pair<String, Mark>? = ticksIn(kept).minByOrNull { it.second.at }?.also { seen += idOf(it) }

  /** Whether a server is to be asked anew. */
  fun isAsked(kept: Kept): Boolean = seen.addAll(wishesIn(kept))

  fun isOver(kept: Kept) = ticksIn(kept).isEmpty() && wishesIn(kept).isEmpty()
}
