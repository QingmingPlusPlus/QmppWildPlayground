import type { PreviewFileHandle } from "../../src/types/plugin";

export const MAX_PPTX_BYTES = 64 * 1024 * 1024; // 64 MB safe ceiling
export const READ_SLICE_BYTES = 4 * 1024 * 1024; // 4 MB host slice ceiling

export type ZipEntryCategory =
  | "slides"
  | "notes"
  | "media"
  | "theme"
  | "props"
  | "rels"
  | "meta";

export interface ZipEntry {
  name: string;
  category: ZipEntryCategory;
  compressionMethod: number;
  methodLabel: string;
  flags: number;
  crc32: number;
  crcHex: string;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  dataOffset: number;
  endOffset: number;
  totalSize: number;
}

export interface ZipArchive {
  bytes: Uint8Array;
  entries: ZipEntry[];
  entryMap: Map<string, ZipEntry>;
  entryMapLower: Map<string, ZipEntry>;
  centralDirOffset: number;
  totalBytes: number;
  extractedCache: Map<string, Uint8Array>;
}

export type ReadFileResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; kind: "empty" | "oversize" | "cancelled" | "read-error"; message?: string };

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

export function toBlobPart(slice: Uint8Array): ArrayBuffer {
  if (
    slice.buffer instanceof ArrayBuffer &&
    slice.byteOffset === 0 &&
    slice.byteLength === slice.buffer.byteLength
  ) {
    return slice.buffer;
  }
  const copy = new Uint8Array(slice.byteLength);
  copy.set(slice);
  return copy.buffer;
}

export async function readFullFileBytes(
  file: PreviewFileHandle,
  isCancelled: () => boolean
): Promise<ReadFileResult> {
  if (file.size <= 0) {
    return { ok: false, kind: "empty" };
  }
  if (file.size > MAX_PPTX_BYTES) {
    return { ok: false, kind: "oversize" };
  }

  try {
    const chunks: Uint8Array[] = [];
    let offset = 0;

    while (offset < file.size) {
      if (isCancelled()) return { ok: false, kind: "cancelled" };
      const len = Math.min(READ_SLICE_BYTES, file.size - offset);
      const slice = await file.readSlice(offset, len);
      if (isCancelled()) return { ok: false, kind: "cancelled" };
      if (slice.byteLength === 0) break;
      chunks.push(slice);
      offset += slice.byteLength;
    }

    if (chunks.length === 0) {
      return { ok: false, kind: "empty" };
    }
    if (chunks.length === 1) {
      return { ok: true, bytes: chunks[0] };
    }

    const combined = new Uint8Array(offset);
    let cursor = 0;
    for (const chunk of chunks) {
      combined.set(chunk, cursor);
      cursor += chunk.byteLength;
    }
    return { ok: true, bytes: combined };
  } catch (err) {
    return {
      ok: false,
      kind: "read-error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export function categorizeZipEntry(name: string): ZipEntryCategory {
  const lower = name.toLowerCase();
  if (lower.startsWith("ppt/media/")) return "media";
  if (lower.startsWith("ppt/slides/") && !lower.includes("_rels/") && lower.endsWith(".xml")) {
    return "slides";
  }
  if (lower.startsWith("ppt/notesslides/") && !lower.includes("_rels/") && lower.endsWith(".xml")) {
    return "notes";
  }
  if (lower.startsWith("ppt/theme/")) return "theme";
  if (lower.startsWith("docprops/")) return "props";
  if (lower.endsWith(".rels")) return "rels";
  return "meta";
}

function getMethodLabel(method: number): string {
  if (method === 0) return "Stored";
  if (method === 8) return "Deflate";
  if (method === 9) return "Deflate64";
  if (method === 12) return "BZIP2";
  if (method === 14) return "LZMA";
  return `#${method}`;
}

function formatCrc32(crc: number): string {
  return "0x" + (crc >>> 0).toString(16).padStart(8, "0").toUpperCase();
}

function findEocdOffset(bytes: Uint8Array): number {
  const minPos = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      const commentLen = bytes[i + 20] | (bytes[i + 21] << 8);
      if (i + 22 + commentLen <= bytes.length) {
        return i;
      }
    }
  }
  return -1;
}

function parseCentralDirectory(
  bytes: Uint8Array,
  view: DataView,
  eocdOffset: number
): { entries: ZipEntry[]; centralDirOffset: number } | null {
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset === 0xffffffff || cdOffset >= bytes.length) {
    return null;
  }

  const cdEnd = Math.min(bytes.length, cdOffset + cdSize);
  const entries: ZipEntry[] = [];
  let pos = cdOffset;
  const maxEntries = 20_000;

  while (pos + 46 <= cdEnd && entries.length < maxEntries) {
    const sig = view.getUint32(pos, true);
    if (sig !== 0x02014b50) break;

    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const crc = view.getUint32(pos + 16, true);
    let compSize = view.getUint32(pos + 20, true);
    let uncompSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    let localHeaderOffset = view.getUint32(pos + 42, true);

    const nameStart = pos + 46;
    const extraStart = nameStart + nameLen;
    const nextPos = extraStart + extraLen + commentLen;
    if (nextPos > bytes.length) break;

    // Parse ZIP64 extra field (header ID 0x0001) if any 32-bit field is saturated
    if (
      (uncompSize === 0xffffffff ||
        compSize === 0xffffffff ||
        localHeaderOffset === 0xffffffff) &&
      extraLen >= 4
    ) {
      let ex = extraStart;
      const exEnd = extraStart + extraLen;
      while (ex + 4 <= exEnd) {
        const headerId = view.getUint16(ex, true);
        const dataSize = view.getUint16(ex + 2, true);
        ex += 4;
        if (headerId === 0x0001 && ex + dataSize <= exEnd) {
          let cursor = ex;
          if (uncompSize === 0xffffffff && cursor + 8 <= ex + dataSize) {
            uncompSize = Number(view.getBigUint64(cursor, true));
            cursor += 8;
          }
          if (compSize === 0xffffffff && cursor + 8 <= ex + dataSize) {
            compSize = Number(view.getBigUint64(cursor, true));
            cursor += 8;
          }
          if (localHeaderOffset === 0xffffffff && cursor + 8 <= ex + dataSize) {
            localHeaderOffset = Number(view.getBigUint64(cursor, true));
          }
          break;
        }
        ex += dataSize;
      }
    }

    const name = utf8Decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    pos = nextPos;

    // Skip explicit directory entries
    if (name.endsWith("/") && uncompSize === 0 && compSize === 0) {
      continue;
    }

    // Resolve actual data offset from Local File Header
    if (localHeaderOffset + 30 > bytes.length) continue;
    const localSig = view.getUint32(localHeaderOffset, true);
    if (localSig !== 0x04034b50) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataOffset = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataOffset + compSize;
    if (dataOffset > bytes.length || dataEnd > bytes.length) continue;

    const endOffset = Math.max(localHeaderOffset, Math.min(bytes.length - 1, dataEnd - 1));
    const totalSize = Math.max(1, dataEnd - localHeaderOffset);

    entries.push({
      name,
      category: categorizeZipEntry(name),
      compressionMethod: method,
      methodLabel: getMethodLabel(method),
      flags,
      crc32: crc,
      crcHex: formatCrc32(crc),
      compressedSize: compSize,
      uncompressedSize: uncompSize,
      localHeaderOffset,
      dataOffset,
      endOffset,
      totalSize,
    });
  }

  return entries.length > 0 ? { entries, centralDirOffset: cdOffset } : null;
}

function parseLocalHeadersFallback(
  bytes: Uint8Array,
  view: DataView
): { entries: ZipEntry[]; centralDirOffset: number } | null {
  const entries: ZipEntry[] = [];
  let offset = 0;
  const maxEntries = 20_000;

  while (offset + 30 <= bytes.length && entries.length < maxEntries) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;

    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    let crc = view.getUint32(offset + 14, true);
    let compSize = view.getUint32(offset + 18, true);
    let uncompSize = view.getUint32(offset + 22, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);

    const nameStart = offset + 30;
    const dataOffset = nameStart + nameLen + extraLen;
    if (dataOffset > bytes.length) break;

    const hasDataDescriptor = (flags & 0x08) !== 0;
    let dataEnd = dataOffset + compSize;
    let nextOffset = dataEnd;

    if (hasDataDescriptor && compSize === 0) {
      // Scan forward for optional PK\x07\x08 data descriptor signature or next PK\x03\x04 / PK\x01\x02
      let scan = dataOffset;
      let found = false;
      while (scan + 4 <= bytes.length) {
        if (bytes[scan] === 0x50 && bytes[scan + 1] === 0x4b) {
          const b2 = bytes[scan + 2];
          const b3 = bytes[scan + 3];
          if (b2 === 0x07 && b3 === 0x08 && scan + 16 <= bytes.length) {
            const ddCrc = view.getUint32(scan + 4, true);
            const ddComp = view.getUint32(scan + 8, true);
            const ddUncomp = view.getUint32(scan + 12, true);
            if (ddComp === scan - dataOffset) {
              crc = ddCrc;
              compSize = ddComp;
              uncompSize = ddUncomp;
              dataEnd = scan;
              nextOffset = scan + 16;
              found = true;
              break;
            }
          } else if ((b2 === 0x03 && b3 === 0x04) || (b2 === 0x01 && b3 === 0x02)) {
            compSize = scan - dataOffset;
            dataEnd = scan;
            nextOffset = scan;
            found = true;
            break;
          }
        }
        scan++;
      }
      if (!found) break;
    }

    if (dataEnd > bytes.length) break;

    const name = utf8Decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    if (!(name.endsWith("/") && uncompSize === 0 && compSize === 0)) {
      const endOffset = Math.max(offset, Math.min(bytes.length - 1, dataEnd - 1));
      entries.push({
        name,
        category: categorizeZipEntry(name),
        compressionMethod: method,
        methodLabel: getMethodLabel(method),
        flags,
        crc32: crc,
        crcHex: formatCrc32(crc),
        compressedSize: compSize,
        uncompressedSize: uncompSize,
        localHeaderOffset: offset,
        dataOffset,
        endOffset,
        totalSize: Math.max(1, dataEnd - offset),
      });
    }

    offset = nextOffset;
  }

  return entries.length > 0 ? { entries, centralDirOffset: offset } : null;
}

export function parseZipArchive(bytes: Uint8Array): ZipArchive | null {
  if (!bytes || bytes.length < 22) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Prefer End of Central Directory + Central Directory (handles bit 3 data descriptors & accurate sizes)
  let parsed: { entries: ZipEntry[]; centralDirOffset: number } | null = null;
  const eocdOffset = findEocdOffset(bytes);
  if (eocdOffset >= 0) {
    parsed = parseCentralDirectory(bytes, view, eocdOffset);
  }

  // Fallback to local file header scan if EOCD/CD missing
  if (!parsed && bytes.length >= 30 && view.getUint32(0, true) === 0x04034b50) {
    parsed = parseLocalHeadersFallback(bytes, view);
  }

  if (!parsed || parsed.entries.length === 0) return null;

  // Sort entries by localHeaderOffset so proportional bar maps file layout accurately
  const entries = [...parsed.entries].sort((a, b) => a.localHeaderOffset - b.localHeaderOffset);
  const entryMap = new Map<string, ZipEntry>();
  const entryMapLower = new Map<string, ZipEntry>();
  for (const e of entries) {
    entryMap.set(e.name, e);
    entryMapLower.set(e.name.toLowerCase(), e);
  }

  return {
    bytes,
    entries,
    entryMap,
    entryMapLower,
    centralDirOffset: parsed.centralDirOffset,
    totalBytes: bytes.length,
    extractedCache: new Map(),
  };
}

export function findZipEntry(archive: ZipArchive, name: string): ZipEntry | null {
  const exact = archive.entryMap.get(name);
  if (exact) return exact;
  return archive.entryMapLower.get(name.toLowerCase()) ?? null;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("DecompressionStream is not supported in this runtime");
  }
  const ds = new DecompressionStream("deflate-raw");
  const blob = new Blob([toBlobPart(compressed)]);
  const decompressedStream = blob.stream().pipeThrough(ds);
  const buffer = await new Response(decompressedStream).arrayBuffer();
  return new Uint8Array(buffer);
}

export async function extractEntryBytes(
  archive: ZipArchive,
  entry: ZipEntry
): Promise<Uint8Array> {
  const cached = archive.extractedCache.get(entry.name);
  if (cached) return cached;

  const raw = archive.bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
  let out: Uint8Array;

  if (entry.compressionMethod === 0) {
    out = raw;
  } else if (entry.compressionMethod === 8) {
    if (raw.byteLength === 0) {
      out = new Uint8Array(0);
    } else {
      out = await inflateRawBytes(raw);
    }
  } else {
    throw new Error(`Unsupported ZIP compression method: ${entry.methodLabel}`);
  }

  archive.extractedCache.set(entry.name, out);
  return out;
}

export async function extractEntryText(
  archive: ZipArchive,
  entry: ZipEntry
): Promise<string> {
  const bytes = await extractEntryBytes(archive, entry);
  return utf8Decoder.decode(bytes);
}
