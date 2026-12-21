import { de } from "../i18n/de";
import { en } from "../i18n/en";
import * as backend from "../services/backend";
import { customerColor } from "../services/colors";
import { byStart, entryDay } from "../services/entries";
import { addDays, type Day, toDay, toUtc, weekOf } from "../services/time";
import type { BackendError, Entry, MasterData, Session } from "../types";

const STALE_AFTER_MS = 60_000;

const isBackendError = (e: unknown): e is BackendError =>
  typeof e === "object" && e !== null && "kind" in e && "message" in e;

class AppStore {
  status = $state<"starting" | "login" | "ready">("starting");
  session = $state<Session | null>(null);
  master = $state.raw<MasterData>({ customers: [], projects: [], services: [] });
  error = $state<string | null>(null);
  loading = $state(false);

  day = $state<Day>(toDay(new Date()));
  view = $state<"day" | "week">("day");
  /** Einträge der angezeigten Woche */
  entries = $state.raw<Entry[]>([]);

  language = navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
  t = this.language === "de" ? de : en;
  week = $derived(weekOf(this.day, this.session?.user.weekstart_monday ?? true));
  entriesByDay = $derived.by(() => {
    const result = new Map<Day, Entry[]>(this.week.map((day) => [day, []]));
    for (const entry of [...this.entries].sort(byStart)) result.get(entryDay(entry))?.push(entry);
    return result;
  });

  #customers = $derived(new Map(this.master.customers.map((c) => [c.id, c])));
  #request = 0;
  #loadedAt = 0;

  describe(e: unknown): string {
    if (!isBackendError(e)) return String(e);
    switch (e.kind) {
      case "unauthorized":
      case "not_logged_in":
        return this.t.errorUnauthorized;
      case "network":
        return this.t.errorNetwork;
      case "keyring":
        return `${this.t.errorKeyring} (${e.message})`;
      default:
        return e.message;
    }
  }

  async start() {
    this.status = "starting";
    this.error = null;
    try {
      const session = await backend.restoreSession();
      if (session) return await this.#open(session);
    } catch (e) {
      this.error = this.describe(e);
    }
    this.status = "login";
  }

  /** Wirft bei abgelehnten Zugangsdaten, damit das Formular den Fehler zeigen kann. */
  async login(user: string, key: string) {
    const session = await backend.login(user, key);
    this.error = session.keyring_error
      ? `${this.t.errorKeyring} (${session.keyring_error})`
      : null;
    await this.#open(session);
  }

  async #open(session: Session) {
    this.session = session;
    this.status = "ready";
    await this.refresh();
  }

  /** Lädt Stammdaten und sichtbare Woche neu. */
  async refresh() {
    try {
      const [master] = await Promise.all([
        backend.loadMasterData(),
        this.loadWeek(),
      ]);
      this.master = master;
      this.#loadedAt = Date.now();
    } catch (e) {
      this.error = this.describe(e);
    }
  }

  async refreshIfStale() {
    if (this.status === "ready" && Date.now() - this.#loadedAt > STALE_AFTER_MS)
      await this.refresh();
  }

  async loadWeek() {
    const request = ++this.#request;
    const [first, last] = [this.week[0], this.week[6]];
    this.loading = true;
    try {
      const entries = await backend.listEntries(toUtc(first), toUtc(addDays(last, 1)));
      // Beim schnellen Blättern zählt nur die letzte Anfrage.
      if (request === this.#request) this.entries = entries;
    } catch (e) {
      if (request === this.#request) this.error = this.describe(e);
    } finally {
      if (request === this.#request) this.loading = false;
    }
  }

  async goTo(day: Day) {
    const sameWeek = this.week.includes(day);
    this.day = day;
    if (sameWeek) return;
    this.entries = [];
    await this.loadWeek();
  }

  step(direction: 1 | -1) {
    return this.goTo(addDays(this.day, direction * (this.view === "week" ? 7 : 1)));
  }

  color(customerId: number): string {
    return customerColor(this.#customers.get(customerId));
  }
}

export const app = new AppStore();
