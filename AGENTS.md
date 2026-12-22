# Hinweise für die Entwicklung

- Projektname ist `rust-o-clock`. Anforderungen stehen in `SPEC.md`.
- `dev-notes/` enthält lokale Vorgaben und Skizzen des Auftraggebers. Lesen, aber weder ändern noch
  committen.
- Nichts auf dem Host installieren. Alle Befehle laufen über `docker compose` (siehe README).
- `.env` enthält Zugangsdaten: nie committen, ausgeben oder loggen.
- Vor einem Commit müssen `test` und `e2e` durchlaufen. Jeder Commit baut für sich.
- Im Code nur englische Begriffe: Bezeichner, Kommentare, Log- und Fehlermeldungen, Test-, Datei-
  und Branchnamen (z. B. `feat/system-tray`) sowie Werkzeuge und Skripte. Deutsch nur in den Texten
  für Nutzer (`src/i18n/de.ts`) und in der deutschen Doku.
- Commit-Messages auf Englisch, mit Präfix wie `feat:`, `fix:`, `docs:` oder `ci:`.
- `main` ist geschützt: Änderungen kommen über Pull Requests und brauchen eine grüne CI.
- Neue Version: `version` in `package.json` und `src-tauri/Cargo.toml` per Pull Request anheben. Nach
  dem Merge das passende Tag auf `main` pushen, z. B. `v0.2.0`. GitHub testet, baut und
  veröffentlicht dann AppImage und die Pakete für Debian und Arch.

## Aufbau

- `src-tauri/src/api/`: Clockodo-HTTP-Client. Nur hier wird mit Clockodo gesprochen.
- `src-tauri/src/commands.rs`: Schnittstelle zum Frontend, `credentials.rs`: Schlüsselbund,
  `settings.rs`: lokale Konfigurationsdatei.
- `src/services/`: reine Funktionen und Aufrufe ans Backend, `src/stores/app.svelte.ts`: Zustand.
- `docs/images/`: Screenshots für die READMEs, nur mit Demo-Daten.
- `src/lib/components/ui/`: von shadcn-svelte erzeugt, möglichst nicht von Hand ändern.
- `src/i18n/`: Texte. `de.ts` gibt die Schlüssel vor, `en.ts` muss sie alle übersetzen.
- Offizielle API-Spezifikation: https://docs.clockodo.com/openapi.yaml. Sie gehört Clockodo und kommt
  nicht ins Repo.

## Regeln

- Der API-Schlüssel verlässt das Rust-Backend nicht.
- Clockodo ist die einzige Datenquelle. Keine lokale Datenbank, kein Hintergrund-Polling.
- Änderungen an Einträgen übertragen nur geänderte Felder.
- Tests prüfen beobachtbares Verhalten. Keine Abstraktionen auf Vorrat.
