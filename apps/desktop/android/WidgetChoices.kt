package app.whispmind.android

// What the setup of a widget with a list offers, and what becomes of each choice, without anything of Android's: the tests go
// through it on their own (test/WidgetChoicesTest.kt). WidgetSetup.kt shows it and asks the server, whose answers
// (apps/server/src/device-lists.ts) have the same shape.

/** A database to choose. `from` says where it is: several may have the same name. */
internal data class Listed(val id: String, val title: String, val from: String = "")

/** A column. */
internal data class Named(val id: String, val name: String)

/** `title`: what a widget with this view is called. `columns` and `tick` are what the server suggests for it. */
internal data class ViewChoice(val id: String, val name: String, val title: String, val columns: List<String> = emptyList(), val tick: String? = null)

/** `ticks`: the columns whose box ticks a row; none for whoever may only read. */
internal data class DatabaseChoices(val user: String, val id: String, val title: String, val views: List<ViewChoice>, val columns: List<Named> = emptyList(), val ticks: List<Named> = emptyList())

/** What stands in the setup instead of the choices. */
internal enum class Trouble {
  NOT_OPENED, SIGNED_OUT, OLD_SERVER, NO_CONNECTION, NO_DATABASE;

  /** Whether opening the app helps, and not trying again. */
  val leadsToApp
    get() = this == NOT_OPENED || this == SIGNED_OUT || this == NO_DATABASE
}

/** The choices as they stand: `columns` has a place for each that can be shown, null where it is none. */
internal data class Form(val of: DatabaseChoices, val view: ViewChoice, val columns: List<String?>, val tick: String?, val name: String = "") {
  /** Another view comes with its own suggestions, but for what the person chose themselves. */
  fun withView(id: String): Form {
    val next = of.views.find { it.id == id } ?: return this
    val fresh = suggested(of, next)
    val (sameColumns, sameTick) = suggested(of, view).let { (it.columns == columns) to (it.tick == tick) }
    return copy(view = next, columns = if (sameColumns) fresh.columns else columns, tick = if (sameTick) fresh.tick else tick)
  }

  /** Chosen in both places, a column changes places with the other one. */
  fun withColumn(place: Int, id: String?): Form =
    copy(columns = columns.mapIndexed { at, now -> if (at == place) id else if (id != null && now == id) columns[place] else now })

  /** What the widget keeps. A name that only repeats that of the list isn't one: the widget follows when the list is renamed. */
  fun chosen(): Chosen {
    val own = name.trim().take(NAME_MAX)
    return Chosen(ListWish(of.user, of.id, view.id, columns.filterNotNull(), tick), if (own == view.title) "" else own)
  }

  companion object {
    const val COLUMNS = 2
    const val NAME_MAX = 100

    private fun suggested(of: DatabaseChoices, view: ViewChoice) =
      Form(of, view, List(COLUMNS) { at -> view.columns.filter { id -> of.columns.any { it.id == id } }.getOrNull(at) }, view.tick?.takeIf { id -> of.ticks.any { it.id == id } })

    /** As the widget is now, as far as that is still there, or else as the server suggests. Null for a database without a view. */
    fun begin(of: DatabaseChoices, before: Chosen? = null): Form? {
      val first = of.views.firstOrNull() ?: return null
      val wish = before?.wish?.takeIf { it.user == of.user && it.database == of.id } ?: return suggested(of, first)
      val view = of.views.find { it.id == wish.view } ?: return suggested(of, first).copy(name = before.name)
      val columns = wish.columns.filter { id -> of.columns.any { it.id == id } }
      return Form(of, view, List(COLUMNS, columns::getOrNull), wish.tick?.takeIf { id -> of.ticks.any { it.id == id } }, before.name)
    }
  }
}

internal object WidgetChoices {
  /**
   * The server that the setup is for: the one wanted, as long as the app knows it, or else one where somebody is signed in, as
   * the one opened last, which is the first of `there`, may be too old for widgets.
   */
  fun serverOf(there: List<String>, wanted: String?, isSignedIn: (String) -> Boolean): String? =
    wanted?.takeIf(there::contains) ?: there.find(isSignedIn) ?: there.firstOrNull()

  /** Whether what stands in the setup can stay: it is of who is signed in now, and no server has come or gone since. */
  fun isStillSo(form: Form?, signedIn: String?, known: List<String>, there: List<String>) = form != null && form.of.user == signedIn && known.toSet() == there.toSet()

  /**
   * What the answer to the setup's question means, or null when it has something to choose from. `user` is whose it is, `expected`
   * who is signed in as far as the app knows: a page of the server has to say so first.
   */
  fun troubleOf(status: Int?, error: String?, user: String?, expected: String): Trouble? =
    when {
      status == 401 && error == "unauthorized" -> Trouble.SIGNED_OUT
      status == 404 && error == "not_found" -> Trouble.OLD_SERVER
      status != 200 || user.isNullOrEmpty() -> Trouble.NO_CONNECTION
      user != expected -> Trouble.SIGNED_OUT
      else -> null
    }
}
