//! The menu bar: switching servers, editing shortcuts (needed on macOS for copy and paste), zoom and reload.

use std::sync::Mutex;

use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemKind, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Manager, Wry};

use crate::i18n::tr;
use crate::{local, opener, show_launcher, MAIN};

static ZOOM: Mutex<f64> = Mutex::new(1.0);

const SWITCH: &str = "switch-server";
const PLUGINS_FOLDER: &str = "plugins-folder";
const RELOAD: &str = "reload";
const ZOOM_IN: &str = "zoom-in";
const ZOOM_OUT: &str = "zoom-out";
const ZOOM_RESET: &str = "zoom-reset";
const DEVTOOLS: &str = "devtools";
const QUIT: &str = "quit";

/// Items that only make sense while a server is open.
const SERVER_ITEMS: [&str; 2] = [SWITCH, RELOAD];

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let switch = MenuItem::with_id(
        app,
        SWITCH,
        tr([
            "Switch server…",
            "Changer de serveur…",
            "Server wechseln…",
            "Cambiar de servidor…",
            "Cambia server…",
            "Sunucu değiştir…",
            "تغيير الخادم…",
        ]),
        false,
        Some("CmdOrCtrl+Shift+O"),
    )?;
    // The plugins of "On this computer": they are files of this computer, unlike a server's.
    let plugins_folder = MenuItem::with_id(
        app,
        PLUGINS_FOLDER,
        tr([
            "Open plugins folder",
            "Ouvrir le dossier des plugins",
            "Plugin-Ordner öffnen",
            "Abrir la carpeta de plugins",
            "Apri la cartella dei plugin",
            "Eklentiler klasörünü aç",
            "فتح مجلد المكوّنات الإضافية",
        ]),
        local::available(app),
        None::<&str>,
    )?;
    let reload = MenuItem::with_id(
        app,
        RELOAD,
        tr(["Reload", "Recharger", "Neu laden", "Recargar", "Ricarica", "Yeniden yükle", "إعادة التحميل"]),
        false,
        Some("CmdOrCtrl+R"),
    )?;
    let zoom_in = MenuItem::with_id(
        app,
        ZOOM_IN,
        tr(["Zoom in", "Zoom avant", "Vergrößern", "Ampliar", "Ingrandisci", "Yakınlaştır", "تكبير"]),
        true,
        Some("CmdOrCtrl+="),
    )?;
    let zoom_out = MenuItem::with_id(
        app,
        ZOOM_OUT,
        tr(["Zoom out", "Zoom arrière", "Verkleinern", "Reducir", "Riduci", "Uzaklaştır", "تصغير"]),
        true,
        Some("CmdOrCtrl+-"),
    )?;
    let zoom_reset = MenuItem::with_id(
        app,
        ZOOM_RESET,
        tr(["Actual size", "Taille réelle", "Originalgröße", "Tamaño real", "Dimensioni reali", "Gerçek boyut", "الحجم الفعلي"]),
        true,
        Some("CmdOrCtrl+0"),
    )?;

    let app_menu = Submenu::with_items(
        app,
        "Whispmind",
        true,
        &[
            &PredefinedMenuItem::about(
                app,
                Some(tr([
                    "About Whispmind",
                    "À propos de Whispmind",
                    "Über Whispmind",
                    "Acerca de Whispmind",
                    "Informazioni su Whispmind",
                    "Whispmind Hakkında",
                    "حول Whispmind",
                ])),
                None,
            )?,
            &PredefinedMenuItem::separator(app)?,
            &switch,
            &plugins_folder,
            &PredefinedMenuItem::separator(app)?,
            #[cfg(target_os = "macos")]
            &PredefinedMenuItem::hide(
                app,
                Some(tr([
                    "Hide Whispmind",
                    "Masquer Whispmind",
                    "Whispmind ausblenden",
                    "Ocultar Whispmind",
                    "Nascondi Whispmind",
                    "Whispmind'ı Gizle",
                    "إخفاء Whispmind",
                ])),
            )?,
            #[cfg(target_os = "macos")]
            &PredefinedMenuItem::hide_others(
                app,
                Some(tr([
                    "Hide Others",
                    "Masquer les autres",
                    "Andere ausblenden",
                    "Ocultar otros",
                    "Nascondi altre",
                    "Diğerlerini Gizle",
                    "إخفاء البقية",
                ])),
            )?,
            #[cfg(target_os = "macos")]
            &PredefinedMenuItem::separator(app)?,
            // Not the predefined item: it does nothing on Linux, and quitting must stop the local server.
            &MenuItem::with_id(app, QUIT, tr(["Quit", "Quitter", "Beenden", "Salir", "Esci", "Çık", "إنهاء"]), true, Some("CmdOrCtrl+Q"))?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        tr(["Edit", "Édition", "Bearbeiten", "Edición", "Modifica", "Düzen", "تحرير"]),
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(tr(["Undo", "Annuler", "Rückgängig", "Deshacer", "Annulla", "Geri Al", "تراجع"])))?,
            &PredefinedMenuItem::redo(app, Some(tr(["Redo", "Rétablir", "Wiederholen", "Rehacer", "Ripeti", "Yinele", "إعادة"])))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some(tr(["Cut", "Couper", "Ausschneiden", "Cortar", "Taglia", "Kes", "قص"])))?,
            &PredefinedMenuItem::copy(app, Some(tr(["Copy", "Copier", "Kopieren", "Copiar", "Copia", "Kopyala", "نسخ"])))?,
            &PredefinedMenuItem::paste(app, Some(tr(["Paste", "Coller", "Einfügen", "Pegar", "Incolla", "Yapıştır", "لصق"])))?,
            &PredefinedMenuItem::select_all(
                app,
                Some(tr([
                    "Select All",
                    "Tout sélectionner",
                    "Alles auswählen",
                    "Seleccionar todo",
                    "Seleziona tutto",
                    "Tümünü Seç",
                    "تحديد الكل",
                ])),
            )?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        tr(["View", "Affichage", "Ansicht", "Ver", "Vista", "Görünüm", "عرض"]),
        true,
        &[
            &reload,
            &PredefinedMenuItem::separator(app)?,
            &zoom_in,
            &zoom_out,
            &zoom_reset,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(
                app,
                Some(tr([
                    "Toggle Full Screen",
                    "Plein écran",
                    "Vollbild",
                    "Pantalla completa",
                    "Schermo intero",
                    "Tam Ekran",
                    "ملء الشاشة",
                ])),
            )?,
            #[cfg(debug_assertions)]
            &MenuItem::with_id(
                app,
                DEVTOOLS,
                tr([
                    "Developer tools",
                    "Outils de développement",
                    "Entwicklertools",
                    "Herramientas de desarrollo",
                    "Strumenti per sviluppatori",
                    "Geliştirici araçları",
                    "أدوات المطوّر",
                ]),
                true,
                Some("CmdOrCtrl+Alt+I"),
            )?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        tr(["Window", "Fenêtre", "Fenster", "Ventana", "Finestra", "Pencere", "نافذة"]),
        true,
        &[
            &PredefinedMenuItem::minimize(
                app,
                Some(tr(["Minimize", "Réduire", "Minimieren", "Minimizar", "Riduci a icona", "Küçült", "تصغير إلى أيقونة"])),
            )?,
            &PredefinedMenuItem::maximize(
                app,
                Some(tr(["Maximize", "Agrandir", "Maximieren", "Maximizar", "Massimizza", "Büyüt", "تكبير إلى أقصى حد"])),
            )?,
        ],
    )?;
    Menu::with_items(app, &[&app_menu, &edit, &view, &window])
}

/// Turns the server items on or off.
pub fn set_server_items(app: &AppHandle, enabled: bool) {
    let Some(menu) = app.menu() else { return };
    for id in SERVER_ITEMS {
        if let Some(MenuItemKind::MenuItem(item)) = find(&menu, id) {
            let _ = item.set_enabled(enabled);
        }
    }
}

fn find(menu: &Menu<Wry>, id: &str) -> Option<MenuItemKind<Wry>> {
    for item in menu.items().ok()? {
        if let MenuItemKind::Submenu(sub) = &item {
            if let Some(found) = sub.get(id) {
                return Some(found);
            }
        }
    }
    None
}

fn zoom(app: &AppHandle, f: impl FnOnce(f64) -> f64) {
    let Some(window) = app.get_webview_window(MAIN) else { return };
    let mut z = ZOOM.lock().unwrap();
    *z = f(*z).clamp(0.5, 2.5);
    let _ = window.set_zoom(*z);
}

pub fn handle(app: &AppHandle, event: MenuEvent) {
    match event.id().as_ref() {
        SWITCH => show_launcher(app),
        PLUGINS_FOLDER => {
            if let Ok(dir) = local::plugins_dir(app) {
                opener::open_folder(app, &dir);
            }
        }
        QUIT => app.exit(0),
        RELOAD => {
            if let Some(w) = app.get_webview_window(MAIN) {
                let _ = w.reload();
            }
        }
        ZOOM_IN => zoom(app, |z| z + 0.1),
        ZOOM_OUT => zoom(app, |z| z - 0.1),
        ZOOM_RESET => zoom(app, |_| 1.0),
        DEVTOOLS =>
        {
            #[cfg(debug_assertions)]
            if let Some(w) = app.get_webview_window(MAIN) {
                w.open_devtools();
            }
        }
        _ => {}
    }
}
