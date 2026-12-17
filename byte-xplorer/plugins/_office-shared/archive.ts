import {
  extractEntryBytes,
  parseZipArchive,
  toBlobPart,
  type ZipArchive,
  type ZipEntry,
} from "../_pptx-shared/zip";
import { detectImageFormatByMagic, detectTextInfo, inferImageMime } from "./text";

export type ZipEntryKind = "image" | "markdown" | "csv" | "code" | "text" | "binary";
export type ArchiveCategory = "slides" | "notes" | "content" | "media" | "theme" | "props" | "rels" | "meta";
export type ArchiveContainerKind = "zip" | "docx" | "xlsx" | "pptx";

export interface ArchiveEntry extends Omit<ZipEntry, "category"> {
  category: ArchiveCategory;
  entryKind: ZipEntryKind;
  modified: string;
  ratioPct: number;
}

export interface ArchiveRecordRawPart {
  cls: "len" | "type" | "data" | "crc";
  title: string;
  hex: string;
}

export interface ArchiveField {
  label: string;
  value: string;
}

export interface ArchiveRecord {
  tag: string;
  kind: "lfh" | "cd" | "eocd";
  isCritical: boolean;
  offset: number;
  totalSize: number;
  endOffset: number;
  name: string;
  summary: string;
  fields: ArchiveField[];
  rawParts: ArchiveRecordRawPart[];
}

export interface ParsedArchive {
  base: ZipArchive;
  bytes: Uint8Array;
  entries: ArchiveEntry[];
  entryMap: Map<string, ArchiveEntry>;
  entryMapLower: Map<string, ArchiveEntry>;
  records: ArchiveRecord[];
  containerKind: ArchiveContainerKind;
  archiveComment: string;
  centralDirOffset: number;
  centralDirSize: number;
  eocdOffset: number;
  totalCompressed: number;
  totalUncompressed: number;
  totalBytes: number;
}

export const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;

const CODE_EXTS = new Set([
  "json", "xml", "rels", "ts", "tsx", "js", "jsx", "mjs", "cjs", "rs", "py",
  "css", "scss", "html", "htm", "sh", "bat", "ps1", "yml", "yaml", "toml", "sql",
]);

export function hexBytesStr(bytes: Uint8Array, maxLen = 32): string {
  if (!bytes || bytes.length === 0) return "";
  const n = Math.min(bytes.length, maxLen);
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(bytes[i].toString(16).padStart(2, "0").toUpperCase());
  return out.join(" ") + (bytes.length > maxLen ? ` … (+${bytes.length - maxLen} B)` : "");
}

export function sliceHex(bytes: Uint8Array, start: number, len: number, maxLen = 32): string {
  const end = Math.min(bytes.length, start + len);
  if (start >= end) return "";
  return hexBytesStr(bytes.subarray(start, end), maxLen);
}

export function formatDosDateTime(dosDate: number, dosTime: number): string {
  if (!dosDate && !dosTime) return "—";
  const year = ((dosDate >>> 9) & 0x7f) + 1980;
  const month = String(Math.max(1, (dosDate >>> 5) & 0x0f)).padStart(2, "0");
  const day = String(Math.max(1, dosDate & 0x1f)).padStart(2, "0");
  const hour = String((dosTime >>> 11) & 0x1f).padStart(2, "0");
  const min = String((dosTime >>> 5) & 0x3f).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${min}`;
}

export function categorizeArchiveEntry(name: string): ArchiveCategory {
  const lower = name.toLowerCase();
  if (lower.startsWith("ppt/media/") || lower.startsWith("word/media/") || lower.startsWith("xl/media/")) return "media";
  if (lower.startsWith("ppt/slides/") && !lower.includes("_rels/")) return "slides";
  if (lower.startsWith("ppt/notesslides/")) return "notes";
  if (lower.startsWith("word/") && lower.endsWith(".xml") && !lower.includes("styles") && !lower.includes("theme")) return "content";
  if (lower.startsWith("xl/worksheets/") || lower === "xl/sharedstrings.xml" || lower === "xl/workbook.xml") return "content";
  if (lower.startsWith("docprops/")) return "props";
  if (lower.includes("/theme/")) return "theme";
  if (lower.endsWith(".rels")) return "rels";
  return "meta";
}

export function inferZipEntryKind(name: string, payload?: Uint8Array): ZipEntryKind {
  const lower = (name || "").toLowerCase();
  const extIdx = lower.lastIndexOf(".");
  const ext = extIdx >= 0 ? lower.slice(extIdx + 1) : "";
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg"].includes(ext)) return "image";
  if (payload && detectImageFormatByMagic(payload)) return "image";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "csv" || ext === "tsv") return "csv";
  if (payload) {
    const info = detectTextInfo(payload);
    if (info.isText) {
      if (CODE_EXTS.has(ext)) return "code";
      return "text";
    }
    return "binary";
  }
  if (CODE_EXTS.has(ext)) return "code";
  if (["txt", "log", "ini", "cfg", "conf", "env", "properties"].includes(ext)) return "text";
  return "binary";
}

function findEocdOffset(bytes: Uint8Array, view: DataView): number {
  if (bytes.length < 22) return -1;
  const minPos = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      const cLen = view.getUint16(i + 20, true);
      if (i + 22 + cLen <= bytes.length) return i;
    }
  }
  return -1;
}

export function parseArchive(bytes: Uint8Array | null | undefined): ParsedArchive | null {
  if (!bytes || bytes.length < 22) return null;
  const base = parseZipArchive(bytes);
  if (!base) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocdOffset(bytes, view);

  let centralDirOffset = base.centralDirOffset;
  let centralDirSize = 0;
  let archiveComment = "";
  let cdTotalEntries = base.entries.length;
  if (eocdOffset >= 0) {
    cdTotalEntries = view.getUint16(eocdOffset + 10, true);
    centralDirSize = view.getUint32(eocdOffset + 12, true);
    const cdOff = view.getUint32(eocdOffset + 16, true);
    const commentLen = view.getUint16(eocdOffset + 20, true);
    if (cdOff < bytes.length) centralDirOffset = cdOff;
    if (commentLen > 0 && eocdOffset + 22 + commentLen <= bytes.length) {
      archiveComment = new TextDecoder("utf-8", { fatal: false }).decode(
        bytes.subarray(eocdOffset + 22, eocdOffset + 22 + commentLen)
      );
    }
  }
  if (centralDirSize === 0 && centralDirOffset >= 0 && eocdOffset > centralDirOffset) {
    centralDirSize = Math.max(0, eocdOffset - centralDirOffset);
  }

  const entries: ArchiveEntry[] = [];
  const records: ArchiveRecord[] = [];
  let totalCompressed = 0;
  let totalUncompressed = 0;

  base.entries.forEach((raw, idx) => {
    const off = raw.localHeaderOffset;
    let verNeeded = 20;
    let flags = raw.flags;
    let dosTime = 0;
    let dosDate = 0;
    let nameLen = 0;
    if (off + 30 <= bytes.length && view.getUint32(off, true) === 0x04034b50) {
      verNeeded = view.getUint16(off + 4, true);
      flags = view.getUint16(off + 6, true);
      dosTime = view.getUint16(off + 10, true);
      dosDate = view.getUint16(off + 12, true);
      nameLen = view.getUint16(off + 26, true);
    } else {
      nameLen = raw.dataOffset - raw.localHeaderOffset - 30;
    }
    const nameStart = off + 30;
    const entry: ArchiveEntry = {
      ...raw,
      category: categorizeArchiveEntry(raw.name),
      entryKind: inferZipEntryKind(raw.name),
      modified: formatDosDateTime(dosDate, dosTime),
      ratioPct:
        raw.uncompressedSize > 0 && raw.compressedSize < raw.uncompressedSize
          ? Math.round((1 - raw.compressedSize / raw.uncompressedSize) * 100)
          : 0,
    };
    entries.push(entry);
    totalCompressed += raw.compressedSize;
    totalUncompressed += raw.uncompressedSize;

    records.push({
      tag: `LFH #${idx + 1}`,
      kind: "lfh",
      isCritical: true,
      offset: off,
      totalSize: raw.totalSize,
      endOffset: raw.endOffset,
      name: raw.name,
      summary: `${raw.name} · ${raw.methodLabel} (${raw.compressedSize} -> ${raw.uncompressedSize} B)`,
      fields: [
        { label: "Entry Path", value: raw.name },
        { label: "Version / Flags", value: `v${(verNeeded / 10).toFixed(1)} · 0x${flags.toString(16).padStart(4, "0").toUpperCase()}` },
        { label: "Compression", value: `${raw.methodLabel} (${raw.compressedSize} B / ${raw.uncompressedSize} B)` },
        { label: "CRC-32", value: raw.crcHex },
        { label: "Modified (DOS)", value: formatDosDateTime(dosDate, dosTime) },
        { label: "Data Offset", value: `0x${raw.dataOffset.toString(16).padStart(4, "0").toUpperCase()}` },
      ],
      rawParts: [
        { cls: "type", title: "Signature PK\\x03\\x04 (4B)", hex: sliceHex(bytes, off, 4, 4) },
        { cls: "len", title: "Fixed Header (26B)", hex: sliceHex(bytes, off + 4, 26, 26) },
        { cls: "data", title: `File Name (${nameLen}B)`, hex: sliceHex(bytes, nameStart, Math.max(0, nameLen), 24) },
      ],
    });
  });

  if (eocdOffset >= 0) {
    if (centralDirSize > 0 && centralDirOffset + centralDirSize <= bytes.length) {
      records.push({
        tag: "CENDIR",
        kind: "cd",
        isCritical: false,
        offset: centralDirOffset,
        totalSize: centralDirSize,
        endOffset: centralDirOffset + centralDirSize - 1,
        name: "Central Directory",
        summary: `${cdTotalEntries} directory headers (${centralDirSize} B)`,
        fields: [
          { label: "Signature", value: "50 4B 01 02 (PK\\x01\\x02)" },
          { label: "Directory Entries", value: String(cdTotalEntries) },
          { label: "Directory Size", value: `${centralDirSize} bytes` },
        ],
        rawParts: [
          { cls: "type", title: "Signature (4B)", hex: sliceHex(bytes, centralDirOffset, 4, 4) },
          {
            cls: "data",
            title: `Directory Table (${centralDirSize}B)`,
            hex: sliceHex(bytes, centralDirOffset + 4, Math.max(0, centralDirSize - 4), 32),
          },
        ],
      });
    }

    const commentLen = view.getUint16(eocdOffset + 20, true);
    const eocdSize = 22 + commentLen;
    records.push({
      tag: "EOCD",
      kind: "eocd",
      isCritical: true,
      offset: eocdOffset,
      totalSize: eocdSize,
      endOffset: eocdOffset + eocdSize - 1,
      name: "End of Central Directory",
      summary: `CD @ 0x${centralDirOffset.toString(16).padStart(4, "0").toUpperCase()}${archiveComment ? ` · "${archiveComment}"` : ""}`,
      fields: [
        { label: "Signature", value: "50 4B 05 06 (PK\\x05\\x06)" },
        { label: "Total Entries", value: String(cdTotalEntries) },
        { label: "CD Offset", value: `0x${centralDirOffset.toString(16).padStart(4, "0").toUpperCase()} (${centralDirSize} B)` },
        ...(archiveComment ? [{ label: "Archive Comment", value: archiveComment }] : []),
      ],
      rawParts: [
        { cls: "type", title: "Signature (4B)", hex: "50 4B 05 06" },
        { cls: "len", title: "EOCD Body (18B)", hex: sliceHex(bytes, eocdOffset + 4, 18, 18) },
        ...(commentLen > 0
          ? [{ cls: "data" as const, title: `Comment (${commentLen}B)`, hex: sliceHex(bytes, eocdOffset + 22, commentLen, 24) }]
          : []),
      ],
    });
  }

  const lowerSet = new Set(entries.map((e) => e.name.toLowerCase()));
  let containerKind: ArchiveContainerKind = "zip";
  if (lowerSet.has("ppt/presentation.xml")) containerKind = "pptx";
  else if (lowerSet.has("word/document.xml")) containerKind = "docx";
  else if (lowerSet.has("xl/workbook.xml")) containerKind = "xlsx";

  const entryMap = new Map<string, ArchiveEntry>();
  const entryMapLower = new Map<string, ArchiveEntry>();
  for (const e of entries) {
    entryMap.set(e.name, e);
    entryMapLower.set(e.name.toLowerCase(), e);
  }

  return {
    base,
    bytes,
    entries,
    entryMap,
    entryMapLower,
    records,
    containerKind,
    archiveComment,
    centralDirOffset,
    centralDirSize,
    eocdOffset,
    totalCompressed,
    totalUncompressed,
    totalBytes: bytes.length,
  };
}

export function findArchiveEntry(archive: ParsedArchive, name: string): ArchiveEntry | null {
  return archive.entryMap.get(name) ?? archive.entryMapLower.get(name.toLowerCase()) ?? null;
}

export async function extractArchiveEntryBytes(archive: ParsedArchive, entry: ArchiveEntry): Promise<Uint8Array> {
  const baseEntry: ZipEntry = { ...entry, category: "meta" };
  return extractEntryBytes(archive.base, baseEntry);
}

export async function extractArchiveEntryText(archive: ParsedArchive, entry: ArchiveEntry): Promise<string> {
  const bytes = await extractArchiveEntryBytes(archive, entry);
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

export function entryImageMime(entry: ArchiveEntry, bytes?: Uint8Array): string {
  return inferImageMime(entry.name, bytes);
}

export function archiveEntryBlobUrl(bytes: Uint8Array, mime: string): string {
  return URL.createObjectURL(new Blob([toBlobPart(bytes)], { type: mime }));
}
