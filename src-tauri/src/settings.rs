use std::{
    env, fs, io,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

const FILE_NAME: &str = "rust-o-clock.config.json";

/// Farbe für eine Kombination aus Kunde und Projekt. `project_id: null` steht für
/// Einträge des Kunden ohne Projekt. Die Namen dienen nur der Lesbarkeit der Datei.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ColorRule {
    pub customer_id: i64,
    pub customer: String,
    pub project_id: Option<i64>,
    pub project: Option<String>,
    pub color: String,
}

/// Kombination, die in der Auswahl beim Erfassen nicht erscheint. Aufbau wie `ColorRule`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HiddenActivity {
    pub customer_id: i64,
    pub customer: String,
    pub project_id: Option<i64>,
    pub project: Option<String>,
}

/// Leistung, die in der Auswahl beim Erfassen nicht erscheint.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HiddenService {
    pub id: i64,
    pub name: String,
}

/// Knopf im Formular, der Kunde, Projekt und auf Wunsch die Leistung einträgt.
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
    /// "de", "en" oder null für die Systemsprache
    pub language: Option<String>,
    /// "light", "dark" oder null für die Systemeinstellung
    pub theme: Option<String>,
    /// Samstag und Sonntag auch ohne Buchungen zeigen
    pub show_weekend: bool,
    /// Sichtbarer Zeitraum der Woche in vollen Stunden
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
            Err("day_start muss vor day_end liegen, day_end höchstens 24 sein".into())
        }
    }
}

/// Neben dem AppImage, sofern der Ordner beschreibbar ist, sonst im Konfigurationsordner.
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
            .map_err(|e| Error::Settings(format!("{} ist ungültig: {e}", path.display()))),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(e) => Err(Error::Settings(format!("{}: {e}", path.display()))),
    }
}

/// Ersetzt die Datei in einem Schritt, damit ein Abbruch sie nicht beschädigt.
/// Eine von Hand kaputt editierte Datei wird nicht überschrieben.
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
                customer: "Kunde".into(),
                project_id: None,
                project: None,
                color: "#112233".into(),
            }],
            hidden: vec![HiddenActivity {
                customer_id: 1,
                customer: "Kunde".into(),
                project_id: Some(2),
                project: Some("Projekt".into()),
            }],
            hidden_services: vec![HiddenService {
                id: 3,
                name: "Leistung".into(),
            }],
            favorites: vec![Favorite {
                label: "Int".into(),
                customer_id: 1,
                customer: "Kunde".into(),
                project_id: Some(2),
                project: Some("Projekt".into()),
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
        let missing = PathBuf::from("/gibt/es/nicht/app.AppImage");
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
        fs::write(&file, "{kaputt").unwrap();
        assert!(load(&file).is_err());
        assert!(save(&file, &example()).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "{kaputt");
    }
}
