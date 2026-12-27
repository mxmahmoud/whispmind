//! One app at a time on Linux: a second launch brings the open window to the front and ends.
//!
//! The app that starts first takes a name on the session's D-Bus. A second one finds it taken and calls its owner. The
//! names are those of tauri-plugin-single-instance, which does this on Windows and macOS and did it here up to 6.3.3, so
//! that apps from before and after see each other. The plugin itself still needs zbus 5 (see Cargo.toml).

use std::time::Duration;

use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Manager, Wry};
use tokio::time::timeout;
use zbus::connection::Builder;
use zbus::fdo::{self, RequestNameFlags};
use zbus::{interface, Connection};

/// How long the bus, and then the app that is open, may take for each answer.
const PATIENCE: Duration = Duration::from_secs(5);

/// What a launch finds.
#[derive(Debug)]
enum Found {
    /// No other app: the name is this one's for as long as the connection lives.
    Nobody(Connection),
    /// Another app, which has brought its window to the front.
    Shown,
    /// Something that has the name and doesn't answer.
    Silent,
    /// Nothing that could be asked, and why.
    Unknown(String),
}

/// What the app offers on the bus.
struct Window<F>(F);

#[interface(name = "org.SingleInstance.DBus")]
impl<F: Fn() + Send + Sync + 'static> Window<F> {
    /// Every program of the session can call this. So what it sends, the arguments and the folder of a second launch, is
    /// not looked at: a call shows the window and does nothing else.
    fn execute_callback(&self, _arguments: Vec<String>, _folder: String) {
        (self.0)();
    }
}

/// The name on the bus and the path of the object there, as the plugin makes them.
fn address(identifier: &str) -> (String, String) {
    let name = format!("{identifier}.SingleInstance");
    let path = format!("/{}", name.replace('.', "/").replace('-', "_"));
    (name, path)
}

/// Looks for an open app and has it show its window, or takes the name for this one, whose window `show` shows.
async fn look(bus: Builder<'_>, identifier: &str, patience: Duration, show: impl Fn() + Send + Sync + 'static) -> Found {
    let (name, path) = address(identifier);
    let connection = match timeout(patience, bus.serve_at(path.as_str(), Window(show)).build()).await {
        Ok(Ok(connection)) => connection,
        Ok(Err(e)) => return Found::Unknown(e.to_string()),
        Err(_) => return Found::Unknown("the session bus does not answer".into()),
    };
    // More than once: the open app may end between the two questions, and the name is free then.
    for _ in 0..3 {
        match timeout(patience, connection.request_name_with_flags(name.as_str(), RequestNameFlags::DO_NOT_QUEUE)).await {
            Ok(Ok(_)) => return Found::Nobody(connection),
            Ok(Err(zbus::Error::NameTaken)) => {}
            Ok(Err(e)) => return Found::Unknown(e.to_string()),
            Err(_) => return Found::Unknown("the session bus does not answer".into()),
        }
        // The method takes arguments and a folder. No version of the app looks at them, so they stay empty.
        let nothing = (Vec::<String>::new(), "");
        let call = connection.call_method(Some(name.as_str()), path.as_str(), Some("org.SingleInstance.DBus"), "ExecuteCallback", &nothing);
        match timeout(patience, call).await {
            Ok(Ok(_)) => return Found::Shown,
            Ok(Err(zbus::Error::FDO(e)))
                if matches!(*e, fdo::Error::ServiceUnknown(_) | fdo::Error::NameHasNoOwner(_) | fdo::Error::NoReply(_)) => {}
            // It answers, but doesn't know the method: another program has the name.
            Ok(Err(e)) => return Found::Unknown(e.to_string()),
            Err(_) => return Found::Silent,
        }
    }
    Found::Unknown("the name on the session bus keeps changing hands".into())
}

/// Held by the app until it ends: the name goes with the connection.
struct Name(#[allow(dead_code)] Connection);

/// The first plugin of the app: a second launch ends in here, before it has touched anything of the first one's.
pub fn init(show: fn(&AppHandle)) -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("single-instance")
        .setup(move |app, _| {
            let handle = app.clone();
            let search = look(Builder::session(), &app.config().identifier, PATIENCE, move || show(&handle));
            match tauri::async_runtime::block_on(search) {
                Found::Nobody(connection) => {
                    app.manage(Name(connection));
                }
                Found::Shown => {
                    app.cleanup_before_exit();
                    std::process::exit(0);
                }
                // Not a second app beside it: "On this computer" would run two servers on the same data, and the second
                // one would move to another port for good, away from the web app's session and offline data.
                Found::Silent => {
                    eprintln!("Whispmind is already open, but doesn't answer. Close it, then start it again.");
                    app.cleanup_before_exit();
                    std::process::exit(1);
                }
                // Without a bus there is no way to find another app, and no reason to keep this one from starting.
                Found::Unknown(why) => eprintln!("Whispmind starts without looking for an open window: {why}"),
            }
            Ok(())
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::os::unix::net::UnixListener;
    use std::process::{Child, Command, Stdio};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use zbus::object_server::Interface;

    const APP: &str = "app.whispmind.desktop";
    const SHORT: Duration = Duration::from_millis(500);

    /// A session bus of the test's own. dbus-daemon comes with the libraries that the app is built with.
    struct Bus {
        daemon: Child,
        address: String,
    }

    impl Bus {
        fn start() -> Self {
            let mut daemon = Command::new("dbus-daemon")
                .args(["--session", "--nofork", "--print-address"])
                .stdout(Stdio::piped())
                .spawn()
                .expect("dbus-daemon is installed");
            let mut address = String::new();
            BufReader::new(daemon.stdout.take().unwrap()).read_line(&mut address).unwrap();
            Self { daemon, address: address.trim().into() }
        }

        fn builder(&self) -> Builder<'static> {
            Builder::address(self.address.as_str())
        }

        /// Starts an app that counts how often it shows its window.
        async fn launch(&self) -> (Found, Arc<AtomicUsize>) {
            let shown = Arc::new(AtomicUsize::new(0));
            let count = shown.clone();
            let found = look(self.builder(), APP, SHORT, move || {
                count.fetch_add(1, Ordering::SeqCst);
            });
            (found.await, shown)
        }
    }

    impl Drop for Bus {
        fn drop(&mut self) {
            let _ = self.daemon.kill();
            let _ = self.daemon.wait();
        }
    }

    #[test]
    fn the_names_are_those_of_the_plugin() {
        let of = |identifier: &str| address(identifier);
        assert_eq!(of(APP), ("app.whispmind.desktop.SingleInstance".into(), "/app/whispmind/desktop/SingleInstance".into()));
        assert_eq!(of("org.my-app"), ("org.my-app.SingleInstance".into(), "/org/my_app/SingleInstance".into()));
        assert_eq!(Window::<fn()>::name(), "org.SingleInstance.DBus");
        // The app's identifier is still the one that the versions with the plugin have.
        let config: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(config["identifier"], APP);
    }

    #[tokio::test]
    async fn without_a_bus_that_answers_the_app_starts() {
        let start = |address: String| async move { look(Builder::address(address.as_str()), APP, SHORT, || ()).await };
        let folder = std::env::temp_dir().join(format!("whispmind-bus-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&folder).unwrap();
        let path = folder.join("bus");
        let address = format!("unix:path={}", path.display());
        assert!(matches!(start(address.clone()).await, Found::Unknown(_)), "nothing there");
        assert!(matches!(start("no address".into()).await, Found::Unknown(_)), "not an address");
        let _listener = UnixListener::bind(&path).unwrap();
        assert!(matches!(start(address).await, Found::Unknown(_)), "takes the connection and says nothing");
        let _ = std::fs::remove_dir_all(folder);
    }

    #[tokio::test]
    async fn a_second_launch_shows_the_window_of_the_first() {
        let bus = Bus::start();
        let (first, shown) = bus.launch().await;
        assert!(matches!(first, Found::Nobody(_)), "{first:?}");
        for times in 1..=2 {
            let (second, own) = bus.launch().await;
            assert!(matches!(second, Found::Shown), "{second:?}");
            assert_eq!((shown.load(Ordering::SeqCst), own.load(Ordering::SeqCst)), (times, 0));
        }
        // Once it has ended, the next launch is the first again.
        drop(first);
        let (next, _) = bus.launch().await;
        assert!(matches!(next, Found::Nobody(_)), "{next:?}");
    }

    #[tokio::test]
    async fn a_second_launch_with_the_plugin_shows_the_window_too() {
        let bus = Bus::start();
        let (_first, shown) = bus.launch().await;
        let plugin = bus.builder().build().await.unwrap();
        let sent = (vec!["/usr/bin/whispmind", "--flag"], "/home/ana");
        let (name, path) = address(APP);
        plugin.call_method(Some(name), path, Some("org.SingleInstance.DBus"), "ExecuteCallback", &sent).await.unwrap();
        assert_eq!(shown.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn no_second_app_starts_beside_one_that_does_not_answer() {
        let bus = Bus::start();
        // It has the name, and nothing that answers calls.
        let _first = bus.builder().name(address(APP).0).build().await.unwrap();
        let (second, _) = bus.launch().await;
        assert!(matches!(second, Found::Silent), "{second:?}");
    }

    #[tokio::test]
    async fn another_program_with_the_name_does_not_keep_the_app_from_starting() {
        let bus = Bus::start();
        let _other = bus.builder().serve_at("/other", Window(|| ())).name(address(APP).0).build().await.unwrap();
        let (found, _) = bus.launch().await;
        assert!(matches!(found, Found::Unknown(_)), "{found:?}");
    }
}
