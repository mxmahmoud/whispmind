package app.whispmind.android

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.view.View.GONE
import android.view.View.VISIBLE
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.ListView
import android.widget.Spinner
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

// The setup of a widget with a list: which database, which view of it, up to two columns, and the box that ticks a row. All of
// it is chosen beforehand, so that "Done" is enough. Android opens it when the widget is put on the home screen and, from
// Android 12 on, with the pencil when it is held; a widget that shows no list opens it as well. What becomes of a choice is
// decided in WidgetChoices.kt.
//
// No other app can start it. It takes the number of a widget and hands back nothing but that. It has no page of a server in
// it, and no page can open it or learn of it.
class WidgetSetup : ComponentActivity() {
  private var id = AppWidgetManager.INVALID_APPWIDGET_ID
  private var origins = emptyList<String>()
  private var origin: String? = null
  private var trouble: Trouble? = null
  private var form: Form? = null
  /** The databases found, and how many there are besides; null while the server is asked. */
  private var found: Pair<List<Listed>, Int>? = null
  /** Whether the last search didn't reach the server. What was chosen so far stays. */
  private var unreached = false
  private var choosing = false

  /** A server that takes its time doesn't hold up the question to another one. */
  private val asking = Executors.newCachedThreadPool()
  private val later = Handler(Looper.getMainLooper())
  /** Counts the questions: the answer to an earlier one comes too late. */
  private var asked = 0

  private val back = object : OnBackPressedCallback(false) {
    override fun handleOnBackPressed() = closeSearch()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
    // Whoever goes back adds nothing.
    setResult(RESULT_CANCELED, answer())
    if (Widgets.lists(this)[id] != Kind.LIST) return finish()
    setContentView(R.layout.widget_setup)
    keepClearOfBars()
    onBackPressedDispatcher.addCallback(this, back)
    origin = WidgetKeeper.chosenFor(this, id)?.first
    find<View>(R.id.setup_database).setOnClickListener { openSearch() }
    find<View>(R.id.setup_again).setOnClickListener { load(origin) }
    find<View>(R.id.setup_open).setOnClickListener { startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    find<View>(R.id.setup_done).setOnClickListener { done() }
    find<EditText>(R.id.setup_words).whenTyped {
      later.removeCallbacksAndMessages(null)
      if (choosing) later.postDelayed({ search(it) }, TYPING_MS)
    }
    find<EditText>(R.id.setup_name).whenTyped { form = form?.copy(name = it) }
    find<ListView>(R.id.setup_found).setOnItemClickListener { _, _, at, _ -> found?.first?.getOrNull(at)?.let { pick(it.id) } }
  }

  // Home and back again: signed in meanwhile, for example, or signed out, and then nothing of theirs is left to be seen.
  override fun onStart() {
    super.onStart()
    if (!isFinishing && !WidgetChoices.isStillSo(form, origin?.let { Servers.userOf(this, it) }, origins, Servers.origins(this))) load(origin)
  }

  override fun onDestroy() {
    later.removeCallbacksAndMessages(null)
    asking.shutdown()
    super.onDestroy()
  }

  private fun answer() = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)

  // --- Asking the server ---

  /** Asks off the main thread; what comes of it counts unless something else was asked meanwhile. */
  private fun <T> ask(what: (Context) -> T, then: (T) -> Unit) {
    val number = ++asked
    val app = applicationContext
    asking.execute {
      val answer = what(app)
      later.post { if (number == asked && !isDestroyed) then(answer) }
    }
  }

  private fun load(wanted: String?) {
    form = null
    closeSearch()
    // The app may have been opened meanwhile, even for the first time: there may be other servers, or another order.
    val there = Servers.origins(this)
    val from = WidgetChoices.serverOf(there, wanted) { Servers.userOf(this, it) != null }
    origins = there
    origin = from
    offer(R.id.setup_server, there.map(Servers::hostOf), there.indexOf(from)) { at -> if (there[at] != origin) load(there[at]) }
    val user = from?.let { Servers.userOf(this, it) }
    trouble = if (from == null) Trouble.NOT_OPENED else if (Servers.isOld(this, from)) Trouble.OLD_SERVER else if (user == null) Trouble.SIGNED_OUT else null
    show()
    if (from == null || user == null || trouble != null) return
    val before = WidgetKeeper.chosenFor(this, id)?.takeIf { it.first == from && it.second.wish.user == user }?.second
    ask({ first(it, from, user, before) }) { (wrong, begun) ->
      trouble = wrong
      form = begun
      find<EditText>(R.id.setup_name).setText(begun?.name.orEmpty())
      show()
    }
  }

  /** The database that the widget shows, or else the first of those that the server names. */
  private fun first(context: Context, origin: String, user: String, before: Chosen?): Pair<Trouble?, Form?> {
    if (before != null) {
      val (wrong, of) = choicesOf(context, origin, user, before.wish.database)
      if (wrong != null) return wrong to null
      of?.let { Form.begin(it, before) }?.let { return null to it }
    }
    val (trouble, listed) = databases(context, origin, user, "")
    if (trouble != null) return trouble to null
    val database = listed.first.firstOrNull() ?: return Trouble.NO_DATABASE to null
    val (wrong, of) = choicesOf(context, origin, user, database.id)
    val form = of?.let { Form.begin(it) }
    // Deleted in this very moment: asked again, the server names another one.
    return (wrong ?: if (form == null) Trouble.NO_CONNECTION else null) to form
  }

  private fun databases(context: Context, origin: String, user: String, words: String): Pair<Trouble?, Pair<List<Listed>, Int>> {
    val answer = Servers.ask(context, origin, "$PATH?q=${Uri.encode(words)}")
    val listed = answer?.body?.list("databases").orEmpty().map { Listed(it.text("id"), it.text("title"), it.text("from")) }
    return WidgetChoices.troubleOf(answer?.status, answer?.error, answer?.body?.text("user"), user) to (listed to (answer?.body?.optInt("more") ?: 0))
  }

  /** Neither of both when the database is gone. */
  private fun choicesOf(context: Context, origin: String, user: String, database: String): Pair<Trouble?, DatabaseChoices?> {
    val answer = Servers.ask(context, origin, "$PATH?database=${Uri.encode(database)}")
    if (answer?.status == 404) return null to null
    WidgetChoices.troubleOf(answer?.status, answer?.error, answer?.body?.text("user"), user)?.let { return it to null }
    val body = answer!!.body!!
    val named = { name: String -> body.list(name).map { Named(it.text("id"), it.text("name")) } }
    val views = body.list("views").map { view ->
      val columns = view.optJSONArray("columns") ?: JSONArray()
      ViewChoice(view.text("id"), view.text("name"), view.text("title"), (0 until columns.length()).map(columns::optString), view.text("tick").ifEmpty { null })
    }
    return null to DatabaseChoices(user, body.text("id"), body.text("title"), views, named("columns"), named("ticks"))
  }

  private fun JSONObject.text(name: String) = optString(name).takeIf { !isNull(name) }.orEmpty().take(TEXT_MAX)

  private fun JSONObject.list(name: String): List<JSONObject> {
    val list = optJSONArray(name) ?: return emptyList()
    return (0 until minOf(list.length(), LIST_MAX)).mapNotNull(list::optJSONObject)
  }

  // --- Choosing a database ---

  private fun openSearch() {
    choosing = true
    back.isEnabled = true
    find<EditText>(R.id.setup_words).setText("")
    later.removeCallbacksAndMessages(null)
    search("")
  }

  private fun closeSearch() {
    if (!choosing) return
    choosing = false
    back.isEnabled = false
    later.removeCallbacksAndMessages(null)
    // What is still on its way isn't wanted any more.
    asked++
    getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(find<View>(R.id.setup_words).windowToken, 0)
    show()
  }

  private fun search(words: String) {
    val (from, user) = (origin ?: return) to (form?.of?.user ?: return)
    found = null
    show()
    ask({ databases(it, from, user, words) }) { (wrong, listed) ->
      unreached = wrong == Trouble.NO_CONNECTION
      if (wrong != null && !unreached) return@ask fail(wrong)
      found = listed
      show()
    }
  }

  private fun pick(database: String) {
    val (from, user) = (origin ?: return) to (form?.of?.user ?: return)
    if (database == form?.of?.id) return closeSearch()
    closeSearch()
    // Until the answer is here, "Done" would take the one before.
    val before = form
    form = null
    show()
    ask({ choicesOf(it, from, user, database) }) { (wrong, of) ->
      if (wrong != null) return@ask fail(wrong)
      // Deleted while the list was open: the one before is still there.
      form = of?.let { Form.begin(it) } ?: before
      find<EditText>(R.id.setup_name).setText(form?.name.orEmpty())
      show()
    }
  }

  private fun fail(wrong: Trouble) {
    form = null
    closeSearch()
    trouble = wrong
    show()
  }

  // --- What is shown ---

  private fun <T : View> find(view: Int): T = findViewById(view)

  private fun EditText.whenTyped(then: (String) -> Unit) =
    addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit

      override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit

      override fun afterTextChanged(text: Editable?) = then(text.toString())
    })

  /** A menu with these entries. Android also tells of the one that it is set to: `then` has to see whether that is anything new. */
  private fun offer(menu: Int, entries: List<String>, now: Int, then: (Int) -> Unit) {
    val spinner = find<Spinner>(menu)
    spinner.onItemSelectedListener = null
    // Set anew, a screen reader would lose its place.
    if (spinner.tag != entries) spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, entries).apply { setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
    spinner.tag = entries
    spinner.setSelection(now.coerceAtLeast(0), false)
    spinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
      override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) = then(position)

      override fun onNothingSelected(parent: AdapterView<*>?) = Unit
    }
  }

  private fun see(view: Int, visible: Boolean) {
    find<View>(view).visibility = if (visible) VISIBLE else GONE
  }

  private fun show() {
    val form = form
    see(R.id.setup_servers, origins.size > 1 && !choosing)
    see(R.id.setup_form, form != null && !choosing)
    see(R.id.setup_search, choosing)
    see(R.id.setup_done, form != null && !choosing)
    see(R.id.setup_trouble, form == null && !choosing)
    find<TextView>(R.id.setup_message).text = getString(when (trouble) {
      null -> R.string.widget_wait
      Trouble.NOT_OPENED -> R.string.widget_open_once
      Trouble.SIGNED_OUT -> R.string.widget_sign_in
      Trouble.OLD_SERVER -> R.string.widget_old_server
      Trouble.NO_CONNECTION -> R.string.widget_no_connection
      Trouble.NO_DATABASE -> R.string.setup_no_database
    }, origin?.let(Servers::hostOf).orEmpty())
    see(R.id.setup_again, trouble != null)
    see(R.id.setup_open, trouble?.leadsToApp == true)
    if (choosing) showFound()
    if (form != null) showForm(form)
  }

  private fun showFound() {
    val (listed, more) = found ?: (emptyList<Listed>() to 0)
    find<ListView>(R.id.setup_found).adapter = object : ArrayAdapter<Listed>(this, android.R.layout.simple_list_item_2, android.R.id.text1, listed) {
      override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
        val row = super.getView(position, convertView, parent)
        row.findViewById<TextView>(android.R.id.text1).text = listed[position].title
        row.findViewById<TextView>(android.R.id.text2).text = listed[position].from
        return row
      }
    }
    val said = when {
      found == null -> getString(R.string.widget_wait)
      unreached -> getString(R.string.widget_no_connection, origin?.let(Servers::hostOf).orEmpty())
      listed.isEmpty() -> getString(R.string.setup_nothing_found)
      more > 0 -> getString(R.string.setup_more, more)
      else -> ""
    }
    find<TextView>(R.id.setup_count).text = said
    see(R.id.setup_count, said.isNotEmpty())
  }

  private fun showForm(form: Form) {
    val of = form.of
    find<TextView>(R.id.setup_database).text = of.title
    see(R.id.setup_views, of.views.size > 1)
    offer(R.id.setup_view, of.views.map { it.name }, of.views.indexOf(form.view)) { at -> change { it.withView(of.views[at].id) } }

    see(R.id.setup_columns, of.columns.isNotEmpty())
    val columns = listOf(null) + of.columns.map { it.id }
    val names = listOf(getString(R.string.setup_no_column)) + of.columns.map { it.name }
    for ((place, menu) in listOf(R.id.setup_first, R.id.setup_second).withIndex())
      offer(menu, names, columns.indexOf(form.columns[place])) { at -> change { if (it.columns[place] == columns[at]) it else it.withColumn(place, columns[at]) } }
    // The label above them is that of the first. A name of its own is all that is read aloud of a menu, so what is chosen is part of it.
    find<View>(R.id.setup_second).contentDescription = "${getString(R.string.setup_columns)}: ${names[columns.indexOf(form.columns[1]).coerceAtLeast(0)]}"

    see(R.id.setup_ticks, of.ticks.isNotEmpty())
    val ticks = listOf(null) + of.ticks.map { it.id }
    offer(R.id.setup_tick, listOf(getString(R.string.setup_no_box)) + of.ticks.map { it.name }, ticks.indexOf(form.tick)) { at -> change { it.copy(tick = ticks[at]) } }
    find<EditText>(R.id.setup_name).hint = form.view.title
  }

  private fun change(how: (Form) -> Form) {
    val before = form ?: return
    val after = how(before)
    if (after == before) return
    form = after
    show()
  }

  private fun done() {
    val (from, chosen) = (origin ?: return) to (form?.chosen() ?: return)
    // Signed out while the setup was open.
    if (Servers.userOf(this, from) != chosen.wish.user) return load(from)
    WidgetKeeper.choose(this, id, from, chosen)
    setResult(RESULT_OK, answer())
    finish()
  }

  /** From Android 15 on, an app is drawn behind the bars and the keyboard: as in MainActivity.kt. */
  private fun keepClearOfBars() {
    ViewCompat.setOnApplyWindowInsetsListener(find(android.R.id.content)) { view, insets ->
      val room = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      view.setPadding(room.left, room.top, room.right, room.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  private companion object {
    const val PATH = "/api/device/widget-choices"
    const val TYPING_MS = 300L
    const val TEXT_MAX = 300
    const val LIST_MAX = 200
  }
}
