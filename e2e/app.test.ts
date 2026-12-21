import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { connect } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type Browser, Key, remote } from "webdriverio";
import { toDay, toUtc } from "../src/services/time";
import { KEY, MockClockodo, USER } from "./mock-clockodo";

const BINARY = process.env.APP_BINARY ?? "/cache/target/debug/rust-o-clock";
const SCREENSHOTS = "e2e/screenshots";

const mock = new MockClockodo();
const today = toDay(new Date());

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
const rowWith = (text: string) => app.$(`//li[@data-testid="entry"][contains(., "${text}")]`);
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
  await rowWith(text).$('button[aria-label="Aktionen"]').click();
  const entry = app.$(`//*[@role="menuitem"][normalize-space()="${item}"]`);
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
  const url = await mock.listen();
  // Eigene Prozessgruppe, damit am Ende auch Treiber und App beendet werden.
  driver = spawn("tauri-driver", [], {
    stdio: "ignore",
    detached: true,
    env: {
      ...process.env,
      CLOCKODO_API_URL: url,
      LC_ALL: "de_DE.UTF-8",
    },
  });
  await portOpen(4444);
  await startApp();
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
  expect(mock.entries).toHaveLength(3);

  await menu("11:15–13:15", "Löschen");
  await app.$("[role=alertdialog]").waitForDisplayed();
  await app.$("[role=alertdialog]").$("button=Löschen").click();
  await app.waitUntil(async () => (await rows().length) === 2);
  expect(mock.entries).toHaveLength(2);
});

test("wechselt Tag und Woche", async () => {
  await app.keys("w");
  await app.$('h2*=3:15').waitForDisplayed();
  screenshot("woche");
  await app.keys(Key.ArrowLeft);
  await app.waitUntil(async () => (await rows().length) === 0);
  await app.keys("t");
  await app.waitUntil(async () => (await rows().length) === 2);
  await app.keys("d");
});

test("passt sich schmalen Fenstern an", async () => {
  await app.setWindowSize(380, 640);
  screenshot("schmal");
  const overflow = await app.execute(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("behält die Anmeldung nach einem Neustart", async () => {
  await app.deleteSession();
  await startApp();
  await rowWith("Startseite gebaut").waitForDisplayed();
});
