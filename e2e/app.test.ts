import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, onTestFailed, test } from "vitest";
import { type Browser, Key, remote } from "webdriverio";
import { addDays, formatDate, toDay, toUtc, weekOf } from "../src/services/time";
import { KEY, MockClockodo, USER } from "./mock-clockodo";

const BINARY = process.env.APP_BINARY ?? "/cache/target/debug/rust-o-clock";
const SCREENSHOTS = "e2e/screenshots";

const mock = new MockClockodo();
const today = toDay(new Date());
const lastWeek = weekOf(addDays(today, -7), true);
// Die App legt ihre Konfiguration neben diese (nicht vorhandene) AppImage-Datei.
const appDir = mkdtempSync(join(tmpdir(), "rust-o-clock-"));
const configFile = join(appDir, "rust-o-clock.config.json");

let driver: ChildProcess;
let app: Browser;

async function startApp() {
  app = await remote({
    hostname: "127.0.0.1",
    port: 4444,
    logLevel: "error",
    waitforTimeout: 5000,
    capabilities: {
      "tauri:options": { application: BINARY },
      "wdio:enforceWebDriverClassic": true,
    } as never,
  });
}

async function portOpen(port: number) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const open = await new Promise<boolean>((resolve) => {
      const socket = connect(port, "127.0.0.1");
      socket.once("connect", () => (socket.end(), resolve(true)));
      socket.once("error", () => resolve(false));
    });
    if (open) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Port ${port} antwortet nicht`);
}

const button = (label: string) =>
  app.$(`//button[normalize-space()="${label}" or @aria-label="${label}"]`);
const rows = () => app.$$('[data-testid="entry"]');
const rowWith = (text: string) => app.$(`//*[@data-testid="entry"][.//*[contains(@title, "${text}")]]`);
/** Direkt vom X-Server, weil der WebKit-Treiber bei ruhender Seite hängen bleiben kann. */
const screenshot = (name: string) =>
  execFileSync("import", ["-window", "rust-o-clock", `${SCREENSHOTS}/${name}.png`]);

const fill = (id: string, value: string) => app.$(`#${id}`).setValue(value);

async function pick(id: string, search: string) {
  await app.$(`#${id}`).click();
  const input = app.$("[data-slot=command-input]");
  await input.waitForDisplayed();
  await input.setValue(search);
  await app.keys(Key.Enter);
  await input.waitForExist({ reverse: true });
}

async function menu(text: string, item: string) {
  await rowWith(text).$("button[aria-pressed]").click();
  const entry = app.$(`[data-testid="details"] button[aria-label="${item}"]`);
  await entry.waitForDisplayed();
  await entry.click();
}

const dialogClosed = () => app.$("[role=dialog]").waitForExist({ reverse: true });

beforeAll(async () => {
  mkdirSync(SCREENSHOTS, { recursive: true });
  mock.add({
    customers_id: 1,
    projects_id: 11,
    services_id: 101,
    billable: 1,
    text: "Startseite gebaut",
    time_since: toUtc(today, 8 * 60),
    time_until: toUtc(today, 10 * 60),
  });
  mock.add({
    customers_id: 2,
    services_id: 102,
    billable: 0,
    text: "Samstagseinsatz",
    time_since: toUtc(lastWeek[5], 17 * 60),
    time_until: toUtc(lastWeek[5], 18 * 60 + 30),
  });
  const url = await mock.listen();
  const log = openSync(`${SCREENSHOTS}/app.log`, "w");
  // Eigene Prozessgruppe, damit am Ende auch Treiber und App beendet werden.
  driver = spawn("tauri-driver", [], {
    // Output of the driver and the app, uploaded as a CI artifact to investigate failures
    stdio: ["ignore", log, log],
    detached: true,
    env: {
      ...process.env,
      CLOCKODO_API_URL: url,
      APPIMAGE: join(appDir, "rust-o-clock.AppImage"),
      LC_ALL: "de_DE.UTF-8",
      RUST_LOG: "info",
    },
  });
  await portOpen(4444);
  await startApp();
});

let testNumber = 0;

/** Records what the app shows when a test fails. */
afterEach(({ task }) => {
  const number = String(++testNumber).padStart(2, "0");
  onTestFailed(async () => {
    try {
      screenshot(`failure-${number}`);
      const shown = await app.execute(() =>
        [...document.querySelectorAll("[role=alert], [role=dialog], [role=alertdialog]")].map(
          (e) => `${e.getAttribute("role")}: ${e.textContent?.replace(/\s+/g, " ").slice(0, 300)}`,
        ),
      );
      console.log(`Visible when test ${number} "${task.name}" failed:`, shown);
    } catch (e) {
      console.log("Could not collect diagnostics:", e);
    }
  });
});

afterAll(async () => {
  await app?.deleteSession().catch(() => {});
  if (driver?.pid) process.kill(-driver.pid);
  mock.close();
});

test("lehnt falsche Zugangsdaten ab und meldet mit richtigen an", async () => {
  await app.$("#email").waitForDisplayed();
  await app.$("#email").setValue(USER);
  await app.$("#key").setValue("falsch");
  await app.keys(Key.Enter);
  await app.$("[role=alert]").waitForDisplayed();
  screenshot("anmeldung");

  await app.$("#key").setValue(KEY);
  await app.keys(Key.Enter);
  await rowWith("Startseite gebaut").waitForDisplayed();
  expect(await app.$("[role=alert]").isExisting()).toBe(false);
});

test("legt per Tastatur einen Eintrag an", async () => {
  await app.keys("n");
  await app.$("[role=dialog]").waitForDisplayed();
  expect(await app.$("#start").getValue()).toBe("10:00");
  await pick("activity", "umz beta");
  await pick("service", "berat");
  await fill("text", "Umzug geplant");
  await fill("duration", "1,5");
  await app.$("#text").click();
  expect(await app.$("#end").getValue()).toBe("11:30");
  screenshot("formular");
  await app.keys([Key.Ctrl, Key.Enter]);
  await dialogClosed();

  await rowWith("Umzug geplant").waitForDisplayed();
  const created = mock.entries.find((e) => e.text === "Umzug geplant")!;
  expect(created).toMatchObject({
    customers_id: 2,
    projects_id: 21,
    services_id: 102,
    billable: 1,
    time_since: toUtc(today, 600),
    time_until: toUtc(today, 690),
  });
  expect(await app.$('[data-testid="week-total"]').getText()).toBe("3:30");
});

test("bearbeitet einen Eintrag", async () => {
  await menu("Umzug geplant", "Bearbeiten");
  await app.$("#end").waitForDisplayed();
  await fill("end", "1115");
  await button("Speichern").click();
  await dialogClosed();
  await rowWith("10:00–11:15").waitForDisplayed();
  expect(mock.entries.find((e) => e.text === "Umzug geplant")!.time_until).toBe(toUtc(today, 675));
});

test("dupliziert einen Eintrag im Anschluss an den letzten", async () => {
  await menu("Startseite gebaut", "Duplizieren");
  await app.$("#start").waitForDisplayed();
  expect(await app.$("#start").getValue()).toBe("11:15");
  expect(await app.$("#end").getValue()).toBe("13:15");
  await button("Speichern").click();
  await dialogClosed();
  await app.waitUntil(async () => (await rows().length) === 3);
});

test("zeigt Fehler von Clockodo im Formular", async () => {
  await app.keys("n");
  const suggestion = app.$('//button[@data-testid="suggestion"][contains(., "Umzug geplant")]');
  await suggestion.waitForDisplayed();
  await suggestion.click();
  await fill("text", "abgelehnt");
  await fill("end", "1400");
  await button("Speichern").click();
  const error = app.$("[role=dialog] [role=alert]");
  await error.waitForDisplayed();
  expect(await error.getText()).toBe("Zeitraum gesperrt");
  await button("Abbrechen").click();
  await dialogClosed();
});

test("löscht erst nach Rückfrage", async () => {
  await menu("11:15–13:15", "Löschen");
  await app.$("[role=alertdialog]").waitForDisplayed();
  await button("Abbrechen").click();
  await app.$("[role=alertdialog]").waitForExist({ reverse: true });
  expect(mock.entries).toHaveLength(4);

  await menu("11:15–13:15", "Löschen");
  await app.$("[role=alertdialog]").waitForDisplayed();
  await app.$("[role=alertdialog]").$("button=Löschen").click();
  await app.waitUntil(async () => (await rows().length) === 2);
  expect(mock.entries).toHaveLength(3);
});

test("speichert Farben je Kunde und Projekt neben dem AppImage", async () => {
  await rowWith("Startseite gebaut").$('button[aria-label^="Farbe ändern"]').click();
  const hex = app.$('input[aria-label="Eigene Farbe (Hex)"]');
  await hex.waitForDisplayed();
  await hex.setValue("#123456");
  await app.keys(Key.Enter);
  await hex.waitForExist({ reverse: true });

  await button("Einstellungen").click();
  await button("Kunden und Projekte").click();
  await app.$('button[aria-label="Farbe ändern: Alpha GmbH / Support"]').click();
  await app.$('button[aria-label="#8bc34a"]').click();
  await app.$('button[aria-label="#8bc34a"]').waitForExist({ reverse: true });
  screenshot("einstellungen");
  await app.keys(Key.Escape);
  await dialogClosed();

  expect(JSON.parse(readFileSync(configFile, "utf8")).colors).toEqual([
    { customer_id: 1, customer: "Alpha GmbH", project_id: 11, project: "Webseite", color: "#123456" },
    { customer_id: 1, customer: "Alpha GmbH", project_id: 12, project: "Support", color: "#8bc34a" },
  ]);
});

const columns = () => app.$$('[data-testid^="column-"]').length;
const hours = async () => {
  const labels = await app.$$('[data-testid="hour"]').map((label) => label.getText());
  return [labels[0], labels.at(-1)];
};

test("blendet Kunden und Projekte in der Auswahl aus", async () => {
  const offered = async () => {
    await app.keys("n");
    await app.$("#activity").click();
    await app.$("[data-slot=command-input]").waitForDisplayed();
    // Nicht getText: Das liefert während der Einblendung noch leere Texte.
    const labels = await app.execute(() =>
      [...document.querySelectorAll("[data-slot=command-item]")].map((e) => e.textContent!.trim()),
    );
    await app.keys(Key.Escape);
    await app.$("[data-slot=command-input]").waitForExist({ reverse: true });
    await app.keys(Key.Escape);
    await dialogClosed();
    return labels;
  };
  const toggle = (name: string) => app.$(`input[aria-label="In Auswahl zeigen: ${name}"]`).click();

  await button("Einstellungen").click();
  await button("Kunden und Projekte").click();
  await toggle("Alpha GmbH / Support");
  await toggle("Beta AG");
  screenshot("auswahlliste");
  await app.keys(Key.Escape);
  await dialogClosed();
  expect(await offered()).toEqual(["Alpha GmbH", "Alpha GmbH / Webseite"]);
  // Vorhandene Einträge bleiben sichtbar und behalten beim Bearbeiten ihr Projekt.
  await menu("Umzug geplant", "Bearbeiten");
  await app.$("#activity").waitForDisplayed();
  expect(await app.$("#activity").getProperty("textContent")).toContain("Beta AG / Umzug");
  await app.keys(Key.Escape);
  await dialogClosed();

  await button("Einstellungen").click();
  await button("Kunden und Projekte").click();
  await button("Alle zeigen").click();
  await app.keys(Key.Escape);
  await dialogClosed();
  expect(await offered()).toHaveLength(6);
});

test("füllt Kunde, Projekt und Leistung über Favoriten mit eigener Beschriftung", async () => {
  await button("Einstellungen").click();
  await button("Favoriten").click();
  await pick("favorite-add", "support");
  await pick("favorite-add", "umzug");
  const label = app.$('input[aria-label="Beschriftung: Alpha GmbH / Support"]');
  await label.setValue("Hilfe");
  await pick("favorite-service-0", "berat");
  await app.pause(200);
  screenshot("favoriten");
  await app.keys(Key.Escape);
  await dialogClosed();
  expect(JSON.parse(readFileSync(configFile, "utf8")).favorites).toMatchObject([
    { label: "Hilfe", customer_id: 1, project_id: 12, service_id: 102, service: "Beratung" },
    { label: "Umz", customer_id: 2, project_id: 21, service_id: null },
  ]);

  await app.keys("n");
  const favorite = (name: string) => app.$(`//button[@data-testid="favorite"][.="${name}"]`);
  await favorite("Hilfe").waitForDisplayed();
  expect(await favorite("Hilfe").getAttribute("aria-pressed")).toBe("false");
  expect((await favorite("Hilfe").getCSSProperty("background-color")).parsed.hex).toBe("#8bc34a");
  await favorite("Hilfe").click();
  expect(await favorite("Hilfe").getAttribute("aria-pressed")).toBe("true");
  expect(await app.$("#activity").getProperty("textContent")).toContain("Alpha GmbH / Support");
  expect(await app.$("#service").getProperty("textContent")).toContain("Beratung");
  await app.pause(200);
  screenshot("favorit-gewaehlt");

  // Ohne hinterlegte Leistung bleibt die bisherige stehen.
  await favorite("Umz").click();
  expect(await favorite("Hilfe").getAttribute("aria-pressed")).toBe("false");
  expect(await app.$("#activity").getProperty("textContent")).toContain("Beta AG / Umzug");
  expect(await app.$("#service").getProperty("textContent")).toContain("Beratung");
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("blendet Leistungen in der Auswahl aus", async () => {
  await button("Einstellungen").click();
  await button("Leistungen").click();
  await app.$('input[aria-label="In Auswahl zeigen: Beratung"]').click();
  screenshot("leistungen");
  await app.keys(Key.Escape);
  await dialogClosed();

  await app.keys("n");
  await app.$("#service").click();
  await app.$("[data-slot=command-input]").waitForDisplayed();
  const labels = await app.execute(() =>
    [...document.querySelectorAll("[data-slot=command-item]")].map((e) => e.textContent!.trim()),
  );
  expect(labels).toEqual(["Entwicklung"]);
  await app.keys(Key.Escape);
  await app.$("[data-slot=command-input]").waitForExist({ reverse: true });

  // Lange Namen sind in der Kundenliste vollständig zu lesen.
  await app.$("#activity").click();
  await app.$("[data-slot=command-input]").waitForDisplayed();
  await app.pause(200);
  screenshot("kundenliste");
  const cutOff = await app.execute(
    () =>
      [...document.querySelectorAll("[data-slot=command-item] span")].filter(
        (e) => e.scrollWidth > e.clientWidth && e.textContent,
      ).length,
  );
  expect(cutOff).toBe(0);
  await app.keys(Key.Escape);
  await app.$("[data-slot=command-input]").waitForExist({ reverse: true });
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("zeigt Montag bis Freitag und das Wochenende nur mit Buchungen", async () => {
  await app.keys("t");
  // Läuft der Test am Wochenende, ist der heutige Tag gebucht und damit zusätzlich sichtbar.
  const isWeekend = [0, 6].includes(new Date().getDay());
  expect(await columns()).toBe(isWeekend ? 6 : 5);
  expect(await hours()).toEqual(["06:00", "16:00"]);
  // Auch die Uhrzeit am Ende des Zeitraums ist ganz im Fenster.
  const endVisible = await app.execute(() => {
    const labels = document.querySelectorAll('[data-testid="hour"]');
    return labels[labels.length - 1].getBoundingClientRect().bottom <= window.innerHeight;
  });
  expect(endVisible).toBe(true);
  screenshot("woche");

  await app.keys(Key.ArrowLeft);
  await rowWith("Samstagseinsatz").waitForDisplayed();
  expect(await columns()).toBe(6);
  expect(await app.$(`[data-testid="column-${lastWeek[5]}"]`).isExisting()).toBe(true);
  // Die Buchung bis 18:30 erweitert den Zeitraum.
  expect(await hours()).toEqual(["06:00", "19:00"]);
  screenshot("wochenende");
  await app.keys("t");
  await rowWith("Startseite gebaut").waitForDisplayed();
});

/** Bildschirmposition einer Uhrzeit bei sichtbarem Zeitraum von 06:00 bis 16:00 */
async function point(day: string, hour: number) {
  const column = app.$(`[data-testid="column-${day}"]`);
  const [{ x, y }, { width, height }] = [await column.getLocation(), await column.getSize()];
  return { x: Math.round(x + width / 2), y: Math.round(y + ((hour - 6) / 10) * height) };
}

async function clickAt(day: string, hour: number, times = 1) {
  // Abstand zum vorigen Klick, sonst zählt der Browser beide zusammen.
  await app.pause(600);
  const pointer = app.action("pointer").move({ ...(await point(day, hour)), origin: "viewport" });
  for (let i = 0; i < times; i++) pointer.down().up();
  await pointer.perform();
}

test("zeigt unter der Maus die Startzeit und legt dort per Klick an", async () => {
  await app.action("pointer").move({ ...(await point(today, 13.3)), origin: "viewport" }).perform();
  const preview = app.$('[data-testid="slot-preview"]');
  await preview.waitForDisplayed();
  expect(await preview.getProperty("textContent")).toMatch(/^\s*Start\s+13:15\s*$/);
  screenshot("vorschau");

  // Auch wer aus Gewohnheit doppelt klickt, behält das Formular offen.
  for (const times of [1, 2]) {
    await clickAt(today, 13.3, times);
    await app.$("#start").waitForDisplayed();
    await app.pause(300);
    expect(await app.$("#start").getValue()).toBe("13:15");
    expect(await app.$("#end").getValue()).toBe("13:30");
    await app.keys(Key.Escape);
    await dialogClosed();
  }
});

/** Ein Werktag derselben Woche, der nicht heute ist */
const otherDay = weekOf(today, true).slice(0, 5).find((day) => day !== today)!;

test("zeigt per Klick eine Detailkarte und lässt den Eintrag ausgewählt", async () => {
  await clickAt(today, 9);
  const details = app.$('[data-testid="details"]');
  await details.waitForDisplayed();
  const text = await details.getText();
  for (const part of ["Alpha GmbH", "Webseite", "Entwicklung", "Startseite gebaut", "2:00 h"])
    expect(text).toContain(part);
  expect(text).toContain("08:00 – 10:00 Uhr");
  await app.pause(200);
  screenshot("auswahl");

  // Ein Klick daneben schließt nur die Karte und wählt die Spalte.
  await clickAt(otherDay, 14);
  await details.waitForExist({ reverse: true });
  expect(await app.$("[role=dialog]").isExisting()).toBe(false);
});

test("kopiert und verschiebt mit Strg+C, Strg+X und Strg+V in die Spalte unter der Maus oder die gewählte", async () => {
  const matching = () => mock.entries.filter((e) => e.text === "Startseite gebaut");
  const original = matching()[0].id;
  const blocks = (day: string) =>
    app.$$(`[data-testid="column-${day}"] [data-testid="entry"]`).length;

  await clickAt(today, 9);
  await app.keys([Key.Ctrl, "c"]);
  // Eingefügt wird ohne Klick in die Spalte unter der Maus.
  await app.keys(Key.Escape);
  await app.action("pointer").move({ ...(await point(otherDay, 14)), origin: "viewport" }).perform();
  await app.keys([Key.Ctrl, "v"]);
  await app.waitUntil(async () => (await blocks(otherDay)) === 1);
  expect(matching()).toHaveLength(2);
  const copy = matching().find((e) => e.id !== original)!;
  expect(copy).toMatchObject({
    time_since: toUtc(otherDay, 480),
    time_until: toUtc(otherDay, 600),
    projects_id: 11,
    services_id: 101,
  });

  // Die Kopie ist ausgewählt. Ausschneiden allein ändert in Clockodo nichts.
  await app.keys([Key.Ctrl, "x"]);
  expect(matching()).toHaveLength(2);
  await app.$(`[data-testid="day-${today}"] button`).click();
  await app.keys([Key.Ctrl, "v"]);
  await app.waitUntil(async () => (await blocks(otherDay)) === 0);
  expect(matching()).toHaveLength(2);
  expect(copy.time_since).toBe(toUtc(today, 480));

  // Esc hebt auch die Auswahl der Tagesspalte auf.
  const header = app.$(`[data-testid="day-${otherDay}"] button`);
  await header.click();
  expect(await header.getAttribute("aria-pressed")).toBe("true");
  await app.keys(Key.Escape);
  expect(await header.getAttribute("aria-pressed")).toBe("false");

  mock.entries = mock.entries.filter((e) => e !== copy);
  await app.keys("r");
  await app.waitUntil(async () => (await blocks(today)) === 2);
});

/** Zieht mit der Maus, Angaben in Stunden. */
async function dragMouse(day: string, from: number, toDay: string, to: number) {
  const [start, end] = [await point(day, from), await point(toDay, to)];
  await app
    .action("pointer")
    .move({ ...start, origin: "viewport" })
    .down()
    .move({ x: start.x, y: start.y + 8, origin: "viewport" })
    .move({ ...end, origin: "viewport", duration: 100 })
    .up()
    .perform();
}

test("verschiebt und verlängert Einträge mit der Maus", async () => {
  const entry = () => mock.entries.find((e) => e.text === "Startseite gebaut")!;
  const other = otherDay;

  await dragMouse(today, 9, other, 11.5);
  await rowWith("10:30–12:30").waitForDisplayed();
  expect(entry()).toMatchObject({
    time_since: toUtc(other, 630),
    time_until: toUtc(other, 750),
    customers_id: 1,
    projects_id: 11,
  });

  // Untere Kante: 12:30 auf 13:15, danach obere Kante: 10:30 auf 11:00
  await dragMouse(other, 12.47, other, 13.22);
  await rowWith("10:30–13:15").waitForDisplayed();
  await dragMouse(other, 10.53, other, 11.03);
  await rowWith("11:00–13:15").waitForDisplayed();
  expect(await app.$("[role=dialog]").isExisting()).toBe(false);

  // Zurück für die folgenden Tests
  await dragMouse(other, 12, today, 9);
  await rowWith("08:00–10:15").waitForDisplayed();
  expect(entry().time_since).toBe(toUtc(today, 480));
});

test("zieht im leeren Raster einen Zeitraum auf", async () => {
  await dragMouse(today, 13.1, today, 14.6);
  await app.$("#start").waitForDisplayed();
  expect(await app.$("#start").getValue()).toBe("13:00");
  expect(await app.$("#end").getValue()).toBe("14:45");
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("wählt ein Datum im Kalender aus", async () => {
  const calendar = app.$('[data-testid="calendar-popover"]');
  const dayButton = (day: string) =>
    app.$(`[data-testid="calendar-popover"] [data-bits-day][data-value="${day}"]:not([data-outside-month])`);
  const week = weekOf(today, true);
  await app.$(`button[aria-label="Abwesenheit eintragen: ${week[1]}"]`).click();
  await app.$("#absence-from").waitForDisplayed();
  expect(await calendar.isExisting()).toBe(false);

  await app.$("#absence-to").click();
  await dayButton(week[1]).waitForDisplayed();
  await app.pause(200);
  screenshot("datum");
  // Beim Tippen folgt der Kalender, Esc schließt nur ihn.
  await fill("absence-to", "15.3.2027");
  await dayButton("2027-03-15").waitForExist();
  await app.keys(Key.Escape);
  await calendar.waitForExist({ reverse: true });
  expect(await app.$("#absence-to").isDisplayed()).toBe(true);

  await app.$("#absence-to").click();
  await dayButton("2027-03-18").waitForDisplayed();
  await dayButton("2027-03-18").click();
  await calendar.waitForExist({ reverse: true });
  expect(await app.$("#absence-to").getValue()).toBe("18.03.2027");

  // Mit der Tastatur: Pfeil runter öffnet, Pfeil rechts wählt den Folgetag.
  await app.keys(Key.ArrowDown);
  await calendar.waitForDisplayed();
  await app.pause(200);
  await app.keys(Key.ArrowRight);
  await app.keys(Key.Enter);
  await calendar.waitForExist({ reverse: true });
  expect(await app.$("#absence-to").getValue()).toBe("19.03.2027");
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("trägt Abwesenheiten ein, ändert und löscht sie", async () => {
  const week = weekOf(today, true);
  const bar = (text: string) => app.$(`//*[@data-testid="absence"][contains(., "${text}")]`);
  const card = (label: string) =>
    app.$(`[data-testid="absence-details"] button[aria-label="${label}"]`);

  // Überstundenabbau: Die Stunden folgen den gewählten Tagen.
  await button("Abwesenheit").click();
  await app.$("#absence-from").waitForDisplayed();
  await button("Überstundenabbau").click();
  await fill("absence-from", formatDate(week[3]));
  await fill("absence-to", formatDate(week[3]));
  await app.$("#absence-note").click();
  const hours = app.$("#absence-hours");
  await app.waitUntil(async () => (await hours.getValue()) === "8");
  await fill("absence-to", formatDate(week[4]));
  await app.$("#absence-note").click();
  await app.waitUntil(async () => (await hours.getValue()) === "14");
  await app.pause(200);
  screenshot("abwesenheit");
  await button("Speichern").click();
  await dialogClosed();
  await bar("Überstundenabbau").waitForDisplayed();
  expect(mock.absences[0]).toMatchObject({
    type: 3,
    date_since: week[3],
    date_until: week[4],
    count_hours: 14,
  });

  // Ein Klick in die Ganztagszeile belegt den Tag vor.
  await app.$(`button[aria-label="Abwesenheit eintragen: ${week[1]}"]`).click();
  await app.$("#absence-from").waitForDisplayed();
  expect(await app.$("#absence-from").getValue()).toBe(formatDate(week[1]));
  await button("Krank").click();
  await fill("absence-to", formatDate(week[3]));
  await button("Speichern").click();
  await app.$("[role=dialog] [role=alert]").waitForDisplayed();
  await fill("absence-to", formatDate(week[2]));
  await button("Speichern").click();
  await dialogClosed();
  await bar("Krank").waitForDisplayed();
  expect(mock.absences[1]).toMatchObject({ type: 4, sick_note: false, date_until: week[2] });

  // Krankmeldung nachtragen
  await bar("Krank").click();
  await card("Bearbeiten").waitForDisplayed();
  await app.pause(200);
  screenshot("abwesenheit-karte");
  await card("Bearbeiten").click();
  await button("Krank mit Krankmeldung").click();
  await button("Speichern").click();
  await dialogClosed();
  await bar("Krank mit Krankmeldung").waitForDisplayed();
  expect(mock.absences[1].sick_note).toBe(true);

  await app.$(`button[aria-label="Abwesenheit eintragen: ${week[0]}"]`).click();
  await app.$("#absence-from").waitForDisplayed();
  await button("Arbeit außer Haus").click();
  await app.$("#absence-note").setValue("Konferenz");
  await button("Speichern").click();
  await dialogClosed();
  await bar("Arbeit außer Haus").waitForDisplayed();
  expect(mock.absences[2]).toMatchObject({ type: 9, date_since: week[0], note: "Konferenz" });

  for (const name of ["Krank", "Überstundenabbau", "Arbeit außer Haus"]) {
    await bar(name).click();
    await card("Löschen").waitForDisplayed();
    await card("Löschen").click();
    await app.$("[role=alertdialog]").$("button=Löschen").click();
    await bar(name).waitForExist({ reverse: true });
  }
  expect(mock.absences).toHaveLength(0);
});

test("zeigt Mitarbeitern nur, was sie mit Abwesenheiten tun dürfen", async () => {
  const [, tuesday, wednesday, thursday] = weekOf(today, true);
  mock.addAbsence({ type: 1, status: 0, date_since: tuesday, date_until: tuesday }, false);
  mock.addAbsence({ type: 8, status: 1, date_since: wednesday, date_until: thursday }, false);
  await app.keys("r");
  const bar = (status: number) => app.$(`[data-testid="absence"][data-status="${status}"]`);
  const actions = () => app.$$('[data-testid="absence-details"] button').length;

  await bar(1).waitForDisplayed();
  expect(await bar(1).getProperty("textContent")).toBe("Homeoffice");
  await bar(1).click();
  await app.$('[data-testid="absence-details"]').waitForDisplayed();
  expect(await actions()).toBe(0);
  await app.keys(Key.Escape);
  await app.$('[data-testid="absence-details"]').waitForExist({ reverse: true });

  await bar(0).click();
  await button("Antrag zurückziehen").waitForDisplayed();
  expect(await app.$('[data-testid="absence-details"]').getProperty("textContent")).toContain(
    "Zum Ändern zurückziehen und neu beantragen.",
  );
  await app.pause(200);
  screenshot("antrag");
  expect(await actions()).toBe(1);
  await button("Antrag zurückziehen").click();
  await app.$("[role=alertdialog]").$("button=Löschen").click();
  await bar(0).waitForExist({ reverse: true });

  mock.absences = [];
  await app.keys("r");
  await bar(1).waitForExist({ reverse: true });
});

test("zeigt Feiertage und rechnet sie beim Überstundenabbau heraus", async () => {
  const [, , , thursday, friday] = weekOf(today, true);
  mock.holidays = [
    { evaluated_date: thursday, name: "Heiligabend", half_day: true },
    { evaluated_date: friday, name: "1. Weihnachtstag", half_day: false },
  ];
  mock.addAbsence({ type: 1, date_since: thursday, date_until: thursday });
  await app.keys("r");
  const labels = () =>
    app.execute(() =>
      [...document.querySelectorAll('[data-testid="holiday"]')].map((e) => e.textContent),
    );
  await app.waitUntil(async () => (await labels()).length === 2);
  expect(await labels()).toEqual(["½ Heiligabend", "1. Weihnachtstag"]);
  await app.$('[data-testid="absence"]').waitForDisplayed();
  screenshot("feiertage");

  // Der Feiertag verdeckt den Tag nicht.
  await app.$(`button[aria-label="Abwesenheit eintragen: ${friday}"]`).click();
  await app.$("#absence-from").waitForDisplayed();
  await button("Überstundenabbau").click();
  await fill("absence-from", formatDate(thursday));
  await app.$("#absence-note").click();
  await app.waitUntil(async () => (await app.$("#absence-hours").getValue()) === "4");
  await app.keys(Key.Escape);
  await dialogClosed();

  mock.holidays = [];
  mock.absences = [];
  await app.keys("r");
  await app.waitUntil(async () => (await labels()).length === 0);
});

test("stellt Zeitraum, Wochenende und Sprache um", async () => {
  await button("Einstellungen").click();
  await app.$("#day-start").selectByAttribute("value", "7");
  await app.$("#day-end").selectByAttribute("value", "20");
  await app.$("#show-weekend").click();
  await button("English").click();
  await button("Close").click();
  await dialogClosed();
  expect(await button("Today").isDisplayed()).toBe(true);
  expect(await columns()).toBe(7);
  expect(await hours()).toEqual(["07:00", "20:00"]);
  expect(JSON.parse(readFileSync(configFile, "utf8"))).toMatchObject({
    language: "en",
    show_weekend: true,
    day_start: 7,
    day_end: 20,
  });
});

test("trägt das AppImage auf Wunsch ins Anwendungsmenü ein", async () => {
  // Der UI-Test setzt XDG_DATA_HOME auf /tmp/data.
  const entry = "/tmp/data/applications/rust-o-clock.desktop";
  const icon = "/tmp/data/icons/hicolor/256x256/apps/rust-o-clock.png";
  await button("Settings").click();
  const toggle = app.$("#desktop-integration");
  await toggle.waitForDisplayed();
  expect(await toggle.isSelected()).toBe(false);
  await toggle.click();
  await app.waitUntil(() => existsSync(entry));
  expect(readFileSync(entry, "utf8")).toContain(`Exec="${join(appDir, "rust-o-clock.AppImage")}"`);
  expect(existsSync(icon)).toBe(true);
  expect(await app.$("[role=status]").getProperty("textContent")).toContain("restart");
  await toggle.click();
  await app.waitUntil(() => !existsSync(entry));
  expect(existsSync(icon)).toBe(false);
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("wechselt zwischen heller und dunkler Darstellung", async () => {
  const isDark = () => app.execute(() => document.documentElement.classList.contains("dark"));
  await button("Settings").click();
  await button("Dark").click();
  expect(await isDark()).toBe(true);
  await app.keys(Key.Escape);
  await dialogClosed();
  // Das fast schwarze Blau wird nur in der Anzeige aufgehellt.
  const bar = rowWith("Startseite gebaut").$('button[aria-label^="Change color"] span');
  expect((await bar.getCSSProperty("background-color")).parsed.hex).not.toBe("#123456");
  expect(readFileSync(configFile, "utf8")).toContain("#123456");
  await app.pause(200);
  screenshot("dunkel");
  await button("Settings").click();
  await button("Light").click();
  expect(await isDark()).toBe(false);
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("passt sich schmalen Fenstern an", async () => {
  await app.setWindowSize(380, 640);
  screenshot("schmal");
  const overflow = await app.execute(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("behält Anmeldung und Einstellungen nach einem Neustart", async () => {
  await app.deleteSession();
  await startApp();
  await rowWith("Startseite gebaut").waitForDisplayed();
  expect(await button("Today").isDisplayed()).toBe(true);
  const bar = rowWith("Startseite gebaut").$('button[aria-label^="Change color"] span');
  expect((await bar.getCSSProperty("background-color")).parsed.hex).toBe("#123456");
  expect(existsSync(configFile)).toBe(true);
  expect(readFileSync(configFile, "utf8")).not.toContain(KEY);
});

test("Abmelden entfernt die gespeicherten Zugangsdaten", async () => {
  await button("Settings").click();
  await button("Sign out").click();
  await app.$("#email").waitForDisplayed();
  await app.deleteSession();
  await startApp();
  await app.$("#email").waitForDisplayed();
});

test("meldet mit den Zugangsdaten aus .env automatisch an", async () => {
  const restartWithEnv = async (key: string) => {
    writeFileSync(join(appDir, ".env"), `CLOCKODO_API_USER=${USER}\nCLOCKODO_API_KEY=${key}\n`);
    await app.deleteSession();
    await startApp();
  };

  await restartWithEnv("falsch");
  await app.$("[role=alert]").waitForDisplayed();
  expect(await app.$("#email").getValue()).toBe(USER);

  await restartWithEnv(KEY);
  await rowWith("Startseite gebaut").waitForDisplayed();

  // Nach dem Abmelden genügt ein Klick, der Schlüssel erscheint nicht in der Maske.
  await button("Settings").click();
  await button("Sign out").click();
  await app.$("#email").waitForDisplayed();
  expect(await app.$("#email").getValue()).toBe(USER);
  expect(await app.$("#key").getValue()).toBe("");
  await button("Connect").click();
  await rowWith("Startseite gebaut").waitForDisplayed();
});
