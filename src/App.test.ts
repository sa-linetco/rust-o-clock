import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test } from "vitest";
import App from "./App.svelte";

afterEach(() => {
  cleanup();
  clearMocks();
});

test("fragt ohne gespeicherte Zugangsdaten nach der Anmeldung", async () => {
  mockIPC(() => null);
  render(App);
  expect(await screen.findByRole("button", { name: "Connect" })).toBeTruthy();
});

test("nennt den Grund, wenn die Anmeldung nicht wiederhergestellt werden kann", async () => {
  mockIPC((command) => {
    if (command === "restore_session") throw { kind: "network", message: "offline" };
  });
  render(App);
  expect((await screen.findByRole("alert")).textContent).toContain("unreachable");
});
