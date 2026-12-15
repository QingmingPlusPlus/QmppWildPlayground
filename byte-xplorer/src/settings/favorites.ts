import { buildBreadcrumbs, isSamePath } from "../utils/format";

export interface FavoriteFolder {
  path: string;
  alias: string;
}

export const FAVORITES_STORAGE_KEY = "bytexplorer.favorites.v1";

export function getFolderDisplayName(path: string): string {
  const crumbs = buildBreadcrumbs(path);
  if (crumbs.length > 0) {
    return crumbs[crumbs.length - 1].name;
  }
  return path.trim();
}

export function loadFavorites(): FavoriteFolder[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const result: FavoriteFolder[] = [];
    for (const item of parsed) {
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
  } catch {
    return [];
  }
}

export function saveFavorites(favorites: FavoriteFolder[]): void {
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
  } catch {
    // Ignore storage restrictions
  }
}
