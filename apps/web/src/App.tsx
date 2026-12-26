import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useComingBack, useSession } from "./lib/session";
import { SetupPage } from "./pages/SetupPage";
import { ForgotPasswordPage, ResetPasswordPage } from "./pages/PasswordPages";
import { LoginPage } from "./pages/LoginPage";
import { InvitePage } from "./pages/InvitePage";
import { AppShell } from "./components/AppShell";
import { AuthCard } from "./components/ui";
import { GuestHomePage, HomePage } from "./pages/HomePage";
import { AdminPage } from "./pages/AdminPage";
import { SetupAssistantPage } from "./pages/SetupAssistant";
import { PagePage } from "./pages/PagePage";
import { WorkspacePage } from "./pages/WorkspacePage";
import { TrashPage } from "./pages/TrashPage";
import { RemindersPage } from "./pages/RemindersPage";
import { CapturePage } from "./components/QuickCapture";
import { PublicPage } from "./pages/PublicPage";
import { domainSiteToken } from "./lib/site";
import { AccountPage } from "./pages/AccountPage";
import { OauthAuthorizePage } from "./pages/OauthAuthorizePage";
import { PublicFormPage } from "./pages/PublicFormPage";
import { DatabaseFormPage } from "./pages/DatabaseFormPage";
import { t } from "@whispmind/shared";
import { LibraryPage } from "./pages/LibraryPage";
import { SyncPage } from "./pages/SyncPage";
import { TasksPage } from "./tasks/TasksPage";
import { lazy, Suspense, useRef } from "react";
import { askedFor } from "./lib/askedFor";

// The graph (and its layout code) loads only when opened.
const GraphPage = lazy(() => import("./pages/GraphPage").then((m) => ({ default: m.GraphPage })));
// So do routines: the list and the dialog of one routine are not part of the first load.
const RoutinesPage = lazy(() => import("./routines/RoutinesPage").then((m) => ({ default: m.RoutinesPage })));

export function App() {
  const location = useLocation();
  // Public links work for everyone, signed in or not.
  // So are forms opened from their public link.
  if (location.pathname.startsWith("/f/")) {
    return (
      <Routes>
        <Route path="/f/:token" element={<PublicFormPage />} />
      </Routes>
    );
  }
  // And the public forms of databases.
  if (location.pathname.startsWith("/form/")) {
    return (
      <Routes>
        <Route path="/form/:token" element={<DatabaseFormPage />} />
      </Routes>
    );
  }
  // A mini-site on a domain of its own: that domain only shows the site.
  if (domainSiteToken() && !location.pathname.startsWith("/p/")) {
    return (
      <Routes>
        <Route path="/" element={<PublicPage />} />
        <Route path="/:pageId" element={<PublicPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }
  if (location.pathname.startsWith("/p/")) {
    return (
      <Routes>
        <Route path="/p/:token" element={<PublicPage />} />
        <Route path="/p/:token/:pageId" element={<PublicPage />} />
      </Routes>
    );
  }
  return <PrivateApp />;
}

/** The server can't be asked who is signed in. That is asked again by itself (lib/session.tsx), and the address stays. */
function ServerAway() {
  return (
    <AuthCard title={t("sync.error.unreachable")}>
      <p role="status" className="text-center text-sm text-neutral-500">
        {t("editor.reconnecting")}
      </p>
    </AuthCard>
  );
}

function PrivateApp() {
  const { user, needsSetup, loading, away, signedOut } = useSession();
  useComingBack();
  const location = useLocation();
  // The entry of the history that was open last while somebody was signed in.
  const lastOpen = useRef("");
  if (user) lastOpen.current = location.key;
  // Whether this tab has shown the first setup.
  const setUpHere = useRef(false);
  if (needsSetup) setUpHere.current = true;
  if (away) return <ServerAway />;
  if (loading) return <div className="flex h-full items-center justify-center text-sm text-neutral-500">{t("common.loading")}</div>;

  if (needsSetup) {
    return (
      <Routes>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    );
  }

  if (!user) {
    // Signing in leads back to the page that was asked for, or that was open when the sign-in ended by itself: not to the
    // one somebody signed out on, as the next to sign in may be another person.
    const left = signedOut && location.key === lastOpen.current;
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route path="/forgot" element={<ForgotPasswordPage />} />
        <Route path="/reset/:token" element={<ResetPasswordPage />} />
        <Route path="*" element={<Navigate to="/login" replace state={left ? null : { from: location.pathname + location.search + location.hash }} />} />
      </Routes>
    );
  }

  return (
    <Routes>
      {/* Just signed in. Only this leads on from there: a second step from the sign-in page itself could come before it or after it. */}
      <Route path="/login" element={<Navigate to={askedFor(location.state)} replace />} />
      {/* So it is after the first setup: the setup assistant comes next. */}
      {setUpHere.current && <Route path="/setup" element={<Navigate to="/admin/setup" replace />} />}
      <Route path="/oauth/authorize" element={<OauthAuthorizePage />} />
      {/* The setup assistant takes the whole screen, without the sidebar. */}
      {user.role === "admin" && <Route path="/admin/setup" element={<SetupAssistantPage />} />}
      <Route element={<AppShell />}>
        <Route index element={user.role === "guest" ? <GuestHomePage /> : <HomePage />} />
        <Route path="/page/:id" element={<PagePage />} />
        <Route path="/workspace/:id" element={<WorkspacePage />} />
        <Route path="/trash" element={<TrashPage />} />
        <Route path="/pages" element={<LibraryPage />} />
        <Route
          path="/graph"
          element={
            <Suspense fallback={null}>
              <GraphPage />
            </Suspense>
          }
        />
        <Route path="/reminders" element={<RemindersPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        {/* /routines, /routines/new and /routines/:id are one page with or without a routine open over it. Not for guests. */}
        {user.role !== "guest" && (
          <Route
            path="/routines/:routineId?"
            element={
              <Suspense fallback={null}>
                <RoutinesPage />
              </Suspense>
            }
          />
        )}
        <Route path="/capture" element={<CapturePage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/sync" element={<SyncPage />} />
        {user.role === "admin" && <Route path="/admin/:section?" element={<AdminPage />} />}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
