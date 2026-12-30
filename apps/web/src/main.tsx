// First of all, moves what this browser saved under the names used before the rename, before anything reads them.
import "./lib/storage-migration";
// Sets the interface language before anything renders.
import "./lib/i18n";
// And the instance's name, which texts say instead of "Whispmind".
import "./lib/branding";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "./lib/session";
import { App } from "./App";
import "./index.css";

import { initTheme } from "./lib/theme";
import { installDragGuard } from "./lib/dragGuard";
import { installDragScroll } from "./lib/dragScroll";
import { watchPresses } from "./lib/mobile";
import { watchFields } from "./lib/direction";
import { watchHistory } from "./lib/leaving";
import { startStartupLog } from "./lib/startupLog";
import { EditorView } from "@tiptap/pm/view";
import { provideView } from "./buttons/valueMode";

initTheme();
// A link of the app dropped where nothing takes it must not make the browser load it (and reload the app).
installDragGuard();
// What is dragged near the top or bottom of a page scrolls it.
installDragScroll();
// Notes whether a finger, a mouse or a key was pressed last: after a tap, a menu or a block must not bring up the keyboard.
watchPresses();
// Fields take the direction of what is typed in them.
watchFields();
// Before the router listens: it must not hear of a step back that would take unsaved changes away until that is agreed to.
watchHistory();
// Notes how the app started (opened, reloaded, back after being unloaded), shown in My account › Diagnostics.
startStartupLog();
// Fields whose values stand as names are small editors (buttons/ValueField.tsx).
provideView(EditorView);

// Makes the app installable on phones and computers (production builds only: in development, Vite serves the code).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

// Requests are sent even when the browser says it is offline: the service worker then answers
// from its offline copy, and changes are queued (see lib/offline.ts).
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, networkMode: "always" }, mutations: { networkMode: "always" } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SessionProvider>
          <App />
        </SessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

// The last thing here: old-browser.js says that the browser is too old where this wasn't reached.
document.documentElement.dataset.started = "";
