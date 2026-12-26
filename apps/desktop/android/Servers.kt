package app.whispmind.android

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.util.AtomicFile
import android.webkit.CookieManager
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONException
import org.json.JSONObject

// What the notifications (NoticeKeeper.kt) and the widgets (WidgetKeeper.kt) both need of the person's servers: who is
// signed in where, which server was opened last, and the one way to ask a server something without the app's window.
//
// It asks as the person signed in there: with the cookies of the web view and under the network settings of the pages, so an
// authority that the pages don't trust isn't trusted here either. A redirect is not followed, as it could lead the cookies
// elsewhere.
//
// Without HTTPS the cookies are open to whoever sits on the network, and in a strange network another device may have the
// server's address. Such a server is asked only in the network in which it was opened last. Android gives the name of a
// network only to apps that may know where the phone is, and we don't ask for that. What it says to every app is how the
// network is laid out: that is what is compared (Place). Two networks laid out alike can't be told apart by it.
internal object Servers {
  private const val PATIENCE_MS = 20_000
  /** For the whole of an answer. */
  private const val ANSWER_MS = 60_000L
  /** The most that is read of an answer (bytes), far more than a server ever sends. */
  private const val ANSWER_MAX = 512 * 1024
  private const val TEXT_MAX = 200
  /** The cookie of a sign-in, and its name on servers that knew another one (apps/server/src/auth/sessions.ts). */
  private val SIGN_IN = listOf("whispmind_session=", "nootion_session=")

  // --- What is kept ---
  //
  // By the server's origin: `user`, `opened` (when a page of it last said who is signed in), `place` (in which network),
  // `out` once nobody is signed in there, and `old` where its pages say nothing to the app yet. No cookie and no name.

  fun fileOf(context: Context, name: String) = AtomicFile(File(context.noBackupFilesDir, name))

  fun read(file: AtomicFile): JSONObject =
    try {
      JSONObject(String(file.readFully(), Charsets.UTF_8))
    } catch (_: IOException) {
      JSONObject()
    } catch (_: JSONException) {
      JSONObject()
    }

  fun write(file: AtomicFile, kept: JSONObject) {
    if (kept.length() == 0) return file.delete()
    var stream: FileOutputStream? = null
    try {
      stream = file.startWrite()
      stream.write(kept.toString().toByteArray(Charsets.UTF_8))
      file.finishWrite(stream)
    } catch (_: IOException) {
      // No room left: what was there before stays.
      stream?.let(file::failWrite)
    }
  }

  private fun file(context: Context) = fileOf(context, "servers.json")

  private fun change(context: Context, how: (JSONObject) -> Unit) =
    synchronized(this) { read(file(context)).also(how).also { write(file(context), it) } }

  private fun all(context: Context) = synchronized(this) { read(file(context)) }

  private fun JSONObject.known() = keys().asSequence().toList()

  /** A page of the server says who is signed in there: so the server answers in the network the phone is in now. */
  fun opened(context: Context, origin: String, user: String) {
    val place = active(context)?.let { placeOf(context, it) }
    change(context) {
      it.put(origin, JSONObject().put("user", user).put("opened", System.currentTimeMillis()).put("place", place?.toJson()))
    }
  }

  /** The server has answered an open page. Whether that was in another network than before. */
  fun answered(context: Context, origin: String): Boolean {
    val place = active(context)?.let { placeOf(context, it) }?.toJson()?.toString() ?: return false
    val user = userOf(context, origin) ?: return false
    if (all(context).optJSONObject(origin)?.optJSONObject("place")?.toString() == place) return false
    opened(context, origin, user)
    return true
  }

  /** A page of the server is in the window, somebody is signed in, and it never said who: a server from before that. */
  fun saysNothing(context: Context, origin: String): Boolean {
    if (!hasSignIn(origin) || all(context).has(origin)) return false
    change(context) { it.put(origin, JSONObject().put("old", true).put("opened", System.currentTimeMillis())) }
    return true
  }

  fun left(context: Context, origin: String) = change(context) { it.optJSONObject(origin)?.put("out", true) }

  fun keepOnly(context: Context, known: (String) -> Boolean) {
    if (all(context).known().all(known)) return
    change(context) { servers -> servers.known().filterNot(known).forEach(servers::remove) }
  }

  fun has(context: Context, origin: String) = all(context).has(origin)

  fun count(context: Context) = all(context).length()

  /** All there are, the one opened last first. */
  fun origins(context: Context): List<String> = all(context).let { all -> all.known().sortedByDescending { all.getJSONObject(it).optLong("opened") } }

  fun isOld(context: Context, origin: String) = all(context).optJSONObject(origin)?.optBoolean("old") == true

  /** Who is signed in there, as far as the app knows. */
  fun userOf(context: Context, origin: String): String? =
    all(context).optJSONObject(origin)?.takeUnless { it.optBoolean("out") }?.optString("user")?.ifEmpty { null }

  fun openedLast(context: Context): String? = origins(context).firstOrNull()

  fun hostOf(origin: String) = Uri.parse(origin).host.orEmpty()

  /** Whether the web view still has a sign-in for the server. It fails while Android is updating its web view: then yes. */
  fun hasSignIn(origin: String): Boolean {
    val cookies = runCatching { CookieManager.getInstance().getCookie(origin) }.getOrElse { return true } ?: return false
    return cookies.split(';').any { cookie -> SIGN_IN.any { cookie.trim().startsWith(it) } }
  }

  // --- Asking ---

  /** `body` is null when it was none of Whispmind's: a proxy before it may answer too. */
  class Answer(val status: Int, val body: JSONObject?) {
    /** Whispmind's own word for what is wrong. */
    val error
      get() = body?.optString("error")

    /** Only when Whispmind itself says so. */
    val signedOut
      get() = status == 401 && error == "unauthorized"
  }

  /** GET, or `method` with `body`; null when the server wasn't reached, or isn't to be asked where the phone is now. */
  fun ask(context: Context, origin: String, path: String, body: JSONObject? = null, method: String = "POST"): Answer? {
    var connection: HttpURLConnection? = null
    val until = System.nanoTime() + ANSWER_MS * 1_000_000
    try {
      val address = URL(origin + path)
      connection = (if (isSafeAnywhere(origin)) address.openConnection() else sameNetwork(context, origin)?.openConnection(address)) as HttpURLConnection?
      if (connection == null) return null
      connection.instanceFollowRedirects = false
      connection.useCaches = false
      connection.connectTimeout = PATIENCE_MS
      connection.readTimeout = PATIENCE_MS
      connection.setRequestProperty("Accept", "application/json")
      // Fails while Android is updating its web view.
      CookieManager.getInstance().getCookie(address.toString())?.let { connection.setRequestProperty("Cookie", it) }
      if (body != null) {
        connection.requestMethod = method
        connection.setRequestProperty("Content-Type", "application/json")
        connection.doOutput = true
        connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
      }
      val status = connection.responseCode
      val text = textOf(if (status < 400) connection.inputStream else connection.errorStream, until)
      return Answer(status, runCatching { JSONObject(text.orEmpty()) }.getOrNull())
    } catch (_: Throwable) {
      // Not only exceptions: lists nested deeply enough are more than the parser's stack holds, which is an Error.
      return null
    } finally {
      connection?.disconnect()
    }
  }

  private fun textOf(stream: InputStream?, until: Long): String? {
    val read = ByteArrayOutputStream()
    stream?.use {
      val part = ByteArray(8192)
      while (true) {
        val length = it.read(part)
        if (length < 0) break
        read.write(part, 0, length)
        if (read.size() > ANSWER_MAX || System.nanoTime() > until) return null
      }
    }
    return read.toString("UTF-8")
  }

  /**
   * Whether the phone is in any network. A press in a widget is no reason for Android to let an app use the network, and it
   * then says that there is no active one: only a job is told which it is.
   */
  fun hasNetwork(context: Context): Boolean {
    val connectivity = connectivity(context)
    @Suppress("DEPRECATION") // what takes its place only tells what comes later
    return connectivity.allNetworks.any { connectivity.getNetworkCapabilities(it)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true }
  }

  /** Whether there is any use in asking now: only in a job, or while the app is there. */
  fun isInReach(context: Context, origin: String) =
    active(context) != null && (isSafeAnywhere(origin) || sameNetwork(context, origin) != null)

  /** With HTTPS nobody else can answer in the server's place, and what runs on the phone itself is in no network. */
  private fun isSafeAnywhere(origin: String) =
    origin.startsWith("https://") || hostOf(origin).let { it == "localhost" || it == "127.0.0.1" || it == "[::1]" }

  private fun connectivity(context: Context) = context.getSystemService(ConnectivityManager::class.java)

  private fun active(context: Context): Network? = connectivity(context).activeNetwork

  /** The network the phone is in, if the server was opened last in it. The request then goes over this one and no other. */
  private fun sameNetwork(context: Context, origin: String): Network? {
    val before = all(context).optJSONObject(origin)?.optJSONObject("place")?.let(::placeFrom) ?: return null
    return active(context)?.takeIf { placeOf(context, it)?.isSameAs(before) == true }
  }

  private fun placeOf(context: Context, network: Network): Place? {
    val has = connectivity(context).getNetworkCapabilities(network) ?: return null
    val link = connectivity(context).getLinkProperties(network) ?: return null
    return when {
      // Before the others: a VPN also names what it goes over. It gives the phone an address of its own.
      has.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> laidOut("vpn", link)
      // Its addresses change all the time, and no other device of the network can be reached or taken for a server.
      has.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> Place("mobile")
      else -> laidOut("local", link)
    }
  }

  private fun laidOut(kind: String, link: LinkProperties): Place {
    val ways = link.routes.filter { it.isDefaultRoute }.mapNotNull { it.gateway }
    val own = link.linkAddresses.filter { it.address is Inet4Address }
    return Place(
      kind,
      routers = ways.filter { it is Inet4Address }.mapNotNullTo(sortedSetOf()) { it.hostAddress },
      // The router's own address for IPv6, which most routers have for themselves alone. It comes a moment later than the rest.
      names = ways.filter { it.isLinkLocalAddress }.mapNotNullTo(sortedSetOf()) { it.hostAddress?.substringBefore('%') },
      // In a VPN the phone's own address, elsewhere the range that all devices share.
      range = own.mapNotNullTo(sortedSetOf()) { if (kind == "vpn") it.address.hostAddress else rangeOf(it.address.address, it.prefixLength) },
      resolvers = link.dnsServers.filter { it is Inet4Address }.mapNotNullTo(sortedSetOf()) { it.hostAddress },
      domain = link.domains.orEmpty().take(TEXT_MAX),
    )
  }

  private fun Place.toJson() =
    JSONObject().put("kind", kind).put("routers", routers.joinToString(" ")).put("names", names.joinToString(" ")).put("range", range.joinToString(" ")).put("resolvers", resolvers.joinToString(" ")).put("domain", domain)

  private fun placeFrom(kept: JSONObject): Place {
    val set = { name: String -> kept.optString(name).split(' ').filterTo(sortedSetOf()) { it.isNotEmpty() } }
    return Place(kept.optString("kind"), set("routers"), set("names"), set("range"), set("resolvers"), kept.optString("domain"))
  }
}

/** Work on a thread of its own, one round after the other. Who asks for a round before it has begun shares it. */
internal class Rounds {
  private val worker = Executors.newSingleThreadExecutor()
  private val waiting = mutableListOf<() -> Unit>()
  private var forced = false

  /** `work` is told whether anybody who shares the round wanted it by `force`. `done` follows, whatever came of it. */
  fun begin(force: Boolean = false, done: () -> Unit, work: (Boolean) -> Unit) {
    synchronized(waiting) {
      forced = forced || force
      waiting += done
      if (waiting.size > 1) return
    }
    worker.execute {
      val (told, by) = synchronized(waiting) { (waiting.toList() to forced).also { waiting.clear() }.also { forced = false } }
      try {
        work(by)
      } finally {
        told.forEach { it() }
      }
    }
  }

  /** Once the rounds that were asked for are through. */
  fun after(what: () -> Unit) = worker.execute(what)
}

/** How a network is laid out, as Android says it to every app. */
internal data class Place(
  val kind: String,
  val routers: Set<String> = emptySet(),
  val names: Set<String> = emptySet(),
  val range: Set<String> = emptySet(),
  val resolvers: Set<String> = emptySet(),
  val domain: String = "",
) {
  /** Whether it is the same one, as far as can be told. What says nothing about itself is no known network. */
  fun isSameAs(other: Place): Boolean {
    if (kind == "mobile") return other.kind == kind
    if (range.isEmpty() && names.isEmpty()) return false
    if (copy(names = emptySet()) != other.copy(names = emptySet())) return false
    return if (names.isEmpty() || other.names.isEmpty()) range.isNotEmpty() else names.any(other.names::contains)
  }
}

/** The part of an IPv4 address that all devices of its network share: "192.168.1.0/24". */
internal fun rangeOf(address: ByteArray, length: Int): String =
  address.withIndex().joinToString(".", postfix = "/$length") { (at, byte) ->
    val shared = (length - at * 8).coerceIn(0, 8)
    (byte.toInt() and (0xFF shl (8 - shared)) and 0xFF).toString()
  }
