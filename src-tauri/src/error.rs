use serde::{Serialize, Serializer, ser::SerializeStruct};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("not signed in")]
    NotLoggedIn,
    #[error("sign-in rejected")]
    Unauthorized,
    #[error("Clockodo is unreachable: {0}")]
    Network(String),
    /// Error reported by Clockodo, its text is meant for humans.
    #[error("{0}")]
    Api(String),
    #[error("there is already an absence in this period")]
    AbsenceCollision,
    #[error("keyring: {0}")]
    Keyring(String),
    #[error("configuration file: {0}")]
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
