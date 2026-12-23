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

/** type 1 is a time entry, 2 and 3 are lump sums. */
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

/** Customer with or without (`null`) a project. The names make the configuration file readable. */
export interface ActivityRef {
  customer_id: number;
  customer: string;
  project_id: number | null;
  project: string | null;
}

export interface ColorRule extends ActivityRef {
  color: string;
}

/** Button in the form that fills in customer, project and optionally the service */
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
  /** Hidden from the selection when adding entries */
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
  /** Types as in Clockodo, see `absenceTypes` in the translations */
  type: number;
  date_since: string;
  date_until: string;
  /** 0 requested, 1 approved, 2 declined, 3 and 4 withdrawn */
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

/** Day of Clockodo's user report. `diff` in seconds, `null` for days after today. */
/** One day of Clockodo's user report, times in seconds */
export interface DayBalance {
  date: string;
  /** Overtime or undertime, `null` for days after today */
  diff: number | null;
  /** Credited time: work time minus automatic breaks, plus credit for absences */
  hours: number | null;
  /** An absence or overtime reduction is credited on this day */
  absent: boolean;
}

/** Clockodo's work time of a day */
export interface WorkDay {
  date: string;
  /** Extra seconds, only on days before 2023 */
  offset: number;
  /** `time_until` is `null` while a clock is running */
  intervals: { time_since: string; time_until: string | null }[];
}
