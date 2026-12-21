use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

const SERVICE: &str = "rust-o-clock";
const ACCOUNT: &str = "clockodo";

#[derive(Clone, Serialize, Deserialize)]
pub struct Credentials {
    pub user: String,
    pub key: String,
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
