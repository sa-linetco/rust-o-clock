use std::{env, sync::Mutex};

use serde::Serialize;
use tauri::{State, async_runtime::spawn_blocking};

use crate::{
    api::{Client, DEFAULT_URL},
    credentials::{self, Credentials},
    desktop,
    error::{Error, Result},
    models::{
        Absence, AbsenceInput, Customer, DayBalance, Entry, EntryChanges, Holiday, NewEntry,
        Project, Service, TargetHours, User, WorkDay,
    },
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
    /// Why the credentials are only kept until the app quits, if they are.
    keyring_error: Option<String>,
}

#[derive(Serialize)]
pub struct MasterData {
    customers: Vec<Customer>,
    projects: Vec<Project>,
    services: Vec<Service>,
}

#[derive(Serialize)]
pub struct WorkSchedule {
    target_hours: Vec<TargetHours>,
    holidays: Vec<Holiday>,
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

/// Email address from `.env` to prefill the login form. The key stays in the backend.
#[tauri::command]
pub fn env_user() -> Option<String> {
    credentials::from_env().map(|c| c.user)
}

/// Signs in with the credentials from `.env`, or else from the keyring.
#[tauri::command]
pub async fn restore_session(state: State<'_, AppState>) -> Result<Option<SessionInfo>> {
    let credentials = match credentials::from_env() {
        Some(credentials) => credentials,
        None => match blocking(credentials::load).await? {
            Some(credentials) => credentials,
            None => return Ok(None),
        },
    };
    let session = connect(credentials).await?;
    *state.0.lock().unwrap() = Some(session.clone());
    Ok(Some(SessionInfo {
        user: session.user,
        email: session.email,
        keyring_error: None,
    }))
}

/// Checks the credentials and only stores them if Clockodo accepts them.
/// An empty key stands for the one from `.env`, which is not stored in addition.
#[tauri::command]
pub async fn login(state: State<'_, AppState>, user: String, key: String) -> Result<SessionInfo> {
    let mut credentials = Credentials {
        user: user.trim().to_owned(),
        key: key.trim().to_owned(),
    };
    let use_env = credentials.key.is_empty();
    if use_env {
        credentials = credentials::from_env()
            .filter(|env| env.user == credentials.user)
            .ok_or(Error::Unauthorized)?;
    }
    let session = connect(credentials.clone()).await?;
    *state.0.lock().unwrap() = Some(session.clone());
    let saved = if use_env {
        Ok(())
    } else {
        blocking(move || credentials::save(&credentials)).await
    };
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
pub async fn list_absences(state: State<'_, AppState>) -> Result<Vec<Absence>> {
    let session = state.session()?;
    session.client.absences(session.user.id).await
}

#[tauri::command]
pub async fn create_absence(state: State<'_, AppState>, absence: AbsenceInput) -> Result<Absence> {
    state.session()?.client.create_absence(&absence).await
}

#[tauri::command]
pub async fn update_absence(
    state: State<'_, AppState>,
    id: i64,
    absence: AbsenceInput,
) -> Result<Absence> {
    state.session()?.client.update_absence(id, &absence).await
}

#[tauri::command]
pub async fn remove_absence(state: State<'_, AppState>, id: i64) -> Result<()> {
    state.session()?.client.remove_absence(id).await
}

/// Target hours and public holidays of a year
#[tauri::command]
pub async fn load_work_schedule(state: State<'_, AppState>, year: i32) -> Result<WorkSchedule> {
    let session = state.session()?;
    let (target_hours, holidays) = tokio::try_join!(
        session.client.target_hours(session.user.id),
        session.client.holidays(session.user.id, year)
    )?;
    Ok(WorkSchedule {
        target_hours,
        holidays,
    })
}

#[tauri::command]
pub async fn load_day_balances(state: State<'_, AppState>, year: i32) -> Result<Vec<DayBalance>> {
    let session = state.session()?;
    session.client.day_balances(session.user.id, year).await
}

/// Clockodo's work time per day, `since` and `until` as `YYYY-MM-DD`, both inclusive
#[tauri::command]
pub async fn load_work_days(
    state: State<'_, AppState>,
    since: String,
    until: String,
) -> Result<Vec<WorkDay>> {
    let session = state.session()?;
    session
        .client
        .work_days(session.user.id, &since, &until)
        .await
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

#[tauri::command]
pub fn desktop_integration() -> desktop::State {
    desktop::Paths::from_env().state()
}

#[tauri::command]
pub fn set_desktop_integration(enabled: bool) -> Result<desktop::State> {
    let paths = desktop::Paths::from_env();
    paths.set(enabled)?;
    Ok(paths.state())
}
