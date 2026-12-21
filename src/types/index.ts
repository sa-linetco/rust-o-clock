export interface User {
  id: number;
  name: string;
  weekstart_monday: boolean;
}

export interface Session {
  user: User;
  email: string;
  keyring_error: string | null;
}

export interface Customer {
  id: number;
  name: string;
  color: number;
  active: boolean;
  billable_default: boolean;
}

export interface Project {
  id: number;
  customers_id: number;
  name: string;
  active: boolean;
  completed: boolean;
  billable_default: boolean;
}

export interface Service {
  id: number;
  name: string;
  active: boolean;
}

export interface MasterData {
  customers: Customer[];
  projects: Project[];
  services: Service[];
}

/** type 1 ist ein Zeiteintrag, 2 und 3 sind Pauschalen. */
export interface Entry {
  id: number;
  type: number;
  customers_id: number;
  projects_id: number | null;
  subprojects_id: number | null;
  services_id: number | null;
  billable: number;
  text: string | null;
  time_since: string;
  time_until: string | null;
  duration: number | null;
  customers_name: string | null;
  projects_name: string | null;
  services_name: string | null;
}

export interface NewEntry {
  customers_id: number;
  projects_id: number | null;
  subprojects_id?: number | null;
  services_id: number;
  text: string;
  time_since: string;
  time_until: string;
}

export type EntryChanges = Partial<NewEntry> & { billable?: number };

/** Kunde mit Projekt oder ohne (`null`). Die Namen machen die Konfigurationsdatei lesbar. */
export interface ActivityRef {
  customer_id: number;
  customer: string;
  project_id: number | null;
  project: string | null;
}

export interface ColorRule extends ActivityRef {
  color: string;
}

/** Knopf im Formular, der Kunde, Projekt und auf Wunsch die Leistung einträgt */
export interface Favorite extends ActivityRef {
  label: string;
  service_id: number | null;
  service: string | null;
}

export interface Settings {
  language: "de" | "en" | null;
  theme: "light" | "dark" | null;
  show_weekend: boolean;
  /** Volle Stunden */
  day_start: number;
  day_end: number;
  colors: ColorRule[];
  /** In der Auswahl beim Erfassen ausgeblendet */
  hidden: ActivityRef[];
  hidden_services: { id: number; name: string }[];
  favorites: Favorite[];
}

export interface BackendError {
  kind: "not_logged_in" | "unauthorized" | "network" | "api" | "absence_collision" | "keyring" | "settings";
  message: string;
}

export interface Absence {
  id: number;
  /** Arten nach Clockodo, siehe `absenceTypes` in den Übersetzungen */
  type: number;
  date_since: string;
  date_until: string;
  /** 0 beantragt, 1 genehmigt, 2 abgelehnt, 3 und 4 zurückgezogen */
  status: number;
  note: string | null;
  sick_note: boolean | null;
  is_half_day: boolean;
  count_hours: number | null;
  manageable: boolean;
}

export interface AbsenceInput {
  type: number;
  date_since: string;
  date_until: string;
  note: string | null;
  sick_note?: boolean;
  count_hours?: number;
}

type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export type TargetHours = Record<Weekday, number | null> & {
  date_since: string;
  date_until: string | null;
};

export interface Holiday {
  evaluated_date: string;
  name: string;
  half_day: boolean;
}

export interface WorkSchedule {
  target_hours: TargetHours[];
  holidays: Holiday[];
}
