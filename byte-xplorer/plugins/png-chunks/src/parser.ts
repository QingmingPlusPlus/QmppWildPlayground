import type { PreviewLocale } from "../../../src/types/plugin";
import { getPngMessages } from "./i18n";

export const PNG_SIGNATURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const SINGLE_READ_THRESHOLD = 1024 * 1024; // 1 MB
const SMALL_CHUNK_CAP = 64 * 1024; // 64 KB
const METADATA_CHUNK_CAP = 256 * 1024; // 256 KB
const MAX_CRC_SINGLE_CHUNK = 2 * 1024 * 1024; // 2 MB (well below 4 MB readSlice cap)
const MAX_CRC_TOTAL_BUDGET = 4 * 1024 * 1024; // 4 MB cumulative budget for large-chunk CRC
const MAX_PREVIEW_DATA = 32;
const MAX_PALETTE_SWATCHES = 64;
const MAX_TEXT_DISPLAY = 2000;
const MAX_CHUNKS = 2000;

const METADATA_TYPES = new Set([
  "IHDR",
  "PLTE",
  "sRGB",
  "gAMA",
  "pHYs",
  "tEXt",
  "iTXt",
  "zTXt",
  "tIME",
  "cHRM",
  "bKGD",
  "tRNS",
  "iCCP",
]);

export type DecodedChunkData =
  | {
      kind: "IHDR";
      width: number;
      height: number;
      bitDepth: number;
      colorType: number;
      compression: number;
      filter: number;
      interlace: number;
    }
  | {
      kind: "PLTE";
      entryCount: number;
      invalidLength: boolean;
      swatches: Array<[number, number, number]>;
    }
  | {
      kind: "sRGB";
      intent: number;
    }
  | {
      kind: "gAMA";
      raw: number;
      gamma: number;
    }
  | {
      kind: "pHYs";
      pxX: number;
      pxY: number;
      unit: number;
    }
  | {
      kind: "tEXt";
      keyword: string;
      text: string;
      truncatedText: boolean;
    }
  | {
      kind: "iTXt";
      keyword: string;
      compressionFlag: number;
      compressionMethod: number;
      languageTag: string;
      translatedKeyword: string;
      text: string | null;
      compressedBytes: number;
      truncatedText: boolean;
    }
  | {
      kind: "zTXt";
      keyword: string;
      compressionMethod: number;
      compressedBytes: number;
    }
  | {
      kind: "tIME";
      year: number;
      month: number;
      day: number;
      hour: number;
      minute: number;
      second: number;
    }
  | {
      kind: "cHRM";
      whiteX: number;
      whiteY: number;
      redX: number;
      redY: number;
      greenX: number;
      greenY: number;
      blueX: number;
      blueY: number;
    }
  | {
      kind: "bKGD";
      mode: "indexed" | "grayscale" | "rgb";
      values: number[];
    }
  | {
      kind: "tRNS";
      mode: "grayscale" | "rgb" | "indexed" | "raw";
      values: number[];
      entryCount: number;
    }
  | {
      kind: "iCCP";
      profileName: string;
      compressionMethod: number;
      compressedBytes: number;
    }
  | {
      kind: "IDAT";
      isFirst: boolean;
      zlibCmf: number | null;
      zlibFlg: number | null;
    }
  | {
      kind: "IEND";
    }
  | {
      kind: "unknown";
    };

export interface ParsedPngChunk {
  type: string;
  isCritical: boolean;
  offset: number;
  length: number;
  totalSize: number;
  dataStart: number;
  dataEnd: number;
  end: number;
  crc: number;
  crcHex: string;
  crcValid: boolean | null;
  lenBytes: Uint8Array;
  typeBytes: Uint8Array;
  dataPreview: Uint8Array;
  crcBytes: Uint8Array;
  decoded: DecodedChunkData;
}

export type ParsePngResult =
  | {
      ok: true;
      signature: Uint8Array;
      fileSize: number;
      chunks: ParsedPngChunk[];
      truncatedAt: number | null;
      truncatedBytes: number;
      hitChunkLimit: boolean;
    }
  | {
      ok: false;
      reason: "too-short" | "invalid-signature" | "corrupt";
      foundBytes?: Uint8Array;
    };

export interface ChunkFieldView {
  label: string;
  value: string;
  wide?: boolean;
}

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32Update(crc: number, bytes: Uint8Array): number {
  let c = crc;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return c;
}

function crc32Finalize(crc: number): number {
  return (crc ^ 0xffffffff) >>> 0;
}

function decodeLatin1(bytes: Uint8Array): string {
  let out = "";
  const chunk = 4096;
  for (let i = 0; i < bytes.length; i += chunk) {
    const sub = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    let part = "";
    for (let j = 0; j < sub.length; j++) {
      part += String.fromCharCode(sub[j]);
    }
    out += part;
  }
  return out;
}

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

function clipText(str: string, maxLen: number): { text: string; truncated: boolean } {
  if (str.length <= maxLen) return { text: str, truncated: false };
  return { text: str.slice(0, maxLen) + "…", truncated: true };
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function decodeChunkPayload(
  type: string,
  length: number,
  payload: Uint8Array | null,
  preview: Uint8Array,
  ihdrColorType: number | null,
  isFirstIdat: boolean
): DecodedChunkData {
  if (type === "IHDR" && payload && payload.length >= 13) {
    return {
      kind: "IHDR",
      width: readU32BE(payload, 0),
      height: readU32BE(payload, 4),
      bitDepth: payload[8],
      colorType: payload[9],
      compression: payload[10],
      filter: payload[11],
      interlace: payload[12],
    };
  }

  if (type === "PLTE" && payload) {
    const entryCount = Math.floor(length / 3);
    const swatchCount = Math.min(entryCount, MAX_PALETTE_SWATCHES, Math.floor(payload.length / 3));
    const swatches: Array<[number, number, number]> = [];
    for (let i = 0; i < swatchCount; i++) {
      const base = i * 3;
      swatches.push([payload[base], payload[base + 1], payload[base + 2]]);
    }
    return {
      kind: "PLTE",
      entryCount,
      invalidLength: length % 3 !== 0,
      swatches,
    };
  }

  if (type === "sRGB" && payload && payload.length >= 1) {
    return { kind: "sRGB", intent: payload[0] };
  }

  if (type === "gAMA" && payload && payload.length >= 4) {
    const raw = readU32BE(payload, 0);
    return { kind: "gAMA", raw, gamma: raw / 100000 };
  }

  if (type === "pHYs" && payload && payload.length >= 9) {
    return {
      kind: "pHYs",
      pxX: readU32BE(payload, 0),
      pxY: readU32BE(payload, 4),
      unit: payload[8],
    };
  }

  if (type === "tEXt" && payload) {
    const nul = payload.indexOf(0);
    const keyword = nul >= 0 ? decodeLatin1(payload.subarray(0, nul)) : "";
    const rawText = nul >= 0 ? decodeLatin1(payload.subarray(nul + 1)) : decodeLatin1(payload);
    const clipped = clipText(rawText, MAX_TEXT_DISPLAY);
    return {
      kind: "tEXt",
      keyword,
      text: clipped.text,
      truncatedText: clipped.truncated,
    };
  }

  if (type === "iTXt" && payload) {
    const nul1 = payload.indexOf(0);
    if (nul1 >= 0 && nul1 + 2 < payload.length) {
      const keyword = decodeLatin1(payload.subarray(0, nul1));
      const compressionFlag = payload[nul1 + 1];
      const compressionMethod = payload[nul1 + 2];
      const nul2 = payload.indexOf(0, nul1 + 3);
      const languageTag =
        nul2 >= 0 ? decodeLatin1(payload.subarray(nul1 + 3, nul2)) : "";
      const nul3 = nul2 >= 0 ? payload.indexOf(0, nul2 + 1) : -1;
      const translatedKeyword =
        nul2 >= 0 && nul3 >= 0
          ? utf8Decoder.decode(payload.subarray(nul2 + 1, nul3))
          : "";
      const textStart = nul3 >= 0 ? nul3 + 1 : payload.length;
      const remaining = payload.subarray(textStart);
      if (compressionFlag === 0) {
        const rawText = utf8Decoder.decode(remaining);
        const clipped = clipText(rawText, MAX_TEXT_DISPLAY);
        return {
          kind: "iTXt",
          keyword,
          compressionFlag,
          compressionMethod,
          languageTag,
          translatedKeyword,
          text: clipped.text,
          compressedBytes: 0,
          truncatedText: clipped.truncated,
        };
      }
      return {
        kind: "iTXt",
        keyword,
        compressionFlag,
        compressionMethod,
        languageTag,
        translatedKeyword,
        text: null,
        compressedBytes: Math.max(0, length - textStart),
        truncatedText: false,
      };
    }
  }

  if (type === "zTXt" && payload) {
    const nul = payload.indexOf(0);
    if (nul >= 0 && nul + 1 < payload.length) {
      const keyword = decodeLatin1(payload.subarray(0, nul));
      const compressionMethod = payload[nul + 1];
      const compressedBytes = Math.max(0, length - (nul + 2));
      return {
        kind: "zTXt",
        keyword,
        compressionMethod,
        compressedBytes,
      };
    }
  }

  if (type === "tIME" && payload && payload.length >= 7) {
    return {
      kind: "tIME",
      year: readU16BE(payload, 0),
      month: payload[2],
      day: payload[3],
      hour: payload[4],
      minute: payload[5],
      second: payload[6],
    };
  }

  if (type === "cHRM" && payload && payload.length >= 32) {
    return {
      kind: "cHRM",
      whiteX: readU32BE(payload, 0) / 100000,
      whiteY: readU32BE(payload, 4) / 100000,
      redX: readU32BE(payload, 8) / 100000,
      redY: readU32BE(payload, 12) / 100000,
      greenX: readU32BE(payload, 16) / 100000,
      greenY: readU32BE(payload, 20) / 100000,
      blueX: readU32BE(payload, 24) / 100000,
      blueY: readU32BE(payload, 28) / 100000,
    };
  }

  if (type === "bKGD" && payload && payload.length >= 1) {
    if (payload.length === 1) {
      return { kind: "bKGD", mode: "indexed", values: [payload[0]] };
    }
    if (payload.length === 2) {
      return { kind: "bKGD", mode: "grayscale", values: [readU16BE(payload, 0)] };
    }
    if (payload.length >= 6) {
      return {
        kind: "bKGD",
        mode: "rgb",
        values: [readU16BE(payload, 0), readU16BE(payload, 2), readU16BE(payload, 4)],
      };
    }
  }

  if (type === "tRNS" && payload) {
    if (ihdrColorType === 0 && payload.length >= 2) {
      return { kind: "tRNS", mode: "grayscale", values: [readU16BE(payload, 0)], entryCount: 1 };
    }
    if (ihdrColorType === 2 && payload.length >= 6) {
      return {
        kind: "tRNS",
        mode: "rgb",
        values: [readU16BE(payload, 0), readU16BE(payload, 2), readU16BE(payload, 4)],
        entryCount: 1,
      };
    }
    if (ihdrColorType === 3) {
      return { kind: "tRNS", mode: "indexed", values: [], entryCount: length };
    }
    return { kind: "tRNS", mode: "raw", values: [], entryCount: length };
  }

  if (type === "iCCP" && payload) {
    const nul = payload.indexOf(0);
    if (nul >= 0 && nul + 1 < payload.length) {
      return {
        kind: "iCCP",
        profileName: decodeLatin1(payload.subarray(0, nul)),
        compressionMethod: payload[nul + 1],
        compressedBytes: Math.max(0, length - (nul + 2)),
      };
    }
  }

  if (type === "IDAT") {
    return {
      kind: "IDAT",
      isFirst: isFirstIdat,
      zlibCmf: preview.length >= 2 ? preview[0] : null,
      zlibFlg: preview.length >= 2 ? preview[1] : null,
    };
  }

  if (type === "IEND") {
    return { kind: "IEND" };
  }

  return { kind: "unknown" };
}

function matchesSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function isValidChunkType(bytes: Uint8Array, offset: number): boolean {
  for (let i = 0; i < 4; i++) {
    const b = bytes[offset + i];
    const isAsciiLetter = (b >= 65 && b <= 90) || (b >= 97 && b <= 122);
    if (!isAsciiLetter) return false;
  }
  return true;
}

export async function parsePngStream(
  fileSize: number,
  readSlice: (offset: number, length: number) => Promise<Uint8Array>,
  isCancelled: () => boolean
): Promise<ParsePngResult> {
  if (fileSize < 8) {
    const found = fileSize > 0 ? await readSlice(0, fileSize) : new Uint8Array(0);
    return { ok: false, reason: "too-short", foundBytes: found };
  }

  // Fast path: files <= 1 MB are read in a single slice call
  if (fileSize <= SINGLE_READ_THRESHOLD) {
    const full = await readSlice(0, fileSize);
    if (isCancelled()) return { ok: false, reason: "corrupt" };
    if (full.length < 8) {
      return { ok: false, reason: "too-short", foundBytes: full };
    }
    if (!matchesSignature(full)) {
      return { ok: false, reason: "invalid-signature", foundBytes: full.slice(0, Math.min(16, full.length)) };
    }

    const chunks: ParsedPngChunk[] = [];
    let offset = 8;
    let ihdrColorType: number | null = null;
    let seenIdat = false;
    let truncatedAt: number | null = null;
    let truncatedBytes = 0;
    let hitChunkLimit = false;

    while (offset + 12 <= full.length) {
      if (chunks.length >= MAX_CHUNKS) {
        hitChunkLimit = true;
        break;
      }

      const length = readU32BE(full, offset);
      if (length > 0x7fffffff || !isValidChunkType(full, offset + 4)) {
        truncatedAt = offset;
        truncatedBytes = full.length - offset;
        break;
      }

      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      const chunkEnd = dataEnd + 4;
      if (chunkEnd > full.length) {
        truncatedAt = offset;
        truncatedBytes = full.length - offset;
        break;
      }

      const typeBytes = full.slice(offset + 4, offset + 8);
      const type = String.fromCharCode(typeBytes[0], typeBytes[1], typeBytes[2], typeBytes[3]);
      const lenBytes = full.slice(offset, offset + 4);
      const dataSlice = full.subarray(dataStart, dataEnd);
      const dataPreview = full.slice(dataStart, Math.min(dataEnd, dataStart + MAX_PREVIEW_DATA));
      const crcBytes = full.slice(dataEnd, chunkEnd);
      const crc = readU32BE(full, dataEnd);

      let c = 0xffffffff;
      c = crc32Update(c, typeBytes);
      c = crc32Update(c, dataSlice);
      const crcValid = crc32Finalize(c) === crc;

      const isFirstIdat = type === "IDAT" && !seenIdat;
      if (type === "IDAT") seenIdat = true;

      const decoded = decodeChunkPayload(
        type,
        length,
        dataSlice,
        dataPreview,
        ihdrColorType,
        isFirstIdat
      );
      if (decoded.kind === "IHDR") {
        ihdrColorType = decoded.colorType;
      }

      const totalSize = 12 + length;
      chunks.push({
        type,
        isCritical: (type.charCodeAt(0) & 0x20) === 0,
        offset,
        length,
        totalSize,
        dataStart,
        dataEnd,
        end: offset + totalSize - 1,
        crc,
        crcHex: "0x" + crc.toString(16).padStart(8, "0").toUpperCase(),
        crcValid,
        lenBytes,
        typeBytes,
        dataPreview,
        crcBytes,
        decoded,
      });

      offset = chunkEnd;
      if (type === "IEND") break;
    }

    if (
      truncatedAt === null &&
      !hitChunkLimit &&
      offset < full.length &&
      (chunks.length === 0 || chunks[chunks.length - 1].type !== "IEND")
    ) {
      truncatedAt = offset;
      truncatedBytes = full.length - offset;
    }

    if (chunks.length === 0) {
      return { ok: false, reason: "corrupt", foundBytes: full.slice(0, Math.min(16, full.length)) };
    }

    return {
      ok: true,
      signature: full.slice(0, 8),
      fileSize: full.length,
      chunks,
      truncatedAt,
      truncatedBytes,
      hitChunkLimit,
    };
  }

  // Streaming path for large files (> 1 MB): never exceeds 4 MB readSlice cap
  const sigSlice = await readSlice(0, 8);
  if (isCancelled()) return { ok: false, reason: "corrupt" };
  if (sigSlice.length < 8) {
    return { ok: false, reason: "too-short", foundBytes: sigSlice };
  }
  if (!matchesSignature(sigSlice)) {
    return { ok: false, reason: "invalid-signature", foundBytes: sigSlice };
  }

  const chunks: ParsedPngChunk[] = [];
  let offset = 8;
  let ihdrColorType: number | null = null;
  let seenIdat = false;
  let crcBudgetUsed = 0;
  let truncatedAt: number | null = null;
  let truncatedBytes = 0;
  let hitChunkLimit = false;

  while (offset + 12 <= fileSize) {
    if (isCancelled()) return { ok: false, reason: "corrupt" };
    if (chunks.length >= MAX_CHUNKS) {
      hitChunkLimit = true;
      break;
    }

    // Read 8-byte header + up to 32 bytes preview in a single small IPC call
    const probeLen = Math.min(8 + MAX_PREVIEW_DATA, fileSize - offset);
    const probe = await readSlice(offset, probeLen);
    if (isCancelled()) return { ok: false, reason: "corrupt" };
    if (probe.length < 8) {
      truncatedAt = offset;
      truncatedBytes = fileSize - offset;
      break;
    }

    const length = readU32BE(probe, 0);
    if (length > 0x7fffffff || !isValidChunkType(probe, 4)) {
      truncatedAt = offset;
      truncatedBytes = fileSize - offset;
      break;
    }

    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const chunkEnd = dataEnd + 4;
    if (chunkEnd > fileSize) {
      truncatedAt = offset;
      truncatedBytes = fileSize - offset;
      break;
    }

    const lenBytes = probe.slice(0, 4);
    const typeBytes = probe.slice(4, 8);
    const type = String.fromCharCode(typeBytes[0], typeBytes[1], typeBytes[2], typeBytes[3]);

    const wantFullPayload =
      length <= SMALL_CHUNK_CAP ||
      (METADATA_TYPES.has(type) && length <= METADATA_CHUNK_CAP);
    const wantLargeCrc =
      !wantFullPayload &&
      length <= MAX_CRC_SINGLE_CHUNK &&
      crcBudgetUsed + length <= MAX_CRC_TOTAL_BUDGET;

    let payload: Uint8Array | null = null;
    let dataPreview: Uint8Array;
    let crcBytes: Uint8Array;
    let crcValid: boolean | null = null;

    if (length + 12 <= probe.length) {
      // Entire chunk (including CRC) already fits in probe buffer!
      const dataSlice = probe.subarray(8, 8 + length);
      payload = dataSlice;
      dataPreview = probe.slice(8, 8 + Math.min(length, MAX_PREVIEW_DATA));
      crcBytes = probe.slice(8 + length, 12 + length);
      const expectedCrc = readU32BE(crcBytes, 0);
      let c = 0xffffffff;
      c = crc32Update(c, typeBytes);
      c = crc32Update(c, dataSlice);
      crcValid = crc32Finalize(c) === expectedCrc;
    } else if (wantFullPayload || wantLargeCrc) {
      // Read data + trailing 4-byte CRC in one slice (guaranteed <= 2 MB + 4 B < 4 MB cap)
      const tailSlice = await readSlice(dataStart, length + 4);
      if (isCancelled()) return { ok: false, reason: "corrupt" };
      if (tailSlice.length < length + 4) {
        truncatedAt = offset;
        truncatedBytes = fileSize - offset;
        break;
      }
      const dataSlice = tailSlice.subarray(0, length);
      if (wantFullPayload) {
        payload = dataSlice;
      } else {
        crcBudgetUsed += length;
      }
      dataPreview = tailSlice.slice(0, Math.min(length, MAX_PREVIEW_DATA));
      crcBytes = tailSlice.slice(length, length + 4);
      const expectedCrc = readU32BE(crcBytes, 0);
      let c = 0xffffffff;
      c = crc32Update(c, typeBytes);
      c = crc32Update(c, dataSlice);
      crcValid = crc32Finalize(c) === expectedCrc;
    } else {
      // Large chunk (e.g. multi-MB IDAT): keep 32-byte preview from probe, read only 4-byte CRC
      const previewLen = Math.min(length, MAX_PREVIEW_DATA, Math.max(0, probe.length - 8));
      dataPreview = probe.slice(8, 8 + previewLen);
      crcBytes = await readSlice(dataEnd, 4);
      if (isCancelled()) return { ok: false, reason: "corrupt" };
      if (crcBytes.length < 4) {
        truncatedAt = offset;
        truncatedBytes = fileSize - offset;
        break;
      }
      crcValid = null;
    }

    const crc = readU32BE(crcBytes, 0);
    const isFirstIdat = type === "IDAT" && !seenIdat;
    if (type === "IDAT") seenIdat = true;

    const decoded = decodeChunkPayload(
      type,
      length,
      payload,
      dataPreview,
      ihdrColorType,
      isFirstIdat
    );
    if (decoded.kind === "IHDR") {
      ihdrColorType = decoded.colorType;
    }

    const totalSize = 12 + length;
    chunks.push({
      type,
      isCritical: (type.charCodeAt(0) & 0x20) === 0,
      offset,
      length,
      totalSize,
      dataStart,
      dataEnd,
      end: offset + totalSize - 1,
      crc,
      crcHex: "0x" + crc.toString(16).padStart(8, "0").toUpperCase(),
      crcValid,
      lenBytes,
      typeBytes,
      dataPreview,
      crcBytes,
      decoded,
    });

    offset = chunkEnd;
    if (type === "IEND") break;
  }

  if (
    truncatedAt === null &&
    !hitChunkLimit &&
    offset < fileSize &&
    (chunks.length === 0 || chunks[chunks.length - 1].type !== "IEND")
  ) {
    truncatedAt = offset;
    truncatedBytes = fileSize - offset;
  }

  if (chunks.length === 0) {
    return { ok: false, reason: "corrupt", foundBytes: sigSlice };
  }

  return {
    ok: true,
    signature: sigSlice,
    fileSize,
    chunks,
    truncatedAt,
    truncatedBytes,
    hitChunkLimit,
  };
}

export function formatCompactBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatHexOffset(offset: number, minWidth = 4): string {
  return "0x" + offset.toString(16).padStart(minWidth, "0").toUpperCase();
}

export function formatHexBytes(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    parts.push(bytes[i].toString(16).padStart(2, "0").toUpperCase());
  }
  return parts.join(" ");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatFloat(n: number, digits = 5): string {
  return Number(n.toFixed(digits)).toString();
}

export function describeChunk(
  chunk: ParsedPngChunk,
  locale: PreviewLocale
): { summary: string; fields: ChunkFieldView[] } {
  const m = getPngMessages(locale);
  const d = chunk.decoded;

  switch (d.kind) {
    case "IHDR": {
      const colorName = m.colorTypes[d.colorType] ?? m.unknown;
      const interlaceName = m.interlaceMethods[d.interlace] ?? m.unknown;
      const compName = d.compression === 0 ? "Deflate" : m.unknown;
      const filterName = d.filter === 0 ? "Adaptive" : m.unknown;
      return {
        summary: `${d.width} × ${d.height} · ${d.bitDepth}-bit ${colorName}`,
        fields: [
          { label: m.dimensions, value: `${d.width} × ${d.height} px` },
          { label: m.bitDepth, value: `${d.bitDepth} bit` },
          { label: m.colorType, value: `${d.colorType} (${colorName})` },
          { label: m.compression, value: `${d.compression} (${compName})` },
          { label: m.filter, value: `${d.filter} (${filterName})` },
          { label: m.interlace, value: `${d.interlace} (${interlaceName})` },
        ],
      };
    }

    case "PLTE": {
      return {
        summary: m.paletteSummary(d.entryCount),
        fields: [
          { label: m.paletteEntries, value: String(d.entryCount) },
          { label: m.dataLength, value: `${chunk.length.toLocaleString("en-US")} bytes` },
        ],
      };
    }

    case "sRGB": {
      const intentName = m.srgbIntents[d.intent] ?? String(d.intent);
      return {
        summary: m.renderingIntentSummary(intentName),
        fields: [{ label: m.renderingIntent, value: `${d.intent} (${intentName})` }],
      };
    }

    case "gAMA": {
      const gammaStr = formatFloat(d.gamma, 5);
      const invStr = d.gamma > 0 ? ` (~1/${formatFloat(1 / d.gamma, 2)})` : "";
      return {
        summary: `γ = ${gammaStr}${invStr}`,
        fields: [
          { label: m.gamma, value: `${gammaStr}${invStr}` },
          { label: m.rawValue, value: `${d.raw.toLocaleString("en-US")} / 100000` },
        ],
      };
    }

    case "pHYs": {
      if (d.unit === 1) {
        const dpiX = Math.round(d.pxX * 0.0254);
        const dpiY = Math.round(d.pxY * 0.0254);
        const dpiText = dpiX === dpiY ? `~${dpiX} DPI` : `~${dpiX} × ${dpiY} DPI`;
        return {
          summary: `${d.pxX} × ${d.pxY} px/m (${dpiText})`,
          fields: [
            { label: m.xyDensity, value: `${d.pxX} × ${d.pxY} px/m` },
            { label: m.unit, value: m.unitMeter(dpiText) },
          ],
        };
      }
      return {
        summary: `${d.pxX} × ${d.pxY}`,
        fields: [
          { label: m.xyDensity, value: `${d.pxX} × ${d.pxY}` },
          { label: m.unit, value: m.unitUnknown },
        ],
      };
    }

    case "tEXt": {
      const keyDisplay = d.keyword || m.none;
      const previewVal = d.text.length > 72 ? d.text.slice(0, 72) + "…" : d.text;
      return {
        summary: `${keyDisplay}: ${previewVal}`,
        fields: [
          { label: m.keyword, value: keyDisplay },
          { label: m.text, value: d.text || m.none, wide: d.text.length > 48 },
        ],
      };
    }

    case "iTXt": {
      const keyDisplay = d.keyword || m.none;
      const fields: ChunkFieldView[] = [{ label: m.keyword, value: keyDisplay }];
      if (d.languageTag) {
        fields.push({ label: m.languageTag, value: d.languageTag });
      }
      if (d.translatedKeyword) {
        fields.push({ label: m.translatedKeyword, value: d.translatedKeyword });
      }
      if (d.compressionFlag === 0 && d.text !== null) {
        const previewVal = d.text.length > 72 ? d.text.slice(0, 72) + "…" : d.text;
        fields.push({
          label: m.text,
          value: d.text || m.none,
          wide: d.text.length > 48,
        });
        return {
          summary: `${keyDisplay}: ${previewVal}`,
          fields,
        };
      }
      fields.push({
        label: m.compressionMethod,
        value: d.compressionMethod === 0 ? "0 (Deflate)" : String(d.compressionMethod),
      });
      fields.push({
        label: m.compressedPayload,
        value: `${d.compressedBytes.toLocaleString("en-US")} bytes`,
      });
      return {
        summary: `${keyDisplay} (zlib, ${formatCompactBytes(d.compressedBytes)})`,
        fields,
      };
    }

    case "zTXt": {
      const keyDisplay = d.keyword || m.none;
      return {
        summary: `${keyDisplay} (zlib, ${formatCompactBytes(d.compressedBytes)})`,
        fields: [
          { label: m.keyword, value: keyDisplay },
          {
            label: m.compressionMethod,
            value: d.compressionMethod === 0 ? "0 (Deflate)" : String(d.compressionMethod),
          },
          {
            label: m.compressedPayload,
            value: `${d.compressedBytes.toLocaleString("en-US")} bytes`,
          },
        ],
      };
    }

    case "tIME": {
      const ts = `${String(d.year).padStart(4, "0")}-${pad2(d.month)}-${pad2(d.day)} ${pad2(d.hour)}:${pad2(d.minute)}:${pad2(d.second)}`;
      return {
        summary: `${ts} UTC`,
        fields: [{ label: m.lastModified, value: `${ts} UTC` }],
      };
    }

    case "cHRM": {
      const wp = `(${formatFloat(d.whiteX, 4)}, ${formatFloat(d.whiteY, 4)})`;
      return {
        summary: `WP ${wp}`,
        fields: [
          { label: m.whitePoint, value: wp },
          {
            label: m.chromaticityRed,
            value: `(${formatFloat(d.redX, 4)}, ${formatFloat(d.redY, 4)})`,
          },
          {
            label: m.chromaticityGreen,
            value: `(${formatFloat(d.greenX, 4)}, ${formatFloat(d.greenY, 4)})`,
          },
          {
            label: m.chromaticityBlue,
            value: `(${formatFloat(d.blueX, 4)}, ${formatFloat(d.blueY, 4)})`,
          },
        ],
      };
    }

    case "bKGD": {
      if (d.mode === "indexed") {
        return {
          summary: `#${d.values[0]}`,
          fields: [{ label: m.paletteIndex, value: String(d.values[0]) }],
        };
      }
      if (d.mode === "grayscale") {
        return {
          summary: `Y=${d.values[0]}`,
          fields: [{ label: m.grayscaleValue, value: String(d.values[0]) }],
        };
      }
      const rgbStr = `(${d.values[0]}, ${d.values[1]}, ${d.values[2]})`;
      return {
        summary: `RGB ${rgbStr}`,
        fields: [{ label: m.backgroundColor, value: `RGB ${rgbStr}` }],
      };
    }

    case "tRNS": {
      if (d.mode === "grayscale") {
        return {
          summary: `Y=${d.values[0]}`,
          fields: [{ label: m.transparency, value: `${m.grayscaleValue} ${d.values[0]}` }],
        };
      }
      if (d.mode === "rgb") {
        const rgbStr = `RGB (${d.values[0]}, ${d.values[1]}, ${d.values[2]})`;
        return {
          summary: rgbStr,
          fields: [{ label: m.transparency, value: rgbStr }],
        };
      }
      const entriesLabel = m.transparencyEntries(d.entryCount);
      return {
        summary: entriesLabel,
        fields: [{ label: m.transparency, value: entriesLabel }],
      };
    }

    case "iCCP": {
      const name = d.profileName || m.none;
      return {
        summary: `${name} (${formatCompactBytes(d.compressedBytes)})`,
        fields: [
          { label: m.profileName, value: name },
          {
            label: m.compressionMethod,
            value: d.compressionMethod === 0 ? "0 (Deflate)" : String(d.compressionMethod),
          },
          {
            label: m.compressedPayload,
            value: `${d.compressedBytes.toLocaleString("en-US")} bytes`,
          },
        ],
      };
    }

    case "IDAT": {
      const fields: ChunkFieldView[] = [];
      if (d.isFirst && d.zlibCmf !== null && d.zlibFlg !== null) {
        fields.push({
          label: m.zlibHeader,
          value: `0x${d.zlibCmf.toString(16).padStart(2, "0").toUpperCase()} 0x${d.zlibFlg.toString(16).padStart(2, "0").toUpperCase()}`,
        });
      }
      fields.push({
        label: m.compressedPayload,
        value: `${chunk.length.toLocaleString("en-US")} bytes`,
      });
      return {
        summary: m.idatSummary(formatCompactBytes(chunk.length)),
        fields,
      };
    }

    case "IEND": {
      return {
        summary: m.iendSummary,
        fields: [{ label: m.lengthLabel, value: `${chunk.length.toLocaleString("en-US")} bytes` }],
      };
    }

    case "unknown": {
      return {
        summary: formatCompactBytes(chunk.length),
        fields: [
          { label: m.dataLength, value: `${chunk.length.toLocaleString("en-US")} bytes` },
        ],
      };
    }
  }
}
