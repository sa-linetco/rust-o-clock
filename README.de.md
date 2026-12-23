<img src="src-tauri/icons/128x128.png" alt="" width="96" align="right">

# rust-o-clock

[English](README.md) · **Deutsch**

Ein inoffizieller Desktop-Client für [Clockodo](https://www.clockodo.com) unter Linux.

Clockodo ist ein Webdienst zur Zeiterfassung. Unternehmen erfassen damit Arbeitszeiten je Kunde und
Projekt sowie Urlaub und Krankheit. rust-o-clock bringt deine eigene Zeiterfassung in ein schnelles
Desktop-Fenster: einen Wochenkalender, in dem du Einträge mit Maus oder Tastatur anlegst, verschiebst
und kopierst.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/de-dark.png">
  <img src="docs/images/de-light.png" alt="Wochenkalender mit farbigen Zeiteinträgen, einer Abwesenheit und Feiertagen. Eine Karte zeigt Details zum ausgewählten Eintrag.">
</picture>

> Dies ist ein unabhängiges Projekt. Es steht in keiner Verbindung zu Clockodo und wird von dort
> weder unterstützt noch betreut. Du brauchst ein eigenes Clockodo-Konto.

## Funktionen

- **Wochenkalender** im 15-Minuten-Raster mit Tages- und Wochensummen und einstellbarem Zeitraum
- **Schnell buchen:** in den Kalender klicken oder ziehen oder Favoriten-Knöpfe mit eigener
  Beschriftung nutzen
- **Umräumen:** Einträge auf andere Tage verschieben, an den Kanten verlängern oder verkürzen,
  kopieren, ausschneiden und einfügen
- **Farben je Kunde und Projekt.** Clockodo selbst kennt nur eine Farbe je Kunde.
- **Plus- und Minusstunden** pro Tag und für die gezeigte Woche, wie Clockodo sie berechnet, mit
  Hinweis auf automatisch abgezogene Pausen
- **Abwesenheiten:** Urlaub, Überstundenabbau, Krankheit und Arbeit außer Haus, dazu Feiertage
- **Aufgeräumte Listen:** Kunden, Projekte und Leistungen ausblenden, auf die du nie buchst
- **Bleibt griffbereit:** Schließen behält die App im System-Tray, wenn der Desktop eines hat
- Hell und dunkel, Deutsch und Englisch

Die App ist für deine eigenen Zeiten gedacht. Eine Stoppuhr, einen Offline-Modus, Auswertungen oder
Teamverwaltung gibt es nicht.

## Installation

Du brauchst Linux auf x86_64. Lade die App von der [Release-Seite](../../releases) oder
[baue sie selbst](#entwicklung).

**Debian und Ubuntu:** Installiere das `.deb`-Paket. Es trägt die App ins Anwendungsmenü ein und
installiert die nötigen Bibliotheken mit. Getestet unter Ubuntu 22.04 und 24.04 sowie Debian 12.

```sh
sudo apt install ./rust-o-clock_*_amd64.deb
```

**Arch Linux und Ableger wie CachyOS:** Installiere das `.pkg.tar.zst`-Paket. Auch das trägt die App
ins Anwendungsmenü ein und installiert die nötigen Bibliotheken mit.

```sh
sudo pacman -U rust-o-clock-*-x86_64.pkg.tar.zst
```

**Jede andere Distribution:** Nimm das AppImage. Es braucht keine Installation, aber glibc 2.36 oder
neuer (zum Beispiel ein aktuelles Arch oder Fedora). Mach es ausführbar und starte es:

```sh
chmod +x rust-o-clock_*.AppImage
./rust-o-clock_*.AppImage
```

Beim ersten Start gibst du deine E-Mail-Adresse und deinen API-Schlüssel ein. Den Schlüssel findest du
in Clockodo unter „Persönliche Daten“.

**Wenn etwas nicht klappt**

- *Kein FUSE auf dem System (AppImage):* Starte mit `--appimage-extract-and-run`.
- *Leeres Fenster oder Absturz, vor allem unter Wayland:* Setze `GDK_BACKEND=x11` oder
  `WEBKIT_DISABLE_DMABUF_RENDERER=1` vor den Befehl. Die App wird unter X11 entwickelt und ist unter
  Wayland kaum getestet.
- *Dock oder Taskleiste zeigen ein Zahnrad statt des Icons (AppImage):* Schalte in den Einstellungen
  *Im Anwendungsmenü anzeigen* ein. Erscheint das Icon nicht nach wenigen Sekunden, starte die App
  neu.
- *Du musst dich jedes Mal neu anmelden:* Die App braucht einen laufenden Schlüsselbund wie GNOME
  Keyring oder KWallet.

## Deine Daten

Die App spricht nur mit der Clockodo-API. Jede Anfrage enthält deine E-Mail-Adresse als technischen
Kontakt, weil Clockodo einen verlangt.

- **API-Schlüssel:** liegt im System-Schlüsselbund, nie in einer Datei.
- **Einstellungen:** liegen in `rust-o-clock.config.json` neben dem AppImage oder unter
  `~/.config/rust-o-clock/`, bei den Paketen für Debian und Arch oder falls der Ordner nicht
  beschreibbar ist. Kopiere die Datei, um Farben und Favoriten auf einen anderen Rechner mitzunehmen.
- **Optional:** Sind `CLOCKODO_API_USER` und `CLOCKODO_API_KEY` als Umgebungsvariablen oder in einer
  `.env` neben dem AppImage oder im aktuellen Ordner gesetzt, meldet sich die App damit an.

## Bedienung

| Aktion | So geht's |
|---|---|
| Neuer Eintrag | In den Kalender klicken (15 Minuten) oder einen Zeitraum aufziehen |
| Details, bearbeiten, duplizieren, löschen | Eintrag anklicken |
| Verschieben oder Dauer ändern | Eintrag oder obere/untere Kante ziehen, `Esc` bricht ab |
| Kopieren / ausschneiden | `Strg+C` / `Strg+X` |
| In den Tag unter der Maus einfügen | `Strg+V` |
| Abwesenheit eintragen | In die Zeile unter den Tagesköpfen klicken oder ziehen |
| Formular speichern | `Strg+Enter` |
| Vorige / nächste / aktuelle Woche | `←` / `→` / `T` |
| Neuer Eintrag ohne Maus | `N` |
| Aktualisieren | `R` |

Was du mit Abwesenheiten tun kannst, hängt von deinen Rechten in Clockodo ab. Normale Mitarbeiter
stellen Anträge und können sie zurückziehen, solange sie nicht genehmigt sind.

## Entwicklung

Gebaut mit [Tauri 2](https://tauri.app), Rust, Svelte 5 und TypeScript. Du brauchst nur Docker mit
Compose. Toolchains und Abhängigkeiten bleiben im Image und in Docker-Volumes.

```sh
docker compose up                # App mit Hot Reload, Fenster über X11
docker compose run --rm test     # Typprüfung, Lints, Unit- und API-Tests
docker compose run --rm e2e      # UI-Tests, Screenshots in e2e/screenshots
docker compose run --rm build    # AppImage und .deb nach dist-appimage/
docker compose run --rm package-arch   # Arch-Paket aus diesem .deb
docker compose run --rm shell    # Shell im Container
docker compose --profile tools down --volumes   # alles wieder entfernen
```

Ist deine Benutzer-ID nicht 1000, baue zuerst das Image mit
`env UID=$(id -u) GID=$(id -g) docker compose build app`.

Ein Clockodo-Konto ist dafür nicht nötig, die Tests laufen gegen einen Mock-Server. Die Ausnahme ist
`docker compose run --rm live`, das den Client gegen die echte API prüft. **Nutze es nur mit einem
Testkonto.** Es legt für das Konto aus der `.env` Zeiteinträge und Abwesenheiten an und löscht sie.

[SPEC.md](SPEC.md) beschreibt die Anforderungen, [AGENTS.md](AGENTS.md) den Aufbau des Codes.

Issues und Pull Requests sind willkommen. Bitte niemals API-Schlüssel oder eine `.env` mitschicken.

## Lizenz

[MIT](LICENSE). Clockodo ist eine Marke des jeweiligen Inhabers.
