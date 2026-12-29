// Links to other websites open in the phone's browser. Given to every page of the window in the Android app (lib.rs):
// its web view has no tabs, so that what would open one takes the place of the page, in a window without an address bar.
//
// Nothing changes on a page until the app (android/Links.kt) has said that it is one of a server in the person's list. So
// the pages of a sign-in service that a server leads to (SSO, Google) stay as they are. And only what would open a tab is
// taken up here: the way to such a service, and back from it, goes on in the window.
(() => {
  if (window.top !== window) return;
  const app = (Object.getOwnPropertyDescriptor(window, "whispmindLinks") || {}).value;
  // A web view that is too old for it: links open in the window, as before.
  if (!app) return;

  /** What the app may open: the address of another website, or of a mail. Else nothing. */
  const outside = (address) => {
    try {
      const url = new URL(address, document.baseURI);
      return ["http:", "https:", "mailto:"].includes(url.protocol) && url.origin !== location.origin ? url.href : "";
    } catch {
      return "";
    }
  };
  const isNewTab = (name) => String(name || "").toLowerCase() === "_blank";
  const linkOf = (event) => event.composedPath().find((node) => node.localName === "a" && node.href && typeof node.href === "string");

  function follow(event, link) {
    // The page did something else with it, or it is text that is being edited, where a link isn't followed.
    if (event.defaultPrevented || link.isContentEditable) return;
    const address = outside(link.href);
    // The web view itself can do nothing with the address of a mail, wherever it would open.
    if (!address || !(isNewTab(link.target) || address.startsWith("mailto:"))) return;
    event.preventDefault();
    app.postMessage(address);
  }

  function begin() {
    const open = window.open;
    window.open = function (address = "", name = "_blank", ...rest) {
      if (!isNewTab(name || "_blank")) return open.call(window, address, name, ...rest);
      const away = outside(address);
      if (away) app.postMessage(away);
      // An empty tab, to be led somewhere later: there is none, as in a browser that blocks it.
      else if (address && String(address) !== "about:blank") return open.call(window, address, name, ...rest);
      return null;
    };

    // Last of all, so that the page's own listeners come first.
    window.addEventListener("click", (event) => {
      const link = linkOf(event);
      if (link) follow(event, link);
    });
    // A listener of the page may keep the event from coming that far, as that of a link in a table does. Then it is looked
    // at as soon as that listener is through (a microtask), which is still before the web view follows the link. Not so for
    // a click that a script made: by then it is over (eventPhase is 0), and the link was followed.
    window.addEventListener(
      "click",
      (event) => {
        const link = linkOf(event);
        if (!link) return;
        const stop = event.stopPropagation;
        event.stopPropagation = () => {
          stop.call(event);
          queueMicrotask(() => event.eventPhase && follow(event, link));
        };
      },
      true,
    );
  }

  let begun = false;
  app.addEventListener("message", () => {
    if (begun) return;
    begun = true;
    begin();
  });
  // Whether this is a page of a server in the list. Asked once more when a finger comes down, should the app not have known
  // yet which page the window shows.
  const ask = () => void (begun || app.postMessage("ask"));
  ask();
  window.addEventListener("pointerdown", ask, true);
})();
