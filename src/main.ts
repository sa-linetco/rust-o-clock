import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";
import { app } from "./stores/app.svelte";

const systemDark = matchMedia("(prefers-color-scheme: dark)");
const update = () => (app.systemDark = systemDark.matches);
systemDark.addEventListener("change", update);
update();

mount(App, { target: document.getElementById("app")! });
