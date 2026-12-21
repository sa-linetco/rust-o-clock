use std::{env, sync::Mutex};

use serde::Serialize;
use tauri::{State, async_runtime::spawn_blocking};

use crate::{
    api::{Client, DEFAULT_URL},
    credentials::{self, Credentials},
    error::{Error, Result},
    models::{Customer, Entry, EntryChanges, NewEntry, Project, Service, User},
    settings::{self, Settings},
};

#[derive(Clone)]
struct Session {
    client: Client,
    user: User,
    email: String,
}

#[derive(Default)]
pub struct AppState(Mutex<Option<Session>>);

impl AppState {
    fn session(&self) -> Result<Session> {
        self.0.lock().unwrap().clone().ok_or(Error::NotLoggedIn)
    }
}

#[derive(Serialize)]
pub struct SessionInfo {
    user: User,
    email: String,
    /// Falls die Zugangsdaten nur bis zum Beenden gelten: der Grund dafür.
    keyring_error: Option<String>,
}

#[derive(Serialize)]
pub struct MasterData {
    customers: Vec<Customer>,
    projects: Vec<Project>,
    services: Vec<Service>,
}

#[derive(Serialize)]
pub struct SettingsInfo {
    settings: Settings,
    path: String,
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    spawn_blocking(f)
        .await
        .map_err(|e| Error::Keyring(e.to_string()))?
}

async fn connect(credentials: Credentials) -> Result<Session> {
    let url = env::var("CLOCKODO_API_URL").unwrap_or_else(|_| DEFAULT_URL.into());
    let email = credentials.user.clone();
    let client = Client::new(&url, credentials)?;
    let user = client.me().await?;
    Ok(Session {
        client,
        user,
        email,
    })
}

/// Stellt die Sitzung aus dem Schlüsselbund wieder her.
#[tauri::command]
pub async fn restore_session(state: State<'_, AppState>) -> Result<Option<SessionInfo>> {
    let Some(credentials) = blocking(credentials::load).await? else {
        return Ok(None);
    };
    let session = connect(credentials).await?;
    *state.0.lock().unwrap() = Some(session.clone());
    Ok(Some(SessionInfo {
        user: session.user,
        email: session.email,
        keyring_error: None,
    }))
}

/// Prüft die Zugangsdaten und speichert sie nur, wenn Clockodo sie annimmt.
#[tauri::command]
pub async fn login(state: State<'_, AppState>, user: String, key: String) -> Result<SessionInfo> {
    let credentials = Credentials {
        user: user.trim().to_owned(),
        key: key.trim().to_owned(),
    };
    let session = connect(credentials.clone()).await?;
    *state.0.lock().unwrap() = Some(session.clone());
    let saved = blocking(move || credentials::save(&credentials)).await;
    if let Err(e) = &saved {
        tracing::warn!("Zugangsdaten nicht gespeichert: {e}");
    }
    Ok(SessionInfo {
        user: session.user,
        email: session.email,
        keyring_error: saved.err().map(|e| e.to_string()),
    })
}

#[tauri::command]
pub async fn logout(state: State<'_, AppState>) -> Result<()> {
    *state.0.lock().unwrap() = None;
    blocking(credentials::delete).await
}

#[tauri::command]
pub async fn load_master_data(state: State<'_, AppState>) -> Result<MasterData> {
    let client = state.session()?.client;
    let (customers, projects, services) =
        tokio::try_join!(client.customers(), client.projects(), client.services())?;
    Ok(MasterData {
        customers,
        projects,
        services,
    })
}

#[tauri::command]
pub async fn list_entries(
    state: State<'_, AppState>,
    since: String,
    until: String,
) -> Result<Vec<Entry>> {
    let session = state.session()?;
    session
        .client
        .entries(session.user.id, &since, &until)
        .await
}

#[tauri::command]
pub async fn create_entry(state: State<'_, AppState>, entry: NewEntry) -> Result<Entry> {
    state.session()?.client.create_entry(&entry).await
}

#[tauri::command]
pub async fn update_entry(
    state: State<'_, AppState>,
    id: i64,
    changes: EntryChanges,
) -> Result<Entry> {
    state.session()?.client.update_entry(id, &changes).await
}

#[tauri::command]
pub async fn delete_entry(state: State<'_, AppState>, id: i64) -> Result<()> {
    state.session()?.client.delete_entry(id).await
}

#[tauri::command]
pub fn load_settings() -> Result<SettingsInfo> {
    let path = settings::path();
    Ok(SettingsInfo {
        settings: settings::load(&path)?,
        path: path.display().to_string(),
    })
}

#[tauri::command]
pub fn save_settings(settings: Settings) -> Result<()> {
    settings::save(&settings::path(), &settings)
}
