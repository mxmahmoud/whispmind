package app.whispmind.android

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Paint
import android.net.Uri
import android.os.Build
import android.text.format.DateFormat
import android.text.format.DateUtils
import android.view.View.GONE
import android.view.View.VISIBLE
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import java.util.Calendar
import java.util.Formatter
import java.util.Locale

// The widgets for the home screen: Today, Tasks, A list and Quick. This file draws them and takes the presses; what they know
// comes from WidgetKeeper.kt, and what a list shows is chosen in WidgetSetup.kt. Layouts, colours and texts are in res/. The
// Android build puts all of it into the app (scripts/prepare-android-project.sh).
//
// The home screen, another app, shows what is drawn here, so only the views that Android allows for it are used.

class TodayWidget : RowsWidget()

class TasksWidget : RowsWidget()

/** The only one with a setup, WidgetSetup, which Android opens when it is put on the home screen. */
class ListWidget : RowsWidget()

abstract class RowsWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = WidgetKeeper.placed(context)

  override fun onDeleted(context: Context, ids: IntArray) = WidgetKeeper.removed(context)
}

/** Three buttons. It asks no server anything and keeps nothing. */
class QuickWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = RemoteViews(context.packageName, R.layout.widget_quick)
    for ((button, place) in mapOf(R.id.widget_note to "note", R.id.widget_search to "search", R.id.widget_assistant to "assistant")) {
      views.setOnClickPendingIntent(button, Widgets.opening(context, 0, place))
    }
    manager.updateAppWidget(ids, views)
  }
}

/** A press in a widget. No other app can send one. What arrives names a row or a wish, and is looked up. */
class WidgetPress : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.data?.schemeSpecificPart?.substringBefore('/')?.toIntOrNull() ?: return
    val kind = Widgets.lists(context)[id] ?: return
    val row = intent.getStringExtra(WidgetKeeper.ROW)
    when (intent.getStringExtra(DO)) {
      REFRESH -> WidgetKeeper.refresh(context, id)
      TICK -> WidgetKeeper.tick(context, id, kind, row ?: return)
      // Android lets an app open its window from here because a widget was pressed.
      else -> context.startActivity(Widgets.toOpen(context, id).putExtra(WidgetKeeper.ROW, row).putExtra(WidgetKeeper.PLACE, intent.getStringExtra(WidgetKeeper.PLACE)))
    }
  }

  companion object {
    const val DO = "app.whispmind.do"
    const val REFRESH = "refresh"
    const val TICK = "tick"
  }
}

/** Up to Android 11, the home screen fetches the rows here, one by one. */
class WidgetRowsService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
    val id = intent.data?.schemeSpecificPart?.toIntOrNull() ?: 0
    return object : RemoteViewsFactory {
      private var rows: List<Pair<Long, RemoteViews>> = emptyList()

      override fun onCreate() = Unit

      override fun onDataSetChanged() {
        val kind = Widgets.lists(this@WidgetRowsService)[id]
        rows = if (kind == null) emptyList() else Widgets.rowsOf(this@WidgetRowsService, kind, WidgetKeeper.viewOf(this@WidgetRowsService, id, kind))
      }

      override fun onDestroy() = Unit

      override fun getCount() = rows.size

      // The rows may have become fewer since they were counted.
      override fun getViewAt(position: Int) = rows.getOrNull(position)?.second

      override fun getLoadingView(): RemoteViews? = null

      override fun getViewTypeCount() = Widgets.ROW_LAYOUTS

      override fun getItemId(position: Int) = rows.getOrNull(position)?.first ?: position.toLong()

      override fun hasStableIds() = true
    }
  }
}

internal object Widgets {
  /** Heading, entry, last line. */
  const val ROW_LAYOUTS = 3
  private val KINDS = mapOf(TodayWidget::class.java to Kind.TODAY, TasksWidget::class.java to Kind.TASKS, ListWidget::class.java to Kind.LIST)

  /** The colours a calendar can have (packages/shared/src/databases.ts), each to be seen on light and on dark. */
  private val COLORS =
    mapOf(
      "gray" to 0xFF8A8A8A, "brown" to 0xFFA1724E, "orange" to 0xFFE8803A, "yellow" to 0xFFD9A514, "green" to 0xFF3E9E63,
      "blue" to 0xFF3B82D6, "purple" to 0xFF9065C9, "pink" to 0xFFD0569A, "red" to 0xFFDB5450,
    )

  private fun manager(context: Context) = AppWidgetManager.getInstance(context)

  /** Those with rows that are on the home screen, by Android's number. A device without widgets has no manager for them. */
  fun lists(context: Context): Map<Int, Kind> {
    val manager: AppWidgetManager = manager(context) ?: return emptyMap()
    return KINDS.flatMap { (widget, kind) -> manager.getAppWidgetIds(ComponentName(context, widget)).map { it to kind } }.toMap()
  }

  /** What each shows, as long as the app runs: drawn anew, a list loses the press that is just being made. */
  private val shown = HashMap<Int, Any>()

  /** `anew`: also what is the same, for Android may have lost it, or the language or the time is another. */
  @Synchronized
  fun draw(context: Context, anew: Boolean = false) {
    WidgetKeeper.dropOld(context)
    for ((id, kind) in lists(context)) {
      val view = WidgetKeeper.viewOf(context, id, kind)
      val now = listOf(kind, view.screen, view.origin, view.lines, view.at, view.asking, view.answer?.calendars, view.answer?.unplanned, view.title, view.answer?.canAdd, Servers.count(context), WidgetRows.dayOf(System.currentTimeMillis()))
      if (shown.put(id, now) == now && !anew) continue
      manager(context).updateAppWidget(id, drawn(context, id, kind, view))
      if (Build.VERSION.SDK_INT < 31) {
        @Suppress("DEPRECATION") // the one way before Android 12
        manager(context).notifyAppWidgetViewDataChanged(id, R.id.widget_rows)
      }
    }
    WidgetKeeper.drawLater(context)
  }

  private fun drawn(context: Context, id: Int, kind: Kind, view: WidgetKeeper.View): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_list)
    val name = view.title.ifEmpty { context.getString(when (kind) { Kind.TODAY -> R.string.widget_today; Kind.TASKS -> R.string.widget_tasks; Kind.LIST -> R.string.widget_list }) }
    val title = if (view.origin != null && Servers.count(context) > 1) "$name · ${Servers.hostOf(view.origin)}" else name
    views.setTextViewText(R.id.widget_title, title)
    views.setTextViewText(R.id.widget_age, if (view.at > 0) ageOf(context, view.at) else "")
    views.setViewVisibility(R.id.widget_age, if (view.at > 0) VISIBLE else GONE)
    // The others move to another server by themselves; a list stays where it was chosen.
    val anew = view.screen.leadsToSetup || kind == Kind.LIST && view.screen == Screen.SERVER_GONE
    val place = if (anew) setup(context, id) else opening(context, id, kind.word)
    views.setOnClickPendingIntent(R.id.widget_head, place)

    // The web app has no address that makes a new row: any website could lead there. So this opens the database.
    val add = kind == Kind.LIST && view.answer?.canAdd == true
    views.setViewVisibility(R.id.widget_add, if (add) VISIBLE else GONE)
    if (add) views.setOnClickPendingIntent(R.id.widget_add, place)

    views.setInt(R.id.widget_refresh, "setImageAlpha", if (view.asking) 80 else 255)
    val refresh = press(context, "$id/refresh").putExtra(WidgetPress.DO, WidgetPress.REFRESH)
    views.setOnClickPendingIntent(R.id.widget_refresh, PendingIntent.getBroadcast(context, 0, refresh, FIXED))

    val list = view.screen == Screen.CONTENT
    views.setViewVisibility(R.id.widget_rows, if (list) VISIBLE else GONE)
    views.setViewVisibility(R.id.widget_message, if (list) GONE else VISIBLE)
    views.setTextViewText(R.id.widget_message, if (list) "" else messageOf(context, kind, view) + (if (anew && view.screen != Screen.NOT_SET_UP) "\n" + context.getString(R.string.widget_set_up) else ""))
    val again = view.screen == Screen.WAITING || view.screen == Screen.NEVER
    views.setOnClickPendingIntent(R.id.widget_message, if (again) PendingIntent.getBroadcast(context, 0, refresh, FIXED) else place)

    // The rows fill in which one was pressed, so this one may be changed; it names its receiver, which no other app can reach.
    val filledIn = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
    views.setPendingIntentTemplate(R.id.widget_rows, PendingIntent.getBroadcast(context, 0, press(context, "$id/row"), PendingIntent.FLAG_UPDATE_CURRENT or filledIn))
    if (Build.VERSION.SDK_INT >= 31) {
      val rows = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(ROW_LAYOUTS)
      rowsOf(context, kind, view).forEach { (row, drawn) -> rows.addItem(row, drawn) }
      views.setRemoteAdapter(R.id.widget_rows, rows.build())
    } else {
      @Suppress("DEPRECATION") // as above
      views.setRemoteAdapter(R.id.widget_rows, Intent(context, WidgetRowsService::class.java).setData(Uri.fromParts("widget", "$id", null)))
    }
    return views
  }

  private fun messageOf(context: Context, kind: Kind, view: WidgetKeeper.View): String =
    when (view.screen) {
      Screen.WAITING, Screen.CONTENT -> context.getString(R.string.widget_wait)
      Screen.NEVER -> context.getString(R.string.widget_no_connection, view.origin?.let(Servers::hostOf).orEmpty())
      Screen.NOT_OPENED -> context.getString(R.string.widget_open_once)
      Screen.SIGNED_OUT -> context.getString(R.string.widget_sign_in)
      Screen.SERVER_GONE -> context.getString(R.string.widget_server_gone)
      Screen.OLD_SERVER -> context.getString(R.string.widget_old_server)
      Screen.NOT_SET_UP -> context.getString(R.string.widget_set_up)
      Screen.OTHER_PERSON -> context.getString(R.string.widget_other_person)
      Screen.GONE -> context.getString(R.string.widget_list_gone)
      Screen.EMPTY ->
        if (kind == Kind.LIST) context.getString(R.string.widget_list_empty)
        else if (kind == Kind.TODAY) context.getString(R.string.widget_today_empty) + (if (view.answer?.calendars == 0) "\n\n" + context.getString(R.string.widget_no_calendars) else "")
        else context.getString(R.string.widget_tasks_empty) + (view.answer?.unplanned?.takeIf { it > 0 }?.let { "\n" + context.getString(R.string.widget_unplanned, it) }.orEmpty())
    }

  // --- Rows ---

  /** The rows with a number each that stays theirs, so that the list doesn't jump. */
  fun rowsOf(context: Context, kind: Kind, view: WidgetKeeper.View): List<Pair<Long, RemoteViews>> {
    val today = WidgetRows.dayOf(System.currentTimeMillis())
    var group = Group.TODAY
    val rows = view.lines.map { line ->
      when (line) {
        is Line.Heading -> {
          group = line.group
          line.group.ordinal.toLong() to heading(context, line.group)
        }
        is Line.Entry -> line.item.key.toULong(16).toLong() to entry(context, line, kind, group, today)
        is Line.Missing -> 12L to lastLine(context, context.getString(if (line.today) R.string.widget_days_missing else R.string.widget_tomorrow_missing, view.origin?.let(Servers::hostOf).orEmpty()), kind.word)
        is Line.More -> 10L to lastLine(context, listOfNotNull(line.more.takeIf { it > 0 }?.let { context.getString(R.string.widget_more, it) }, line.unplanned.takeIf { it > 0 }?.let { context.getString(R.string.widget_unplanned, it) }).joinToString(" · "), kind.word)
      }
    }
    val hint = if (kind == Kind.TODAY && view.answer?.calendars == 0 && rows.isNotEmpty()) listOf(11L to lastLine(context, context.getString(R.string.widget_no_calendars), kind.word)) else emptyList()
    return rows + hint
  }

  private fun nameOf(context: Context, group: Group) =
    context.getString(when (group) {
      Group.OVERDUE -> R.string.widget_overdue
      Group.TODAY -> R.string.widget_today
      Group.TOMORROW -> R.string.widget_tomorrow
    })

  private fun heading(context: Context, group: Group): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_heading)
    views.setTextViewText(R.id.widget_heading, nameOf(context, group))
    return views
  }

  private fun lastLine(context: Context, text: String, place: String): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_last)
    views.setTextViewText(R.id.widget_last, text)
    views.setOnClickFillInIntent(R.id.widget_last, Intent().putExtra(WidgetKeeper.PLACE, place))
    return views
  }

  private fun entry(context: Context, entry: Line.Entry, kind: Kind, group: Group, today: String): RemoteViews {
    val item = entry.item
    val views = RemoteViews(context.packageName, R.layout.widget_entry)
    val ticked = entry.ticked == true
    // Still ticked, it is the taking back that didn't work.
    val said = when (entry.note) {
      How.CHANGED -> R.string.widget_changed
      How.FAILED -> if (ticked) R.string.widget_still_ticked else R.string.widget_not_ticked
      How.REFUSED -> if (ticked) R.string.widget_untick_again else R.string.widget_tick_again
      else -> null
    }?.let(context::getString)
    val whens = if (kind == Kind.TODAY) whenIn(context, item, group, today) else whenOf(context, item, today)
    val below = (listOf(said, whens) + item.cells.map { textOf(context, it) } + item.from).filterNot(String?::isNullOrEmpty).joinToString(" · ")
    views.setTextViewText(R.id.widget_text, item.title)
    // Set each time: the home screen uses the views of rows again for others.
    views.setInt(R.id.widget_text, "setPaintFlags", Paint.ANTI_ALIAS_FLAG or (if (ticked) Paint.STRIKE_THRU_TEXT_FLAG else 0))
    views.setTextViewText(R.id.widget_below, below)
    views.setViewVisibility(R.id.widget_below, if (below.isEmpty()) GONE else VISIBLE)
    views.setViewVisibility(R.id.widget_bell, if (item.bell) VISIBLE else GONE)
    views.setContentDescription(R.id.widget_open, listOfNotNull(item.title, below.ifEmpty { null }, if (item.bell) context.getString(R.string.widget_reminder) else null).joinToString(", "))
    views.setOnClickFillInIntent(R.id.widget_open, Intent().putExtra(WidgetKeeper.ROW, item.key))

    val box = entry.ticked != null
    views.setViewVisibility(R.id.widget_box, if (box) VISIBLE else GONE)
    views.setViewVisibility(R.id.widget_mark, if (box) GONE else VISIBLE)
    if (box) {
      views.setImageViewResource(R.id.widget_box, if (ticked) R.drawable.ic_widget_ticked else R.drawable.ic_widget_box)
      views.setContentDescription(R.id.widget_box, context.getString(if (ticked) R.string.widget_ticked else R.string.widget_tick, item.title))
      views.setOnClickFillInIntent(R.id.widget_box, Intent().putExtra(WidgetPress.DO, WidgetPress.TICK).putExtra(WidgetKeeper.ROW, item.key))
    } else {
      views.setImageViewResource(R.id.widget_mark, if (item.what == "event") R.drawable.ic_widget_bar else if (item.what == "reminder") R.drawable.ic_widget_bell else R.drawable.ic_widget_dot)
      // Zero draws nothing over the colour that the picture has by itself.
      views.setInt(R.id.widget_mark, "setColorFilter", if (item.what == "event") (COLORS[item.color] ?: COLORS.getValue("blue")).toInt() else 0)
    }
    return views
  }

  // --- Days and times, as the phone writes them ---

  /** Below a heading: the time, or how far it goes; the day where the heading doesn't say it. */
  private fun whenIn(context: Context, item: Item, group: Group, today: String): String? {
    val time = WidgetRows.timeIn(item, group, today)?.let { timeOf(context, it) }
    return if (group != Group.OVERDUE) time else listOfNotNull(item.day?.let { dateOf(context, it) }, time).joinToString(" ")
  }

  private fun whenOf(context: Context, item: Item, today: String): String? {
    val day = item.day ?: return null
    val time = item.time?.let { " " + timeOf(context, it) }.orEmpty()
    return when (WidgetRows.groupOf(item, today)) {
      null -> dateOf(context, day) + time
      Group.OVERDUE -> "${nameOf(context, Group.OVERDUE)}: ${dateOf(context, day)}$time"
      Group.TODAY -> nameOf(context, Group.TODAY) + time
      Group.TOMORROW -> nameOf(context, Group.TOMORROW) + time
    }
  }

  private fun textOf(context: Context, cell: Cell): String {
    val value = cell.day?.let { day ->
      val start = listOfNotNull(dateOf(context, day), cell.time?.let { timeOf(context, it) }).joinToString(" ")
      val end = listOfNotNull(cell.last?.let { dateOf(context, it) }, cell.until?.let { timeOf(context, it) }).joinToString(" ")
      if (end.isEmpty()) start else "$start – $end"
    } ?: cell.text
    return if (cell.label.isEmpty()) value else "${cell.label}: $value"
  }

  private fun dateOf(context: Context, day: String): String {
    val at = WidgetRows.noonOf(day)
    return DateUtils.formatDateRange(context, Formatter(Locale.getDefault()), at, at, DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH, "UTC").toString()
  }

  private fun timeOf(context: Context, time: String): String {
    val (hour, minute) = time.split(':').map(String::toInt)
    val at = Calendar.getInstance().apply { set(2001, 0, 1, hour, minute) }
    return DateFormat.getTimeFormat(context).format(at.time)
  }

  /** How old it is, always: without a network nobody would be there to say so later. */
  private fun ageOf(context: Context, at: Long): String {
    val time = DateFormat.getTimeFormat(context).format(at)
    val (day, today) = WidgetRows.dayOf(at) to WidgetRows.dayOf(System.currentTimeMillis())
    return when {
      day == today -> context.getString(R.string.widget_as_of, time)
      WidgetRows.dayAfter(day, 1) == today -> context.getString(R.string.widget_as_of_yesterday, time)
      else -> context.getString(R.string.widget_as_of, "${dateOf(context, day)} $time")
    }
  }

  // --- Presses ---

  private const val FIXED = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

  /** The data tells one from another for Android, which doesn't look at what else is in an intent. */
  private fun press(context: Context, of: String) =
    Intent(context, WidgetPress::class.java).setData(Uri.fromParts("widget", of, null)).addFlags(Intent.FLAG_RECEIVER_FOREGROUND)

  fun toOpen(context: Context, id: Int): Intent =
    Intent(context, MainActivity::class.java).setAction(Intent.ACTION_VIEW).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(WidgetKeeper.WIDGET, id)

  /** The setup of a list, for this very widget. */
  private fun setup(context: Context, id: Int): PendingIntent {
    val intent = Intent(context, WidgetSetup::class.java).setData(Uri.fromParts("widget", "$id/setup", null)).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
    return PendingIntent.getActivity(context, 0, intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FIXED)
  }

  /** One of the fixed places (WidgetRows.placeOf) or a widget's list, on the widget's server, or with no number on the one opened last. */
  fun opening(context: Context, id: Int, place: String): PendingIntent {
    val intent = toOpen(context, id).setData(Uri.fromParts("widget", "$id/$place", null)).putExtra(WidgetKeeper.PLACE, place)
    return PendingIntent.getActivity(context, 0, intent, FIXED)
  }
}
