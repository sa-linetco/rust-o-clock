use tracing_subscriber::EnvFilter;

mod api;
mod commands;
mod credentials;
mod desktop;
mod error;
mod models;
mod navigation;
mod settings;
mod tray;

pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("warn")),
        )
        .init();

    tauri::Builder::default()
        .plugin(navigation::guard())
        // A second start brings the existing window to the front.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            tray::show_window(app);
        }))
        .setup(|app| {
            desktop::Paths::from_env().refresh();
            Ok(tray::create(app.handle())?)
        })
        .on_window_event(tray::on_window_event)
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
            commands::load_day_balances,
            commands::load_work_days,
            commands::load_settings,
            commands::save_settings,
            commands::desktop_integration,
            commands::set_desktop_integration,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start rust-o-clock");
}
