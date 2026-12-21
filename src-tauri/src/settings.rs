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

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// "de", "en" oder null für die Systemsprache
    pub language: Option<String>,
    pub colors: Vec<ColorRule>,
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
            colors: vec![ColorRule {
                customer_id: 1,
                customer: "Kunde".into(),
                project_id: None,
                project: None,
                color: "#112233".into(),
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
    fn broken_file_is_reported_and_kept() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(FILE_NAME);
        fs::write(&file, "{kaputt").unwrap();
        assert!(load(&file).is_err());
        assert!(save(&file, &example()).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "{kaputt");
    }
}
