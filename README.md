# rust-o-clock

Ein nativer Clockodo-Client für Linux, gebaut mit Tauri 2, Rust und Svelte 5.

## Entwickeln

Auf dem Rechner wird nur Docker mit Compose gebraucht. Toolchains und Abhängigkeiten liegen im
Image und in Docker-Volumes.

```sh
docker compose up                # App mit Hot Reload, Fenster über X11
docker compose run --rm test     # Typprüfung, Lints, Unit- und API-Tests
docker compose run --rm e2e      # UI-Tests, Screenshots in e2e/screenshots
docker compose run --rm live     # API-Test gegen das Konto aus .env (schreibt und löscht)
docker compose run --rm build    # AppImage nach dist-appimage/
docker compose run --rm shell    # Shell im Container
docker compose --profile tools down --volumes   # alles wieder entfernen
```

Weicht die eigene Benutzer-ID von 1000 ab: `env UID=$(id -u) GID=$(id -g) docker compose build app`.

Der Container nutzt einen eigenen Schlüsselbund und hat keinen Zugriff auf den des Rechners.
`live` erwartet eine `.env` mit `CLOCKODO_API_USER` und `CLOCKODO_API_KEY`.
