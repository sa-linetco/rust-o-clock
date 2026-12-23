import { invoke } from "@tauri-apps/api/core";
import type {
  Absence,
  AbsenceInput,
  DayBalance,
  Entry,
  EntryChanges,
  MasterData,
  NewEntry,
  Session,
  Settings,
  WorkDay,
  WorkSchedule,
} from "../types";
import type { Day } from "./time";

export const envUser = () => invoke<string | null>("env_user");
export const restoreSession = () => invoke<Session | null>("restore_session");
export const login = (user: string, key: string) => invoke<Session>("login", { user, key });
export const logout = () => invoke<void>("logout");
export const loadMasterData = () => invoke<MasterData>("load_master_data");
export const listEntries = (since: string, until: string) =>
  invoke<Entry[]>("list_entries", { since, until });
export const createEntry = (entry: NewEntry) => invoke<Entry>("create_entry", { entry });
export const updateEntry = (id: number, changes: EntryChanges) =>
  invoke<Entry>("update_entry", { id, changes });
export const deleteEntry = (id: number) => invoke<void>("delete_entry", { id });
export const listAbsences = () => invoke<Absence[]>("list_absences");
export const createAbsence = (absence: AbsenceInput) =>
  invoke<Absence>("create_absence", { absence });
export const updateAbsence = (id: number, absence: AbsenceInput) =>
  invoke<Absence>("update_absence", { id, absence });
export const removeAbsence = (id: number) => invoke<void>("remove_absence", { id });
export const loadWorkSchedule = (year: number) =>
  invoke<WorkSchedule>("load_work_schedule", { year });
export type DesktopIntegration = "unavailable" | "disabled" | "enabled";
export const desktopIntegration = () => invoke<DesktopIntegration>("desktop_integration");
export const setDesktopIntegration = (enabled: boolean) =>
  invoke<DesktopIntegration>("set_desktop_integration", { enabled });
export const loadDayBalances = (year: number) =>
  invoke<DayBalance[]>("load_day_balances", { year });
export const loadWorkDays = (since: Day, until: Day) =>
  invoke<WorkDay[]>("load_work_days", { since, until });
export const loadSettings = () => invoke<{ settings: Settings; path: string }>("load_settings");
export const saveSettings = (settings: Settings) => invoke<void>("save_settings", { settings });
