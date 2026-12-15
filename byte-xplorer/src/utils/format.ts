import type { DirRootInfo, FsEntry, SortColumn, SortDirection } from "../types/fs";

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getFileTypeLabel(entry: FsEntry): string {
  if (entry.kind === "folder") return "文件夹";
  return entry.ext ? `${entry.ext.toUpperCase()} 文件` : "二进制文件";
}

export function compareEntries(
  a: FsEntry,
  b: FsEntry,
  sortBy: SortColumn,
  sortDir: SortDirection
): number {
  if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
  const dir = sortDir === "asc" ? 1 : -1;

  if (sortBy === "size") {
    const diff = a.size - b.size;
    if (diff !== 0) return diff * dir;
  } else if (sortBy === "type") {
    const cmp = getFileTypeLabel(a).localeCompare(getFileTypeLabel(b));
    if (cmp !== 0) return cmp * dir;
  }

  return (
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * dir
  );
}

function stripTrailingSep(p: string): string {
  if (/^[A-Za-z]:\\?$/.test(p)) {
    return `${p[0]}:\\`;
  }
  if (p === "/") return "/";
  return p.replace(/[\\/]+$/, "");
}

function detectSep(p: string): string {
  return p.includes("\\") ? "\\" : "/";
}

export function isSamePath(a: string, b: string): boolean {
  const na = stripTrailingSep(a);
  const nb = stripTrailingSep(b);
  if (na.includes("\\") || nb.includes("\\")) {
    return na.toLowerCase() === nb.toLowerCase();
  }
  return na === nb;
}

export function buildBreadcrumbs(rootDir: DirRootInfo, currentPath: string): BreadcrumbItem[] {
  const cleanRoot = stripTrailingSep(rootDir.path);
  const cleanCur = stripTrailingSep(currentPath);

  if (isSamePath(cleanRoot, cleanCur)) {
    return [{ name: rootDir.name, path: rootDir.path }];
  }

  const sep = detectSep(cleanRoot);
  const rootPrefix = cleanRoot.endsWith(sep) ? cleanRoot : `${cleanRoot}${sep}`;
  const isWindows = sep === "\\";
  const matchesRoot = isWindows
    ? cleanCur.toLowerCase().startsWith(rootPrefix.toLowerCase())
    : cleanCur.startsWith(rootPrefix);

  if (!matchesRoot) {
    return [{ name: rootDir.name, path: rootDir.path }];
  }

  const rel = cleanCur.slice(rootPrefix.length);
  const segments = rel.split(/[\\/]+/).filter(Boolean);
  const items: BreadcrumbItem[] = [{ name: rootDir.name, path: rootDir.path }];

  let acc = cleanRoot;
  for (const seg of segments) {
    acc = acc.endsWith(sep) ? `${acc}${seg}` : `${acc}${sep}${seg}`;
    items.push({ name: seg, path: acc });
  }
  return items;
}

export function getParentWithinRoot(rootPath: string, currentPath: string): string | null {
  const cleanRoot = stripTrailingSep(rootPath);
  const cleanCur = stripTrailingSep(currentPath);
  if (isSamePath(cleanRoot, cleanCur)) return null;

  const sep = detectSep(cleanCur);
  const lastIdx = Math.max(cleanCur.lastIndexOf("/"), cleanCur.lastIndexOf("\\"));
  if (lastIdx < 0) return null;

  let parent = cleanCur.slice(0, lastIdx);
  if (/^[A-Za-z]:$/.test(parent)) {
    parent = `${parent}\\`;
  } else if (!parent && cleanCur.startsWith("/")) {
    parent = "/";
  }
  if (!parent) return null;

  // Ensure parent stays at or inside root
  const isWindows = sep === "\\";
  const parentCmp = isWindows ? parent.toLowerCase() : parent;
  const rootCmp = isWindows ? cleanRoot.toLowerCase() : cleanRoot;
  if (parentCmp.length < rootCmp.length) {
    return rootPath;
  }
  return parent;
}
