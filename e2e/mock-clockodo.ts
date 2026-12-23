import { createServer, type Server } from "node:http";

export const USER = "test@example.com";
export const KEY = "correct";

type Entry = Record<string, unknown> & { id: number; time_since: string; time_until: string };

const customers = [
  { id: 1, name: "Northwind Ltd", color: 1, active: true, billable_default: true },
  { id: 2, name: "Acme Inc", color: 6, active: true, billable_default: false },
  { id: 3, name: "Archived", color: 3, active: false, billable_default: true },
];
const project = (id: number, customers_id: number, name: string) => ({
  id,
  customers_id,
  name,
  active: true,
  completed: false,
  billable_default: true,
});
const projects = [project(11, 1, "Website"), project(12, 1, "Support"), project(21, 2, "Migration"),
  project(22, 2, "Corporate design and image campaign for the new location"),
];
const services = [
  { id: 101, name: "Development", active: true },
  { id: 102, name: "Consulting", active: true },
];

const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** In-memory Clockodo replica with the endpoints the app uses. */
export class MockClockodo {
  entries: Entry[] = [];
  holidays: { evaluated_date: string; name: string; half_day: boolean }[] = [];
  /** `own` means the user may manage it even after approval. */
  absences: (Record<string, unknown> & { id: number; status: number; own: boolean })[] = [];
  #nextId = 1000;
  #server: Server;

  constructor() {
    this.#server = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
      const authorized =
        request.headers["x-clockodoapiuser"] === USER && request.headers["x-clockodoapikey"] === KEY;
      const [status, result] = authorized
        ? this.#handle(request.method!, new URL(request.url!, "http://mock"), body)
        : [401, { errors: [{ message: "Authentication failed" }] }];
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(result));
    });
  }

  listen(): Promise<string> {
    // Like real servers, and longer than the app keeps idle connections. Node's default of
    // five seconds made requests fail at random when the app reused a connection just as
    // the server closed it.
    this.#server.keepAliveTimeout = 30_000;
    return new Promise((resolve) =>
      this.#server.listen(0, "127.0.0.1", () => {
        const { port } = this.#server.address() as { port: number };
        resolve(`http://127.0.0.1:${port}`);
      }),
    );
  }

  close() {
    this.#server.close();
  }

  add(fields: Record<string, unknown>): Entry {
    const since = fields.time_since as string;
    const until = fields.time_until as string;
    const entry = this.#named({ projects_id: null, ...fields, id: this.#nextId++, type: 1 } as never);
    entry.duration = (Date.parse(until) - Date.parse(since)) / 1000;
    this.entries.push(entry);
    return entry;
  }

  #named(entry: Entry): Entry {
    const name = (list: { id: number; name: string }[], id: unknown) =>
      list.find((item) => item.id === id)?.name ?? null;
    entry.customers_name = name(customers, entry.customers_id);
    entry.projects_name = name(projects, entry.projects_id);
    entry.services_name = name(services, entry.services_id);
    return entry;
  }

  /** Target per weekday in hours, Sunday first, as in /targethours */
  static readonly TARGET = [0, 8, 8, 8, 8, 6, 0];

  #workOn(day: string): Entry[] {
    return this.entries.filter((e) => e.type === 1 && localDay(new Date(e.time_since)) === day);
  }

  /** Work time of a day in seconds */
  workOf(day: string): number {
    return this.#workOn(day).reduce((sum, e) => sum + (e.duration as number), 0);
  }

  /** Automatic break in seconds, by a simple rule that ignores the gaps between entries */
  breakOf(day: string): number {
    const work = this.workOf(day);
    return work > 9 * 3600 ? 45 * 60 : work > 6 * 3600 ? 30 * 60 : 0;
  }

  /** Balance of a day in seconds like Clockodo: credited time minus target, none after today. */
  balanceOf(day: string): number | null {
    if (day > localDay(new Date())) return null;
    const credited = this.workOf(day) - this.breakOf(day);
    return credited - MockClockodo.TARGET[new Date(`${day}T12:00:00`).getDay()] * 3600;
  }

  /** User report with all days of the year, in a single month for simplicity */
  #report(year: number) {
    const days = [];
    for (let date = new Date(year, 0, 1); date.getFullYear() === year; date.setDate(date.getDate() + 1)) {
      const day = localDay(date);
      const diff = this.balanceOf(day);
      const hours = this.workOf(day) - this.breakOf(day) || null;
      const counts = { count_absence: { regular_holidays: 0 }, count_reduction_used: null };
      days.push(diff === null ? { date: day, ...counts } : { date: day, diff, hours, ...counts });
    }
    return { userreport: { month_details: [{ week_details: [{ day_details: days }] }] } };
  }

  /** Work times like Clockodo: one interval per entry, days without work are missing */
  #workTimes(since: string, until: string) {
    const days = [];
    for (let date = new Date(`${since}T12:00:00`); localDay(date) <= until; date.setDate(date.getDate() + 1)) {
      const day = localDay(date);
      const intervals = this.#workOn(day).map(({ time_since, time_until }) => ({ time_since, time_until }));
      if (intervals.length) days.push({ date: day, users_id: 1, offset: 0, intervals });
    }
    return { work_time_days: days };
  }

  addAbsence(fields: Record<string, unknown>, own = true) {
    const defaults = { status: 1, note: null, sick_note: null, is_half_day: false };
    const absence = { count_hours: null, ...defaults, ...fields, own, id: this.#nextId++ };
    this.absences.push(absence);
    return absence;
  }

  /** Same rules as Clockodo: deleting only works after withdrawing. */
  #handleAbsence(method: string, url: URL, body: Record<string, unknown>): [number, unknown] {
    const failure = (type: string): [number, unknown] => [422, { errors: [{ type, message: type }] }];
    if (method === "POST") {
      const collides = this.absences.some(
        (a) =>
          a.status < 2 &&
          (a.date_since as string) <= (body.date_until as string) &&
          (a.date_until as string) >= (body.date_since as string),
      );
      if (collides) return failure("AbsenceCollision");
      if (body.type === 3 && !body.count_hours) return failure("Empty");
      return [200, { data: this.addAbsence(body) }];
    }
    const id = url.pathname.split("/")[3];
    if (!id) {
      const onlyOwn = url.searchParams.get("scope") === "manageableAbsences";
      return [200, { data: this.absences.filter((a) => a.own || !onlyOwn) }];
    }
    const absence = this.absences.find((a) => a.id === Number(id));
    if (!absence) return failure("NotFound");
    if (method === "DELETE") {
      if (absence.status < 2) return failure("AbsenceHasToBeDeclined");
      this.absences = this.absences.filter((a) => a !== absence);
      return [200, { success: true }];
    }
    if (method === "PUT") {
      if (body.status === 4 && absence.own) return failure("StatusIsForbidden");
      Object.assign(absence, body);
    }
    return [200, { data: absence }];
  }

  #handle(method: string, url: URL, body: Record<string, unknown>): [number, unknown] {
    const paging = { items_per_page: 1000, current_page: 1, count_pages: 1, count_items: 0 };
    const lists: Record<string, unknown> = {
      "/v3/customers": customers,
      "/v4/projects": projects,
      "/v4/services": services,
    };
    if (url.pathname === "/v4/users/me")
      return [200, { data: { id: 7, name: "Test", weekstart_monday: true } }];
    if (lists[url.pathname]) return [200, { paging, data: lists[url.pathname] }];
    if (url.pathname === "/v2/entries" && method === "GET") {
      const [since, until] = ["time_since", "time_until"].map((k) => url.searchParams.get(k)!);
      const entries = this.entries.filter((e) => e.time_since >= since && e.time_since < until);
      return [200, { paging, entries }];
    }
    if (url.pathname === "/v2/entries" && method === "POST") {
      if (body.text === "rejected") return [400, { error: { message: "Period locked" } }];
      // Like Clockodo: without a value, the project's or customer's default applies.
      const source =
        projects.find((p) => p.id === body.projects_id) ??
        customers.find((c) => c.id === body.customers_id);
      return [200, { entry: this.add({ billable: source?.billable_default ? 1 : 0, ...body }) }];
    }
    if (/^\/userreports\/\d+$/.test(url.pathname)) return [200, this.#report(Number(url.searchParams.get("year")))];
    if (url.pathname === "/v2/workTimes")
      return [200, this.#workTimes(url.searchParams.get("date_since")!, url.searchParams.get("date_until")!)];
    if (url.pathname === "/targethours") {
      const hours = { monday: 8, tuesday: 8, wednesday: 8, thursday: 8, friday: 6 };
      const target = { date_since: "2020-01-01", date_until: null, saturday: 0, sunday: 0 };
      return [200, { targethours: [{ ...target, ...hours }] }];
    }
    if (url.pathname === "/v2/usersNonbusinessDays")
      return Number(url.searchParams.get("items_per_page") ?? 50) > 100
        ? [422, { errors: [{ type: "NotBetween", message: "The value is outside the range" }] }]
        : [200, { paging, data: [{ users_id: 7, days: this.holidays }] }];
    if (url.pathname.startsWith("/v4/absences")) return this.#handleAbsence(method, url, body);
    const id = Number(/^\/v2\/entries\/(\d+)$/.exec(url.pathname)?.[1]);
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) return [404, { error: { message: "Not found" } }];
    if (method === "DELETE") {
      this.entries = this.entries.filter((e) => e !== entry);
      return [200, { success: true }];
    }
    Object.assign(entry, body);
    entry.duration = (Date.parse(entry.time_until) - Date.parse(entry.time_since)) / 1000;
    return [200, { entry: this.#named(entry) }];
  }
}
