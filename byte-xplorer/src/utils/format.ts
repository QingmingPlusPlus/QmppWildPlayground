import type { TranslateFn } from "../i18n";
import type { FsEntry, SortColumn, SortDirection } from "../types/fs";

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export const IMAGE_FORMATS = [
  "png",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "ico",
  "svg",
] as const;

export const OFFICE_FORMATS = ["docx", "xlsx", "pptx"] as const;

const FORMAT_DISPLAY_NAMES: Record<string, string> = {
  png: "PNG",
  jpeg: "JPEG",
  gif: "GIF",
  webp: "WebP",
  bmp: "BMP",
  ico: "ICO",
  svg: "SVG",
  docx: "DOCX",
  xlsx: "XLSX",
  pptx: "PPTX",
  pdf: "PDF",
  md: "Markdown",
  csv: "CSV",
  zip: "ZIP",
  hex: "Hex",
};

export function getFormatDisplayName(format: string, t: TranslateFn): string {
  if (format === "text") return t("viewer.text");
  return FORMAT_DISPLAY_NAMES[format] ?? format.toUpperCase();
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatModified(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const KNOWN_TYPE_KEYS = {
  png: "type.png",
  jpg: "type.jpg",
  jpeg: "type.jpg",
  jpe: "type.jpg",
  gif: "type.gif",
  webp: "type.webp",
  bmp: "type.bmp",
  ico: "type.ico",
  svg: "type.svg",
  docx: "type.docx",
  xlsx: "type.xlsx",
  csv: "type.csv",
  md: "type.md",
  markdown: "type.md",
  pdf: "type.pdf",
  zip: "type.zip",
  pptx: "type.pptx",
  txt: "type.txt",
  bin: "type.bin",
  wasm: "type.wasm",
  dat: "type.dat",
  exe: "type.exe",
  json: "type.json",
} as const;

export function getFileTypeLabel(entry: FsEntry, t: TranslateFn): string {
  if (entry.kind === "folder") return t("type.folder");
  const ext = entry.ext.toLowerCase();
  if (ext in KNOWN_TYPE_KEYS) {
    return t(KNOWN_TYPE_KEYS[ext as keyof typeof KNOWN_TYPE_KEYS]);
  }
  return ext ? t("type.extFile", { ext: ext.toUpperCase() }) : t("type.binary");
}

export function compareEntries(
  a: FsEntry,
  b: FsEntry,
  sortBy: SortColumn,
  sortDir: SortDirection,
  getTypeLabel?: (entry: FsEntry) => string
): number {
  if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
  const dir = sortDir === "asc" ? 1 : -1;

  if (sortBy === "size") {
    const diff = a.size - b.size;
    if (diff !== 0) return diff * dir;
  } else if (sortBy === "type") {
    const la = getTypeLabel ? getTypeLabel(a) : a.ext;
    const lb = getTypeLabel ? getTypeLabel(b) : b.ext;
    const cmp = la.localeCompare(lb);
    if (cmp !== 0) return cmp * dir;
  } else if (sortBy === "modified") {
    const diff = (a.modifiedMs ?? 0) - (b.modifiedMs ?? 0);
    if (diff !== 0) return diff * dir;
  } else if (sortBy === "magic") {
    const ma = a.kind === "file" ? a.magicLabel : "";
    const mb = b.kind === "file" ? b.magicLabel : "";
    const cmp = ma.localeCompare(mb);
    if (cmp !== 0) return cmp * dir;
  }

  return (
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * dir
  );
}

function normalizeVerbatimPrefix(raw: string): string {
  if (raw.startsWith("\\\\?\\UNC\\")) {
    return `\\\\${raw.slice(8)}`;
  }
  if (raw.startsWith("\\\\?\\")) {
    return raw.slice(4);
  }
  return raw;
}

function stripTrailingSep(p: string): string {
  const normalized = normalizeVerbatimPrefix(p.trim());
  if (!normalized) return "";
  if (/^[A-Za-z]:[\\/]*$/.test(normalized)) {
    return `${normalized[0]}:\\`;
  }
  const uncRootMatch = normalized.match(/^(\\\\[^\\/]+\\[^\\/]+)[\\/]*$/);
  if (uncRootMatch) {
    return uncRootMatch[1];
  }
  if (/^\/+$/.test(normalized)) return "/";
  return normalized.replace(/[\\/]+$/, "");
}

export function isSamePath(a: string, b: string): boolean {
  const na = stripTrailingSep(a);
  const nb = stripTrailingSep(b);
  if (na.includes("\\") || nb.includes("\\")) {
    return na.toLowerCase() === nb.toLowerCase();
  }
  return na === nb;
}

export function isSameOrDescendantPath(path: string, ancestor: string): boolean {
  const p = stripTrailingSep(path);
  const a = stripTrailingSep(ancestor);
  if (!p || !a) return false;
  if (isSamePath(p, a)) return true;
  if (p.length <= a.length) return false;
  const prefix = p.slice(0, a.length);
  if (!isSamePath(prefix, a)) return false;
  if (a.endsWith("/") || a.endsWith("\\")) return true;
  const next = p[a.length];
  return next === "/" || next === "\\";
}

export function replacePathPrefix(
  path: string,
  oldPrefix: string,
  newPrefix: string
): string {
  if (!isSameOrDescendantPath(path, oldPrefix)) return path;
  const p = stripTrailingSep(path);
  const oldBase = stripTrailingSep(oldPrefix);
  const newBase = stripTrailingSep(newPrefix);
  const rest = p.slice(oldBase.length);
  if (!rest) return newBase + (newPrefix.endsWith("\\") || newPrefix.endsWith("/") ? newPrefix.slice(newBase.length) : "");
  if (newBase.endsWith("/") || newBase.endsWith("\\")) {
    return `${newBase}${rest.replace(/^[\\/]+/, "")}`;
  }
  return `${newBase}${rest}`;
}

export function buildBreadcrumbs(currentPath: string): BreadcrumbItem[] {
  const clean = stripTrailingSep(currentPath);
  if (!clean) return [];

  const driveMatch = clean.match(/^([A-Za-z]):(?:[\\/](.*))?$/);
  if (driveMatch) {
    const drive = driveMatch[1];
    const rootPath = `${drive}:\\`;
    const items: BreadcrumbItem[] = [{ name: `${drive}:`, path: rootPath }];
    const rest = driveMatch[2] ?? "";
    const segments = rest.split(/[\\/]+/).filter(Boolean);
    let acc = rootPath;
    for (const seg of segments) {
      acc = acc.endsWith("\\") ? `${acc}${seg}` : `${acc}\\${seg}`;
      items.push({ name: seg, path: acc });
    }
    return items;
  }

  const uncMatch = clean.match(/^(\\\\[^\\/]+\\[^\\/]+)(?:[\\/](.*))?$/);
  if (uncMatch) {
    const uncRoot = uncMatch[1];
    const items: BreadcrumbItem[] = [{ name: uncRoot, path: uncRoot }];
    const rest = uncMatch[2] ?? "";
    const segments = rest.split(/[\\/]+/).filter(Boolean);
    let acc = uncRoot;
    for (const seg of segments) {
      acc = `${acc}\\${seg}`;
      items.push({ name: seg, path: acc });
    }
    return items;
  }

  if (clean.startsWith("/")) {
    const items: BreadcrumbItem[] = [{ name: "/", path: "/" }];
    const segments = clean.slice(1).split("/").filter(Boolean);
    let acc = "";
    for (const seg of segments) {
      acc = `${acc}/${seg}`;
      items.push({ name: seg, path: acc });
    }
    return items;
  }

  const sep = clean.includes("\\") ? "\\" : "/";
  const segments = clean.split(/[\\/]+/).filter(Boolean);
  const items: BreadcrumbItem[] = [];
  let acc = "";
  for (const seg of segments) {
    acc = acc ? `${acc}${sep}${seg}` : seg;
    items.push({ name: seg, path: acc });
  }
  return items;
}

export function getParentPath(currentPath: string): string | null {
  const crumbs = buildBreadcrumbs(currentPath);
  return crumbs.length > 1 ? crumbs[crumbs.length - 2].path : null;
}
