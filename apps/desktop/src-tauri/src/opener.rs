//! Opens links and folders in the system's own programs.
//!
//! On Linux with the crate `open` itself, which tauri-plugin-opener calls in the same way there: the plugin brings zbus 5
//! for a function that the app doesn't use (see Cargo.toml). Everywhere else with the plugin.

use tauri::AppHandle;

/// Opens an address in the default browser, or in the program that the system has for it. A failure is not reported:
/// there is nothing more to try.
pub fn open_url(app: &AppHandle, url: &str) {
    #[cfg(target_os = "linux")]
    let _ = (app, open::that_detached(url));
    #[cfg(not(target_os = "linux"))]
    let _ = tauri_plugin_opener::OpenerExt::opener(app).open_url(url, None::<&str>);
}

/// Opens a folder in the system's file manager.
#[cfg(desktop)] // only the menu bar opens one
pub fn open_folder(app: &AppHandle, folder: &std::path::Path) {
    #[cfg(target_os = "linux")]
    let _ = (app, open::that_detached(folder));
    #[cfg(not(target_os = "linux"))]
    let _ = tauri_plugin_opener::OpenerExt::opener(app).open_path(folder.to_string_lossy(), None::<&str>);
}
