//! What the app for iPhone and iPad adds to its web view, WebKit's, which has no tabs, no address bar and no button to go
//! back, and tells the app of no new window:
//!   - links to other websites open in Safari, and mail addresses in the mail app (`links.js`, as on Android);
//!   - a swipe from the edge of the screen goes back, from a file or a sign-in elsewhere, and to the list of servers;
//!   - the page stays clear of the clock and of the bar at the bottom (`safe-area.js`);
//!   - files go into the app's folder, which the Files app shows.
//!
//! A page gets no command of the app for it. What it hands over is an address that begins with `whispmind-link:`, which
//! the app takes out of the way of the web view (`handed`).

use std::path::{Path, PathBuf};

use tauri::Url;
#[cfg(target_os = "ios")]
use tauri::{webview::DownloadEvent, AppHandle, Manager, WebviewWindow, WebviewWindowBuilder};

/// The beginning of the address with which a page hands over another one. No page loads from it.
const SCHEME: &str = "whispmind-link";

/// The address that a page hands to the app, to be opened outside of it. `key` is what the app gave the page itself: the web
/// view doesn't say which frame asks, and the frame of another site doesn't have it.
fn handed(asked: &Url, key: &str) -> Option<Url> {
    if asked.scheme() != SCHEME {
        return None;
    }
    let value = |name: &str| asked.query_pairs().find(|(n, _)| n == name).map(|(_, value)| value.into_owned());
    if value("key").as_deref() != Some(key) {
        return None;
    }
    // Nothing else: an address could reach into the device or start any app.
    Url::parse(&value("url")?).ok().filter(|url| matches!(url.scheme(), "http" | "https" | "mailto"))
}

/// What a page of a server in the list runs: links-ios.js, with this app's key, then links.js.
fn links_script(key: &str) -> String {
    let key = serde_json::to_string(key).expect("text is always valid JSON");
    format!("{}\n{}", include_str!("links-ios.js").replace("\"KEY\"", &key), include_str!("links.js"))
}

/// Where a file called `name` goes in `folder`: an existing one stays, and the new one gets a number.
fn free_place(folder: &Path, name: &Path, exists: impl Fn(&Path) -> bool) -> PathBuf {
    let stem = name.file_stem().unwrap_or_default().to_string_lossy();
    let ending = name.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let mut place = folder.join(name);
    let mut number = 1;
    while exists(&place) {
        place = folder.join(format!("{stem} ({number}){ending}"));
        number += 1;
    }
    place
}

/// The address at which the Files app shows a folder of this app.
fn in_files(folder: &Path) -> Option<String> {
    let folder = Url::from_directory_path(folder).ok()?;
    Some(format!("shareddocuments{}", &folder[url::Position::AfterScheme..]))
}

#[cfg(target_os = "ios")]
fn key() -> &'static str {
    static KEY: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    KEY.get_or_init(|| uuid::Uuid::new_v4().to_string())
}

/// Whether the page at `shown` is one of a server the person added.
#[cfg(target_os = "ios")]
fn is_of_a_server(app: &AppHandle, shown: &Url) -> bool {
    let state = app.state::<crate::AppState>();
    let profiles = state.profiles.lock().unwrap();
    crate::may_lead_out(shown.as_str(), shown.as_str(), &profiles, None)
}

#[cfg(target_os = "ios")]
fn shows_a_server(app: &AppHandle) -> bool {
    let shown = app.state::<crate::Shown>().0.lock().unwrap().clone();
    shown.is_some_and(|page| is_of_a_server(app, &page))
}

/// Opens an address outside the app. Not on the thread that asks, which is the one that draws: the call waits for an answer.
#[cfg(target_os = "ios")]
fn open_outside(app: &AppHandle, address: String) {
    let app = app.clone();
    std::thread::spawn(move || crate::opener::open_url(&app, &address));
}

#[cfg(target_os = "ios")]
type Builder<'a> = WebviewWindowBuilder<'a, tauri::Wry, AppHandle>;

#[cfg(target_os = "ios")]
pub fn prepare<'a>(app: &AppHandle, builder: Builder<'a>) -> Builder<'a> {
    let (asks, saves) = (app.clone(), app.clone());
    builder
        .initialization_script(include_str!("safe-area.js"))
        .on_navigation(move |url| {
            if url.scheme() != SCHEME {
                return true;
            }
            if let Some(to) = handed(url, key()).filter(|_| shows_a_server(&asks)) {
                open_outside(&asks, to.into());
            }
            false
        })
        .on_download(move |_, event| save(&saves, event))
}

/// Puts a file into the app's folder, and shows that in the Files app when it is there: nothing else would say so.
#[cfg(target_os = "ios")]
fn save(app: &AppHandle, event: DownloadEvent<'_>) -> bool {
    let Ok(folder) = app.path().document_dir() else { return false };
    match event {
        DownloadEvent::Requested { destination, .. } => {
            let Some(name) = destination.file_name().map(PathBuf::from).filter(|_| shows_a_server(app)) else { return false };
            let _ = std::fs::create_dir_all(&folder);
            *destination = free_place(&folder, &name, Path::exists);
        }
        DownloadEvent::Finished { success: true, .. } => {
            if let Some(address) = in_files(&folder) {
                open_outside(app, address);
            }
        }
        _ => {}
    }
    true
}

/// A page has taken the place of the one before.
#[cfg(target_os = "ios")]
pub fn page_shown(window: &WebviewWindow, page: &Url) {
    // wry offers it for macOS only.
    let _ = window.with_webview(|webview| {
        let view = webview.inner().cast::<objc2::runtime::AnyObject>();
        if !view.is_null() {
            // SAFETY: it is the window's WKWebView, which knows these messages, and Tauri runs this on the main thread.
            unsafe {
                let () = objc2::msg_send![view, setAllowsBackForwardNavigationGestures: true];
                // wry makes it see-through, so that no white flashes up before the first page. Left like that, the room
                // around a page (safe-area.js) would be white or black, as the system is, whatever colour the page has.
                let () = objc2::msg_send![view, setOpaque: true];
            }
        }
    });
    // Other pages get no script: a sign-in service in the window stays as it is.
    if is_of_a_server(window.app_handle(), page) {
        let _ = window.eval(links_script(key()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_hands_over_websites_and_mail_addresses_with_the_key_and_nothing_else() {
        let hand = |asked: &str| handed(&asked.parse().unwrap(), "k1").map(String::from);
        for (asked, opens) in [
            (
                "whispmind-link:open?key=k1&url=https%3A%2F%2Fpool.example%2Fhours%3Fday%3D1%26x%3D2%23y",
                "https://pool.example/hours?day=1&x=2#y",
            ),
            ("whispmind-link:open?key=k1&url=http%3A%2F%2F192.168.1.30%2F", "http://192.168.1.30/"),
            ("whispmind-link:open?key=k1&url=mailto%3Adesk%40hotel.example", "mailto:desk@hotel.example"),
        ] {
            assert_eq!(hand(asked).as_deref(), Some(opens));
        }
        for asked in [
            // Without the key, or with another: a frame of the page.
            "whispmind-link:open?url=https%3A%2F%2Fpool.example%2F",
            "whispmind-link:open?key=&url=https%3A%2F%2Fpool.example%2F",
            "whispmind-link:open?key=k2&url=https%3A%2F%2Fpool.example%2F",
            // What could reach into the device or start an app.
            "whispmind-link:open?key=k1&url=file%3A%2F%2F%2Fetc%2Fhosts",
            "whispmind-link:open?key=k1&url=tel%3A123",
            "whispmind-link:open?key=k1&url=shareddocuments%3A%2F%2F%2F",
            "whispmind-link:open?key=k1&url=javascript%3Aalert(1)",
            "whispmind-link:open?key=k1&url=pool",
            "whispmind-link:open?key=k1",
            "https://notes.example.org/?key=k1&url=https%3A%2F%2Fpool.example%2F",
        ] {
            assert_eq!(hand(asked), None, "{asked}");
        }
    }

    #[test]
    fn the_scripts_for_links_name_the_key_and_the_same_scheme() {
        let script = links_script("k1");
        assert!(script.contains("const key = \"k1\";"), "{script}");
        assert!(!script.contains("\"KEY\""), "{script}");
        assert!(script.contains(&format!("`{SCHEME}:open?")), "{script}");
        // The way for addresses has to be there before what uses it.
        assert!(script.find("defineProperty(window, \"whispmindLinks\"").unwrap() < script.find("function follow").unwrap());
    }

    #[test]
    fn a_file_takes_the_place_of_no_other() {
        let folder = Path::new("/docs");
        let there = ["/docs/menu.pdf", "/docs/menu (1).pdf", "/docs/notes", "/docs/backup.tar.gz"];
        let place = |name: &str| free_place(folder, Path::new(name), |p| there.iter().any(|t| Path::new(t) == p));
        for (name, goes) in [
            ("rooms.csv", "/docs/rooms.csv"),
            ("menu.pdf", "/docs/menu (2).pdf"),
            ("notes", "/docs/notes (1)"),
            ("backup.tar.gz", "/docs/backup.tar (1).gz"),
        ] {
            assert_eq!(place(name), Path::new(goes), "{name}");
        }
    }

    #[cfg(unix)] // the path of the other systems is none of an iPhone
    #[test]
    fn the_files_app_is_led_to_the_folder() {
        assert_eq!(
            in_files(Path::new("/var/mobile/My App/Documents")).as_deref(),
            Some("shareddocuments:///var/mobile/My%20App/Documents/")
        );
    }
}
