use tauri::{
    AppHandle, Manager, Runtime, WindowEvent,
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

use crate::settings;

/// Über diesen Dienst zeigen Desktops unter Linux Tray-Symbole an.
const WATCHER: &str = "org.kde.StatusNotifierWatcher";

/// Gibt es gerade einen Infobereich, der das Symbol anzeigt? Ohne ihn wäre ein verstecktes
/// Fenster nicht mehr erreichbar, etwa unter GNOME ohne passende Erweiterung.
pub fn is_available() -> bool {
    zbus::blocking::Connection::session()
        .map(|connection| has_watcher(&connection))
        .unwrap_or(false)
}

fn has_watcher(connection: &zbus::blocking::Connection) -> bool {
    let Ok(dbus) = zbus::blocking::fdo::DBusProxy::new(connection) else {
        return false;
    };
    dbus.name_has_owner(WATCHER.try_into().unwrap())
        .unwrap_or(false)
}

pub fn show_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Unter Linux öffnet ein Klick auf das Symbol meist das Menü, andere Klicks meldet der
/// Infobereich nicht. Deshalb steht "Fenster anzeigen" im Menü an erster Stelle.
pub fn create<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let german = settings::load(&settings::path())
        .ok()
        .and_then(|settings| settings.language)
        .or_else(|| std::env::var("LANG").ok())
        .is_some_and(|language| language.starts_with("de"));
    let (show, quit) = if german {
        ("Fenster anzeigen", "Beenden")
    } else {
        ("Show window", "Quit")
    };
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "show", show, true, None::<&str>)?,
            &MenuItem::with_id(app, "quit", quit, true, None::<&str>)?,
        ],
    )?;
    let tray = TrayIconBuilder::with_id("main")
        // Eigene, vereinfachte Fassung, die auch in 16 bis 24 Pixeln lesbar bleibt
        .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .tooltip("rust-o-clock")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_window(tray.app_handle());
            }
        });
    tray.build(app)?;
    Ok(())
}

/// Schließen blendet das Fenster nur aus, solange das Tray-Symbol es zurückholen kann.
pub fn on_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event
        && is_available()
    {
        api.prevent_close();
        let _ = window.hide();
    }
}

#[cfg(test)]
mod tests {
    use std::process::{Child, Command, Stdio};

    use super::*;

    /// Eigener D-Bus nur für den Test, damit der des Rechners unberührt bleibt
    struct Bus(Child, String);

    impl Bus {
        fn start() -> Self {
            let mut child = Command::new("dbus-daemon")
                .args(["--session", "--nofork", "--print-address"])
                .stdout(Stdio::piped())
                .spawn()
                .expect("dbus-daemon fehlt");
            let mut address = String::new();
            std::io::BufRead::read_line(
                &mut std::io::BufReader::new(child.stdout.take().unwrap()),
                &mut address,
            )
            .unwrap();
            Self(child, address.trim().to_owned())
        }

        fn connect(&self) -> zbus::blocking::Connection {
            zbus::blocking::connection::Builder::address(self.1.as_str())
                .unwrap()
                .build()
                .unwrap()
        }
    }

    impl Drop for Bus {
        fn drop(&mut self) {
            let _ = self.0.kill();
        }
    }

    #[test]
    fn finds_a_tray_only_while_a_watcher_is_running() {
        let bus = Bus::start();
        let app = bus.connect();
        assert!(!has_watcher(&app));

        let watcher = bus.connect();
        watcher.request_name(WATCHER).unwrap();
        assert!(has_watcher(&app));

        drop(watcher);
        std::thread::sleep(std::time::Duration::from_millis(100));
        assert!(!has_watcher(&app));
    }
}
