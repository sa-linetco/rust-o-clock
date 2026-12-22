//! Eintrag im Anwendungsmenü für das AppImage. Ohne ihn kennen Dock und Taskleiste das Icon
//! nicht und zeigen ein Zahnrad. Die App legt ihn nur an, wenn man es einschaltet.

use std::{
    env, fs, io,
    path::{Path, PathBuf},
};

use crate::error::{Error, Result};

const NAME: &str = "rust-o-clock";
/// Kennzeichnet Dateien, die die App selbst angelegt hat und wieder löschen darf.
const MARKER: &str = "X-Rust-O-Clock-Managed=true";

const ICONS: [(&str, &[u8]); 5] = [
    ("32x32", include_bytes!("../icons/32x32.png")),
    ("64x64", include_bytes!("../icons/64x64.png")),
    ("128x128", include_bytes!("../icons/128x128.png")),
    ("256x256", include_bytes!("../icons/128x128@2x.png")),
    ("512x512", include_bytes!("../icons/icon.png")),
];

#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum State {
    /// Nur ein AppImage lässt sich eintragen, nicht die Entwicklungsversion.
    Unavailable,
    Disabled,
    Enabled,
}

pub struct Paths {
    data_home: PathBuf,
    appimage: Option<PathBuf>,
}

impl Paths {
    pub fn from_env() -> Self {
        let data_home = env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .or_else(|| env::var_os("HOME").map(|home| Path::new(&home).join(".local/share")))
            .unwrap_or_else(|| PathBuf::from("."));
        let appimage = env::var_os("APPIMAGE").map(PathBuf::from);
        Self {
            data_home,
            appimage,
        }
    }

    fn entry(&self) -> PathBuf {
        self.data_home
            .join("applications")
            .join(format!("{NAME}.desktop"))
    }

    fn icon(&self, size: &str) -> PathBuf {
        self.data_home
            .join("icons/hicolor")
            .join(size)
            .join("apps")
            .join(format!("{NAME}.png"))
    }

    fn is_ours(&self) -> bool {
        fs::read_to_string(self.entry()).is_ok_and(|content| content.contains(MARKER))
    }

    pub fn state(&self) -> State {
        match (&self.appimage, self.is_ours()) {
            (_, true) => State::Enabled,
            (None, false) => State::Unavailable,
            (Some(_), false) => State::Disabled,
        }
    }

    pub fn set(&self, enabled: bool) -> Result<()> {
        let result = if enabled {
            self.enable()
        } else {
            self.disable()
        };
        result.map_err(|e| Error::Settings(format!("Anwendungsmenü: {e}")))
    }

    fn enable(&self) -> io::Result<()> {
        let appimage = self.appimage.as_deref().ok_or_else(|| {
            io::Error::new(io::ErrorKind::Unsupported, "läuft nicht als AppImage")
        })?;
        if self.entry().exists() && !self.is_ours() {
            return Err(io::Error::new(
                io::ErrorKind::AlreadyExists,
                format!("{} gehört nicht zu rust-o-clock", self.entry().display()),
            ));
        }
        for (size, png) in ICONS {
            write(&self.icon(size), png)?;
        }
        write(&self.entry(), desktop_entry(appimage).as_bytes())
    }

    /// Entfernt nur, was die App selbst angelegt hat.
    fn disable(&self) -> io::Result<()> {
        if !self.is_ours() {
            return Ok(());
        }
        fs::remove_file(self.entry())?;
        for (size, _) in ICONS {
            match fs::remove_file(self.icon(size)) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        }
        Ok(())
    }

    /// Nach dem Verschieben des AppImage zeigt der Eintrag sonst ins Leere.
    pub fn refresh(&self) {
        let Some(appimage) = &self.appimage else {
            return;
        };
        let current = fs::read_to_string(self.entry()).unwrap_or_default();
        if self.is_ours()
            && current != desktop_entry(appimage)
            && let Err(e) = self.enable()
        {
            tracing::warn!("Anwendungsmenü nicht aktualisiert: {e}");
        }
    }
}

fn write(path: &Path, content: &[u8]) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let temp = path.with_extension("tmp");
    fs::write(&temp, content)?;
    fs::rename(&temp, path)
}

/// Pfade in Exec stehen in Anführungszeichen, darin werden `"`, `` ` ``, `$` und `\`
/// maskiert (Desktop Entry Specification).
fn desktop_entry(appimage: &Path) -> String {
    let path = appimage.display().to_string();
    let mut quoted = String::new();
    for c in path.chars() {
        if matches!(c, '"' | '`' | '$' | '\\') {
            quoted.push('\\');
        }
        quoted.push(c);
    }
    // In Werten des Formats ist auch der Backslash selbst noch einmal zu verdoppeln.
    let exec = quoted.replace('\\', "\\\\");
    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Name=rust-o-clock\n\
         Comment=Clockodo time tracking\n\
         Exec=\"{exec}\"\n\
         TryExec={path}\n\
         Icon={NAME}\n\
         StartupWMClass={NAME}\n\
         Categories=Office;\n\
         Terminal=false\n\
         {MARKER}\n"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths(dir: &Path, appimage: Option<&str>) -> Paths {
        Paths {
            data_home: dir.join("share"),
            appimage: appimage.map(|name| dir.join(name)),
        }
    }

    #[test]
    fn adds_and_removes_entry_and_icons() {
        let dir = tempfile::tempdir().unwrap();
        let paths = paths(dir.path(), Some("Mein Ordner/app.AppImage"));
        assert_eq!(paths.state(), State::Disabled);

        paths.set(true).unwrap();
        assert_eq!(paths.state(), State::Enabled);
        let entry = fs::read_to_string(paths.entry()).unwrap();
        let path = dir.path().join("Mein Ordner/app.AppImage");
        assert!(entry.contains(&format!("Exec=\"{}\"\n", path.display())));
        assert!(entry.contains("StartupWMClass=rust-o-clock\n"));
        assert!(paths.icon("256x256").exists());

        paths.set(false).unwrap();
        assert_eq!(paths.state(), State::Disabled);
        assert!(!paths.entry().exists());
        assert!(!paths.icon("256x256").exists());
    }

    #[test]
    fn follows_a_moved_appimage() {
        let dir = tempfile::tempdir().unwrap();
        paths(dir.path(), Some("alt.AppImage")).set(true).unwrap();
        paths(dir.path(), Some("neu.AppImage")).refresh();
        let entry = fs::read_to_string(paths(dir.path(), None).entry()).unwrap();
        assert!(entry.contains("neu.AppImage"));
        assert!(!entry.contains("alt.AppImage"));
    }

    #[test]
    fn leaves_foreign_entries_alone() {
        let dir = tempfile::tempdir().unwrap();
        let paths = paths(dir.path(), Some("app.AppImage"));
        write(&paths.entry(), b"[Desktop Entry]\nName=Fremd\n").unwrap();
        assert!(paths.set(true).is_err());
        paths.set(false).unwrap();
        assert_eq!(
            fs::read_to_string(paths.entry()).unwrap(),
            "[Desktop Entry]\nName=Fremd\n"
        );
    }

    #[test]
    fn is_only_available_for_an_appimage() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(paths(dir.path(), None).state(), State::Unavailable);
        assert!(paths(dir.path(), None).set(true).is_err());
    }

    #[test]
    fn escapes_special_characters_in_the_path() {
        let entry = desktop_entry(Path::new("/a/\"x\" $y.AppImage"));
        assert!(entry.contains(r#"Exec="/a/\\"x\\" \\$y.AppImage""#));
    }
}
