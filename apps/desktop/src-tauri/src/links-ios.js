// The way from the page of a server to the app for iPhone and iPad, which links.js uses. On Android the web view puts such
// an object on the page; here this script does, and the app gives it only to the pages of the servers in the person's list
// (ios.rs). So the question whether this is one of them is answered at once.
//
// An address is handed over as one that begins with "whispmind-link:". The app takes it and stops the web view from going
// there, so the page stays. The app puts what tells this page from a frame of another site in it in the place of KEY.
(() => {
  const key = "KEY";
  // Come back to by a swipe, the page still has it.
  const there = Object.getOwnPropertyDescriptor(window, "whispmindLinks");
  if (window.top !== window || (there && !there.configurable)) return;
  const listeners = [];
  Object.defineProperty(window, "whispmindLinks", {
    value: Object.freeze({
      // This web view does nothing at all with what would open a tab, also within the server.
      tabs: false,
      addEventListener: (_type, listener) => void listeners.push(listener),
      postMessage(message) {
        if (message === "ask") for (const listener of listeners) listener();
        else location.assign(`whispmind-link:open?key=${encodeURIComponent(key)}&url=${encodeURIComponent(message)}`);
      },
    }),
  });
})();
