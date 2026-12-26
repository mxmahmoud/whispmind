// Says in one sentence that this browser is too old, where the page would stay blank without a word: a browser from before
// the build's target (docs/DESKTOP.md, "The oldest web view") doesn't understand the app's scripts. So this one is written
// for browsers of any age (eslint.config.mjs holds it to that), and is a file of its own, as the content security policy
// allows no script inside the page. vite.config.ts puts it before the app's script.
//
// A browser that works never shows it, however slow the connection: nothing here goes by time. The app's script says when it
// has started (data-started, at the end of main.tsx). "DOMContentLoaded" waits for that script. If it was run by then
// without getting there, and it wasn't the connection that failed, the browser couldn't run it.
//
// The Android app's list of servers has the same file beside it (apps/desktop/launcher): keep the two alike.
(function () {
  // [an Android app with a web view, a browser]
  var TEXT = {
    en: [
      "This app can't start because Android System WebView, the part of Android that shows its pages, is too old: update it and Chrome in the Play Store, then open the app again.",
      "This page can't open because this browser is too old: update it or use another one, then open the page again.",
    ],
    fr: [
      "Cette application ne peut pas démarrer, car Android System WebView, la partie d'Android qui affiche ses pages, est trop ancienne : mettez-la à jour, ainsi que Chrome, dans le Play Store, puis rouvrez l'application.",
      "Cette page ne peut pas s'ouvrir, car ce navigateur est trop ancien : mettez-le à jour ou utilisez-en un autre, puis rouvrez la page.",
    ],
    de: [
      "Diese App kann nicht starten, weil Android System WebView, der Teil von Android, der ihre Seiten anzeigt, zu alt ist: Aktualisiere es und Chrome im Play Store und öffne die App dann neu.",
      "Diese Seite lässt sich nicht öffnen, weil dieser Browser zu alt ist: Aktualisiere ihn oder nimm einen anderen und öffne die Seite dann neu.",
    ],
    es: [
      "Esta aplicación no puede iniciarse porque Android System WebView, la parte de Android que muestra sus páginas, es demasiado antigua: actualízala, junto con Chrome, en Play Store y vuelve a abrir la aplicación.",
      "Esta página no puede abrirse porque este navegador es demasiado antiguo: actualízalo o usa otro y vuelve a abrir la página.",
    ],
    it: [
      "Questa app non può avviarsi perché Android System WebView, la parte di Android che mostra le sue pagine, è troppo vecchia: aggiornala, insieme a Chrome, nel Play Store, poi riapri l'app.",
      "Questa pagina non può aprirsi perché questo browser è troppo vecchio: aggiornalo o usane un altro, poi riapri la pagina.",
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

  function say(place) {
    var lang = language();
    var line = document.createElement("p");
    line.lang = lang;
    line.setAttribute("role", "alert");
    line.style.cssText = "max-width: 30em; margin: 20vh auto 0; padding: 0 20px; font: 18px/1.5 sans-serif";
    // "wv": the web view of an Android app.
    line.textContent = TEXT[lang][/; wv\)/.test(navigator.userAgent) ? 0 : 1];
    place.textContent = "";
    place.appendChild(line);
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
  });
})();
