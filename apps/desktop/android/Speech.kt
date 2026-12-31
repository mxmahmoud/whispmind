package app.whispmind.android

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Resources
import android.icu.util.ULocale
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.webkit.WebView
import androidx.annotation.RequiresApi
import androidx.lifecycle.Lifecycle
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.Locale
import org.json.JSONException
import org.json.JSONObject

// Lets the web app hear and read aloud with what the phone itself has, for the assistant's voice chat and voice
// command: Android's web view has neither a speech recognition nor voices, and gives the microphone only to pages
// opened over HTTPS. The Android build puts this file beside the activity (scripts/prepare-android-project.sh).
//
// A page asks in small JSON messages (apps/web/src/ai/voice/phone.ts), each with a number that its answers carry:
//   can {lang}         what the phone can do in a language, and where what is said would go; asks the person nothing
//   open {lang}        the same, once the person has given the app the microphone: Android asks them here, at a press
//   listen {lang, by, words}  hears one sentence or so, by the names and words that administrators typed for it, if any; `stop`
//                      ends it with the words so far, `drop` forgets it
//   read {lang, text, rate}  reads a text aloud, after those before it, `rate` times as fast as Android's settings
//                      have it (left out: just so); `silence` ends all reading
// It can do nothing else here. No sound is kept and nothing is logged.
//
// The messages come through a listener of the web view, not through a JavaScript interface: so it is the web view, and
// not the page, that says which origin a message is from and whether the main frame sent it, and the answers go to that
// frame alone. Every message is held to the rule of the microphone, in Rust (`may_speak` in src-tauri/src/lib.rs). The
// listener itself is there on every page, as the list of servers can change while the app runs; whoever may not use it
// gets no answer.
internal class Speech private constructor(private val activity: WryActivity) : WebViewCompat.WebMessageListener {
  /** Where the answers to one message go. */
  private class Reply(val id: Int, private val page: JavaScriptReplyProxy) {
    fun say(what: String, more: JSONObject.() -> Unit = {}) =
      page.postMessage(JSONObject().put("id", id).put("is", what).apply(more).toString())

    /** `why`: refused, nothing (was said), network, absent (not on this phone, or not in this language) or busy. */
    fun fail(why: String) = say("error") { put("why", why) }
  }

  /** What hears a language: the recognition on the phone itself, or the service that Android hands speech to. */
  private class Hearer(val lang: String, val onPhone: Boolean, val tag: String)

  private val main = Handler(Looper.getMainLooper())
  private var hearer: Hearer? = null
  /** The recognition on the phone didn't say which languages it has: it isn't waited for again. */
  private var saysNothing = false
  private var turn: Turn? = null

  private var voices: TextToSpeech? = null
  private var voicesKnown = false
  /** Who waits until the phone's voices are known. */
  private val waiting = mutableListOf<() -> Unit>()
  /** The voice for each language asked about: looking through an engine's hundreds for every sentence takes a while. */
  private val voiceFor = mutableMapOf<String, Voice?>()
  /** The one the engine reads with now. */
  private var reader: Voice? = null
  /** The texts being read, or about to be. */
  private val reading = mutableMapOf<String, Reply>()

  override fun onPostMessage(
    view: WebView,
    message: WebMessageCompat,
    sourceOrigin: Uri,
    isMainFrame: Boolean,
    replyProxy: JavaScriptReplyProxy,
  ) {
    if (!isMainFrame || !maySpeak(sourceOrigin.toString(), view.url.orEmpty())) return
    if (message.type != WebMessageCompat.TYPE_STRING) return
    val asked =
      try {
        JSONObject(message.data.orEmpty())
      } catch (_: JSONException) {
        return
      }
    val lang = asked.optString("lang")
    if (lang.isNotEmpty() && !LANGUAGE.matches(lang)) return
    val reply = Reply(asked.optInt("id"), replyProxy)
    when (asked.optString("do")) {
      "can" -> tell(lang, reply)
      "open" -> open(lang, reply)
      "listen" -> listen(lang, asked.optString("by") == ON_PHONE, wordsIn(asked), reply)
      "stop" -> turn?.takeIf { it.reply.id == reply.id }?.finish()
      "drop" -> turn?.takeIf { it.reply.id == reply.id }?.drop()
      "read" -> read(lang, asked.optString("text"), asked.optDouble("rate", 1.0), reply)
      "silence" -> silence()
    }
  }

  /** Whether a page may use this at all: `origin` and the address shown in the window are the web view's word. */
  private external fun maySpeak(origin: String, page: String): Boolean

  /** Ends listening and reading: the page is gone, or the app is no longer on screen. */
  fun quiet() {
    // Told, in case it is still there: it would wait for an answer otherwise.
    val unanswered = listOfNotNull(turn?.reply) + reading.values
    turn?.drop()
    silence()
    unanswered.forEach { it.fail("busy") }
  }

  /** For good. */
  fun close() {
    quiet()
    dropVoices()
  }

  private fun onScreen() = activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)

  private fun mayRecord() =
    activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

  // --- Listening ---

  /** Answers twice when the phone's voices take a while to be known. */
  private fun tell(lang: String, reply: Reply) =
    findHearer(lang) { found ->
      hearer = found
      val say = {
        voiceFor[lang] = voiceOf(lang)
        reply.say("can") {
          if (found != null) put("listen", if (found.onPhone) ON_PHONE else "service")
          put("read", voiceFor[lang] != null)
        }
      }
      say()
      if (!voicesKnown) findVoices(say)
    }

  private fun open(lang: String, reply: Reply) {
    if (mayRecord()) return tell(lang, reply)
    if (!onScreen()) return reply.fail("busy")
    // What the callback is told is true also when Android put the question away unanswered: the permission is looked at.
    activity.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO)) {
      if (mayRecord()) tell(lang, reply) else reply.fail("refused")
    }
  }

  /**
   * The recognition on the phone when it is there and has the language, else the service. Which languages the phone has
   * can only be asked from Android 13 on; before, it is the service, so that the person is told about it.
   */
  private fun findHearer(lang: String, then: (Hearer?) -> Unit) {
    val tag = tagOf(lang)
    val service = if (SpeechRecognizer.isRecognitionAvailable(activity)) Hearer(lang, false, tag) else null
    if (Build.VERSION.SDK_INT < 33 || saysNothing || !SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)) {
      return then(service)
    }
    try {
      phoneKnows(tag) { known ->
        val own = known.find { it.equals(tag, true) } ?: known.find { Locale.forLanguageTag(it).language == lang }
        then(if (own != null) Hearer(lang, true, own) else service)
      }
    } catch (_: RuntimeException) {
      // It went away between the two questions.
      then(service)
    }
  }

  /** The languages the recognition on the phone can hear now, without loading anything. */
  @RequiresApi(33)
  private fun phoneKnows(tag: String, then: (List<String>) -> Unit) {
    val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
    var answered = false
    fun answer(known: List<String>) {
      if (answered) return
      answered = true
      recognizer.destroy()
      then(known.map { it.replace('_', '-') })
    }
    val support =
      object : RecognitionSupportCallback {
        override fun onSupportResult(support: RecognitionSupport) = answer(support.installedOnDeviceLanguages)

        override fun onError(error: Int) = answer(emptyList())
      }
    recognizer.checkRecognitionSupport(request(tag), activity.mainExecutor, support)
    // Not every phone answers.
    main.postDelayed({
      if (!answered && mayRecord()) saysNothing = true
      answer(emptyList())
    }, PATIENCE_MS)
  }

  /** The language with a region, which recognitions ask for: the person's own, else the one most people mean. */
  private fun tagOf(lang: String): String {
    val chosen = Resources.getSystem().configuration.locales
    val own = (0 until chosen.size()).map { chosen[it] }.find { it.language == lang && it.country.isNotEmpty() }
    return "$lang-${own?.country ?: ULocale.addLikelySubtags(ULocale(lang)).country}"
  }

  private fun wordsIn(asked: JSONObject): ArrayList<String> {
    val words = asked.optJSONArray("words") ?: return arrayListOf()
    return (0 until minOf(words.length(), MOST_WORDS)).map { words.optString(it).take(LONGEST_WORD) }.filterTo(arrayListOf()) { it.isNotBlank() }
  }

  private fun request(tag: String, words: ArrayList<String> = arrayListOf()) =
    Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, tag)
      .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      // Known from Android 13 on. A recognition that makes nothing of them passes them over.
      .apply { if (Build.VERSION.SDK_INT >= 33 && words.isNotEmpty()) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, words) }

  private fun listen(lang: String, onPhone: Boolean, words: ArrayList<String>, reply: Reply) {
    turn?.drop()
    // It would hear the phone's own voice.
    silence()
    // Never the service when the page was told that nothing leaves the phone.
    val by = hearer?.takeIf { it.lang == lang && it.onPhone == onPhone }
    when {
      !mayRecord() -> reply.fail("refused")
      by == null -> reply.fail("absent")
      !onScreen() -> reply.fail("busy")
      else -> {
        turn = Turn(reply, by, words)
        turn?.begin()
      }
    }
  }

  /** From the page's `listen` to the words, or to what went wrong. */
  private inner class Turn(val reply: Reply, private val by: Hearer, private val words: ArrayList<String>) : RecognitionListener {
    private var recognizer: SpeechRecognizer? = null
    private var ready = false
    private var triedAgain = false
    private var ending = false

    fun begin() {
      try {
        val new =
          if (by.onPhone && Build.VERSION.SDK_INT >= 31) SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
          else SpeechRecognizer.createSpeechRecognizer(activity)
        recognizer = new
        new.setRecognitionListener(this)
        new.startListening(request(by.tag, words))
      } catch (_: RuntimeException) {
        // The service went away, or a maker's own rules keep the app from it.
        over("busy")
      }
    }

    /** No more is heard; the words follow. */
    fun finish() {
      ending = true
      recognizer?.stopListening() ?: over("nothing")
    }

    fun drop() {
      recognizer?.destroy()
      recognizer = null
      if (turn === this) turn = null
    }

    private fun over(why: String) {
      drop()
      reply.fail(why)
    }

    override fun onReadyForSpeech(params: Bundle?) {
      ready = true
    }

    override fun onRmsChanged(rmsdB: Float) {
      // About -2 for a quiet room to 10 for a loud voice, on every phone somewhat differently.
      if (turn === this && !rmsdB.isNaN()) reply.say("level") { put("level", ((rmsdB + 2.0) / 12).coerceIn(0.0, 1.0)) }
    }

    override fun onPartialResults(partialResults: Bundle?) {
      val text = wordsOf(partialResults)
      if (turn === this && text.isNotEmpty()) reply.say("heard") { put("text", text) }
    }

    override fun onResults(results: Bundle?) {
      if (turn !== this) return
      drop()
      reply.say("end") { put("text", wordsOf(results)) }
    }

    override fun onError(error: Int) {
      if (turn !== this) return
      if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY && !ready && !triedAgain && !ending) {
        // The turn before was only just let go of.
        triedAgain = true
        recognizer?.destroy()
        recognizer = null
        main.postDelayed({ if (turn === this) begin() }, AGAIN_MS)
        return
      }
      over(
        when (error) {
          SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "nothing"
          SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "refused"
          SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> "network"
          SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "absent"
          // Some recognitions answer so when they are stopped before a word was said.
          else -> if (ending) "nothing" else "busy"
        }
      )
    }

    private fun wordsOf(results: Bundle?) =
      results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()

    override fun onBeginningOfSpeech() {}

    override fun onBufferReceived(buffer: ByteArray?) {}

    override fun onEndOfSpeech() {}

    override fun onEvent(eventType: Int, params: Bundle?) {}
  }

  // --- Reading aloud ---

  /** Starts the engine the person chose in Android, on the first question only: `then` follows once it is ready. */
  private fun findVoices(then: () -> Unit) {
    waiting += then
    if (voices != null) return
    val engine =
      TextToSpeech(activity) { status ->
        // Not at once: it may be told before the engine is kept below.
        main.post {
          voicesKnown = status == TextToSpeech.SUCCESS && voices != null
          // Tried anew the next time: an engine can be installed meanwhile.
          if (!voicesKnown) dropVoices()
          val ready = waiting.toList()
          waiting.clear()
          ready.forEach { it() }
        }
      }
    engine.setOnUtteranceProgressListener(Progress())
    voices = engine
  }

  /** With all that was known of it: the next engine has voices of its own, and reads with none of them until it is told to. */
  private fun dropVoices() {
    voices?.shutdown()
    voices = null
    voicesKnown = false
    voiceFor.clear()
    reader = null
  }

  /** The voice for a language that needs no network: the one the person chose in Android, else the best there is. */
  private fun voiceOf(lang: String): Voice? {
    // Some engines answer null, or fail, when they have no voices.
    val all = runCatching { voices?.voices }.getOrNull().orEmpty().filterNotNull()
    val chosen = runCatching { voices?.defaultVoice }.getOrNull()?.name
    val region = tagOf(lang)
    return all
      .filter { sameLanguage(it.locale, lang) && !it.isNetworkConnectionRequired }
      .filter { TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features.orEmpty() }
      .maxWithOrNull(
        compareBy({ it.name == chosen }, { "$lang-${it.locale.country}" == region }, { it.quality }, { it.name })
      )
  }

  /** Some engines name languages with three letters ("deu"). */
  private fun sameLanguage(locale: Locale, lang: String) =
    locale.language == lang || runCatching { locale.isO3Language == Locale.forLanguageTag(lang).isO3Language }.getOrDefault(false)

  /** How fast the person has set the phone to read: what the page asks for is measured by it. */
  private fun ownRate() =
    Settings.Secure.getInt(activity.contentResolver, Settings.Secure.TTS_DEFAULT_RATE, 100) / 100.0

  private fun read(lang: String, text: String, rate: Double, reply: Reply) {
    if (!onScreen()) return reply.fail("busy")
    val voice = voiceFor[lang] ?: return reply.fail("absent")
    if (reader != voice) {
      // One that the engine refuses, as its data was removed for example, is no reason to read with the voice it had, or with
      // the engine's own: that one may be of another language, or send the text to its maker's servers.
      val accepted = runCatching { voices?.setVoice(voice) }.getOrNull() == TextToSpeech.SUCCESS
      reader = if (accepted) voice else null
      if (!accepted) return reply.fail("absent")
    }
    // Each time: what was told for the last text would hold for this one.
    voices?.setSpeechRate((ownRate() * rate.coerceIn(0.5, 2.0)).toFloat())
    val key = reply.id.toString()
    reading[key] = reply
    val taken = voices?.speak(text.take(TextToSpeech.getMaxSpeechInputLength()), TextToSpeech.QUEUE_ADD, null, key)
    if (taken != TextToSpeech.SUCCESS) reading.remove(key)?.fail("busy")
  }

  private fun silence() {
    reading.clear()
    voices?.stop()
  }

  /** Told on a thread of the engine's. */
  private inner class Progress : UtteranceProgressListener() {
    override fun onStart(utteranceId: String?) {}

    override fun onDone(utteranceId: String?) {
      main.post { reading.remove(utteranceId)?.say("read") }
    }

    @Deprecated("Android calls the one below, which calls this one by itself")
    override fun onError(utteranceId: String?) {
      main.post { reading.remove(utteranceId)?.fail("busy") }
    }

    override fun onError(utteranceId: String?, errorCode: Int) {
      main.post { reading.remove(utteranceId)?.fail("busy") }
    }
  }

  companion object {
    private val LANGUAGE = Regex("[a-z]{2,3}")
    /** What `can` and `listen` call the recognition on the phone itself. */
    private const val ON_PHONE = "device"
    /** How long the recognition on the phone may take to say which languages it has (ms). */
    private const val PATIENCE_MS = 3000L
    private const val AGAIN_MS = 300L
    /** The most words that a recognition is given to go by, and the most characters of one. */
    private const val MOST_WORDS = 300
    private const val LONGEST_WORD = 100

    /**
     * To be called before the web view loads its first page. Null for a web view that is too old for it: the web app
     * then finds nothing, as in a browser.
     */
    fun offer(activity: WryActivity, page: WebView): Speech? {
      if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return null
      val speech = Speech(activity)
      WebViewCompat.addWebMessageListener(page, "whispmindSpeech", setOf("*"), speech)
      return speech
    }
  }
}
