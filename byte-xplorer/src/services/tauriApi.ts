import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  DirRootInfo,
  DriveInfo,
  FileMeta,
  FolderSummary,
  FsEntry,
  TrashRecord,
} from "../types/fs";
import type { PluginDescriptor } from "../types/plugin";

export function listPlugins(): Promise<PluginDescriptor[]> {
  return invoke<PluginDescriptor[]>("list_plugins");
}

export function getDefaultRootDir(): Promise<DirRootInfo> {
  return invoke<DirRootInfo>("get_default_root_dir");
}

export function validateDir(path: string): Promise<DirRootInfo> {
  return invoke<DirRootInfo>("validate_dir", { path });
}

export function listDrives(): Promise<DriveInfo[]> {
  return invoke<DriveInfo[]>("list_drives");
}

export function readDirEntries(path: string): Promise<FsEntry[]> {
  return invoke<FsEntry[]>("read_dir_entries", { path });
}

export function getFileMeta(path: string): Promise<FileMeta> {
  return invoke<FileMeta>("get_file_meta", { path });
}

export async function readFileSlice(
  path: string,
  offset: number,
  length: number
): Promise<Uint8Array> {
  const buf = await invoke<ArrayBuffer>("read_file_slice", { path, offset, length });
  return new Uint8Array(buf);
}

export function getFolderSummary(path: string): Promise<FolderSummary> {
  return invoke<FolderSummary>("get_folder_summary", { path });
}

export function createFolder(parent: string, name: string): Promise<FsEntry> {
  return invoke<FsEntry>("create_folder", { parent, name });
}

export function renameEntry(path: string, newName: string): Promise<FsEntry> {
  return invoke<FsEntry>("rename_entry", { path, newName });
}

export function deleteEntry(path: string): Promise<TrashRecord> {
  return invoke<TrashRecord>("delete_entry", { path });
}

export function restoreDeleted(
  trashPath: string,
  originalPath: string
): Promise<FsEntry> {
  return invoke<FsEntry>("restore_deleted", { trashPath, originalPath });
}

export async function pickRootDirectory(
  defaultPath?: string,
  title = "Select Directory"
): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title,
    defaultPath,
  });
  return typeof selected === "string" ? selected : null;
}

export interface StoredSettingsDto {
  language: string | null;
  themeMode: string | null;
  accent: string | null;
  fontSize: number | null;
  defaultFolderPath: string | null;
  iconTheme: string | null;
  plugins: Record<string, boolean>;
}

export interface AppSettingsPayload {
  language: string;
  themeMode: string;
  accent: string;
  fontSize: number;
  defaultFolderPath: string;
  iconTheme: string;
  plugins: Record<string, boolean>;
}

export interface FavoriteFolderDto {
  path: string;
  alias: string;
}

export interface PersistedStateDto {
  settings: StoredSettingsDto;
  favorites: FavoriteFolderDto[];
  lastRootDir: string | null;
}

export function loadPersistedState(): Promise<PersistedStateDto> {
  return invoke<PersistedStateDto>("load_persisted_state");
}

export function saveAppSettings(settings: AppSettingsPayload): Promise<void> {
  return invoke<void>("save_app_settings", { settings });
}

export function saveFavoritesToDb(favorites: FavoriteFolderDto[]): Promise<void> {
  return invoke<void>("save_favorites", { favorites });
}

export function saveLastRootDir(path: string | null): Promise<void> {
  return invoke<void>("save_last_root_dir", { path });
}
