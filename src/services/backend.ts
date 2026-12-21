import { invoke } from "@tauri-apps/api/core";
import type { Entry, MasterData, Session } from "../types";

export const restoreSession = () => invoke<Session | null>("restore_session");
export const login = (user: string, key: string) => invoke<Session>("login", { user, key });
export const logout = () => invoke<void>("logout");
export const loadMasterData = () => invoke<MasterData>("load_master_data");
export const listEntries = (since: string, until: string) =>
  invoke<Entry[]>("list_entries", { since, until });
