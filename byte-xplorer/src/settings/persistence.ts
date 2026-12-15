import { loadPersistedState, saveLastRootDir } from "../services/tauriApi";
import { normalizeFavorites, type FavoriteFolder } from "./favorites";
import {
  getDefaultSettings,
  normalizeSettings,
  type AppSettings,
} from "./settings";

export interface PersistedAppState {
  settings: AppSettings;
  favorites: FavoriteFolder[];
  lastRootDir: string | null;
}

export function getDefaultPersistedAppState(): PersistedAppState {
  return {
    settings: getDefaultSettings(),
    favorites: [],
    lastRootDir: null,
  };
}

export async function loadPersistedAppState(): Promise<PersistedAppState> {
  try {
    const dto = await loadPersistedState();
    const rawLastRoot =
      typeof dto.lastRootDir === "string" ? dto.lastRootDir.trim() : "";
    return {
      settings: normalizeSettings(dto.settings),
      favorites: normalizeFavorites(dto.favorites),
      lastRootDir: rawLastRoot || null,
    };
  } catch (err) {
    console.warn("Failed to load persisted state from SQLite:", err);
    return getDefaultPersistedAppState();
  }
}

let lastRootDirWriteQueue: Promise<void> = Promise.resolve();

export function saveLastRootDirPersisted(path: string | null): Promise<void> {
  const normalized =
    typeof path === "string" && path.trim().length > 0 ? path.trim() : null;
  const nextWrite = lastRootDirWriteQueue
    .catch(() => undefined)
    .then(() => saveLastRootDir(normalized));
  lastRootDirWriteQueue = nextWrite;
  return nextWrite;
}
