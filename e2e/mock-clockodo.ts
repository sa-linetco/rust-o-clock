import { createServer, type Server } from "node:http";

export const USER = "test@example.com";
export const KEY = "richtig";

type Entry = Record<string, unknown> & { id: number; time_since: string; time_until: string };

const customers = [
  { id: 1, name: "Alpha GmbH", color: 1, active: true, billable_default: true },
  { id: 2, name: "Beta AG", color: 6, active: true, billable_default: false },
  { id: 3, name: "Archiviert", color: 3, active: false, billable_default: true },
];
const project = (id: number, customers_id: number, name: string) => ({
  id,
  customers_id,
  name,
  active: true,
  completed: false,
  billable_default: true,
});
const projects = [project(11, 1, "Webseite"), project(12, 1, "Support"), project(21, 2, "Umzug"),
  project(22, 2, "Geschäftsausstattung und Imagekampagne für den neuen Standort"),
];
const services = [
  { id: 101, name: "Entwicklung", active: true },
  { id: 102, name: "Beratung", active: true },
];

/** Clockodo-Nachbau im Speicher mit den Endpunkten, die die App benutzt. */
export class MockClockodo {
  entries: Entry[] = [];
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
      if (body.text === "abgelehnt") return [400, { error: { message: "Zeitraum gesperrt" } }];
      // Wie Clockodo: Ohne Angabe gilt die Vorgabe von Projekt oder Kunde.
      const source =
        projects.find((p) => p.id === body.projects_id) ??
        customers.find((c) => c.id === body.customers_id);
      return [200, { entry: this.add({ billable: source?.billable_default ? 1 : 0, ...body }) }];
    }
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
