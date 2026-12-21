use std::{
    collections::HashMap,
    env,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

const SERVICE: &str = "rust-o-clock";
const ACCOUNT: &str = "clockodo";

#[derive(Clone, Serialize, Deserialize)]
pub struct Credentials {
    pub user: String,
    pub key: String,
}

/// Vorgegebene Zugangsdaten aus Umgebungsvariablen oder einer `.env` im Startordner
/// oder neben dem AppImage. Sie haben Vorrang vor dem Schlüsselbund.
pub fn from_env() -> Option<Credentials> {
    let start_dir = env::var_os("OWD")
        .map(PathBuf::from)
        .or_else(|| env::current_dir().ok());
    let appimage = env::var_os("APPIMAGE").map(PathBuf::from);
    let appimage_dir = appimage.as_deref().and_then(Path::parent);
    complete(|name| env::var(name).ok()).or_else(|| {
        [start_dir.as_deref(), appimage_dir]
            .into_iter()
            .flatten()
            .find_map(|dir| from_file(&dir.join(".env")))
    })
}

fn from_file(path: &Path) -> Option<Credentials> {
    let values: HashMap<String, String> = dotenvy::from_path_iter(path)
        .ok()?
        .filter_map(|line| line.ok())
        .collect();
    complete(|name| values.get(name).cloned())
}

/// Nur vollständige Angaben zählen.
fn complete(get: impl Fn(&str) -> Option<String>) -> Option<Credentials> {
    let value = |name| {
        get(name)
            .map(|v| v.trim().to_owned())
            .filter(|v| !v.is_empty())
    };
    Some(Credentials {
        user: value("CLOCKODO_API_USER")?,
        key: value("CLOCKODO_API_KEY")?,
    })
}

fn entry() -> Result<keyring::Entry> {
    keyring::Entry::new(SERVICE, ACCOUNT).map_err(|e| Error::Keyring(e.to_string()))
}

/// Blockiert (D-Bus), daher nicht direkt aus asynchronem Code aufrufen.
pub fn load() -> Result<Option<Credentials>> {
    match entry()?.get_password() {
        Ok(json) => serde_json::from_str(&json)
            .map(Some)
            .map_err(|_| Error::Keyring("gespeicherter Eintrag ist unlesbar".into())),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(Error::Keyring(e.to_string())),
    }
}

pub fn save(credentials: &Credentials) -> Result<()> {
    let json = serde_json::to_string(credentials).map_err(|e| Error::Keyring(e.to_string()))?;
    entry()?
        .set_password(&json)
        .map_err(|e| Error::Keyring(e.to_string()))
}

pub fn delete() -> Result<()> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(Error::Keyring(e.to_string())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(content: &str) -> Option<(String, String)> {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(".env");
        std::fs::write(&file, content).unwrap();
        from_file(&file).map(|c| (c.user, c.key))
    }

    #[test]
    fn reads_complete_env_files_only() {
        let expected = Some(("a+b@example.com".to_owned(), "abc123".to_owned()));
        let plain = "CLOCKODO_API_USER=a+b@example.com\nCLOCKODO_API_KEY=abc123\n";
        let quoted = "CLOCKODO_API_USER=\"a+b@example.com\"\nCLOCKODO_API_KEY='abc123'";
        assert_eq!(parse(plain), expected);
        assert_eq!(parse(quoted), expected);
        assert_eq!(
            parse("CLOCKODO_API_USER=a@example.com\nCLOCKODO_API_KEY="),
            None
        );
        assert_eq!(parse(""), None);
        assert!(from_file(Path::new("/gibt/es/nicht/.env")).is_none());
    }
}
