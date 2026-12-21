import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { connect } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type Browser, remote } from "webdriverio";

const BINARY = process.env.APP_BINARY ?? "/cache/target/debug/rust-o-clock";
const SCREENSHOTS = "e2e/screenshots";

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

/** Direkt vom X-Server, weil der WebKit-Treiber bei ruhender Seite hängen bleiben kann. */
const screenshot = (name: string) =>
  execFileSync("import", ["-window", "rust-o-clock", `${SCREENSHOTS}/${name}.png`]);

beforeAll(async () => {
  mkdirSync(SCREENSHOTS, { recursive: true });
  // Eigene Prozessgruppe, damit am Ende auch Treiber und App beendet werden.
  driver = spawn("tauri-driver", [], {
    stdio: "ignore",
    detached: true,
    env: {
      ...process.env,
      LC_ALL: "de_DE.UTF-8",
    },
  });
  await portOpen(4444);
  await startApp();
});

afterAll(async () => {
  await app?.deleteSession().catch(() => {});
  if (driver?.pid) process.kill(-driver.pid);
});

test("startet und zeigt den Namen der App", async () => {
  await app.$("h1=rust-o-clock").waitForDisplayed();
  screenshot("start");
});
