import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";

// Folgt dem hellen oder dunklen Modus des Systems, auch bei Wechsel zur Laufzeit.
const dark = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => document.documentElement.classList.toggle("dark", dark.matches);
dark.addEventListener("change", applyTheme);
applyTheme();

mount(App, { target: document.getElementById("app")! });
