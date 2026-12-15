import { saveFavoritesToDb } from "../services/tauriApi";
import { buildBreadcrumbs, isSamePath } from "../utils/format";

export interface FavoriteFolder {
  path: string;
  alias: string;
}

export function getFolderDisplayName(path: string): string {
  const crumbs = buildBreadcrumbs(path);
  if (crumbs.length > 0) {
    return crumbs[crumbs.length - 1].name;
  }
  return path.trim();
}

export function normalizeFavorites(raw: unknown): FavoriteFolder[] {
  if (!Array.isArray(raw)) return [];

  const result: FavoriteFolder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rawPath = typeof obj.path === "string" ? obj.path.trim() : "";
    if (!rawPath) continue;
    if (result.some((existing) => isSamePath(existing.path, rawPath))) {
      continue;
    }
    const rawAlias = typeof obj.alias === "string" ? obj.alias.trim() : "";
    const alias =
      rawAlias && rawAlias !== getFolderDisplayName(rawPath) ? rawAlias : "";
    result.push({ path: rawPath, alias });
  }
  return result;
}

let favoritesWriteQueue: Promise<void> = Promise.resolve();

export function saveFavorites(favorites: FavoriteFolder[]): Promise<void> {
  const snapshot = favorites.map((item) => ({
    path: item.path,
    alias: item.alias,
  }));
  const nextWrite = favoritesWriteQueue
    .catch(() => undefined)
    .then(() => saveFavoritesToDb(snapshot));
  favoritesWriteQueue = nextWrite;
  return nextWrite;
}
