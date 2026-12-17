import { detectCodeLanguage } from "../text-viewer/src/textUtils";

export interface TextInfo {
  isText: boolean;
  encoding: string;
  hasBom: boolean;
  bomLength: number;
  lineEnding: string;
}

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = "";
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

export function isKnownBinaryMagic(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 2) return false;
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return true;
  if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) return true;
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return true;
  if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return true;
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return true;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return true;
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  if (bytes.length >= 14 && bytes[0] === 0x42 && bytes[1] === 0x4d) return true;
  if (bytes.length >= 6 && bytes[0] === 0x00 && bytes[1] === 0x00 && (bytes[2] === 0x01 || bytes[2] === 0x02) && bytes[3] === 0x00) return true;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return true;
  return false;
}

function trimIncompleteUtf8Tail(sample: Uint8Array): Uint8Array {
  let end = sample.length;
  let cont = 0;
  while (end > 0 && cont < 3 && (sample[end - 1] & 0xc0) === 0x80) {
    end--;
    cont++;
  }
  if (end > 0) {
    const lead = sample[end - 1];
    let needed = 0;
    if ((lead & 0xe0) === 0xc0) needed = 2;
    else if ((lead & 0xf0) === 0xe0) needed = 3;
    else if ((lead & 0xf8) === 0xf0) needed = 4;
    if (needed > 0 && cont + 1 < needed) {
      return sample.subarray(0, end - 1);
    }
  }
  return sample;
}

export function detectLineEnding(text: string): string {
  let crlf = 0;
  let lf = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      if (i > 0 && text.charCodeAt(i - 1) === 13) crlf++;
      else lf++;
    }
  }
  if (crlf > 0 && lf > 0) return "Mixed";
  if (crlf > 0) return "CRLF";
  if (lf > 0) return "LF";
  return "—";
}

export function detectTextInfo(bytes: Uint8Array | null | undefined): TextInfo {
  if (!bytes) return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
  if (bytes.length === 0) {
    return { isText: true, encoding: "UTF-8", hasBom: false, bomLength: 0, lineEnding: "—" };
  }
  if (isKnownBinaryMagic(bytes)) {
    return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
  }

  const SAMPLE_LIMIT = 8192;
  const isTruncated = bytes.length > SAMPLE_LIMIT;
  const sample = isTruncated ? bytes.subarray(0, SAMPLE_LIMIT) : bytes;

  if (sample.length >= 3 && sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf) {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(3, 65539));
    return { isText: true, encoding: "UTF-8 BOM", hasBom: true, bomLength: 3, lineEnding: detectLineEnding(text) };
  }
  if (sample.length >= 2 && sample[0] === 0xff && sample[1] === 0xfe) {
    const slice = bytes.subarray(2, 65538);
    const text = new TextDecoder("utf-16le", { fatal: false }).decode(slice.subarray(0, slice.length & ~1));
    return { isText: true, encoding: "UTF-16 LE", hasBom: true, bomLength: 2, lineEnding: detectLineEnding(text) };
  }
  if (sample.length >= 2 && sample[0] === 0xfe && sample[1] === 0xff) {
    const slice = bytes.subarray(2, 65538);
    const text = new TextDecoder("utf-16be", { fatal: false }).decode(slice.subarray(0, slice.length & ~1));
    return { isText: true, encoding: "UTF-16 BE", hasBom: true, bomLength: 2, lineEnding: detectLineEnding(text) };
  }

  let asciiOnly = true;
  let controlCount = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0x00) {
      return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
    }
    if (b >= 0x80) asciiOnly = false;
    else if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d && b !== 0x0c && b !== 0x0b) {
      controlCount++;
    }
  }
  if (controlCount / sample.length > 0.01) {
    return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
  }

  try {
    const utf8Slice = isTruncated ? trimIncompleteUtf8Tail(sample) : sample;
    const decodedSample = new TextDecoder("utf-8", { fatal: true }).decode(utf8Slice);
    return {
      isText: true,
      encoding: asciiOnly ? "ASCII" : "UTF-8",
      hasBom: false,
      bomLength: 0,
      lineEnding: detectLineEnding(decodedSample),
    };
  } catch {
    return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
  }
}

export function decodeTextBytes(bytes: Uint8Array, info?: TextInfo): string {
  const meta = info || detectTextInfo(bytes);
  const slice = meta.bomLength ? bytes.subarray(meta.bomLength) : bytes;
  if (meta.encoding === "UTF-16 LE") {
    return new TextDecoder("utf-16le", { fatal: false }).decode(slice);
  }
  if (meta.encoding === "UTF-16 BE") {
    return new TextDecoder("utf-16be", { fatal: false }).decode(slice);
  }
  return utf8Decoder.decode(slice);
}

export function detectImageFormatByMagic(bytes: Uint8Array | null | undefined): string | null {
  if (!bytes || bytes.length < 4) return null;
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return "gif";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  if (bytes.length >= 14 && bytes[0] === 0x42 && bytes[1] === 0x4d) return "bmp";
  if (bytes.length >= 6 && bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) return "ico";
  // SVG detection: leading BOM/whitespace/XML prolog containing <svg
  const head = utf8Decoder.decode(bytes.subarray(0, Math.min(bytes.length, 4096))).replace(/^\uFEFF/, "").trimStart();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.toLowerCase().includes("<svg"))) return "svg";
  return null;
}

export function inferImageMime(name: string, bytes?: Uint8Array): string {
  const magic = bytes ? detectImageFormatByMagic(bytes) : null;
  const lower = (name || "").toLowerCase();
  const fmt =
    magic ||
    (lower.endsWith(".png")
      ? "png"
      : lower.endsWith(".jpg") || lower.endsWith(".jpeg")
      ? "jpeg"
      : lower.endsWith(".gif")
      ? "gif"
      : lower.endsWith(".webp")
      ? "webp"
      : lower.endsWith(".bmp")
      ? "bmp"
      : lower.endsWith(".ico")
      ? "ico"
      : lower.endsWith(".svg")
      ? "svg"
      : "");
  switch (fmt) {
    case "png":
      return "image/png";
    case "jpeg":
      return "image/jpeg";
    case "gif":
      return "image/gif";
    case "webp":
      return "image/webp";
    case "bmp":
      return "image/bmp";
    case "ico":
      return "image/x-icon";
    case "svg":
      return "image/svg+xml";
    default:
      return "";
  }
}

export function detectMagicLabel(bytes: Uint8Array | null | undefined): string {
  if (!bytes || bytes.length === 0) return "—";
  const hex4 = Array.from(bytes.slice(0, 4))
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(" ");
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "89 50 4E 47 (PNG)";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "FF D8 FF (JPEG)";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return `47 49 46 38 (${readAscii(bytes, 0, 6)})`;
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "52 49 46 46 (WEBP)";
  }
  if (bytes.length >= 14 && bytes[0] === 0x42 && bytes[1] === 0x4d) return "42 4D (BMP)";
  if (bytes.length >= 6 && bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) return "00 00 01 00 (ICO)";
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "25 50 44 46 (PDF)";
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05) && (bytes[3] === 0x04 || bytes[3] === 0x06)) {
    return "50 4B 03 04 (ZIP)";
  }
  if (bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) return "00 61 73 6D (WASM)";
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return "4D 5A (MZ/PE)";
  if (detectImageFormatByMagic(bytes) === "svg") return `${hex4} (SVG XML)`;
  const textInfo = detectTextInfo(bytes);
  if (textInfo.isText) return `${hex4} (${textInfo.encoding})`;
  return hex4;
}

export function formatLeadingHex(bytes: Uint8Array, count = 12): string {
  const n = Math.min(count, bytes.length);
  const parts: string[] = [];
  for (let i = 0; i < n; i++) parts.push(bytes[i].toString(16).padStart(2, "0").toUpperCase());
  return parts.join(" ");
}

export function formatHexOffset(offset: number, minWidth = 4): string {
  return "0x" + Math.max(0, offset).toString(16).padStart(minWidth, "0").toUpperCase();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export { detectCodeLanguage };
export { tokenizeCodeLine, appendHighlightedLine } from "../text-viewer/src/highlight";
