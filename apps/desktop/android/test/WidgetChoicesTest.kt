package app.whispmind.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

class WidgetChoicesTest {
  private val all = ViewChoice("v1", "All", "Shopping · All", listOf("shop", "price"), "bought")
  private val open = ViewChoice("v2", "Open", "Shopping · Open", listOf("price"), "state")
  private val shopping = DatabaseChoices("alex", "d1", "Shopping", listOf(all, open), listOf("shop", "price", "when").map { Named(it, it) }, listOf("bought", "state").map { Named(it, it) })

  private fun chosen(form: Form?) = form!!.chosen()

  @Test
  fun `done is enough`() {
    val form = Form.begin(shopping)!!
    assertEquals(Form(shopping, all, listOf("shop", "price"), "bought"), form)
    assertEquals(Chosen(ListWish("alex", "d1", "v1", listOf("shop", "price"), "bought")), form.chosen())
    // Nothing to show beside the name, nothing to tick.
    val plain = shopping.copy(views = listOf(ViewChoice("v1", "Table", "Shopping")), columns = emptyList(), ticks = emptyList())
    assertEquals(Chosen(ListWish("alex", "d1", "v1")), chosen(Form.begin(plain)))
    assertNull(Form.begin(shopping.copy(views = emptyList())))
  }

  @Test
  fun `another view brings what it suggests, but for what was chosen by hand`() {
    val form = Form.begin(shopping)!!
    assertEquals(Form(shopping, open, listOf("price", null), "state"), form.withView("v2"))
    assertEquals(listOf("shop", "when") to "state", form.withColumn(1, "when").withView("v2").let { it.columns to it.tick })
    assertEquals(listOf("price", null) to null, form.copy(tick = null).withView("v2").let { it.columns to it.tick })
    assertSame(form, form.withView("nowhere"))
    assertEquals("Kim's", form.copy(name = "Kim's").withView("v2").name)
  }

  @Test
  fun `a column is shown once`() {
    val form = Form.begin(shopping)!!
    assertEquals(listOf("price", "shop"), form.withColumn(0, "price").columns)
    assertEquals(listOf("shop", null), form.withColumn(1, null).columns)
    assertEquals(listOf(null, null), form.withColumn(1, null).withColumn(0, null).columns)
    // Without the first one, the second moves up.
    assertEquals(listOf("price"), form.withColumn(0, null).chosen().wish.columns)
  }

  @Test
  fun `the pencil finds the widget as it is, as far as that is still there`() {
    val now = Chosen(ListWish("alex", "d1", "v2", listOf("when"), "bought"), "For Sunday")
    assertEquals(Form(shopping, open, listOf("when", null), "bought", "For Sunday"), Form.begin(shopping, now))
    assertEquals(now, chosen(Form.begin(shopping, now)))
    val none = Chosen(ListWish("alex", "d1", "v2", emptyList(), null))
    assertEquals(none, chosen(Form.begin(shopping, none)))
    // A column and the box are gone.
    val less = shopping.copy(columns = shopping.columns.take(2), ticks = shopping.ticks.drop(1))
    assertEquals(Form(less, open, listOf(null, null), null, "For Sunday"), Form.begin(less, now))
    // The view is, or it was another database, or somebody else's choice.
    assertEquals(Form(shopping, all, listOf("shop", "price"), "bought", "For Sunday"), Form.begin(shopping, now.copy(wish = now.wish.copy(view = "gone"))))
    for (other in listOf(now.wish.copy(database = "d2"), now.wish.copy(user = "kim"))) assertEquals(Form.begin(shopping), Form.begin(shopping, now.copy(wish = other)))
  }

  @Test
  fun `a name is kept only when it says something else than the list does`() {
    val form = Form.begin(shopping)!!
    assertEquals(listOf("", "", "", "For Sunday"), listOf("", "  ", " Shopping · All ", " For Sunday ").map { form.copy(name = it).chosen().name })
    assertEquals(100, form.copy(name = "x".repeat(500)).chosen().name.length)
  }

  @Test
  fun `stays at the server chosen, and finds one when the app gets to know its first`() {
    val server = { there: List<String>, wanted: String?, signedIn: Set<String> -> WidgetChoices.serverOf(there, wanted, signedIn::contains) }
    assertEquals("b", server(listOf("a", "b"), "b", setOf("a")))
    assertNull(server(emptyList(), null, emptySet()))
    assertEquals("a", server(listOf("a"), null, setOf("a")))
    // The one opened last may be too old for widgets, and the one wanted off the list by now.
    assertEquals("b", server(listOf("a", "b", "c"), null, setOf("b", "c")))
    assertEquals("a", server(listOf("a", "b"), "gone", emptySet()))
  }

  @Test
  fun `what waited in the background is shown to nobody else`() {
    val form = Form.begin(shopping)
    val still = { signedIn: String?, there: List<String> -> WidgetChoices.isStillSo(form, signedIn, listOf("a", "b"), there) }
    // Another server was opened last: what was chosen so far stays.
    assertEquals(listOf(true, true), listOf(still("alex", listOf("a", "b")), still("alex", listOf("b", "a"))))
    assertEquals(listOf(false, false, false, false), listOf(still("kim", listOf("a", "b")), still(null, listOf("a", "b")), still("alex", listOf("a")), still("alex", listOf("a", "b", "c"))))
    assertEquals(false, WidgetChoices.isStillSo(null, "alex", listOf("a"), listOf("a")))
  }

  @Test
  fun `knows what keeps the setup from offering anything`() {
    val trouble = { status: Int?, error: String?, user: String? -> WidgetChoices.troubleOf(status, error, user, "alex") }
    assertNull(trouble(200, null, "alex"))
    assertEquals(Trouble.SIGNED_OUT, trouble(401, "unauthorized", null))
    // Somebody else signed in, and no page has told the app so yet.
    assertEquals(Trouble.SIGNED_OUT, trouble(200, null, "kim"))
    assertEquals(Trouble.OLD_SERVER, trouble(404, "not_found", null))
    // A proxy before the server, a page of a public network, a busy server, none.
    for ((status, error) in listOf(404 to null, 401 to null, 200 to null, 302 to null, 502 to null, 429 to "rate_limited", null to null)) assertEquals("$status", Trouble.NO_CONNECTION, trouble(status, error, null))
    assertEquals(listOf(Trouble.NOT_OPENED, Trouble.SIGNED_OUT, Trouble.NO_DATABASE), Trouble.entries.filter { it.leadsToApp })
  }
}
