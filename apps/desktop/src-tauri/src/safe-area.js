// Keeps the pages in the app for iPhone and iPad clear of the clock, the camera and the bar at the bottom of the screen.
//
// Whispmind's pages ask for the whole screen (viewport-fit=cover) and leave room at the bottom by themselves, but none at the
// top: on the home screen, iOS keeps that free. In the web view of an app it doesn't. Without the request, WebKit lays the page
// out between the two and carries its colour on behind them (setOpaque in ios.rs).
(() => {
  if (window.top !== window) return;
  const look = () => {
    for (const meta of document.querySelectorAll('meta[name="viewport"]')) {
      const asked = meta.getAttribute("content") || "";
      const kept = asked.split(",").filter((part) => !/^\s*viewport-fit\s*=/i.test(part));
      if (kept.length < asked.split(",").length) meta.setAttribute("content", kept.join(","));
    }
  };
  // The page is only being read: as soon as the line is there, before anything is drawn.
  const watch = new MutationObserver(look);
  watch.observe(document, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => {
    look();
    watch.disconnect();
  });
})();
