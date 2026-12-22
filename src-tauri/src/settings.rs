use std::{
    env, fs, io,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

const FILE_NAME: &str = "rust-o-clock.config.json";

/// Color for a combination of customer and project. `project_id: null` stands for the
/// customer's entries without a project. The names only make the file readable.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ColorRule {
    pub customer_id: i64,
    pub customer: String,
    pub project_id: Option<i64>,
    pub project: Option<String>,
    pub color: String,
}

/// Combination that is not offered when adding entries. Same shape as `ColorRule`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HiddenActivity {
    pub customer_id: i64,
    pub customer: String,
    pub project_id: Option<i64>,
    pub project: Option<String>,
}

/// Service that is not offered when adding entries.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HiddenService {
    pub id: i64,
    pub name: String,
}

/// Button in the form that fills in customer, project and optionally the service.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Favorite {
    pub label: String,
    pub customer_id: i64,
    pub customer: String,
    pub project_id: Option<i64>,
    pub project: Option<String>,
    pub service_id: Option<i64>,
    pub service: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// "de", "en" or null for the system language
    pub language: Option<String>,
    /// "light", "dark" or null to follow the system
    pub theme: Option<String>,
    /// Show Saturday and Sunday even without bookings
    pub show_weekend: bool,
    /// Visible time range of the week in full hours
    pub day_start: u8,
    pub day_end: u8,
    pub colors: Vec<ColorRule>,
    pub hidden: Vec<HiddenActivity>,
    pub hidden_services: Vec<HiddenService>,
    pub favorites: Vec<Favorite>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: None,
            theme: None,
            show_weekend: false,
            day_start: 6,
            day_end: 16,
            colors: Vec::new(),
            hidden: Vec::new(),
            hidden_services: Vec::new(),
            favorites: Vec::new(),
        }
    }
}

impl Settings {
    fn check(self) -> std::result::Result<Self, String> {
        if self.day_start < self.day_end && self.day_end <= 24 {
            Ok(self)
        } else {
            Err("day_start must be before day_end, and day_end at most 24".into())
        }
    }
}

/// Next to the AppImage if that folder is writable, otherwise in the config directory.
pub fn path() -> PathBuf {
    let config_home = env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| env::var_os("HOME").map(|home| Path::new(&home).join(".config")))
        .unwrap_or_else(|| PathBuf::from("."));
    resolve(env::var_os("APPIMAGE").map(PathBuf::from), &config_home)
}

fn resolve(appimage: Option<PathBuf>, config_home: &Path) -> PathBuf {
    appimage
        .as_deref()
        .and_then(Path::parent)
        .filter(|dir| is_writable(dir))
        .map(|dir| dir.join(FILE_NAME))
        .unwrap_or_else(|| config_home.join("rust-o-clock").join(FILE_NAME))
}

fn is_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".{FILE_NAME}.{}", std::process::id()));
    let writable = fs::write(&probe, b"").is_ok();
    let _ = fs::remove_file(&probe);
    writable
}

pub fn load(path: &Path) -> Result<Settings> {
    match fs::read_to_string(path) {
        Ok(json) => serde_json::from_str(&json)
            .map_err(|e| e.to_string())
            .and_then(Settings::check)
            .map_err(|e| Error::Settings(format!("{} is invalid: {e}", path.display()))),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(e) => Err(Error::Settings(format!("{}: {e}", path.display()))),
    }
}

/// Replaces the file in one step, so an interruption cannot corrupt it.
/// A file broken by manual editing is not overwritten.
pub fn save(path: &Path, settings: &Settings) -> Result<()> {
    load(path)?;
    let write = || -> io::Result<()> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let temp = path.with_extension("json.tmp");
        fs::write(&temp, serde_json::to_string_pretty(settings)? + "\n")?;
        fs::rename(&temp, path)
    };
    write().map_err(|e| Error::Settings(format!("{}: {e}", path.display())))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn example() -> Settings {
        Settings {
            language: Some("de".into()),
            theme: Some("dark".into()),
            show_weekend: true,
            day_start: 7,
            day_end: 19,
            colors: vec![ColorRule {
                customer_id: 1,
                customer: "Customer".into(),
                project_id: None,
                project: None,
                color: "#112233".into(),
            }],
            hidden: vec![HiddenActivity {
                customer_id: 1,
                customer: "Customer".into(),
                project_id: Some(2),
                project: Some("Project".into()),
            }],
            hidden_services: vec![HiddenService {
                id: 3,
                name: "Service".into(),
            }],
            favorites: vec![Favorite {
                label: "Int".into(),
                customer_id: 1,
                customer: "Customer".into(),
                project_id: Some(2),
                project: Some("Project".into()),
                service_id: None,
                service: None,
            }],
        }
    }

    #[test]
    fn lives_next_to_the_appimage() {
        let dir = tempfile::tempdir().unwrap();
        let file = resolve(Some(dir.path().join("app.AppImage")), Path::new("/cfg"));
        assert_eq!(file, dir.path().join(FILE_NAME));
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[test]
    fn falls_back_to_config_home() {
        let fallback = Path::new("/cfg/rust-o-clock").join(FILE_NAME);
        assert_eq!(resolve(None, Path::new("/cfg")), fallback);
        let missing = PathBuf::from("/does/not/exist/app.AppImage");
        assert_eq!(resolve(Some(missing), Path::new("/cfg")), fallback);
    }

    #[test]
    fn round_trip_and_missing_file() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("neu").join(FILE_NAME);
        assert_eq!(load(&file).unwrap(), Settings::default());
        save(&file, &example()).unwrap();
        assert_eq!(load(&file).unwrap(), example());
    }

    #[test]
    fn older_files_get_defaults_for_new_options() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(FILE_NAME);
        fs::write(&file, r#"{"language": "en", "colors": []}"#).unwrap();
        let settings = load(&file).unwrap();
        assert_eq!(
            (settings.show_weekend, settings.day_start, settings.day_end),
            (false, 6, 16)
        );
        fs::write(&file, r#"{"day_start": 18, "day_end": 8}"#).unwrap();
        assert!(load(&file).is_err());
    }

    #[test]
    fn broken_file_is_reported_and_kept() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(FILE_NAME);
        fs::write(&file, "{broken").unwrap();
        assert!(load(&file).is_err());
        assert!(save(&file, &example()).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "{broken");
    }
}
