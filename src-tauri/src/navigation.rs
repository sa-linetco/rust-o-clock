//! Keeps the window on the app's own pages.
//!
//! Without this, a link or file dropped onto the window replaces the app with that page.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime, Url};

/// Blocks every navigation that leaves the app.
pub fn guard<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("navigation-guard")
        .on_navigation(|webview, url| {
            let dev_url = tauri::is_dev()
                .then(|| webview.config().build.dev_url.clone())
                .flatten();
            let allowed = is_app_url(url, dev_url.as_ref());
            if !allowed {
                tracing::warn!(
                    scheme = url.scheme(),
                    "blocked navigation away from the app"
                );
            }
            allowed
        })
        .build()
}

/// The bundled pages are served as `tauri://localhost` on Linux and macOS and as
/// `http(s)://tauri.localhost` on Windows. During development they come from `dev_url`.
fn is_app_url(url: &Url, dev_url: Option<&Url>) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" if url.host_str() == Some("tauri.localhost") => true,
        _ => dev_url.is_some_and(|dev| dev.origin() == url.origin()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(s: &str) -> Url {
        s.parse().unwrap()
    }

    #[test]
    fn allows_the_bundled_pages() {
        assert!(is_app_url(&url("tauri://localhost/"), None));
        assert!(is_app_url(&url("tauri://localhost/index.html#week"), None));
        assert!(is_app_url(&url("http://tauri.localhost/"), None));
    }

    #[test]
    fn blocks_dropped_links_and_files() {
        for target in [
            "https://www.youtube.com/embed/dQw4w9WgXcQ",
            "http://localhost:1420/",
            "file:///home/user/video.mp4",
            "tauri://example.com/",
            "data:text/html,<p>hi</p>",
            "about:blank",
        ] {
            assert!(!is_app_url(&url(target), None), "{target}");
        }
    }

    #[test]
    fn allows_the_dev_server_only_during_development() {
        let dev = url("http://localhost:1420");
        assert!(is_app_url(
            &url("http://localhost:1420/src/main.ts"),
            Some(&dev)
        ));
        assert!(!is_app_url(&url("http://localhost:1421/"), Some(&dev)));
        assert!(!is_app_url(&url("https://www.youtube.com/"), Some(&dev)));
    }
}
