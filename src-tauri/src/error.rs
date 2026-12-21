use serde::{Serialize, Serializer, ser::SerializeStruct};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("Nicht angemeldet")]
    NotLoggedIn,
    #[error("Anmeldung abgelehnt")]
    Unauthorized,
    #[error("Clockodo ist nicht erreichbar: {0}")]
    Network(String),
    /// Von Clockodo gemeldeter Fehler, der Text ist für Menschen gedacht.
    #[error("{0}")]
    Api(String),
    #[error("In diesem Zeitraum gibt es schon eine Abwesenheit")]
    AbsenceCollision,
    #[error("Schlüsselbund: {0}")]
    Keyring(String),
    #[error("Konfigurationsdatei: {0}")]
    Settings(String),
}

pub type Result<T> = std::result::Result<T, Error>;

impl Error {
    fn kind(&self) -> &'static str {
        match self {
            Self::NotLoggedIn => "not_logged_in",
            Self::Unauthorized => "unauthorized",
            Self::Network(_) => "network",
            Self::Api(_) => "api",
            Self::AbsenceCollision => "absence_collision",
            Self::Keyring(_) => "keyring",
            Self::Settings(_) => "settings",
        }
    }
}

impl From<reqwest::Error> for Error {
    fn from(e: reqwest::Error) -> Self {
        Self::Network(e.without_url().to_string())
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        let mut out = s.serialize_struct("Error", 2)?;
        out.serialize_field("kind", self.kind())?;
        out.serialize_field("message", &self.to_string())?;
        out.end()
    }
}
