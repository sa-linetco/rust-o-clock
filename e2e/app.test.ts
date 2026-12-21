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

const rows = () => app.$$('[data-testid="entry"]');
const rowWith = (text: string) => app.$(`//li[@data-testid="entry"][contains(., "${text}")]`);
/** Direkt vom X-Server, weil der WebKit-Treiber bei ruhender Seite hängen bleiben kann. */
const screenshot = (name: string) =>
  execFileSync("import", ["-window", "rust-o-clock", `${SCREENSHOTS}/${name}.png`]);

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

test("wechselt Tag und Woche", async () => {
  await app.keys("w");
  await app.$('h2*=2:00').waitForDisplayed();
  screenshot("woche");
  await app.keys(Key.ArrowLeft);
  await app.waitUntil(async () => (await rows().length) === 0);
  await app.keys("t");
  await app.waitUntil(async () => (await rows().length) === 1);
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
