# rust-o-clock

A native Clockodo client for Linux.

Maßgebliche Anforderungen mit den seither getroffenen Entscheidungen.

## Ziel

Schlanke Linux-Desktop-Anwendung zur manuellen Erfassung, Bearbeitung und Verwaltung von
Arbeitszeiten in Clockodo.

## Technik

Tauri 2, Rust (Edition 2024), Svelte 5, TypeScript, Tailwind CSS, shadcn-svelte, Vite, reqwest,
serde, keyring, tracing. Tests mit Vitest, Cargo Test, wiremock und WebdriverIO über
tauri-driver. Entwicklung und Build ausschließlich in Docker. Distribution als AppImage sowie als
Paket für Debian und Arch Linux.

## Funktionen

**Anmeldung:** E-Mail-Adresse und API-Schlüssel über die Oberfläche, Prüfung beim Verbinden,
Speicherung im System-Schlüsselbund, Abmelden über die Einstellungen. Stehen Zugangsdaten in
einer `.env`, meldet sich die App damit automatisch an.

**Zeiterfassung:** Einträge anzeigen, erstellen, bearbeiten, duplizieren und löschen.
Durchsuchbare Auswahl von Kunde, Projekt und Leistung. Startzeit aus dem letzten Eintrag, Dauer aus Start und Ende (und umgekehrt).

**Übersicht:** Wochenkalender mit Tagen als Spalten, kräftigeren Linien zur vollen Stunde und
feinen im 15-Minuten-Raster, dazu die aktuelle Uhrzeit. Tages- und Wochensummen, Navigation,
Sprung zu heute, manuelles Aktualisieren. Einstellbar sind der Zeitraum (Standard 06:00 bis
16:00) und ob das Wochenende erscheint (Standard nein). Buchungen am Wochenende oder außerhalb
des Zeitraums sind immer sichtbar. Einträge lassen sich im 15-Minuten-Raster aufziehen, verschieben
und an den Kanten verlängern oder verkürzen. Ein Klick wählt einen Eintrag
aus und zeigt daneben eine Detailkarte mit den Aktionen.
Kopieren, Ausschneiden und Einfügen per Tastatur, Ziel ist die
Tagesspalte unter der Maus, sonst die gewählte. `Esc` hebt die Auswahl auf.

**Plus- und Minusstunden:** hinter der Arbeitszeit jedes Tages und der Woche in Klammern, grün oder
rot, z. B. „6:45 (+15m)“. Die Werte kommen aus Clockodos Bericht (`/userreports`), Urlaub und andere
Abwesenheiten sind dort schon verrechnet. Nur die gezeigte Woche zählt, nicht das übrige
Stundenkonto, und für künftige Tage gibt es keinen Wert.

**Automatischer Pausenabzug:** Zieht Clockodo nach einer Pausenregel Zeit ab, steht eine rote
Kaffeetasse hinter den Plus- und Minusstunden des Tages und der Woche. Die gebuchte Zeit im Kopf
bleibt die Summe der Einträge, die Plus- und Minusstunden enthalten den Abzug schon. Beim Überfahren
des Tages- oder Wochenkopfs zeigt dann ein Tooltip gebuchte Zeit, Differenz und abgezogene Pause. Die
Pause ist Clockodos Arbeitszeit (`/v2/workTimes`) minus der angerechneten Zeit aus dem Bericht. Für
Tage mit Abwesenheit oder laufender Stoppuhr lässt sie sich so nicht bestimmen und fehlt.

**Abwesenheiten:** Urlaub, Überstundenabbau, Arbeit außer Haus sowie Krankheit mit und ohne
Krankmeldung für ganze Tage.
Alle übrigen Arten werden nur angezeigt. Stunden für den Überstundenabbau ergeben sich aus den
Sollstunden der gewählten Tage. Ob etwas beantragt oder sofort genehmigt ist, entscheidet Clockodo.
Genehmigtes ändern kann nur, wer Abwesenheiten verwalten darf, offene Anträge sind zurückziehbar.
Die App bietet nur an, was die API kann: Ein Antrag lässt sich nicht bearbeiten, und das wird auch
nicht durch heimliches Löschen und Neuanlegen nachgebildet.
Feiertage aus Clockodo stehen in derselben Zeile, halbe mit „½“.

**Farben:** Clockodo kennt nur eine Farbe je Kunde. Die App bietet zusätzlich eigene Farben je
Kombination aus Kunde und Projekt. Ohne eigene Farbe gilt die Kundenfarbe.

**Auswahl:** Kunden, Projekte und Leistungen lassen sich einzeln aus der Auswahl beim Erfassen ausblenden.
Vorhandene Einträge bleiben sichtbar, neue Projekte erscheinen zunächst.

**Abrechenbarkeit:** wird nicht angezeigt. Beim Anlegen und beim Projektwechsel gilt die Vorgabe,
die in Clockodo für Projekt oder Kunde hinterlegt ist.

**Favoriten:** Knöpfe im Formular in der Projektfarbe, die Kunde, Projekt und auf Wunsch die
Leistung eintragen. Beschriftung und Reihenfolge sind einstellbar.

**Lokale Konfiguration:** Farben, Favoriten, Sichtbarkeit, Wochenansicht und Sprache in `rust-o-clock.config.json` neben dem AppImage,
ersatzweise im Konfigurationsordner des Benutzers.

**Datumsfelder:** Tippen oder Auswahl im Kalender, Pfeil runter öffnet ihn per Tastatur.

**Oberfläche:** responsiv, hell, dunkel oder wie das System, per Tastatur bedienbar,
Deutsch und Englisch, X11 und Wayland.

**Verhalten:** Ein erneuter Start holt das vorhandene Fenster nach vorn. Gibt es einen
Infobereich für Tray-Symbole, blendet Schließen das Fenster nur aus, das Tray-Menü holt es zurück
oder beendet die App. Ohne Infobereich beendet Schließen die App.
Auf Wunsch trägt sich das AppImage mit Icon ins Anwendungsmenü ein, damit Dock und Taskleiste es
erkennen. Ein verschobenes AppImage wird beim Start nachgetragen. Daten werden beim Öffnen, bei Fokus nach längerer Pause, beim Wechsel des Zeitraums und nach
Änderungen geladen.

## Zurückgestellt

- AUR-Paket

## Nicht-Ziele

Stoppuhr, Idle Detection, Erinnerungen, mehrere Profile, CLI, KDE-Plasmoid, Offline-Erfassung,
Qt, Electron. Laufende Uhren und Pauschalen werden angezeigt, aber nicht bearbeitet.
