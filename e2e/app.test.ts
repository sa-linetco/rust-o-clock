import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, onTestFailed, test } from "vitest";
import { type Browser, Key, remote } from "webdriverio";
import { addDays, formatBalance, formatDate, formatDuration, toDay, toUtc, weekOf } from "../src/services/time";
import { KEY, MockClockodo, USER } from "./mock-clockodo";

const BINARY = process.env.APP_BINARY ?? "/cache/target/debug/rust-o-clock";
const SCREENSHOTS = "e2e/screenshots";

const mock = new MockClockodo();
const today = toDay(new Date());
const lastWeek = weekOf(addDays(today, -7), true);
// The app stores its configuration next to this (non-existent) AppImage file.
const appDir = mkdtempSync(join(tmpdir(), "rust-o-clock-"));
const configFile = join(appDir, "rust-o-clock.config.json");

let driver: ChildProcess;
let mockUrl: string;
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
/** Straight from the X server, because the WebKit driver can hang on an idle page. */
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
    text: "Built landing page",
    time_since: toUtc(today, 8 * 60),
    time_until: toUtc(today, 10 * 60),
  });
  mock.add({
    customers_id: 2,
    services_id: 102,
    billable: 0,
    text: "Saturday shift",
    time_since: toUtc(lastWeek[5], 17 * 60),
    time_until: toUtc(lastWeek[5], 18 * 60 + 30),
  });
  mockUrl = await mock.listen();
  const log = openSync(`${SCREENSHOTS}/app.log`, "w");
  // Own process group, so the driver and the app are stopped at the end as well.
  driver = spawn("tauri-driver", [], {
    // Output of the driver and the app, uploaded as a CI artifact to investigate failures
    stdio: ["ignore", log, log],
    detached: true,
    env: {
      ...process.env,
      CLOCKODO_API_URL: mockUrl,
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

test("rejects wrong credentials and signs in with correct ones", async () => {
  await app.$("#email").waitForDisplayed();
  await app.$("#email").setValue(USER);
  await app.$("#key").setValue("wrong");
  await app.keys(Key.Enter);
  await app.$("[role=alert]").waitForDisplayed();
  screenshot("login");

  await app.$("#key").setValue(KEY);
  await app.keys(Key.Enter);
  await rowWith("Built landing page").waitForDisplayed();
  expect(await app.$("[role=alert]").isExisting()).toBe(false);
});

test("creates an entry with the keyboard", async () => {
  await app.keys("n");
  await app.$("[role=dialog]").waitForDisplayed();
  expect(await app.$("#start").getValue()).toBe("10:00");
  await pick("activity", "migr acme");
  await pick("service", "consult");
  await fill("text", "Planned migration");
  await fill("duration", "1,5");
  await app.$("#text").click();
  expect(await app.$("#end").getValue()).toBe("11:30");
  screenshot("form");
  await app.keys([Key.Ctrl, Key.Enter]);
  await dialogClosed();

  await rowWith("Planned migration").waitForDisplayed();
  const created = mock.entries.find((e) => e.text === "Planned migration")!;
  expect(created).toMatchObject({
    customers_id: 2,
    projects_id: 21,
    services_id: 102,
    billable: 1,
    time_since: toUtc(today, 600),
    time_until: toUtc(today, 690),
  });
  expect(await app.$('[data-testid="week-total"]').getText()).toBe("3:30");

  // Overtime or undertime as Clockodo reports it, for today and for the week so far
  const expected = (minutes: number) => `(${formatBalance(minutes)})`;
  const todayBalance = mock.balanceOf(today)! / 60;
  const weekBalance = weekOf(today, true)
    .map((day) => mock.balanceOf(day))
    .reduce<number>((sum, seconds) => sum + (seconds ?? 0), 0) / 60;
  const todayHeader = app.$(`[data-testid="day-${today}"] [data-testid="balance"]`);
  await app.waitUntil(async () => (await todayHeader.getText()) === expected(todayBalance));
  const weekText = await app.$('[data-testid="week-summary"] [data-testid="balance"]').getText();
  expect(weekText).toBe(expected(weekBalance));
  const color = todayBalance < 0 ? "text-red-700" : todayBalance > 0 ? "text-green-700" : "text-muted";
  expect(await todayHeader.getAttribute("class")).toContain(color);
});

test("edits an entry", async () => {
  await menu("Planned migration", "Bearbeiten");
  await app.$("#end").waitForDisplayed();
  await fill("end", "1115");
  await button("Speichern").click();
  await dialogClosed();
  await rowWith("10:00–11:15").waitForDisplayed();
  expect(mock.entries.find((e) => e.text === "Planned migration")!.time_until).toBe(toUtc(today, 675));
});

test("duplicates an entry after the last one", async () => {
  await menu("Built landing page", "Duplizieren");
  await app.$("#start").waitForDisplayed();
  expect(await app.$("#start").getValue()).toBe("11:15");
  expect(await app.$("#end").getValue()).toBe("13:15");
  await button("Speichern").click();
  await dialogClosed();
  await app.waitUntil(async () => (await rows().length) === 3);
});

test("shows errors from Clockodo in the form", async () => {
  await app.keys("n");
  await pick("activity", "migr acme");
  await pick("service", "consult");
  await fill("text", "rejected");
  await fill("end", "1400");
  await button("Speichern").click();
  const error = app.$("[role=dialog] [role=alert]");
  await error.waitForDisplayed();
  expect(await error.getText()).toBe("Period locked");
  await button("Abbrechen").click();
  await dialogClosed();
});

test("deletes only after confirmation", async () => {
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

test("stores colors per customer and project next to the AppImage", async () => {
  await rowWith("Built landing page").$('button[aria-label^="Farbe ändern"]').click();
  const hex = app.$('input[aria-label="Eigene Farbe (Hex)"]');
  await hex.waitForDisplayed();
  await hex.setValue("#123456");
  await app.keys(Key.Enter);
  await hex.waitForExist({ reverse: true });

  await button("Einstellungen").click();
  await button("Kunden und Projekte").click();
  await app.$('button[aria-label="Farbe ändern: Northwind Ltd / Support"]').click();
  await app.$('button[aria-label="#8bc34a"]').click();
  await app.$('button[aria-label="#8bc34a"]').waitForExist({ reverse: true });
  screenshot("settings");
  await app.keys(Key.Escape);
  await dialogClosed();

  expect(JSON.parse(readFileSync(configFile, "utf8")).colors).toEqual([
    { customer_id: 1, customer: "Northwind Ltd", project_id: 11, project: "Website", color: "#123456" },
    { customer_id: 1, customer: "Northwind Ltd", project_id: 12, project: "Support", color: "#8bc34a" },
  ]);
});

const columns = () => app.$$('[data-testid^="column-"]').length;
const hours = async () => {
  const labels = await app.$$('[data-testid="hour"]').map((label) => label.getText());
  return [labels[0], labels.at(-1)];
};

test("hides customers and projects from the selection", async () => {
  const offered = async () => {
    await app.keys("n");
    await app.$("#activity").click();
    await app.$("[data-slot=command-input]").waitForDisplayed();
    // Not getText: it still returns empty texts while the list fades in.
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
  await toggle("Northwind Ltd / Support");
  await toggle("Acme Inc");
  screenshot("hidden-items");
  await app.keys(Key.Escape);
  await dialogClosed();
  expect(await offered()).toEqual(["Northwind Ltd", "Northwind Ltd / Website"]);
  // Existing entries stay visible and keep their project when edited.
  await menu("Planned migration", "Bearbeiten");
  await app.$("#activity").waitForDisplayed();
  expect(await app.$("#activity").getProperty("textContent")).toContain("Acme Inc / Migration");
  await app.keys(Key.Escape);
  await dialogClosed();

  await button("Einstellungen").click();
  await button("Kunden und Projekte").click();
  await button("Alle zeigen").click();
  await app.keys(Key.Escape);
  await dialogClosed();
  expect(await offered()).toHaveLength(6);
});

test("fills in customer, project and service from favorites with custom labels", async () => {
  await button("Einstellungen").click();
  await button("Favoriten").click();
  await pick("favorite-add", "support");
  await pick("favorite-add", "migration");
  const label = app.$('input[aria-label="Beschriftung: Northwind Ltd / Support"]');
  await label.setValue("Help");
  await pick("favorite-service-0", "consult");
  await app.pause(200);
  screenshot("favorites");
  await app.keys(Key.Escape);
  await dialogClosed();
  expect(JSON.parse(readFileSync(configFile, "utf8")).favorites).toMatchObject([
    { label: "Help", customer_id: 1, project_id: 12, service_id: 102, service: "Consulting" },
    { label: "Mig", customer_id: 2, project_id: 21, service_id: null },
  ]);

  await app.keys("n");
  const favorite = (name: string) => app.$(`//button[@data-testid="favorite"][.="${name}"]`);
  await favorite("Help").waitForDisplayed();
  expect(await favorite("Help").getAttribute("aria-pressed")).toBe("false");
  expect((await favorite("Help").getCSSProperty("background-color")).parsed.hex).toBe("#8bc34a");
  await favorite("Help").click();
  expect(await favorite("Help").getAttribute("aria-pressed")).toBe("true");
  expect(await app.$("#activity").getProperty("textContent")).toContain("Northwind Ltd / Support");
  expect(await app.$("#service").getProperty("textContent")).toContain("Consulting");
  await app.pause(200);
  screenshot("favorite-selected");

  // Without a stored service, the current one stays.
  await favorite("Mig").click();
  expect(await favorite("Help").getAttribute("aria-pressed")).toBe("false");
  expect(await app.$("#activity").getProperty("textContent")).toContain("Acme Inc / Migration");
  expect(await app.$("#service").getProperty("textContent")).toContain("Consulting");
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("hides services from the selection", async () => {
  await button("Einstellungen").click();
  await button("Leistungen").click();
  await app.$('input[aria-label="In Auswahl zeigen: Consulting"]').click();
  screenshot("services");
  await app.keys(Key.Escape);
  await dialogClosed();

  await app.keys("n");
  await app.$("#service").click();
  await app.$("[data-slot=command-input]").waitForDisplayed();
  const labels = await app.execute(() =>
    [...document.querySelectorAll("[data-slot=command-item]")].map((e) => e.textContent!.trim()),
  );
  expect(labels).toEqual(["Development"]);
  await app.keys(Key.Escape);
  await app.$("[data-slot=command-input]").waitForExist({ reverse: true });

  // Long names are fully readable in the customer list.
  await app.$("#activity").click();
  await app.$("[data-slot=command-input]").waitForDisplayed();
  await app.pause(200);
  screenshot("customer-list");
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

test("shows Monday to Friday, and the weekend only with bookings", async () => {
  await app.keys("t");
  // When the test runs on a weekend, today has bookings and is visible as well.
  const isWeekend = [0, 6].includes(new Date().getDay());
  expect(await columns()).toBe(isWeekend ? 6 : 5);
  expect(await hours()).toEqual(["06:00", "16:00"]);
  // The time at the end of the range is fully inside the window, too.
  const endVisible = await app.execute(() => {
    const labels = document.querySelectorAll('[data-testid="hour"]');
    return labels[labels.length - 1].getBoundingClientRect().bottom <= window.innerHeight;
  });
  expect(endVisible).toBe(true);
  screenshot("week");

  await app.keys(Key.ArrowLeft);
  await rowWith("Saturday shift").waitForDisplayed();
  expect(await columns()).toBe(6);
  expect(await app.$(`[data-testid="column-${lastWeek[5]}"]`).isExisting()).toBe(true);
  // The booking until 18:30 extends the range.
  expect(await hours()).toEqual(["06:00", "19:00"]);
  screenshot("weekend");
  await app.keys("t");
  await rowWith("Built landing page").waitForDisplayed();
});

/** Screen position of a time with the visible range from 06:00 to 16:00 */
async function point(day: string, hour: number) {
  const column = app.$(`[data-testid="column-${day}"]`);
  const [{ x, y }, { width, height }] = [await column.getLocation(), await column.getSize()];
  return { x: Math.round(x + width / 2), y: Math.round(y + ((hour - 6) / 10) * height) };
}

async function clickAt(day: string, hour: number, times = 1) {
  // Gap to the previous click, otherwise the browser counts both together.
  await app.pause(600);
  const pointer = app.action("pointer").move({ ...(await point(day, hour)), origin: "viewport" });
  for (let i = 0; i < times; i++) pointer.down().up();
  await pointer.perform();
}

test("previews the start time under the mouse and creates an entry there on click", async () => {
  await app.action("pointer").move({ ...(await point(today, 13.3)), origin: "viewport" }).perform();
  const preview = app.$('[data-testid="slot-preview"]');
  await preview.waitForDisplayed();
  expect(await preview.getProperty("textContent")).toMatch(/^\s*Start\s+13:15\s*$/);
  screenshot("preview");

  // Double clicking out of habit keeps the form open, too.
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

/** A workday of the same week that is not today */
const otherDay = weekOf(today, true).slice(0, 5).find((day) => day !== today)!;

test("shows a details card on click and keeps the entry selected", async () => {
  await clickAt(today, 9);
  const details = app.$('[data-testid="details"]');
  await details.waitForDisplayed();
  const text = await details.getText();
  for (const part of ["Northwind Ltd", "Website", "Development", "Built landing page", "2:00 h"])
    expect(text).toContain(part);
  expect(text).toContain("08:00 – 10:00 Uhr");
  await app.pause(200);
  screenshot("selection");

  // A click next to it only closes the card and selects the column.
  await clickAt(otherDay, 14);
  await details.waitForExist({ reverse: true });
  expect(await app.$("[role=dialog]").isExisting()).toBe(false);
});

test("copies and moves with Ctrl+C, Ctrl+X and Ctrl+V into the column under the mouse or the selected one", async () => {
  const matching = () => mock.entries.filter((e) => e.text === "Built landing page");
  const original = matching()[0].id;
  const blocks = (day: string) =>
    app.$$(`[data-testid="column-${day}"] [data-testid="entry"]`).length;

  await clickAt(today, 9);
  await app.keys([Key.Ctrl, "c"]);
  // Pasting goes into the column under the mouse, without a click.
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

  // The copy is selected. Cutting alone changes nothing in Clockodo.
  await app.keys([Key.Ctrl, "x"]);
  expect(matching()).toHaveLength(2);
  await app.$(`[data-testid="day-${today}"] button`).click();
  await app.keys([Key.Ctrl, "v"]);
  await app.waitUntil(async () => (await blocks(otherDay)) === 0);
  expect(matching()).toHaveLength(2);
  expect(copy.time_since).toBe(toUtc(today, 480));

  // Esc also clears the selected day column.
  const header = app.$(`[data-testid="day-${otherDay}"] button`);
  await header.click();
  expect(await header.getAttribute("aria-pressed")).toBe("true");
  await app.keys(Key.Escape);
  expect(await header.getAttribute("aria-pressed")).toBe("false");

  mock.entries = mock.entries.filter((e) => e !== copy);
  await app.keys("r");
  await app.waitUntil(async () => (await blocks(today)) === 2);
});

/** Drags with the mouse, times in hours. */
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

test("moves and resizes entries with the mouse", async () => {
  const entry = () => mock.entries.find((e) => e.text === "Built landing page")!;
  const other = otherDay;

  await dragMouse(today, 9, other, 11.5);
  await rowWith("10:30–12:30").waitForDisplayed();
  expect(entry()).toMatchObject({
    time_since: toUtc(other, 630),
    time_until: toUtc(other, 750),
    customers_id: 1,
    projects_id: 11,
  });

  // Bottom edge: 12:30 to 13:15, then top edge: 10:30 to 11:00
  await dragMouse(other, 12.47, other, 13.22);
  await rowWith("10:30–13:15").waitForDisplayed();
  await dragMouse(other, 10.53, other, 11.03);
  await rowWith("11:00–13:15").waitForDisplayed();
  expect(await app.$("[role=dialog]").isExisting()).toBe(false);

  // Back for the following tests
  await dragMouse(other, 12, today, 9);
  await rowWith("08:00–10:15").waitForDisplayed();
  expect(entry().time_since).toBe(toUtc(today, 480));
});

test("draws a range in the empty grid", async () => {
  await dragMouse(today, 13.1, today, 14.6);
  await app.$("#start").waitForDisplayed();
  expect(await app.$("#start").getValue()).toBe("13:00");
  expect(await app.$("#end").getValue()).toBe("14:45");
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("picks a date in the calendar", async () => {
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
  screenshot("date");
  // The calendar follows typing, and Esc only closes it.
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

  // With the keyboard: arrow down opens it, arrow right picks the next day.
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

test("adds, changes and deletes absences", async () => {
  const week = weekOf(today, true);
  const bar = (text: string) => app.$(`//*[@data-testid="absence"][contains(., "${text}")]`);
  const card = (label: string) =>
    app.$(`[data-testid="absence-details"] button[aria-label="${label}"]`);

  // Overtime reduction: the hours follow the chosen days.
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
  screenshot("absence");
  await button("Speichern").click();
  await dialogClosed();
  await bar("Überstundenabbau").waitForDisplayed();
  expect(mock.absences[0]).toMatchObject({
    type: 3,
    date_since: week[3],
    date_until: week[4],
    count_hours: 14,
  });

  // A click in the all-day row prefills that day.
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

  // Add the doctor's note afterwards
  await bar("Krank").click();
  await card("Bearbeiten").waitForDisplayed();
  await app.pause(200);
  screenshot("absence-card");
  await card("Bearbeiten").click();
  await button("Krank mit Krankmeldung").click();
  await button("Speichern").click();
  await dialogClosed();
  await bar("Krank mit Krankmeldung").waitForDisplayed();
  expect(mock.absences[1].sick_note).toBe(true);

  await app.$(`button[aria-label="Abwesenheit eintragen: ${week[0]}"]`).click();
  await app.$("#absence-from").waitForDisplayed();
  await button("Arbeit außer Haus").click();
  await app.$("#absence-note").setValue("Conference");
  await button("Speichern").click();
  await dialogClosed();
  await bar("Arbeit außer Haus").waitForDisplayed();
  expect(mock.absences[2]).toMatchObject({ type: 9, date_since: week[0], note: "Conference" });

  for (const name of ["Krank", "Überstundenabbau", "Arbeit außer Haus"]) {
    await bar(name).click();
    await card("Löschen").waitForDisplayed();
    await card("Löschen").click();
    await app.$("[role=alertdialog]").$("button=Löschen").click();
    await bar(name).waitForExist({ reverse: true });
  }
  expect(mock.absences).toHaveLength(0);
});

test("shows employees only what they may do with absences", async () => {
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
  screenshot("request");
  expect(await actions()).toBe(1);
  await button("Antrag zurückziehen").click();
  await app.$("[role=alertdialog]").$("button=Löschen").click();
  await bar(0).waitForExist({ reverse: true });

  mock.absences = [];
  await app.keys("r");
  await bar(1).waitForExist({ reverse: true });
});

test("shows public holidays and excludes them from overtime reduction", async () => {
  const [, , , thursday, friday] = weekOf(today, true);
  mock.holidays = [
    { evaluated_date: thursday, name: "Christmas Eve", half_day: true },
    { evaluated_date: friday, name: "Christmas Day", half_day: false },
  ];
  mock.addAbsence({ type: 1, date_since: thursday, date_until: thursday });
  await app.keys("r");
  const labels = () =>
    app.execute(() =>
      [...document.querySelectorAll('[data-testid="holiday"]')].map((e) => e.textContent),
    );
  await app.waitUntil(async () => (await labels()).length === 2);
  expect(await labels()).toEqual(["½ Christmas Eve", "Christmas Day"]);
  await app.$('[data-testid="absence"]').waitForDisplayed();
  screenshot("holidays");

  // The holiday does not cover the day.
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

test("keeps public holidays in place while refreshing", async () => {
  // Otherwise everything below the holiday row jumps up and back after every change.
  mock.holidays = [{ evaluated_date: today, name: "Holiday", half_day: false }];
  const holiday = app.$('[data-testid="holiday"]');
  await app.keys("r");
  await holiday.waitForDisplayed();
  await app.execute(() => {
    const seen: number[] = [];
    (window as unknown as { holidays: number[] }).holidays = seen;
    const sample = () => {
      seen.push(document.querySelectorAll('[data-testid="holiday"]').length);
      if (seen.length < 120) requestAnimationFrame(sample);
    };
    sample();
  });
  await app.keys("r");
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const seen = await app.execute(() => (window as unknown as { holidays: number[] }).holidays);
  expect(seen.length).toBeGreaterThan(10);
  expect(seen).not.toContain(0);

  mock.holidays = [];
  await app.keys("r");
  await holiday.waitForExist({ reverse: true });
});

test("marks deducted breaks and lists the details on hover", async () => {
  // Together with today's other entries, well over six hours
  const long = mock.add({
    customers_id: 1,
    projects_id: 11,
    services_id: 101,
    billable: 1,
    text: "Long day",
    time_since: toUtc(today, 30),
    time_until: toUtc(today, 6 * 60 + 30),
  });
  const header = app.$(`[data-testid="day-${today}"] button[aria-pressed]`);
  const week = app.$('[data-testid="week-summary"]');
  const summary = app.$('[data-testid="summary"]');
  const summaryText = async () =>
    ((await summary.getProperty("textContent")) as string).replace(/\s+/g, " ").trim();
  try {
    await button("Aktualisieren").click();
    await header.$('[data-testid="break"]').waitForDisplayed();
    expect(await week.$('[data-testid="break"]').isDisplayed()).toBe(true);

    await header.moveTo();
    await summary.waitForDisplayed();
    const deducted = formatDuration(mock.breakOf(today) / 60);
    const booked = formatDuration(mock.workOf(today) / 60);
    const text = await summaryText();
    expect(text).toContain(`Gebucht ${booked}`);
    expect(text).toContain(`Differenz ${formatBalance(mock.balanceOf(today)! / 60)}`);
    expect(text).toContain(`Abgezogene Pause ${deducted}`);
    screenshot("break");

    await week.moveTo();
    const weekBooked = weekOf(today, true).reduce((sum, day) => sum + mock.workOf(day), 0);
    await app.waitUntil(async () =>
      (await summaryText()).includes(`Gebucht ${formatDuration(weekBooked / 60)}`),
    );
    expect(await summaryText()).toContain(`Abgezogene Pause ${deducted}`);
  } finally {
    mock.entries = mock.entries.filter((e) => e !== long);
    await button("Aktualisieren").click();
  }
  await header.$('[data-testid="break"]').waitForExist({ reverse: true });

  // Without a deducted break, the header already says everything.
  await app.$("h1").moveTo();
  await summary.waitForExist({ reverse: true });
  await header.moveTo();
  await new Promise((resolve) => setTimeout(resolve, 800));
  expect(await summary.isExisting()).toBe(false);
});

test("changes time range, weekend and language", async () => {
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

test("adds the AppImage to the application menu on request", async () => {
  // The UI test sets XDG_DATA_HOME to /tmp/data.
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

test("switches between light and dark appearance", async () => {
  const isDark = () => app.execute(() => document.documentElement.classList.contains("dark"));
  await button("Settings").click();
  await button("Dark").click();
  expect(await isDark()).toBe(true);
  await app.keys(Key.Escape);
  await dialogClosed();
  // The almost black blue is lightened for display only.
  const bar = rowWith("Built landing page").$('button[aria-label^="Change color"] span');
  expect((await bar.getCSSProperty("background-color")).parsed.hex).not.toBe("#123456");
  expect(readFileSync(configFile, "utf8")).toContain("#123456");
  await app.pause(200);
  screenshot("dark");
  await button("Settings").click();
  await button("Light").click();
  expect(await isDark()).toBe(false);
  await app.keys(Key.Escape);
  await dialogClosed();
});

test("keeps the day headers above their columns", async () => {
  // Wide headers, e.g. with a balance and a coffee cup, used to widen only the header row.
  for (const [width, height] of [
    [1040, 760],
    [800, 600],
    [380, 640],
  ]) {
    await app.setWindowSize(width, height);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const offsets = await app.execute(() => {
      const grid = document.querySelector('[data-testid="calendar"]')!.children[1];
      return [...document.querySelectorAll<HTMLElement>('[data-testid^="day-"]')].map((header) => {
        const column = grid.querySelector(`[data-day="${header.dataset.day}"]`)!;
        const [a, b] = [header.getBoundingClientRect(), column.getBoundingClientRect()];
        return [a.left - b.left, a.width - b.width];
      });
    });
    expect(offsets.flat().map((px) => Math.abs(Math.round(px)))).toEqual(offsets.flat().map(() => 0));
  }
  await app.setWindowSize(1040, 760);
});

test("adapts to narrow windows", async () => {
  await app.setWindowSize(380, 640);
  screenshot("narrow");
  const overflow = await app.execute(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("stays in the app when a link is opened in the window", async () => {
  // Same as dropping a link onto the window (issue #13). The mock answers, so the page would load.
  const before = await app.execute(() => location.href);
  await app.execute((target) => {
    location.href = target;
  }, `${mockUrl}/`);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(await app.execute(() => location.href)).toBe(before);
  expect(await button("Today").isDisplayed()).toBe(true);
});

test("puts dialogs on whole pixels, so their text stays sharp", async () => {
  // Odd sizes of window and dialog used to center it on half pixels.
  for (const [width, height] of [
    [1040, 760],
    [1041, 761],
  ]) {
    await app.setWindowSize(width, height);
    await app.keys("n");
    await app.$("[role=dialog]").waitForDisplayed();
    // After the zoom-in animation
    await new Promise((resolve) => setTimeout(resolve, 300));
    const { left, top } = await app.execute(() =>
      document.querySelector("[role=dialog]")!.getBoundingClientRect().toJSON(),
    );
    expect([left % 1, top % 1]).toEqual([0, 0]);
    await app.keys(Key.Escape);
    await dialogClosed();
  }
  await app.setWindowSize(1040, 760);
});

test("keeps sign-in and settings after a restart", async () => {
  await app.deleteSession();
  await startApp();
  await rowWith("Built landing page").waitForDisplayed();
  expect(await button("Today").isDisplayed()).toBe(true);
  const bar = rowWith("Built landing page").$('button[aria-label^="Change color"] span');
  expect((await bar.getCSSProperty("background-color")).parsed.hex).toBe("#123456");
  expect(existsSync(configFile)).toBe(true);
  expect(readFileSync(configFile, "utf8")).not.toContain(KEY);
});

test("signing out removes the stored credentials", async () => {
  await button("Settings").click();
  await button("Sign out").click();
  await app.$("#email").waitForDisplayed();
  await app.deleteSession();
  await startApp();
  await app.$("#email").waitForDisplayed();
});

test("signs in automatically with the credentials from .env", async () => {
  const restartWithEnv = async (key: string) => {
    writeFileSync(join(appDir, ".env"), `CLOCKODO_API_USER=${USER}\nCLOCKODO_API_KEY=${key}\n`);
    await app.deleteSession();
    await startApp();
  };

  await restartWithEnv("wrong");
  await app.$("[role=alert]").waitForDisplayed();
  expect(await app.$("#email").getValue()).toBe(USER);

  await restartWithEnv(KEY);
  await rowWith("Built landing page").waitForDisplayed();

  // After signing out, one click is enough, and the key does not appear in the form.
  await button("Settings").click();
  await button("Sign out").click();
  await app.$("#email").waitForDisplayed();
  expect(await app.$("#email").getValue()).toBe(USER);
  expect(await app.$("#key").getValue()).toBe("");
  await button("Connect").click();
  await rowWith("Built landing page").waitForDisplayed();
});
