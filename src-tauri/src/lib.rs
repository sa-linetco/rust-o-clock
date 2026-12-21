use tauri::Manager;
use tracing_subscriber::EnvFilter;

mod api;
mod commands;
mod credentials;
mod error;
mod models;
mod settings;

pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("warn")),
        )
        .init();

    tauri::Builder::default()
        // Ein zweiter Start holt das vorhandene Fenster nach vorn.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .manage(commands::AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::env_user,
            commands::restore_session,
            commands::login,
            commands::logout,
            commands::load_master_data,
            commands::list_entries,
            commands::create_entry,
            commands::update_entry,
            commands::delete_entry,
            commands::list_absences,
            commands::create_absence,
            commands::update_absence,
            commands::remove_absence,
            commands::load_work_schedule,
            commands::load_settings,
            commands::save_settings,
        ])
        .run(tauri::generate_context!())
        .expect("rust-o-clock konnte nicht gestartet werden");
}
