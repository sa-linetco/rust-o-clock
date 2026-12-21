# Hinweise für die Entwicklung

- Projektname ist `rust-o-clock`. Anforderungen stehen in `SPEC.md`.
- Nichts auf dem Host installieren. Alle Befehle laufen über `docker compose` (siehe README).
- `.env` enthält Zugangsdaten: nie committen, ausgeben oder loggen.
- Vor einem Commit müssen `test` und `e2e` durchlaufen. Jeder Commit baut für sich.

## Aufbau

- `src/lib/components/ui/`: von shadcn-svelte erzeugt, möglichst nicht von Hand ändern.

## Regeln

- Der API-Schlüssel verlässt das Rust-Backend nicht.
- Clockodo ist die einzige Datenquelle. Keine lokale Datenbank, kein Hintergrund-Polling.
- Änderungen an Einträgen übertragen nur geänderte Felder.
- Tests prüfen beobachtbares Verhalten. Keine Abstraktionen auf Vorrat.
