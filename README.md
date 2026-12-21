# rust-o-clock

Ein nativer Clockodo-Client für Linux: Zeiten erfassen, bearbeiten und im Wochenkalender verwalten. Gebaut mit Tauri 2, Rust und Svelte 5.

## Benutzen

Das AppImage braucht keine Installation:

```sh
chmod +x rust-o-clock_*.AppImage
./rust-o-clock_*.AppImage
```

Beim ersten Start fragt die App nach E-Mail-Adresse und API-Schlüssel (in Clockodo unter
„Persönliche Daten“). Die Zugangsdaten liegen im System-Schlüsselbund.

Alternativ liest die App `CLOCKODO_API_USER` und `CLOCKODO_API_KEY` aus Umgebungsvariablen oder
einer `.env` in dem Ordner, aus dem sie gestartet wird, oder neben dem AppImage. Sind beide Werte
gesetzt, meldet sie sich damit automatisch an. Sie haben Vorrang vor dem Schlüsselbund.

Sprache, Wochenansicht, Favoriten sowie Farben und Sichtbarkeit von Kunden und Projekten stehen in `rust-o-clock.config.json` im selben
Ordner wie das AppImage. Ist der Ordner nicht beschreibbar, liegt die Datei unter
`~/.config/rust-o-clock/`. Den genutzten Pfad zeigen die Einstellungen.

Ein Klick wählt einen Eintrag aus und zeigt seine Details mit Bearbeiten, Duplizieren und Löschen.
Ein Klick ins leere Raster wählt die Tagesspalte, ein Doppelklick legt dort einen Eintrag über 15
Minuten an, Aufziehen mit der Maus einen längeren.
Einträge lassen sich verschieben, auch auf andere Tage, und an der oberen oder unteren Kante
verlängern oder verkürzen. `Esc` bricht das Ziehen ab.

| Taste | Wirkung |
|---|---|
| `N` | Neuer Eintrag in der gewählten Spalte |
| `Strg+C` / `Strg+X` | Gewählten Eintrag kopieren / ausschneiden |
| `Strg+V` | In die gewählte Spalte einfügen, zur gleichen Uhrzeit |
| `Enter` | Details des fokussierten Eintrags |
| `Strg+Enter` | Formular speichern |
| `←` / `→` | Woche zurück / vor |
| `T` | Aktuelle Woche |
| `R` | Aktualisieren |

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
`docker compose up` meldet sich mit der `.env` an, falls vorhanden. `live` erwartet eine `.env` mit `CLOCKODO_API_USER` und `CLOCKODO_API_KEY`.
