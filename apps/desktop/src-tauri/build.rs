use std::fs;

fn main() {
    // The app's version is the one in apps/desktop/package.json, as for the installers (tauri.conf.json), so that
    // releases bump a single number. Cargo.toml's own version is not used.
    println!("cargo:rerun-if-changed=../package.json");
    let package = fs::read_to_string("../package.json").expect("apps/desktop/package.json");
    let package: serde_json::Value = serde_json::from_str(&package).expect("package.json is JSON");
    let version = package["version"].as_str().expect("a version in package.json");
    println!("cargo:rustc-env=WHISPMIND_DESKTOP_VERSION={version}");
    // The app's own commands. Listed here, each one is refused to a page unless a capability allows it, and
    // capabilities/default.json allows them to the built-in launcher only: a page loaded from a server, in the same
    // window, can call none of them. Unlisted, Tauri would let every page call every command.
    let commands = &["launcher_state", "check_server", "add_server", "remove_server", "open_server", "open_local"];
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(commands)))
        .expect("failed to run tauri-build");
}
