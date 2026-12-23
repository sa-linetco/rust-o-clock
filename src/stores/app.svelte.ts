import { de } from "../i18n/de";
import { en } from "../i18n/en";
import * as backend from "../services/backend";
import { deductedBreak } from "../services/breaks";
import { customerColor, findRule, visibleOn, withoutRule, withRule } from "../services/colors";
import type { Span } from "../services/calendar";
import { byStart, entryDay, isEditable, toChanges, toForm, toNewEntry } from "../services/entries";
import { addDays, type Day, toDay, toUtc, weekOf } from "../services/time";
import { isHidden, setVisible } from "../services/visibility";
import type {
  Absence,
  AbsenceInput,
  ActivityRef,
  BackendError,
  DayBalance,
  Entry,
  EntryChanges,
  Favorite,
  MasterData,
  NewEntry,
  Service,
  Session,
  Settings,
  WorkDay,
  WorkSchedule,
} from "../types";

const STALE_AFTER_MS = 60_000;

/** Sum of the known values, `null` if none is known */
function sum(values: (number | null)[]): number | null {
  const known = values.filter((v) => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}

const isBackendError = (e: unknown): e is BackendError =>
  typeof e === "object" && e !== null && "kind" in e && "message" in e;

export interface Activity {
  customerId: number;
  projectId: number | null;
  value: string;
  label: string;
}

/** Suggested label until the user enters one */
const defaultLabel = (ref: ActivityRef) => [...(ref.project ?? ref.customer)].slice(0, 3).join("");

class AppStore {
  status = $state<"starting" | "login" | "ready">("starting");
  session = $state<Session | null>(null);
  /** Email address from .env, if it contains credentials */
  envUser = $state<string | null>(null);
  master = $state.raw<MasterData>({ customers: [], projects: [], services: [] });
  settings = $state.raw<Settings>({
    language: null,
    theme: null,
    show_weekend: false,
    day_start: 6,
    day_end: 16,
    colors: [],
    hidden: [],
    hidden_services: [],
    favorites: [],
  });
  settingsPath = $state("");
  error = $state<string | null>(null);
  loading = $state(false);

  systemDark = $state(false);

  /** A day of the week shown */
  day = $state<Day>(toDay(new Date()));
  /** Selected day column */
  selectedDay = $state<Day | null>(null);
  selectedId = $state<number | null>(null);
  /** Copied or cut entry. Cutting only moves the entry when pasting. */
  clipboard = $state.raw<{ entry: Entry; cut: boolean } | null>(null);
  /** Entries of the week shown */
  entries = $state.raw<Entry[]>([]);
  /** Eigene Abwesenheiten aller Jahre */
  absences = $state.raw<Absence[]>([]);
  /** Target hours and public holidays per year, loaded when needed */
  schedules = $state.raw<Record<number, WorkSchedule>>({});
  /**
   * Clockodo's user report per year and day. Missing if Clockodo does not provide it, for
   * example without the necessary rights.
   */
  reports = $state.raw<Record<number, Map<Day, DayBalance>>>({});
  /** Clockodo's work time of the days loaded so far, `null` for days without any */
  workDays = $state.raw<Map<Day, WorkDay | null>>(new Map());

  language = $derived(
    this.settings.language ?? (navigator.language.toLowerCase().startsWith("de") ? "de" : "en"),
  );
  dark = $derived(this.settings.theme ? this.settings.theme === "dark" : this.systemDark);
  t = $derived(this.language === "de" ? de : en);
  week = $derived(weekOf(this.day, this.session?.user.weekstart_monday ?? true));
  entriesByDay = $derived.by(() => {
    const result = new Map<Day, Entry[]>(this.week.map((day) => [day, []]));
    for (const entry of [...this.entries].sort(byStart)) result.get(entryDay(entry))?.push(entry);
    return result;
  });

  /** Sum of the daily balances of the week shown, `null` if Clockodo has none */
  weekBalance = $derived(sum(this.week.map((day) => this.balanceOf(day))));
  /** Sum of the breaks deducted in the week shown, `null` if none can be told */
  weekBreak = $derived(sum(this.week.map((day) => this.breakOf(day))));
  holidays = $derived(Object.values(this.schedules).flatMap((s) => s.holidays));
  /** Without entries at the edges that belong to a neighboring week */
  weekEntries = $derived([...this.entriesByDay.values()].flat());

  #customers = $derived(new Map(this.master.customers.map((c) => [c.id, c])));
  /** Everything that can be booked on, even if hidden from the selection */
  activities = $derived.by(() => {
    const result: Activity[] = [];
    for (const customer of this.master.customers.filter((c) => c.active)) {
      result.push(this.activity(customer.id, null));
      for (const project of this.master.projects)
        if (project.customers_id === customer.id && project.active && !project.completed)
          result.push(this.activity(customer.id, project.id));
    }
    return result.sort((a, b) => a.label.localeCompare(b.label, this.language));
  });

  #request = 0;
  #pasting = false;
  #loadedAt = 0;

  describe(e: unknown): string {
    if (!isBackendError(e)) return String(e);
    switch (e.kind) {
      case "unauthorized":
      case "not_logged_in":
        return this.t.errorUnauthorized;
      case "absence_collision":
        return this.t.errorAbsenceCollision;
      case "network":
        return this.t.errorNetwork;
      case "keyring":
        return `${this.t.errorKeyring} (${e.message})`;
      case "settings":
        return `${this.t.errorSettings} ${e.message}`;
      default:
        return e.message;
    }
  }

  async start() {
    this.status = "starting";
    this.error = null;
    try {
      const { settings, path } = await backend.loadSettings();
      this.settings = settings;
      this.settingsPath = path;
    } catch (e) {
      this.error = this.describe(e);
    }
    try {
      this.envUser = await backend.envUser();
      const session = await backend.restoreSession();
      if (session) return await this.#open(session);
    } catch (e) {
      this.error = this.describe(e);
    }
    this.status = "login";
  }

  /** Throws on rejected credentials, so the form can show the error. */
  async login(user: string, key: string) {
    const session = await backend.login(user, key);
    this.error = session.keyring_error
      ? `${this.t.errorKeyring} (${session.keyring_error})`
      : null;
    await this.#open(session);
  }

  async logout() {
    try {
      await backend.logout();
    } catch (e) {
      this.error = this.describe(e);
    }
    this.session = null;
    this.entries = [];
    this.absences = [];
    this.schedules = {};
    this.reports = {};
    this.workDays = new Map();
    this.clipboard = null;
    this.selectedId = null;
    this.status = "login";
  }

  async #open(session: Session) {
    this.session = session;
    this.status = "ready";
    await this.refresh();
  }

  /** Reloads master data and the visible week. */
  async refresh() {
    try {
      const [master] = await Promise.all([
        backend.loadMasterData(),
        this.loadWeek(),
        this.#loadAbsences(),
        this.#reloadSchedules(),
        this.#loadBalances(),
      ]);
      this.master = master;
      this.#loadedAt = Date.now();
    } catch (e) {
      this.error = this.describe(e);
    }
  }

  async loadSchedule(year: number) {
    if (this.schedules[year]) return;
    try {
      const schedule = await backend.loadWorkSchedule(year);
      this.schedules = { ...this.schedules, [year]: schedule };
    } catch (e) {
      this.error = this.describe(e);
    }
  }

  /** Around New Year, the week spans two years. */
  get #weekYears() {
    return [...new Set([this.week[0], this.week[6]].map((day) => Number(day.slice(0, 4))))];
  }

  /**
   * Loads the week's target hours and holidays again and swaps them in at once. Until then the
   * old ones stay, so the holiday row does not vanish and shift the calendar for a moment.
   */
  async #reloadSchedules() {
    const years = this.#weekYears;
    const fresh: Record<number, WorkSchedule> = {};
    await Promise.all(
      years.map(async (year) => {
        try {
          fresh[year] = await backend.loadWorkSchedule(year);
        } catch (e) {
          this.error = this.describe(e);
        }
      }),
    );
    // Other years are loaded again when needed.
    const kept = years.filter((year) => !fresh[year] && this.schedules[year]);
    this.schedules = {
      ...Object.fromEntries(kept.map((year) => [year, this.schedules[year]])),
      ...fresh,
    };
  }

  async #loadHolidays() {
    await Promise.all(this.#weekYears.map((year) => this.loadSchedule(year)));
  }

  /**
   * Reloaded on every refresh, because every change to an entry changes the balance and the
   * work time. Both are extra information, so the app works on without them.
   */
  async #loadBalances() {
    const week = this.week;
    const reports = this.#weekYears.map(async (year) => {
      try {
        const days = await backend.loadDayBalances(year);
        this.reports = { ...this.reports, [year]: new Map(days.map((d) => [d.date, d])) };
      } catch (e) {
        console.warn("no user report from Clockodo:", e);
      }
    });
    const work = (async () => {
      try {
        const days = await backend.loadWorkDays(week[0], week[6]);
        const byDay = new Map(days.map((d) => [d.date, d]));
        const workDays = new Map(this.workDays);
        for (const day of week) workDays.set(day, byDay.get(day) ?? null);
        this.workDays = workDays;
      } catch (e) {
        console.warn("no work times from Clockodo:", e);
      }
    })();
    await Promise.all([...reports, work]);
  }

  #reportOf(day: Day): DayBalance | undefined {
    return this.reports[Number(day.slice(0, 4))]?.get(day);
  }

  /** Balance of a day in minutes, `null` if Clockodo has none, e.g. for days after today */
  balanceOf(day: Day): number | null {
    const diff = this.#reportOf(day)?.diff ?? null;
    return diff === null ? null : Math.round(diff / 60);
  }

  /** Break Clockodo deducted automatically on a day in minutes, `null` if it cannot be told */
  breakOf(day: Day): number | null {
    if (!this.workDays.has(day)) return null;
    return deductedBreak(this.#reportOf(day), this.workDays.get(day) ?? undefined);
  }

  async #loadAbsences() {
    try {
      this.absences = await backend.listAbsences();
    } catch (e) {
      this.error = this.describe(e);
    }
  }

  /** Creates without `id`, updates otherwise. Throws, so the form can show the error. */
  async saveAbsence(absence: AbsenceInput, id?: number) {
    if (id === undefined) await backend.createAbsence(absence);
    else await backend.updateAbsence(id, absence);
    await this.#loadAbsences();
  }

  async removeAbsence(id: number) {
    try {
      await backend.removeAbsence(id);
    } catch (e) {
      this.error = this.describe(e);
    }
    await this.#loadAbsences();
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
      // When changing weeks quickly, only the last request counts.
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
    if (this.selectedDay && !this.week.includes(this.selectedDay)) this.selectedDay = null;
    if (sameWeek) return;
    this.entries = [];
    await Promise.all([this.loadWeek(), this.#loadHolidays(), this.#loadBalances()]);
  }

  step(direction: 1 | -1) {
    if (this.selectedDay) this.selectedDay = addDays(this.selectedDay, direction * 7);
    return this.goTo(addDays(this.day, direction * 7));
  }

  async create(entry: NewEntry) {
    await backend.createEntry(entry);
    await this.refresh();
  }

  async update(id: number, changes: EntryChanges) {
    if (Object.keys(changes).length === 0) return;
    await backend.updateEntry(id, changes);
    await this.refresh();
  }

  /** Moving or resizing in the calendar */
  async reschedule(entry: Entry, span: Span) {
    try {
      await this.update(entry.id, toChanges(entry, { ...toForm(entry), ...span }));
    } catch (e) {
      this.error = this.describe(e);
    }
  }

  /** Day for new entries when none was clicked */
  get defaultDay(): Day {
    const today = toDay(new Date());
    return this.selectedDay ?? (this.week.includes(today) ? today : this.week[0]);
  }

  select(day: Day | null, id: number | null = null) {
    this.selectedDay = day;
    this.selectedId = id;
  }

  /** Remembers the selected entry. Running clocks and lump sums are excluded. */
  copy(cut: boolean) {
    const entry = this.entries.find((e) => e.id === this.selectedId);
    if (entry && isEditable(entry)) this.clipboard = { entry, cut };
  }

  /** Pastes at the original time, into the selected day column unless a day is given. */
  async paste(day: Day | null = this.selectedDay) {
    if (!day || !this.clipboard || this.#pasting) return;
    const { entry, cut } = this.clipboard;
    const form = { ...toForm(entry), day };
    if (cut && Object.keys(toChanges(entry, form)).length === 0) {
      this.clipboard = { entry, cut: false };
      return;
    }
    this.#pasting = true;
    try {
      const pasted = cut
        ? await backend.updateEntry(entry.id, toChanges(entry, form))
        : await backend.createEntry(toNewEntry(form, entry));
      // Pasting again creates copies, as in other programs.
      this.clipboard = { entry, cut: false };
      this.select(day, pasted.id);
    } catch (e) {
      this.error = this.describe(e);
    } finally {
      this.#pasting = false;
    }
    await this.refresh();
  }

  async remove(id: number) {
    try {
      await backend.deleteEntry(id);
    } catch (e) {
      this.error = this.describe(e);
    }
    await this.refresh();
  }

  customerName(id: number) {
    return this.#customers.get(id)?.name ?? "";
  }

  projectName(id: number | null) {
    return id === null ? null : (this.master.projects.find((p) => p.id === id)?.name ?? "");
  }

  /** Anzeigefarbe. Die gespeicherte liefert `storedColor`. */
  color(customerId: number, projectId: number | null): string {
    return visibleOn(this.storedColor(customerId, projectId), this.dark);
  }

  storedColor(customerId: number, projectId: number | null): string {
    return (
      findRule(this.settings.colors, customerId, projectId)?.color ??
      customerColor(this.#customers.get(customerId))
    );
  }

  /** `null` removes the custom color. */
  setColor(customerId: number, projectId: number | null, color: string | null) {
    const colors = color
      ? withRule(this.settings.colors, {
          customer_id: customerId,
          customer: this.customerName(customerId),
          project_id: projectId,
          project: this.projectName(projectId),
          color,
        })
      : withoutRule(this.settings.colors, customerId, projectId);
    return this.#saveSettings({ ...this.settings, colors });
  }

  /** Customer with or without project, as shown in selection lists */
  activity(customerId: number, projectId: number | null): Activity {
    return {
      customerId,
      projectId,
      value: `${customerId}:${projectId ?? ""}`,
      label: [this.customerName(customerId), this.projectName(projectId)]
        .filter(Boolean)
        .join(" / "),
    };
  }

  #ref(customerId: number, projectId: number | null): ActivityRef {
    return {
      customer_id: customerId,
      customer: this.customerName(customerId),
      project_id: projectId,
      project: this.projectName(projectId),
    };
  }

  addFavorite({ customerId, projectId }: Activity) {
    const ref = this.#ref(customerId, projectId);
    const favorite = { ...ref, label: defaultLabel(ref), service_id: null, service: null };
    return this.changeSettings({ favorites: [...this.settings.favorites, favorite] });
  }

  changeFavorite(index: number, changes: Pick<Partial<Favorite>, "label" | "service_id">) {
    const favorites = this.settings.favorites.map((favorite, i) => {
      if (i !== index) return favorite;
      const changed = { ...favorite, ...changes };
      return {
        ...changed,
        label: changed.label.trim() || defaultLabel(favorite),
        service: this.master.services.find((s) => s.id === changed.service_id)?.name ?? null,
      };
    });
    return this.changeSettings({ favorites });
  }

  removeFavorite(index: number) {
    return this.changeSettings({ favorites: this.settings.favorites.toSpliced(index, 1) });
  }

  moveFavoriteUp(index: number) {
    const favorites = [...this.settings.favorites];
    favorites.splice(index - 1, 0, ...favorites.splice(index, 1));
    return this.changeSettings({ favorites });
  }

  isHidden(customerId: number, projectId: number | null) {
    return isHidden(this.settings.hidden, customerId, projectId);
  }

  /** Sets whether customers and projects are offered when adding entries. */
  setVisible(activities: [customerId: number, projectId: number | null][], visible: boolean) {
    const refs = activities.map(([customerId, projectId]) => this.#ref(customerId, projectId));
    return this.changeSettings({ hidden: setVisible(this.settings.hidden, refs, visible) });
  }

  isServiceHidden(id: number) {
    return this.settings.hidden_services.some((s) => s.id === id);
  }

  setServicesVisible(services: Service[], visible: boolean) {
    const others = this.settings.hidden_services.filter(
      (hidden) => !services.some((s) => s.id === hidden.id),
    );
    const added = visible ? [] : services.map(({ id, name }) => ({ id, name }));
    return this.changeSettings({ hidden_services: [...others, ...added] });
  }

  /** Set by administrators in Clockodo. The project takes precedence over the customer. */
  billableDefault(customerId: number, projectId: number | null): boolean | undefined {
    const project = this.master.projects.find((p) => p.id === projectId);
    return (project ?? this.#customers.get(customerId))?.billable_default;
  }

  changeSettings(changes: Partial<Settings>) {
    return this.#saveSettings({ ...this.settings, ...changes });
  }

  async #saveSettings(settings: Settings) {
    const previous = this.settings;
    this.settings = settings;
    try {
      await backend.saveSettings(settings);
    } catch (e) {
      this.settings = previous;
      this.error = this.describe(e);
    }
  }
}

export const app = new AppStore();
