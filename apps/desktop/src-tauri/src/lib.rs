//! Whispmind for Windows, macOS, Linux and Android.
//!
//! The window first shows a small built-in page (`launcher/`) to pick or add a Whispmind server, then loads that
//! server's own web app: the interface, offline mode and updates all come from the server, as in a browser.
//! Pages loaded from a server get no access to the app's commands (see `capabilities/default.json` and `build.rs`).
//! "On this computer" runs that same server in the background, with its data in the app's folder (`local.rs`).
//! The Android build has no menu bar and no local server: it only connects to Whispmind servers, and gives their
//! pages a link back to the list of servers (`server_page_script`) and the phone's own speech (`may_speak`).

mod i18n;
mod local;
#[cfg(desktop)]
mod menu;
mod probe;
mod profiles;

use std::sync::Mutex;

use tauri::webview::{NewWindowResponse, PageLoadEvent};
#[cfg(any(target_os = "android", target_os = "macos"))]
use tauri::webview::{PermissionKind, PermissionResponse};
#[cfg(target_os = "android")]
use tauri::wry::prelude::{jboolean, JNIEnv, JObject, JString};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

use profiles::{Profile, Profiles, Store};

pub struct AppState {
    store: Store,
    profiles: Mutex<Profiles>,
}

/// The address of the page in the window, from the moment it takes the place of the one before.
#[cfg(any(target_os = "android", target_os = "macos"))]
#[derive(Default)]
struct Shown(Mutex<Option<Url>>);

pub(crate) const MAIN: &str = "main";

/// `Profiles::last` when the local space was opened last.
const LOCAL: &str = "local";

fn save(state: &AppState, profiles: &Profiles) -> Result<(), String> {
    state.store.save(profiles)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LauncherState {
    profiles: Vec<Profile>,
    last: Option<String>,
    /// The launcher's language: "en", "fr", "de", "es" or "it".
    lang: &'static str,
    version: &'static str,
    /// Whether this build ships the local server.
    local_available: bool,
}

#[tauri::command]
fn launcher_state(app: AppHandle, state: State<'_, AppState>) -> LauncherState {
    let p = state.profiles.lock().unwrap();
    LauncherState {
        profiles: p.sorted(),
        last: p.last.clone(),
        lang: i18n::lang().code(),
        version: env!("WHISPMIND_DESKTOP_VERSION"),
        local_available: local::available(&app),
    }
}

/// Starts the local server if needed, signs in and shows the local space.
#[tauri::command]
async fn open_local(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    local: State<'_, local::Local>,
) -> Result<(), String> {
    let (port, token) = local.ensure_started(&app).await?;
    let url = local::sign_in_url(port, &token).await?;
    {
        let mut p = state.profiles.lock().unwrap();
        p.last = Some(LOCAL.into());
        save(&state, &p)?;
    }
    let _ = window.set_title(i18n::tr([
        "On this computer · Whispmind",
        "Sur cet ordinateur · Whispmind",
        "Auf diesem Computer · Whispmind",
        "En este ordenador · Whispmind",
        "Su questo computer · Whispmind",
    ]));
    window.navigate(Url::parse(&url).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

#[tauri::command]
async fn check_server(url: String) -> Result<probe::ProbeOk, probe::ProbeError> {
    probe::probe(&url).await
}

/// Checks the server again, then saves it if it is still at the address given. Returns the saved profile.
#[tauri::command]
async fn add_server(state: State<'_, AppState>, url: String, name: String) -> Result<Profile, probe::ProbeError> {
    let ok = probe::probe_again(&url).await?;
    let mut p = state.profiles.lock().unwrap();
    let profile = p.upsert(&name, &ok.url, ok.version, ok.unverified);
    save(&state, &p).map_err(|e| probe::ProbeError { code: "save_failed", detail: Some(e) })?;
    Ok(profile)
}

#[tauri::command]
fn remove_server(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut p = state.profiles.lock().unwrap();
    p.remove(&id);
    save(&state, &p)
}

/// Loads the server's web app in the window.
#[tauri::command]
fn open_server(window: WebviewWindow, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let profile = {
        let mut p = state.profiles.lock().unwrap();
        let profile = p.touch(&id).ok_or("unknown")?;
        save(&state, &p)?;
        profile
    };
    let url = Url::parse(&profile.url).map_err(|e| e.to_string())?;
    let _ = window.set_title(&format!("{} · Whispmind", profile.name));
    window.navigate(url).map_err(|e| e.to_string())
}

/// Back to the server picker. `?choose` keeps it from reopening the last server by itself.
#[cfg(desktop)] // from the menu bar; on Android, the back button or Switch server leads there
pub(crate) fn show_launcher(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN) else { return };
    let _ = window.set_title("Whispmind");
    if let Ok(url) = launcher_url(app).join("index.html?choose=1") {
        let _ = window.navigate(url);
    }
}

/// `tauri://localhost/` on macOS and Linux, `http://tauri.localhost/` on Windows and Android.
fn launcher_url<R: tauri::Runtime>(app: &AppHandle<R>) -> Url {
    let _ = app;
    #[cfg(any(windows, target_os = "android"))]
    let base = "http://tauri.localhost/";
    #[cfg(not(any(windows, target_os = "android")))]
    let base = "tauri://localhost/";
    if cfg!(dev) {
        if let Some(dev) = app.config().build.dev_url.clone() {
            return dev;
        }
    }
    Url::parse(base).expect("static url")
}

/// Given to every page of the window in the Android app, which has no menu bar. On a server's page it adds
/// `window.whispmindApp.switchServer()`, which leads to the list of servers; the web app shows "Switch server" when
/// it is there. Only a link: like the rest of a server's page, it can call none of the app's commands.
/// `speech` hands on what android/Speech.kt adds to the page, if the web view is new enough for it. Being there gives a
/// page nothing yet: the app looks at who asks each time (`may_speak`).
#[cfg(any(mobile, test))]
fn server_page_script(launcher: &Url) -> String {
    let picker = launcher.join("index.html?choose=1").expect("static url");
    let json = |text: &str| serde_json::to_string(text).expect("text is always valid JSON");
    // Not in a frame: a page can show other sites in it.
    format!(
        r#"(() => {{
  if (window.top !== window) return;
  if (location.origin === {origin}) return;
  const speech = (Object.getOwnPropertyDescriptor(window, "whispmindSpeech") || {{}}).value;
  Object.defineProperty(window, "whispmindApp", {{
    value: Object.freeze({{ switchServer: () => location.assign({picker}), speech }}),
  }});
}})();"#,
        origin = json(&launcher.origin().ascii_serialization()),
        picker = json(picker.as_str()),
    )
}

fn is_launcher(app: &AppHandle, url: &Url) -> bool {
    same_place(url, &launcher_url(app))
}

/// Same scheme, host and port. Not `Url::origin`: that of a `tauri://` address (macOS and Linux) equals no other, not
/// even its own.
fn same_place(a: &Url, b: &Url) -> bool {
    a.scheme() == b.scheme() && a.host_str() == b.host_str() && a.port_or_known_default() == b.port_or_known_default()
}

/// Whether `page` may have the microphone: only a page of a server the person added, or of the space on this computer,
/// whose server listens at `local_port`.
#[cfg(any(target_os = "android", target_os = "macos", test))]
fn may_listen(page: &Url, profiles: &Profiles, local_port: Option<u16>) -> bool {
    let is_at = |address: &str| {
        Url::parse(address).is_ok_and(|saved| {
            // A server saved without HTTPS that got it later leads there: still the host the person added.
            let now_https = saved.scheme() == "http" && page.scheme() == "https" && saved.host_str() == page.host_str();
            same_place(&saved, page) || now_https
        })
    };
    profiles.profiles.iter().any(|p| is_at(&p.url)) || local_port.is_some_and(|port| is_at(&format!("http://127.0.0.1:{port}")))
}

/// Whether a page may listen and read aloud with what the phone itself has (android/Speech.kt): one that may have the
/// microphone, but for HTTPS. `origin` is that of the main frame that asks and `shown` the address in the window, both
/// from the web view and not from the page.
#[cfg(any(target_os = "android", test))]
fn may_speak(origin: &str, shown: &str, profiles: &Profiles, local_port: Option<u16>) -> bool {
    let (Ok(origin), Ok(shown)) = (Url::parse(origin), Url::parse(shown)) else { return false };
    // The web view asks the server's own rule for the microphone, a header (permissions-policy in apps/server/src/app.ts):
    // none for the pages that anybody can open. Here nobody would. The web app takes an address in capitals for the same.
    let first = shown.path_segments().and_then(|mut parts| parts.next()).unwrap_or_default().to_ascii_lowercase();
    let open_to_all = matches!(first.as_str(), "p" | "f" | "form" | "oauth") || first.contains('%');
    same_place(&origin, &shown) && may_listen(&shown, profiles, local_port) && !open_to_all
}

/// The app, for what the activity asks of it by itself.
#[cfg(target_os = "android")]
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();

/// `Speech.maySpeak` of android/Speech.kt, which asks at every message of a page.
#[cfg(target_os = "android")]
#[no_mangle]
extern "system" fn Java_app_whispmind_android_Speech_maySpeak<'a>(
    mut env: JNIEnv<'a>,
    _speech: JObject<'a>,
    origin: JString<'a>,
    shown: JString<'a>,
) -> jboolean {
    let (Some(app), Ok(origin)) = (APP.get(), env.get_string(&origin).map(String::from)) else { return 0 };
    let Ok(shown) = env.get_string(&shown).map(String::from) else { return 0 };
    let local_port = app.state::<local::Local>().port();
    let state = app.state::<AppState>();
    let profiles = state.profiles.lock().unwrap();
    may_speak(&origin, &shown, &profiles, local_port).into()
}

/// Ends the listening and the reading of the page that was in the window: `MainActivity.pageLeft`.
#[cfg(target_os = "android")]
fn page_left(window: &WebviewWindow) {
    let _ = window.with_webview(|webview| {
        webview.jni_handle().exec(|env, activity, _| {
            if !activity.is_null() && env.call_method(activity, "pageLeft", "()V", &[]).is_err() {
                // Left in place, it would end the app at the next call into Android.
                let _ = env.exception_clear();
            }
        });
    });
}

/// Answers a page that asks for the microphone. On Android and macOS the web view asks nobody: once the system lets the
/// app listen, every page in the window could, also one that a link in somebody's page led to. Windows asks the person
/// for each site itself, and Linux refuses every page.
#[cfg(any(target_os = "android", target_os = "macos"))]
fn answer_request(webview: tauri::Webview, kind: PermissionKind) -> PermissionResponse {
    if kind != PermissionKind::Microphone {
        return PermissionResponse::Default;
    }
    // Not `webview.url()`: on Android it waits for the thread this runs on.
    let shown = webview.state::<Shown>().0.lock().unwrap().clone();
    let local_port = webview.state::<local::Local>().port();
    let state = webview.state::<AppState>();
    let profiles = state.profiles.lock().unwrap();
    if shown.is_some_and(|page| may_listen(&page, &profiles, local_port)) {
        // The system still asks the person, the first time.
        PermissionResponse::Allow
    } else {
        PermissionResponse::Deny
    }
}

fn create_main_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let handle = app.clone();
    let opener = app.clone();
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()));
    // Android gives the app's one window the whole screen.
    #[cfg(desktop)]
    let builder = builder.title("Whispmind").inner_size(1280.0, 840.0).min_inner_size(400.0, 500.0).center();
    // Without a menu bar, the web app itself offers to switch servers.
    #[cfg(mobile)]
    let builder = builder.initialization_script(server_page_script(&launcher_url(app)));
    #[cfg(any(target_os = "android", target_os = "macos"))]
    let builder = builder.on_permission_request(answer_request);
    builder
        // On Windows, the webview's native drag and drop handler (made to receive dropped files) takes every drag,
        // so the page's HTML5 drag and drop never starts: blocks, sidebar pages, board cards... could not be moved.
        // Without it, dropped files reach the page as in a browser. Nothing here listens to Tauri's drop events.
        .disable_drag_drop_handler()
        // Links that open a new tab (external links, files, "open in a new tab") go to the default browser.
        .on_new_window(move |url, _features| {
            if matches!(url.scheme(), "http" | "https" | "mailto") {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        })
        .on_page_load(move |window, payload| {
            #[cfg(any(target_os = "android", target_os = "macos"))]
            if payload.event() == PageLoadEvent::Started {
                *handle.state::<Shown>().0.lock().unwrap() = Some(payload.url().clone());
                #[cfg(target_os = "android")]
                page_left(&window);
            }
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            let on_server = !is_launcher(&handle, payload.url());
            #[cfg(desktop)]
            menu::set_server_items(&handle, on_server);
            if !on_server {
                let _ = window.set_title("Whispmind");
            }
        })
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Android runs one window per app and keeps its size itself.
    #[cfg(desktop)]
    let builder = builder
        // A second launch brings the open window to the front instead of starting another app.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window(MAIN) {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build());
    builder
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![launcher_state, check_server, add_server, remove_server, open_server, open_local])
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            let store = Store::new(&dir);
            let profiles = store.load();
            app.manage(AppState { store, profiles: Mutex::new(profiles) });
            app.manage(local::Local::default());
            #[cfg(any(target_os = "android", target_os = "macos"))]
            app.manage(Shown::default());
            #[cfg(target_os = "android")]
            let _ = APP.set(app.handle().clone());
            #[cfg(desktop)]
            {
                app.set_menu(menu::build(app.handle())?)?;
                app.on_menu_event(menu::handle);
            }
            create_main_window(app.handle())?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Whispmind")
        .run(|app, event| {
            // Quitting closes the local server's database cleanly.
            if let tauri::RunEvent::Exit = event {
                app.state::<local::Local>().stop();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, MockRuntime, INVOKE_KEY};
    use tauri::webview::InvokeRequest;

    /// Calls `check_server` with an empty address from a page at `url`. The command answers `invalid_url` itself;
    /// Tauri answers with a message of its own when the page may not call it.
    fn check_server_from(window: &WebviewWindow<MockRuntime>, url: &str) -> serde_json::Value {
        let request = InvokeRequest {
            cmd: "check_server".into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: url.parse().unwrap(),
            body: InvokeBody::Json(serde_json::json!({ "url": "" })),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.into(),
        };
        get_ipc_response(window, request).expect_err("an empty address is never accepted")
    }

    /// The first JSON value after `mark` in the script.
    fn text_after(script: &str, mark: &str) -> String {
        let (_, rest) = script.split_once(mark).unwrap_or_else(|| panic!("no {mark} in {script}"));
        serde_json::Deserializer::from_str(rest).into_iter::<String>().next().unwrap().unwrap()
    }

    #[test]
    fn the_script_of_a_servers_page_names_the_list_of_servers() {
        let script = server_page_script(&"http://tauri.localhost/".parse().unwrap());
        assert_eq!(text_after(&script, "location.origin === "), "http://tauri.localhost");
        assert_eq!(text_after(&script, "location.assign("), "http://tauri.localhost/index.html?choose=1");
        assert_eq!(script.matches("://").count(), 2, "another address in {script}");
        for part in [
            "\"whispmindApp\"",
            "Object.freeze({ switchServer: ",
            "(Object.getOwnPropertyDescriptor(window, \"whispmindSpeech\") || {}).value",
            ", speech })",
        ] {
            assert!(script.contains(part), "no {part} in {script}");
        }
    }

    #[test]
    fn the_script_does_nothing_on_the_launcher_and_in_a_frame() {
        let script = server_page_script(&"http://tauri.localhost/".parse().unwrap());
        let at = |part: &str| script.find(part).unwrap_or_else(|| panic!("no {part} in {script}"));
        let defines = at("Object.defineProperty");
        assert!(at("if (window.top !== window) return;") < defines);
        assert!(at("if (location.origin === \"http://tauri.localhost\") return;") < defines);
    }

    #[test]
    fn the_launcher_is_told_from_a_server_on_every_system() {
        let same = |a: &str, b: &str| same_place(&a.parse().unwrap(), &b.parse().unwrap());
        // macOS and Linux.
        assert!(same("tauri://localhost/", "tauri://localhost/index.html?choose=1"));
        assert!(!same("tauri://localhost/", "https://notes.example.org/"));
        // Windows and Android.
        let launcher = "http://tauri.localhost/";
        assert!(same(launcher, launcher));
        assert!(same(launcher, "http://tauri.localhost/index.html?choose=1"));
        assert!(!same(launcher, "https://notes.example.org/"));
        assert!(!same(launcher, "http://tauri.localhost:8080/"));
        assert!(!same(launcher, "https://tauri.localhost/"));
    }

    #[test]
    fn only_a_server_of_the_list_and_the_local_space_may_have_the_microphone() {
        let mut profiles = Profiles::default();
        profiles.upsert("Home", "https://notes.example.org", None, false);
        profiles.upsert("Old", "http://192.168.1.20:3000", None, false);
        let may = |page: &str| may_listen(&page.parse().unwrap(), &profiles, Some(41234));
        for page in [
            "https://notes.example.org/p/1?x=2#y",
            "http://192.168.1.20:3000/",
            // The same host, by now with HTTPS.
            "https://192.168.1.20/",
            "https://192.168.1.20:8443/p/1",
            "http://127.0.0.1:41234/",
        ] {
            assert!(may(page), "{page}");
        }
        for page in [
            "https://other.example/",
            "https://notes.example.org.other.example/",
            "https://www.notes.example.org/",
            "https://notes.example.org:8443/",
            "http://notes.example.org/",
            "http://192.168.1.20/",
            "http://127.0.0.1:41235/",
            "http://tauri.localhost/",
            "tauri://localhost/",
            "about:blank",
            "data:text/html,https://notes.example.org",
        ] {
            assert!(!may(page), "{page}");
        }
        assert!(!may_listen(&"http://127.0.0.1:41234/".parse().unwrap(), &profiles, None));
        assert!(!may_listen(&"https://notes.example.org/".parse().unwrap(), &Profiles::default(), None));
    }

    #[test]
    fn the_phones_speech_is_for_the_pages_that_may_have_the_microphone_but_for_https() {
        let mut profiles = Profiles::default();
        profiles.upsert("Home", "https://notes.example.org", None, false);
        profiles.upsert("Old", "http://192.168.1.20:3000", None, false);
        let may = |origin: &str, shown: &str| may_speak(origin, shown, &profiles, None);
        for (origin, shown) in [
            ("https://notes.example.org", "https://notes.example.org/page/1?x=2#y"),
            ("http://192.168.1.20:3000", "http://192.168.1.20:3000/"),
            ("http://192.168.1.20:3000", "http://192.168.1.20:3000/pages"),
            ("https://192.168.1.20", "https://192.168.1.20/page/1"),
        ] {
            assert!(may(origin, shown), "{origin} {shown}");
        }
        for (origin, shown) in [
            // A website that a link led to, and the app's own list of servers.
            ("https://other.example", "https://other.example/"),
            ("http://tauri.localhost", "http://tauri.localhost/index.html?choose=1"),
            // The page that asks is not the one shown, or the other way round.
            ("https://other.example", "https://notes.example.org/"),
            ("https://notes.example.org", "https://other.example/"),
            ("http://notes.example.org", "https://notes.example.org/"),
            ("http://192.168.1.20:3000", "http://192.168.1.20/"),
            // A frame without an origin of its own, and no page at all.
            ("null", "https://notes.example.org/"),
            ("", "https://notes.example.org/"),
            ("https://notes.example.org", ""),
            ("https://notes.example.org", "about:blank"),
            // What anybody can open, however it is written.
            ("https://notes.example.org", "https://notes.example.org/p/abc"),
            ("https://notes.example.org", "https://notes.example.org/P/abc/1"),
            ("https://notes.example.org", "https://notes.example.org/%70/abc"),
            ("https://notes.example.org", "https://notes.example.org/x/../f/abc"),
            ("https://notes.example.org", "https://notes.example.org/form/abc"),
            ("https://notes.example.org", "https://notes.example.org/oauth/authorize?x=1"),
        ] {
            assert!(!may(origin, shown), "{origin} {shown}");
        }
        assert!(!may_speak("https://notes.example.org", "https://notes.example.org/", &Profiles::default(), None));
    }

    /// The app's real capabilities (build.rs, capabilities/default.json): only the launcher calls the commands.
    #[test]
    fn only_the_launcher_calls_the_commands() {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![check_server])
            .build(tauri::generate_context!())
            .expect("the app builds");
        let main = WebviewWindowBuilder::new(&app, MAIN, WebviewUrl::default()).build().unwrap();
        let other = WebviewWindowBuilder::new(&app, "other", WebviewUrl::default()).build().unwrap();
        let launcher = launcher_url(app.handle());

        assert_eq!(check_server_from(&main, launcher.as_str())["code"], "invalid_url");
        // A server's pages, loaded in the same window, and the launcher in any other window, are refused.
        for refused in [
            check_server_from(&main, "https://notes.example.org/"),
            check_server_from(&main, "http://192.168.1.20:3000/"),
            check_server_from(&main, "http://localhost:41234/"),
            check_server_from(&other, launcher.as_str()),
        ] {
            assert!(refused.is_string(), "expected a refusal, got {refused}");
        }
    }
}
