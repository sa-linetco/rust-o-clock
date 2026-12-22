import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test } from "vitest";
import App from "./App.svelte";

const settings = {
  settings: {
    language: "de",
    theme: null,
    show_weekend: false,
    day_start: 6,
    day_end: 16,
    colors: [],
    hidden: [],
    hidden_services: [],
    favorites: [],
  },
  path: "/tmp/config.json",
};

afterEach(() => {
  cleanup();
  clearMocks();
});

test("fragt ohne gespeicherte Zugangsdaten nach der Anmeldung", async () => {
  mockIPC((command) =>
    command === "load_settings" ? settings : command === "desktop_integration" ? "unavailable" : null,
  );
  render(App);
  expect(await screen.findByRole("button", { name: "Verbinden" })).toBeTruthy();
});

test("nennt den Grund, wenn die Anmeldung nicht wiederhergestellt werden kann", async () => {
  mockIPC((command) => {
    if (command === "env_user") return "a@example.com";
    if (command === "restore_session") throw { kind: "network", message: "offline" };
    return settings;
  });
  render(App);
  expect((await screen.findByRole("alert")).textContent).toContain("nicht erreichbar");
  expect((screen.getByLabelText("E-Mail-Adresse") as HTMLInputElement).value).toBe("a@example.com");
  expect((screen.getByLabelText("API-Schlüssel") as HTMLInputElement).required).toBe(false);
});
