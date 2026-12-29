//! Whispmind for Windows, macOS, Linux, Android, iPhone and iPad.
//!
//! The window first shows a small built-in page (`launcher/`) to pick or add a Whispmind server, then loads that
//! server's own web app: the interface, offline mode and updates all come from the server, as in a browser.
//! Pages loaded from a server get no access to the app's commands (see `capabilities/default.json` and `build.rs`).
//! "On this computer" runs that same server in the background, with its data in the app's folder (`local.rs`).
//! The Android build has no menu bar and no local server: it only connects to Whispmind servers, and gives their
//! pages a link back to the list of servers (`server_page_script`), the phone's own speech and its notifications
//! (`may_speak`), and the phone's browser for links to other websites (`may_lead_out`). The build for iPhone and iPad
//! does the same without speech and notifications (`ios.rs`).

mod i18n;
#[cfg(any(target_os = "ios", test))]
mod ios;
mod local;
#[cfg(desktop)]
mod menu;
mod opener;
mod probe;
mod profiles;
#[cfg(target_os = "linux")]
mod single_instance;

use std::sync::Mutex;

use tauri::webview::{NewWindowResponse, PageLoadEvent};
#[cfg(any(mobile, target_os = "macos"))]
use tauri::webview::{PermissionKind, PermissionResponse};
#[cfg(target_os = "android")]
use tauri::wry::prelude::{jboolean, JNIEnv, JObject, JString};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use profiles::{Profile, Profiles, Store};

pub struct AppState {
    store: Store,
    profiles: Mutex<Profiles>,
}

/// The address of the page in the window, from the moment it takes the place of the one before.
#[cfg(any(mobile, target_os = "macos"))]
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
    /// The launcher's language: "en", "fr", "de", "es", "it", "tr" or "ar".
    lang: &'static str,
    version: &'static str,
    /// Whether this build ships the local server.
    local_available: bool,
}

#[tauri::command]
fn launcher_state(app: AppHandle, state: State<'_, AppState>) -> LauncherState {
    let p = state.profiles.lock().unwrap();
    // The app was started by a notification: the launcher opens its server in the place of the last one.
    #[cfg(target_os = "android")]
    let pressed = pressed::waiting(&p);
    #[cfg(not(target_os = "android"))]
    let pressed = None;
    LauncherState {
        profiles: p.sorted(),
        last: pressed.or_else(|| p.last.clone()),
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
        "Bu bilgisayarda · Whispmind",
        "على هذا الحاسوب · Whispmind",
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
fn remove_server(window: WebviewWindow, state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let mut p = state.profiles.lock().unwrap();
        p.remove(&id);
        save(&state, &p)?;
    }
    #[cfg(target_os = "android")]
    tell_activity(&window, "serversChanged");
    let _ = window;
    Ok(())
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
    #[cfg(target_os = "android")]
    let url = pressed::page_of(&profile).unwrap_or(url);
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

/// `tauri://localhost/` on macOS, Linux, iPhone and iPad, `http://tauri.localhost/` on Windows and Android.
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

/// Given to every page of the window in the apps for phones, which have no menu bar. On a server's page it adds
/// `window.whispmindApp.switchServer()`, which leads to the list of servers; the web app shows "Switch server" when
/// it is there. Only a link: like the rest of a server's page, it can call none of the app's commands.
/// `speech` and `notices` hand on what android/Speech.kt and android/Notices.kt add to the page, if the web view is new
/// enough for it. Being there gives a page nothing yet: the app looks at who asks each time (`may_speak`). `notices` is
/// named in any case, so that the web app can tell an old web view from an old app. The app for iPhone and iPad (`ios`) has
/// neither, and says so by its name: there is nothing to update.
#[cfg(any(mobile, test))]
fn server_page_script(launcher: &Url, ios: bool) -> String {
    let picker = launcher.join("index.html?choose=1").expect("static url");
    let json = |text: &str| serde_json::to_string(text).expect("text is always valid JSON");
    let adds = if ios { r#"system: "ios""# } else { "speech, notices" };
    // Not in a frame: a page can show other sites in it.
    format!(
        r#"(() => {{
  if (window.top !== window) return;
  if (location.origin === {origin}) return;
  const speech = (Object.getOwnPropertyDescriptor(window, "whispmindSpeech") || {{}}).value;
  const notices = (Object.getOwnPropertyDescriptor(window, "whispmindNotices") || {{}}).value;
  Object.defineProperty(window, "whispmindApp", {{
    value: Object.freeze({{ switchServer: () => location.assign({picker}), {adds} }}),
  }});
}})();"#,
        // Not `Url::origin`: see `same_place`.
        origin = json(&launcher[..url::Position::BeforePath]),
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
#[cfg(any(mobile, target_os = "macos", test))]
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

/// Whether a page may use what the phone itself has: its speech recognition and voices (android/Speech.kt) and its
/// notifications (android/Notices.kt). One that may have the microphone, but for HTTPS. `origin` is that of the main
/// frame that asks and `shown` the address in the window, both from the web view and not from the page.
#[cfg(any(target_os = "android", test))]
fn may_speak(origin: &str, shown: &str, profiles: &Profiles, local_port: Option<u16>) -> bool {
    let (Ok(origin), Ok(shown)) = (Url::parse(origin), Url::parse(shown)) else { return false };
    // The web view asks the server's own rule for the microphone, a header (permissions-policy in apps/server/src/app.ts):
    // none for the pages that anybody can open. Here nobody would. The web app takes an address in capitals for the same.
    let first = shown.path_segments().and_then(|mut parts| parts.next()).unwrap_or_default().to_ascii_lowercase();
    let open_to_all = matches!(first.as_str(), "p" | "f" | "form" | "oauth") || first.contains('%');
    same_place(&origin, &shown) && may_listen(&shown, profiles, local_port) && !open_to_all
}

/// Whether what a page would open in a new tab goes to the phone's browser (links.js, android/Links.kt, ios.rs): on every page of a
/// server the person added, also on one that anybody can open. `origin` and `shown` as for `may_speak`.
#[cfg(any(mobile, test))]
fn may_lead_out(origin: &str, shown: &str, profiles: &Profiles, local_port: Option<u16>) -> bool {
    let (Ok(origin), Ok(shown)) = (Url::parse(origin), Url::parse(shown)) else { return false };
    same_place(&origin, &shown) && may_listen(&shown, profiles, local_port)
}

/// The app, for what the activity asks of it by itself.
#[cfg(target_os = "android")]
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();

/// What decides about a page: `may_speak` or `may_lead_out`.
#[cfg(target_os = "android")]
type Rule = fn(&str, &str, &Profiles, Option<u16>) -> bool;

/// The question that the activity's side asks at every message of a page.
#[cfg(target_os = "android")]
fn may_ask<'a>(env: &mut JNIEnv<'a>, origin: &JString<'a>, shown: &JString<'a>, rule: Rule) -> bool {
    let (Some(app), Ok(origin)) = (APP.get(), env.get_string(origin).map(String::from)) else { return false };
    let Ok(shown) = env.get_string(shown).map(String::from) else { return false };
    let local_port = app.state::<local::Local>().port();
    let state = app.state::<AppState>();
    let profiles = state.profiles.lock().unwrap();
    rule(&origin, &shown, &profiles, local_port)
}

/// `Speech.maySpeak` of android/Speech.kt.
#[cfg(target_os = "android")]
#[no_mangle]
extern "system" fn Java_app_whispmind_android_Speech_maySpeak<'a>(
    mut env: JNIEnv<'a>,
    _speech: JObject<'a>,
    origin: JString<'a>,
    shown: JString<'a>,
) -> jboolean {
    may_ask(&mut env, &origin, &shown, may_speak).into()
}

/// `Notices.mayAsk` of android/Notices.kt.
#[cfg(target_os = "android")]
#[no_mangle]
extern "system" fn Java_app_whispmind_android_Notices_mayAsk<'a>(
    mut env: JNIEnv<'a>,
    _notices: JObject<'a>,
    origin: JString<'a>,
    shown: JString<'a>,
) -> jboolean {
    may_ask(&mut env, &origin, &shown, may_speak).into()
}

/// `Links.mayOpen` of android/Links.kt.
#[cfg(target_os = "android")]
#[no_mangle]
extern "system" fn Java_app_whispmind_android_Links_mayOpen<'a>(
    mut env: JNIEnv<'a>,
    _links: JObject<'a>,
    origin: JString<'a>,
    shown: JString<'a>,
) -> jboolean {
    may_ask(&mut env, &origin, &shown, may_lead_out).into()
}

/// `MainActivity.knowsServer`: whether an origin is that of a server in the list, by the rule for its pages.
#[cfg(target_os = "android")]
#[no_mangle]
extern "system" fn Java_app_whispmind_android_MainActivity_knowsServer<'a>(
    mut env: JNIEnv<'a>,
    _activity: JObject<'a>,
    origin: JString<'a>,
) -> jboolean {
    may_ask(&mut env, &origin, &origin, may_speak).into()
}

/// `MainActivity.openPage`: a notification was pressed. Its page opens in the window, or, when the app is only starting,
/// once the launcher asks what to open.
#[cfg(target_os = "android")]
#[no_mangle]
extern "system" fn Java_app_whispmind_android_MainActivity_openPage<'a>(mut env: JNIEnv<'a>, _activity: JObject<'a>, address: JString<'a>) {
    let Some(address) = env.get_string(&address).ok().and_then(|a| Url::parse(&String::from(a)).ok()) else { return };
    pressed::open(address);
}

/// The page of the notification that was pressed last, until it opens.
#[cfg(any(target_os = "android", test))]
mod pressed {
    use super::*;

    static PAGE: Mutex<Option<Url>> = Mutex::new(None);

    fn is_of(page: &Url, server: &Profile) -> bool {
        may_speak(page.as_str(), page.as_str(), &Profiles { profiles: vec![server.clone()], last: None }, None)
    }

    /// The server in the list that `page` is of.
    fn server_of(page: &Url, profiles: &Profiles) -> Option<String> {
        profiles.profiles.iter().find(|p| is_of(page, p)).map(|p| p.id.clone())
    }

    /// The server whose page waits for the launcher.
    pub fn waiting(profiles: &Profiles) -> Option<String> {
        PAGE.lock().unwrap().as_ref().and_then(|page| server_of(page, profiles))
    }

    /// The page that waits, when it is of the server that is being opened. It waits no longer in any case.
    pub fn page_of(server: &Profile) -> Option<Url> {
        PAGE.lock().unwrap().take().filter(|page| is_of(page, server))
    }

    #[cfg(target_os = "android")]
    pub fn open(page: Url) {
        *PAGE.lock().unwrap() = Some(page.clone());
        // Nothing is shown yet: the launcher is about to load.
        let Some(app) = APP.get() else { return };
        let shown = app.state::<Shown>().0.lock().unwrap().clone();
        let (Some(window), Some(_)) = (app.get_webview_window(MAIN), shown) else { return };
        let state = app.state::<AppState>();
        let mut profiles = state.profiles.lock().unwrap();
        let Some(id) = server_of(&page, &profiles) else { return };
        profiles.touch(&id);
        let _ = save(&state, &profiles);
        drop(profiles);
        PAGE.lock().unwrap().take();
        let _ = window.navigate(page);
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn a_pressed_notification_opens_its_page_once_and_only_of_a_server_in_the_list() {
            let mut profiles = Profiles::default();
            let work = profiles.upsert("Work", "https://work.example.org", None, false);
            let home = profiles.upsert("Home", "http://192.168.1.20:3000", None, false);
            let press = |page: &str| *PAGE.lock().unwrap() = Some(page.parse().unwrap());
            let opens = |server: &Profile| page_of(server).map(String::from);

            press("http://192.168.1.20:3000/page/1?comment=2");
            assert_eq!(waiting(&profiles).as_ref(), Some(&home.id));
            assert_eq!(opens(&home).as_deref(), Some("http://192.168.1.20:3000/page/1?comment=2"));
            assert_eq!((waiting(&profiles), opens(&home)), (None, None));

            // Another server was chosen meanwhile: the page doesn't come up later either.
            press("http://192.168.1.20:3000/page/1");
            assert_eq!((opens(&work), opens(&home)), (None, None));

            for page in ["https://other.example/page/1", "https://work.example.org:8443/page/1", "https://work.example.org/oauth/authorize"]
            {
                press(page);
                assert_eq!((waiting(&profiles), opens(&work)), (None, None), "{page}");
            }
        }
    }
}

/// Calls a method of the activity that takes and gives nothing (android/MainActivity.kt).
#[cfg(target_os = "android")]
fn tell_activity(window: &WebviewWindow, method: &'static str) {
    let _ = window.with_webview(move |webview| {
        webview.jni_handle().exec(move |env, activity, _| {
            if !activity.is_null() && env.call_method(activity, method, "()V", &[]).is_err() {
                // Left in place, it would end the app at the next call into Android.
                let _ = env.exception_clear();
            }
        });
    });
}

/// Answers a page that asks for the microphone. On Android and Apple's systems the web view asks nobody: once the system lets the
/// app listen, every page in the window could, also one that a link in somebody's page led to. Windows asks the person
/// for each site itself, and Linux refuses every page.
#[cfg(any(mobile, target_os = "macos"))]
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
    let opens = app.clone();
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()));
    // Android gives the app's one window the whole screen.
    #[cfg(desktop)]
    let builder = builder.title("Whispmind").inner_size(1280.0, 840.0).min_inner_size(400.0, 500.0).center();
    // Without a menu bar, the web app itself offers to switch servers.
    #[cfg(mobile)]
    let builder = builder.initialization_script(server_page_script(&launcher_url(app), cfg!(target_os = "ios")));
    #[cfg(target_os = "android")]
    let builder = builder.initialization_script(include_str!("links.js"));
    #[cfg(target_os = "ios")]
    let builder = ios::prepare(app, builder);
    #[cfg(any(mobile, target_os = "macos"))]
    let builder = builder.on_permission_request(answer_request);
    builder
        // On Windows, the webview's native drag and drop handler (made to receive dropped files) takes every drag,
        // so the page's HTML5 drag and drop never starts: blocks, sidebar pages, board cards... could not be moved.
        // Without it, dropped files reach the page as in a browser. Nothing here listens to Tauri's drop events.
        .disable_drag_drop_handler()
        // Links that open a new tab (external links, files, "open in a new tab") go to the default browser. The web views of
        // phones tell of no new window: see links.js.
        .on_new_window(move |url, _features| {
            if matches!(url.scheme(), "http" | "https" | "mailto") {
                opener::open_url(&opens, url.as_str());
            }
            NewWindowResponse::Deny
        })
        .on_page_load(move |window, payload| {
            #[cfg(any(mobile, target_os = "macos"))]
            if payload.event() == PageLoadEvent::Started {
                *handle.state::<Shown>().0.lock().unwrap() = Some(payload.url().clone());
                #[cfg(target_os = "android")]
                {
                    // Ends the listening and the reading of the page that was in the window.
                    tell_activity(&window, "pageLeft");
                    if is_launcher(&handle, payload.url()) {
                        tell_activity(&window, "serversChanged");
                    }
                }
                #[cfg(target_os = "ios")]
                ios::page_shown(&window, payload.url());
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

/// Brings the open window to the front, for a second launch.
#[cfg(desktop)]
fn show_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // A second launch brings the open window to the front instead of starting another app. Not on phones, which run
    // one window per app and keep its size themselves.
    #[cfg(target_os = "linux")]
    let builder = builder.plugin(single_instance::init(show_window));
    #[cfg(any(windows, target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_window(app)));
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_window_state::Builder::default().build());
    #[cfg(any(windows, target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_opener::init());
    // Without the plugin's own script, which would hold up a link that opens a new tab before links.js sees it, and then ask
    // for a command that no page may call.
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build());
    builder
        .invoke_handler(tauri::generate_handler![launcher_state, check_server, add_server, remove_server, open_server, open_local])
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            let store = Store::new(&dir);
            let profiles = store.load();
            app.manage(AppState { store, profiles: Mutex::new(profiles) });
            app.manage(local::Local::default());
            #[cfg(any(mobile, target_os = "macos"))]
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
        let script = server_page_script(&"http://tauri.localhost/".parse().unwrap(), false);
        assert_eq!(text_after(&script, "location.origin === "), "http://tauri.localhost");
        assert_eq!(text_after(&script, "location.assign("), "http://tauri.localhost/index.html?choose=1");
        assert_eq!(script.matches("://").count(), 2, "another address in {script}");
        for part in [
            "\"whispmindApp\"",
            "Object.freeze({ switchServer: ",
            "(Object.getOwnPropertyDescriptor(window, \"whispmindSpeech\") || {}).value",
            "(Object.getOwnPropertyDescriptor(window, \"whispmindNotices\") || {}).value",
            ", speech, notices })",
        ] {
            assert!(script.contains(part), "no {part} in {script}");
        }
    }

    /// There the web app would otherwise look for speech and notifications of a phone, and say that something is too old.
    #[test]
    fn the_script_for_iphones_names_the_system_and_nothing_that_is_not_there() {
        let script = server_page_script(&"tauri://localhost/".parse().unwrap(), true);
        assert_eq!(text_after(&script, "location.origin === "), "tauri://localhost");
        assert_eq!(text_after(&script, "location.assign("), "tauri://localhost/index.html?choose=1");
        assert!(script.contains(r#", system: "ios" })"#), "{script}");
        assert!(!script.contains("speech, notices"), "{script}");
    }

    #[test]
    fn the_script_does_nothing_on_the_launcher_and_in_a_frame() {
        let script = server_page_script(&"http://tauri.localhost/".parse().unwrap(), false);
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

    #[test]
    fn links_lead_to_the_browser_from_the_pages_of_a_server_and_from_no_other() {
        let mut profiles = Profiles::default();
        profiles.upsert("Home", "https://notes.example.org", None, false);
        profiles.upsert("Old", "http://192.168.1.20:3000", None, false);
        let may = |origin: &str, shown: &str| may_lead_out(origin, shown, &profiles, None);
        for (origin, shown) in [
            ("https://notes.example.org", "https://notes.example.org/page/1?x=2#y"),
            ("http://192.168.1.20:3000", "http://192.168.1.20:3000/"),
            // Also what anybody can open.
            ("https://notes.example.org", "https://notes.example.org/p/abc"),
            ("https://notes.example.org", "https://notes.example.org/form/abc"),
        ] {
            assert!(may(origin, shown), "{origin} {shown}");
        }
        for (origin, shown) in [
            // The sign-in of another service in the window, and the app's own list of servers.
            ("https://login.example.com", "https://login.example.com/authorize?x=1"),
            ("http://tauri.localhost", "http://tauri.localhost/index.html?choose=1"),
            ("https://login.example.com", "https://notes.example.org/"),
            ("https://notes.example.org", "https://login.example.com/"),
            ("null", "https://notes.example.org/"),
            ("https://notes.example.org", ""),
        ] {
            assert!(!may(origin, shown), "{origin} {shown}");
        }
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
