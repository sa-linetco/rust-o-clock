import { render, screen } from "@testing-library/svelte";
import { expect, test } from "vitest";
import App from "./App.svelte";

test("zeigt den Namen der App", () => {
  render(App);
  expect(screen.getByRole("heading").textContent).toBe("rust-o-clock");
});
