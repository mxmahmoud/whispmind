// Says in one sentence that this browser is too old, where the page would stay blank without a word: a browser from before
// the build's target (docs/DESKTOP.md, "The oldest web view") doesn't understand the app's scripts. So this one is written
// for browsers of any age (eslint.config.mjs holds it to that), and is a file of its own, as the content security policy
// allows no script inside the page. vite.config.ts puts it before the app's script.
//
// A browser that works never shows it, however slow the connection: nothing here goes by time. The app's script says when it
// has started (data-started, at the end of main.tsx). "DOMContentLoaded" waits for that script. If it was run by then
// without getting there, and it wasn't the connection that failed, the browser couldn't run it.
//
// A browser a little less old runs the app, but knows few of its colours: a line above the page says so, in colours of its
// own, as a button that nobody can see is no better than a blank page.
//
// The Android app's list of servers has the same file beside it (apps/desktop/launcher): keep the two alike.
(function () {
  // [an Android app with a web view, a browser], the same two where the page opens but its colours are missing, and the button.
  var TEXT = {
    en: [
      "This app can't start because Android System WebView, the part of Android that shows its pages, is too old: update it and Chrome in the Play Store, then open the app again.",
      "This page can't open because this browser is too old: update it or use another one, then open the page again.",
      "Android System WebView is too old: some buttons can't be seen. Update it and Chrome in the Play Store.",
      "This browser is too old: some buttons can't be seen. Update it or use another one.",
      "Close",
    ],
    fr: [
      "Cette application ne peut pas démarrer, car Android System WebView, la partie d'Android qui affiche ses pages, est trop ancienne : mettez-la à jour, ainsi que Chrome, dans le Play Store, puis rouvrez l'application.",
      "Cette page ne peut pas s'ouvrir, car ce navigateur est trop ancien : mettez-le à jour ou utilisez-en un autre, puis rouvrez la page.",
      "Android System WebView est trop ancien : certains boutons sont invisibles. Mettez-le à jour, ainsi que Chrome, dans le Play Store.",
      "Ce navigateur est trop ancien : certains boutons sont invisibles. Mettez-le à jour ou utilisez-en un autre.",
      "Fermer",
    ],
    de: [
      "Diese App kann nicht starten, weil Android System WebView, der Teil von Android, der ihre Seiten anzeigt, zu alt ist: Aktualisiere es und Chrome im Play Store und öffne die App dann neu.",
      "Diese Seite lässt sich nicht öffnen, weil dieser Browser zu alt ist: Aktualisiere ihn oder nimm einen anderen und öffne die Seite dann neu.",
      "Android System WebView ist zu alt: Manche Schaltflächen sind nicht zu sehen. Aktualisiere es und Chrome im Play Store.",
      "Dieser Browser ist zu alt: Manche Schaltflächen sind nicht zu sehen. Aktualisiere ihn oder nimm einen anderen.",
      "Schließen",
    ],
    es: [
      "Esta aplicación no puede iniciarse porque Android System WebView, la parte de Android que muestra sus páginas, es demasiado antigua: actualízala, junto con Chrome, en Play Store y vuelve a abrir la aplicación.",
      "Esta página no puede abrirse porque este navegador es demasiado antiguo: actualízalo o usa otro y vuelve a abrir la página.",
      "Android System WebView es demasiado antiguo: algunos botones no se ven. Actualízalo, junto con Chrome, en Play Store.",
      "Este navegador es demasiado antiguo: algunos botones no se ven. Actualízalo o usa otro.",
      "Cerrar",
    ],
    it: [
      "Questa app non può avviarsi perché Android System WebView, la parte di Android che mostra le sue pagine, è troppo vecchia: aggiornala, insieme a Chrome, nel Play Store, poi riapri l'app.",
      "Questa pagina non può aprirsi perché questo browser è troppo vecchio: aggiornalo o usane un altro, poi riapri la pagina.",
      "Android System WebView è troppo vecchio: alcuni pulsanti non si vedono. Aggiornalo, insieme a Chrome, nel Play Store.",
      "Questo browser è troppo vecchio: alcuni pulsanti non si vedono. Aggiornalo o usane un altro.",
      "Chiudi",
    ],
    tr: [
      "Bu uygulama başlatılamıyor çünkü Android'in uygulama sayfalarını gösteren parçası olan Android System WebView çok eski: Play Store'dan onu ve Chrome'u güncelleyin, sonra uygulamayı yeniden açın.",
      "Bu sayfa açılamıyor çünkü bu tarayıcı çok eski: Tarayıcıyı güncelleyin veya başka birini kullanın, sonra sayfayı yeniden açın.",
      "Android System WebView çok eski: Bazı düğmeler görünmüyor. Play Store'dan onu ve Chrome'u güncelleyin.",
      "Bu tarayıcı çok eski: Bazı düğmeler görünmüyor. Güncelleyin veya başka bir tarayıcı kullanın.",
      "Kapat",
    ],
    ar: [
      "يتعذّر بدء هذا التطبيق لأن Android System WebView، وهو جزء Android الذي يعرض صفحات التطبيق، قديم جدًا: حدّثه مع Chrome من Play Store، ثم افتح التطبيق من جديد.",
      "يتعذّر فتح هذه الصفحة لأن هذا المتصفح قديم جدًا: حدّثه أو استخدم متصفحًا آخر، ثم افتح الصفحة من جديد.",
      "Android System WebView قديم جدًا: لا تظهر بعض الأزرار. حدّثه مع Chrome من Play Store.",
      "هذا المتصفح قديم جدًا: لا تظهر بعض الأزرار. حدّثه أو استخدم متصفحًا آخر.",
      "إغلاق",
    ],
  };

  // Browsers learnt this colour shortly before the oldest that works. One that has it is told nothing, unless it stumbles
  // over the app's script itself.
  var old = !(window.CSS && window.CSS.supports && window.CSS.supports("color", "oklch(0 0 0)"));
  var stumbled = false;
  var missing = false;

  function started() {
    return document.documentElement.hasAttribute("data-started");
  }

  function language() {
    var asked = [];
    try {
      // As lib/i18n.ts keeps it.
      asked.push(localStorage.getItem("whispmind-locale"));
    } catch (e) {
      // Storage blocked: the browser's language.
    }
    asked = asked.concat(navigator.languages || [], navigator.language);
    for (var i = 0; i < asked.length; i++) {
      var code = String(asked[i]).slice(0, 2).toLowerCase();
      if (Object.prototype.hasOwnProperty.call(TEXT, code)) return code;
    }
    return "en";
  }

  // "wv": the web view of an Android app.
  function which() {
    return /; wv\)/.test(navigator.userAgent) ? 0 : 1;
  }

  function say(place) {
    var lang = language();
    var line = document.createElement("p");
    line.lang = lang;
    line.dir = lang === "ar" ? "rtl" : "ltr";
    line.setAttribute("role", "alert");
    line.style.cssText = "max-width: 30em; margin: 20vh auto 0; padding: 0 20px; font: 18px/1.5 sans-serif";
    line.textContent = TEXT[lang][which()];
    place.textContent = "";
    place.appendChild(line);
  }

  // Above the page and not over it, so that it hides nothing. Once closed, it stays away until the browser or the app is
  // opened anew.
  function warn() {
    var KEY = "whispmind-old-browser";
    try {
      if (sessionStorage.getItem(KEY)) return;
    } catch (e) {
      // Storage blocked: it is said on every page.
    }
    var lang = language();
    var line = document.createElement("div");
    var text = document.createElement("span");
    var close = document.createElement("button");
    line.lang = lang;
    line.dir = lang === "ar" ? "rtl" : "ltr";
    line.setAttribute("role", "status");
    line.style.cssText = "padding: 4px 12px; background: #fff3c4; color: #1f1f1f; font: 14px/1.4 sans-serif";
    text.textContent = TEXT[lang][2 + which()] + " ";
    close.type = "button";
    close.style.cssText = "min-height: 32px; padding: 0 10px; border: 1px solid #1f1f1f; border-radius: 6px; background: #ffffff; color: #1f1f1f; font: inherit";
    close.textContent = TEXT[lang][4];
    close.onclick = function () {
      line.parentNode.removeChild(line);
      try {
        sessionStorage.setItem(KEY, "closed");
      } catch (e) {
        // As above.
      }
    };
    line.appendChild(text);
    line.appendChild(close);
    document.body.insertBefore(line, document.body.firstChild);
  }

  // The app's page, or the opening picture of the list of servers.
  function place() {
    return document.getElementById("root") || document.getElementById("splash");
  }

  window.addEventListener(
    "error",
    function (event) {
      if (event.target && event.target.nodeName === "SCRIPT") missing = true;
      else if (!started()) stumbled = stumbled || /SyntaxError/.test(event.message);
      // It started, then met something that this browser lacks, and React took away all that it had drawn.
      else if (old && place() && !place().firstChild) say(place());
    },
    true,
  );

  document.addEventListener("DOMContentLoaded", function () {
    if (!started() && !missing && (old || stumbled) && place()) say(place());
    // The list of servers has colours that every browser knows.
    else if (started() && old && document.getElementById("root")) warn();
  });
})();
