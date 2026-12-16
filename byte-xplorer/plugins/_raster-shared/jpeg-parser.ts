import type { PreviewLocale } from "../../src/types/plugin";
import { parseExifTiff, type ParsedExifInfo } from "./exif";
import type {
  StructureFieldView,
  StructureItemView,
  StructureParseResult,
  StructureRawPartView,
  StructureViewModel,
} from "./structure-viewer";
import {
  BufferedSliceReader,
  clipText,
  decodeAscii,
  decodeUtf8,
  formatCompactBytes,
  formatHexBytes,
  formatHexPreview,
  readU16BE,
  readU32BE,
  type ReadSliceFn,
} from "./utils";

const MAX_SEGMENTS = 1000;
const MAX_PREVIEW_DATA = 32;
const MAX_TEXT_DISPLAY = 2000;

export const JPEG_EXPECTED_SIG = "FF D8 FF (JPEG SOI)";

export function hasValidJpegSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}

interface DqtTableInfo {
  id: number;
  precisionBits: 8 | 16;
  dcQuant: number;
}

interface DhtTableInfo {
  tableClass: "DC" | "AC";
  id: number;
  symbolCount: number;
}

interface SofComponentInfo {
  id: number;
  h: number;
  v: number;
  tq: number;
}

export type DecodedJpegSegment =
  | {
      kind: "APP0_JFIF";
      major: number;
      minor: number;
      units: number;
      xDensity: number;
      yDensity: number;
      thumbW: number;
      thumbH: number;
    }
  | {
      kind: "APP0_JFXX";
      extCode: number;
    }
  | {
      kind: "APP1_EXIF";
      exif: ParsedExifInfo | null;
    }
  | {
      kind: "APP1_XMP";
      xml: string;
    }
  | {
      kind: "APP2_ICC";
      seq: number;
      total: number;
      profileBytes: number;
      colorSpace?: string;
      pcs?: string;
      profileClass?: string;
    }
  | {
      kind: "APP14_ADOBE";
      version: number;
      transform: number;
    }
  | {
      kind: "COM";
      text: string;
    }
  | {
      kind: "DQT";
      tables: DqtTableInfo[];
    }
  | {
      kind: "SOF";
      marker: number;
      width: number;
      height: number;
      precision: number;
      components: SofComponentInfo[];
      subsampling: string | null;
    }
  | {
      kind: "DHT";
      tables: DhtTableInfo[];
    }
  | {
      kind: "DRI";
      restartInterval: number;
    }
  | {
      kind: "SOS";
      headerBytes: number;
      componentCount: number;
      ss: number;
      se: number;
      ah: number;
      al: number;
      entropyOffset: number;
      entropyBytes: number;
    }
  | {
      kind: "EOI";
    }
  | {
      kind: "generic";
      payloadBytes: number;
    };

export interface ParsedJpegSegment {
  marker: number;
  tag: string;
  isCritical: boolean;
  offset: number;
  totalSize: number;
  segLen: number;
  markerBytes: Uint8Array;
  lenBytes: Uint8Array | null;
  dataPreview: Uint8Array;
  decoded: DecodedJpegSegment;
}

export interface JpegSummaryMeta {
  width: number;
  height: number;
  precision: number;
  sofMarker: number | null;
  componentCount: number;
  subsampling: string | null;
  exifCamera: string | null;
  segmentCount: number;
}

export interface ParsedJpegData {
  segments: ParsedJpegSegment[];
  summary: JpegSummaryMeta;
  truncatedAt: number | null;
  truncatedBytes: number;
  hitLimit: boolean;
}

const MARKER_NAMES: Record<number, string> = {
  0xc0: "SOF0",
  0xc1: "SOF1",
  0xc2: "SOF2",
  0xc3: "SOF3",
  0xc4: "DHT",
  0xc5: "SOF5",
  0xc6: "SOF6",
  0xc7: "SOF7",
  0xc9: "SOF9",
  0xca: "SOF10",
  0xcb: "SOF11",
  0xcc: "DAC",
  0xcd: "SOF13",
  0xce: "SOF14",
  0xcf: "SOF15",
  0xd8: "SOI",
  0xd9: "EOI",
  0xda: "SOS",
  0xdb: "DQT",
  0xdc: "DNL",
  0xdd: "DRI",
  0xde: "DHP",
  0xdf: "EXP",
  0xe0: "APP0",
  0xe1: "APP1",
  0xe2: "APP2",
  0xe3: "APP3",
  0xe4: "APP4",
  0xe5: "APP5",
  0xe6: "APP6",
  0xe7: "APP7",
  0xe8: "APP8",
  0xe9: "APP9",
  0xea: "APP10",
  0xeb: "APP11",
  0xec: "APP12",
  0xed: "APP13",
  0xee: "APP14",
  0xef: "APP15",
  0xfe: "COM",
};

function isSofMarker(m: number): boolean {
  return (
    (m >= 0xc0 && m <= 0xc3) ||
    (m >= 0xc5 && m <= 0xc7) ||
    (m >= 0xc9 && m <= 0xcb) ||
    (m >= 0xcd && m <= 0xcf)
  );
}

function isStandaloneMarker(m: number): boolean {
  return m === 0x01 || (m >= 0xd0 && m <= 0xd9);
}

export function getSofProfileName(marker: number | null): string {
  switch (marker) {
    case 0xc0:
      return "Baseline DCT";
    case 0xc1:
      return "Extended Sequential";
    case 0xc2:
      return "Progressive DCT";
    case 0xc3:
      return "Lossless";
    case 0xc5:
      return "Diff Sequential";
    case 0xc6:
      return "Diff Progressive";
    case 0xc7:
      return "Diff Lossless";
    case 0xc9:
      return "Arithmetic Sequential";
    case 0xca:
      return "Arithmetic Progressive";
    case 0xcb:
      return "Arithmetic Lossless";
    default:
      return "JPEG";
  }
}

function inferSubsampling(components: SofComponentInfo[]): string | null {
  if (components.length < 3) return null;
  const c0 = components[0];
  const c1 = components[1];
  const c2 = components[2];
  if (c1.h !== c2.h || c1.v !== c2.v || c1.h === 0 || c1.v === 0) return null;
  const hRatio = c0.h / c1.h;
  const vRatio = c0.v / c1.v;
  if (hRatio === 1 && vRatio === 1) return "4:4:4";
  if (hRatio === 2 && vRatio === 1) return "4:2:2";
  if (hRatio === 2 && vRatio === 2) return "4:2:0";
  if (hRatio === 1 && vRatio === 2) return "4:4:0";
  if (hRatio === 4 && vRatio === 1) return "4:1:1";
  if (hRatio === 4 && vRatio === 2) return "4:1:0";
  return `${c0.h}x${c0.v}/${c1.h}x${c1.v}`;
}

export function getJpegChannelsLabel(componentCount: number, subsampling: string | null): string {
  if (componentCount === 1) return "Grayscale";
  if (componentCount === 3) return subsampling ? `YCbCr ${subsampling}` : "YCbCr";
  if (componentCount === 4) return "CMYK/YCCK";
  return componentCount > 0 ? `${componentCount}ch` : "";
}

function decodeJpegPayload(
  marker: number,
  payload: Uint8Array
): DecodedJpegSegment {
  if (marker === 0xe0 && payload.length >= 14 && decodeAscii(payload, 0, 5) === "JFIF\0") {
    return {
      kind: "APP0_JFIF",
      major: payload[5],
      minor: payload[6],
      units: payload[7],
      xDensity: readU16BE(payload, 8),
      yDensity: readU16BE(payload, 10),
      thumbW: payload[12],
      thumbH: payload[13],
    };
  }

  if (marker === 0xe0 && payload.length >= 6 && decodeAscii(payload, 0, 5) === "JFXX\0") {
    return { kind: "APP0_JFXX", extCode: payload[5] };
  }

  if (marker === 0xe1 && payload.length >= 6 && decodeAscii(payload, 0, 6) === "Exif\0\0") {
    return {
      kind: "APP1_EXIF",
      exif: parseExifTiff(payload.subarray(6)),
    };
  }

  if (
    marker === 0xe1 &&
    payload.length > 29 &&
    decodeAscii(payload, 0, 29) === "http://ns.adobe.com/xap/1.0/\0"
  ) {
    const rawXml = decodeUtf8(payload.subarray(29)).replace(/\0+$/g, "").trim();
    return {
      kind: "APP1_XMP",
      xml: clipText(rawXml, MAX_TEXT_DISPLAY),
    };
  }

  if (
    marker === 0xe2 &&
    payload.length >= 14 &&
    decodeAscii(payload, 0, 12) === "ICC_PROFILE\0"
  ) {
    const seq = payload[12];
    const total = payload[13];
    const iccBody = payload.subarray(14);
    let colorSpace: string | undefined;
    let pcs: string | undefined;
    let profileClass: string | undefined;
    let profileBytes = iccBody.length;
    if (seq === 1 && iccBody.length >= 24) {
      profileBytes = readU32BE(iccBody, 0);
      profileClass = decodeAscii(iccBody, 12, 4).trim();
      colorSpace = decodeAscii(iccBody, 16, 4).trim();
      pcs = decodeAscii(iccBody, 20, 4).trim();
    }
    return {
      kind: "APP2_ICC",
      seq,
      total,
      profileBytes,
      colorSpace,
      pcs,
      profileClass,
    };
  }

  if (marker === 0xee && payload.length >= 12 && decodeAscii(payload, 0, 5) === "Adobe") {
    return {
      kind: "APP14_ADOBE",
      version: readU16BE(payload, 5),
      transform: payload[11],
    };
  }

  if (marker === 0xfe) {
    const text = clipText(decodeUtf8(payload).replace(/\0+$/g, ""), MAX_TEXT_DISPLAY);
    return { kind: "COM", text };
  }

  if (marker === 0xdb) {
    const tables: DqtTableInfo[] = [];
    let p = 0;
    while (p < payload.length) {
      const pqTq = payload[p];
      const pq = (pqTq >> 4) & 0x0f;
      const tq = pqTq & 0x0f;
      const precisionBits: 8 | 16 = pq === 0 ? 8 : 16;
      const entrySize = pq === 0 ? 64 : 128;
      if (p + 1 + entrySize > payload.length) break;
      const dcQuant = pq === 0 ? payload[p + 1] : readU16BE(payload, p + 1);
      tables.push({ id: tq, precisionBits, dcQuant });
      p += 1 + entrySize;
    }
    return { kind: "DQT", tables };
  }

  if (isSofMarker(marker) && payload.length >= 6) {
    const precision = payload[0];
    const height = readU16BE(payload, 1);
    const width = readU16BE(payload, 3);
    const compCount = payload[5];
    const components: SofComponentInfo[] = [];
    for (let i = 0; i < compCount; i++) {
      const base = 6 + i * 3;
      if (base + 3 > payload.length) break;
      const id = payload[base];
      const hv = payload[base + 1];
      const tq = payload[base + 2];
      components.push({ id, h: (hv >> 4) & 0x0f, v: hv & 0x0f, tq });
    }
    return {
      kind: "SOF",
      marker,
      width,
      height,
      precision,
      components,
      subsampling: inferSubsampling(components),
    };
  }

  if (marker === 0xc4) {
    const tables: DhtTableInfo[] = [];
    let p = 0;
    while (p + 17 <= payload.length) {
      const tcTh = payload[p];
      const tc = (tcTh >> 4) & 0x0f;
      const th = tcTh & 0x0f;
      let symbolCount = 0;
      for (let i = 1; i <= 16; i++) {
        symbolCount += payload[p + i];
      }
      if (p + 17 + symbolCount > payload.length) break;
      tables.push({
        tableClass: tc === 0 ? "DC" : "AC",
        id: th,
        symbolCount,
      });
      p += 17 + symbolCount;
    }
    return { kind: "DHT", tables };
  }

  if (marker === 0xdd && payload.length >= 2) {
    return { kind: "DRI", restartInterval: readU16BE(payload, 0) };
  }

  return { kind: "generic", payloadBytes: payload.length };
}

/**
 * Scans JPEG entropy-coded scan data after SOS header until a real non-RST marker (0xFF xx where xx != 0x00 and not 0xD0..0xD7).
 */
async function findEntropyScanEnd(reader: BufferedSliceReader, startOffset: number): Promise<number> {
  let pos = startOffset;
  const total = reader.fileSize;

  while (pos < total) {
    if (reader.cancelled) return pos;
    const chunk = await reader.getChunkAt(pos);
    if (chunk.length === 0) return pos;

    for (let i = 0; i < chunk.length; i++) {
      if (chunk[i] !== 0xff) continue;

      const absPos = pos + i;
      // Check next non-0xFF byte (handling fill 0xFF padding bytes)
      let nextPos = absPos + 1;
      let nextByte: number | null =
        i + 1 < chunk.length ? chunk[i + 1] : await reader.readByte(nextPos);
      while (nextByte === 0xff) {
        nextPos++;
        nextByte = await reader.readByte(nextPos);
      }
      if (nextByte === null) {
        return total;
      }
      if (nextByte === 0x00 || (nextByte >= 0xd0 && nextByte <= 0xd7)) {
        // Byte stuffing (FF 00) or Restart Marker (FF D0..D7) — stay inside scan
        const advance = nextPos - pos;
        if (advance < chunk.length) {
          i = advance;
          continue;
        } else {
          pos = nextPos + 1;
          i = chunk.length;
          break;
        }
      }
      // Found the start of the next marker!
      return absPos;
    }

    if (pos + chunk.length > pos) {
      pos += chunk.length;
    }
  }

  return total;
}

export async function parseJpegStream(
  fileSize: number,
  readSlice: ReadSliceFn,
  isCancelled: () => boolean
): Promise<StructureParseResult<ParsedJpegData>> {
  if (fileSize < 4) {
    const found = fileSize > 0 ? await readSlice(0, fileSize) : new Uint8Array(0);
    return { ok: false, reason: "too-short", foundBytes: found };
  }

  const reader = new BufferedSliceReader(fileSize, readSlice, isCancelled);
  const head = await reader.readBytes(0, Math.min(16, fileSize));
  if (isCancelled()) return { ok: false, reason: "corrupt" };
  if (head.length < 3) {
    return { ok: false, reason: "too-short", foundBytes: head };
  }
  if (!hasValidJpegSignature(head)) {
    return { ok: false, reason: "invalid-signature", foundBytes: head };
  }

  const segments: ParsedJpegSegment[] = [];
  let offset = 2; // Skip SOI (FF D8)
  let width = 0;
  let height = 0;
  let precision = 8;
  let sofMarker: number | null = null;
  let componentCount = 0;
  let subsampling: string | null = null;
  let exifCamera: string | null = null;
  let truncatedAt: number | null = null;
  let truncatedBytes = 0;
  let hitLimit = false;

  while (offset + 1 < fileSize) {
    if (isCancelled()) return { ok: false, reason: "corrupt" };
    if (segments.length >= MAX_SEGMENTS) {
      hitLimit = true;
      break;
    }

    const b0 = await reader.readByte(offset);
    if (b0 === null) break;
    if (b0 !== 0xff) {
      offset++;
      continue;
    }

    // Skip padding 0xFF bytes before marker code
    let markerPos = offset;
    let marker: number | null = await reader.readByte(markerPos + 1);
    while (marker === 0xff) {
      markerPos++;
      marker = await reader.readByte(markerPos + 1);
    }
    if (marker === null) {
      truncatedAt = offset;
      truncatedBytes = fileSize - offset;
      break;
    }

    const tag =
      MARKER_NAMES[marker] ?? `FF${marker.toString(16).toUpperCase().padStart(2, "0")}`;

    // Standalone EOI
    if (marker === 0xd9) {
      segments.push({
        marker,
        tag: "EOI",
        isCritical: true,
        offset: markerPos,
        totalSize: 2,
        segLen: 0,
        markerBytes: new Uint8Array([0xff, 0xd9]),
        lenBytes: null,
        dataPreview: new Uint8Array(0),
        decoded: { kind: "EOI" },
      });
      offset = markerPos + 2;
      break;
    }

    // Other standalone markers (e.g., RST0..RST7, TEM)
    if (isStandaloneMarker(marker)) {
      segments.push({
        marker,
        tag,
        isCritical: false,
        offset: markerPos,
        totalSize: 2,
        segLen: 0,
        markerBytes: new Uint8Array([0xff, marker]),
        lenBytes: null,
        dataPreview: new Uint8Array(0),
        decoded: { kind: "generic", payloadBytes: 0 },
      });
      offset = markerPos + 2;
      continue;
    }

    if (markerPos + 4 > fileSize) {
      truncatedAt = markerPos;
      truncatedBytes = fileSize - markerPos;
      break;
    }

    const hdr = await reader.readBytes(markerPos, 4);
    if (hdr.length < 4) {
      truncatedAt = markerPos;
      truncatedBytes = fileSize - markerPos;
      break;
    }

    const segLen = readU16BE(hdr, 2);
    const dataStart = markerPos + 4;
    const segEnd = markerPos + 2 + segLen;
    if (segLen < 2 || segEnd > fileSize) {
      truncatedAt = markerPos;
      truncatedBytes = fileSize - markerPos;
      break;
    }

    const payloadLen = segLen - 2;
    const payload = await reader.readBytes(dataStart, payloadLen);
    if (isCancelled()) return { ok: false, reason: "corrupt" };

    const isCritical =
      isSofMarker(marker) ||
      marker === 0xdb ||
      marker === 0xc4 ||
      marker === 0xda;

    if (marker === 0xda) {
      const compCount = payload.length >= 1 ? payload[0] : 0;
      const specOffset = 1 + compCount * 2;
      const ss = specOffset < payload.length ? payload[specOffset] : 0;
      const se = specOffset + 1 < payload.length ? payload[specOffset + 1] : 63;
      const ahAl = specOffset + 2 < payload.length ? payload[specOffset + 2] : 0;
      const ah = (ahAl >> 4) & 0x0f;
      const al = ahAl & 0x0f;

      const scanEnd = await findEntropyScanEnd(reader, segEnd);
      if (isCancelled()) return { ok: false, reason: "corrupt" };
      const entropyBytes = Math.max(0, scanEnd - segEnd);
      const totalSize = scanEnd - markerPos;
      const preview = await reader.readBytes(
        dataStart,
        Math.min(MAX_PREVIEW_DATA, Math.max(0, scanEnd - dataStart))
      );

      segments.push({
        marker,
        tag: "SOS",
        isCritical: true,
        offset: markerPos,
        totalSize,
        segLen,
        markerBytes: hdr.slice(0, 2),
        lenBytes: hdr.slice(2, 4),
        dataPreview: preview,
        decoded: {
          kind: "SOS",
          headerBytes: payloadLen,
          componentCount: compCount,
          ss,
          se,
          ah,
          al,
          entropyOffset: segEnd,
          entropyBytes,
        },
      });
      offset = scanEnd;
      continue;
    }

    const decoded = decodeJpegPayload(marker, payload);
    if (decoded.kind === "SOF") {
      width = decoded.width;
      height = decoded.height;
      precision = decoded.precision;
      sofMarker = decoded.marker;
      componentCount = decoded.components.length;
      subsampling = decoded.subsampling;
    } else if (decoded.kind === "APP1_EXIF" && decoded.exif?.cameraLabel && !exifCamera) {
      exifCamera = decoded.exif.cameraLabel;
    }

    segments.push({
      marker,
      tag,
      isCritical,
      offset: markerPos,
      totalSize: 2 + segLen,
      segLen,
      markerBytes: hdr.slice(0, 2),
      lenBytes: hdr.slice(2, 4),
      dataPreview: payload.slice(0, Math.min(payload.length, MAX_PREVIEW_DATA)),
      decoded,
    });

    offset = segEnd;
  }

  if (segments.length === 0) {
    return { ok: false, reason: "corrupt", foundBytes: head };
  }

  return {
    ok: true,
    fileSize,
    data: {
      segments,
      summary: {
        width,
        height,
        precision,
        sofMarker,
        componentCount,
        subsampling,
        exifCamera,
        segmentCount: segments.length,
      },
      truncatedAt,
      truncatedBytes,
      hitLimit,
    },
  };
}

// ============================================================================
// Localization & View Model Builder (en / zh-CN / zh-TW)
// ============================================================================

interface JpegLabels {
  barMapAria: string;
  soiTitle: string;
  soiAria: string;
  marker: string;
  payloadSize: string;
  version: string;
  density: string;
  densityAspect: string;
  thumbnail: string;
  byteOrder: string;
  comment: string;
  tables: string;
  tableDetails: string;
  dimensions: string;
  precision: string;
  encoding: string;
  components: string;
  subsampling: string;
  huffmanTables: string;
  restartInterval: string;
  scanComponents: string;
  spectral: string;
  entropyStream: string;
  eoiSummary: string;
  iccChunk: string;
  iccProfileSize: string;
  iccColorSpace: string;
  adobeTransform: string;
  xmpXml: string;
  truncatedTrailing: (b: number) => string;
  limitReached: (n: number) => string;
  loading: string;
  invalidSigTitle: string;
  tooShortTitle: string;
  corruptTitle: string;
  readFailedTitle: string;
  expectedMagicLabel: string;
  actualBytesLabel: string;
  locateInHex: string;
  inspectInHex: string;
  dqtSummary: (n: number) => string;
  dhtSummary: (n: number, b: number) => string;
  sosSummary: (sizeStr: string) => string;
  driSummary: (mcu: number) => string;
  exifMetadata: string;
  xmpMetadata: string;
}

const JPEG_I18N: Record<PreviewLocale, JpegLabels> = {
  en: {
    barMapAria: "JPEG Segment Byte Map",
    soiTitle: "JPEG Start of Image (2 B)",
    soiAria: "Locate JPEG SOI Marker",
    marker: "Marker",
    payloadSize: "Payload",
    version: "Version",
    density: "Density",
    densityAspect: "Aspect ratio",
    thumbnail: "Thumbnail",
    byteOrder: "TIFF Byte Order",
    comment: "Comment",
    tables: "Tables",
    tableDetails: "Quantization Tables",
    dimensions: "Dimensions",
    precision: "Precision",
    encoding: "Encoding",
    components: "Components",
    subsampling: "Subsampling",
    huffmanTables: "Huffman Tables",
    restartInterval: "Restart Interval",
    scanComponents: "Scan Components",
    spectral: "Spectral Range",
    entropyStream: "Entropy Stream",
    eoiSummary: "End of Image marker",
    iccChunk: "ICC Chunk",
    iccProfileSize: "Profile Size",
    iccColorSpace: "Color Space",
    adobeTransform: "Color Transform",
    xmpXml: "XMP XML",
    truncatedTrailing: (b) => `Truncated trailing data (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `Stopped after ${n.toLocaleString("en-US")} segments`,
    loading: "Parsing JPEG segments…",
    invalidSigTitle: "Invalid JPEG signature",
    tooShortTitle: "File too short to be a JPEG",
    corruptTitle: "Corrupted or truncated JPEG stream",
    readFailedTitle: "Failed to read JPEG data",
    expectedMagicLabel: "Expected Header",
    actualBytesLabel: "Actual Leading Bytes",
    locateInHex: "Locate in Hex",
    inspectInHex: "Inspect in Hex",
    dqtSummary: (n) => (n === 1 ? "1 Quantization Table (8×8)" : `${n} Quantization Tables (8×8)`),
    dhtSummary: (n, b) =>
      n > 0 ? `${n} Huffman Table(s) (${b} B)` : `Huffman Tables (${b} B)`,
    sosSummary: (s) => `Scan Header + ${s} Entropy Stream`,
    driSummary: (mcu) => `Restart every ${mcu} MCUs`,
    exifMetadata: "EXIF Metadata",
    xmpMetadata: "XMP Metadata",
  },
  "zh-CN": {
    barMapAria: "JPEG 标记段字节分布",
    soiTitle: "JPEG 图像起始标记 SOI (2 B)",
    soiAria: "定位 JPEG SOI 起始标记",
    marker: "标记",
    payloadSize: "段负载",
    version: "JFIF 版本",
    density: "分辨率密度",
    densityAspect: "像素宽高比",
    thumbnail: "内嵌缩略图",
    byteOrder: "TIFF 字节序",
    comment: "注释文本",
    tables: "量化表数量",
    tableDetails: "量化表详情",
    dimensions: "宽度 / 高度",
    precision: "采样精度",
    encoding: "编码模式",
    components: "色彩分量",
    subsampling: "色度子采样",
    huffmanTables: "霍夫曼码表",
    restartInterval: "重启间隔",
    scanComponents: "扫描分量数",
    spectral: "频谱范围",
    entropyStream: "熵编码压缩流",
    eoiSummary: "图像数据结束标记",
    iccChunk: "ICC 分片",
    iccProfileSize: "配置大小",
    iccColorSpace: "色彩空间",
    adobeTransform: "色彩变换",
    xmpXml: "XMP XML",
    truncatedTrailing: (b) => `末尾存在未完整数据 (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `已达解析上限 (${n.toLocaleString("en-US")} 个标记段)`,
    loading: "正在解析 JPEG 标记段…",
    invalidSigTitle: "无效的 JPEG 文件签名",
    tooShortTitle: "文件长度不足，非有效 JPEG",
    corruptTitle: "JPEG 数据流损坏或已截断",
    readFailedTitle: "读取 JPEG 数据失败",
    expectedMagicLabel: "期望文件头",
    actualBytesLabel: "实际起始字节",
    locateInHex: "在 Hex 中定位",
    inspectInHex: "在 Hex 中查看",
    dqtSummary: (n) => `${n} 组量化表 (8×8)`,
    dhtSummary: (n, b) => (n > 0 ? `${n} 组霍夫曼编码表 (${b} B)` : `霍夫曼编码表 (${b} B)`),
    sosSummary: (s) => `扫描头 + ${s} 熵编码压缩流`,
    driSummary: (mcu) => `每 ${mcu} MCU 重启`,
    exifMetadata: "EXIF 元数据",
    xmpMetadata: "XMP 元数据",
  },
  "zh-TW": {
    barMapAria: "JPEG 標記段位元組分布",
    soiTitle: "JPEG 影像起始標記 SOI (2 B)",
    soiAria: "定位 JPEG SOI 起始標記",
    marker: "標記",
    payloadSize: "段負載",
    version: "JFIF 版本",
    density: "解析度密度",
    densityAspect: "像素長寬比",
    thumbnail: "內嵌縮圖",
    byteOrder: "TIFF 位元組序",
    comment: "註解文字",
    tables: "量化表數量",
    tableDetails: "量化表詳情",
    dimensions: "寬度 / 高度",
    precision: "取樣精度",
    encoding: "編碼模式",
    components: "色彩分量",
    subsampling: "色度子取樣",
    huffmanTables: "霍夫曼碼表",
    restartInterval: "重啟間隔",
    scanComponents: "掃描分量數",
    spectral: "頻譜範圍",
    entropyStream: "熵編碼壓縮流",
    eoiSummary: "影像資料結束標記",
    iccChunk: "ICC 分片",
    iccProfileSize: "設定檔大小",
    iccColorSpace: "色彩空間",
    adobeTransform: "色彩轉換",
    xmpXml: "XMP XML",
    truncatedTrailing: (b) => `尾端存在不完整資料 (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `已達解析上限 (${n.toLocaleString("en-US")} 個標記段)`,
    loading: "正在解析 JPEG 標記段…",
    invalidSigTitle: "無效的 JPEG 檔案簽章",
    tooShortTitle: "檔案長度不足，非有效 JPEG",
    corruptTitle: "JPEG 資料流毀損或已截斷",
    readFailedTitle: "讀取 JPEG 資料失敗",
    expectedMagicLabel: "預期檔案頭",
    actualBytesLabel: "實際起始位元組",
    locateInHex: "在 Hex 中定位",
    inspectInHex: "在 Hex 中檢視",
    dqtSummary: (n) => `${n} 組量化表 (8×8)`,
    dhtSummary: (n, b) => (n > 0 ? `${n} 組霍夫曼編碼表 (${b} B)` : `霍夫曼編碼表 (${b} B)`),
    sosSummary: (s) => `掃描標頭 + ${s} 熵編碼壓縮流`,
    driSummary: (mcu) => `每 ${mcu} MCU 重啟`,
    exifMetadata: "EXIF 中繼資料",
    xmpMetadata: "XMP 中繼資料",
  },
};

export function getJpegStructureLabels(locale: PreviewLocale) {
  return JPEG_I18N[locale] ?? JPEG_I18N.en;
}

export function buildJpegStructureView(
  data: ParsedJpegData,
  fileSize: number,
  locale: PreviewLocale
): StructureViewModel {
  const m = getJpegStructureLabels(locale);

  const items: StructureItemView[] = data.segments.map((seg) => {
    const markerHex = `0xFF${seg.marker.toString(16).toUpperCase().padStart(2, "0")}`;
    const fields: StructureFieldView[] = [{ label: m.marker, value: markerHex }];
    let summary = `${Math.max(0, seg.totalSize - 4)} B`;

    const d = seg.decoded;
    if (d.kind === "EOI") {
      summary = m.eoiSummary;
    } else if (d.kind === "APP0_JFIF") {
      const ver = `${d.major}.${String(d.minor).padStart(2, "0")}`;
      const unitStr = d.units === 1 ? "DPI" : d.units === 2 ? "DPCM" : m.densityAspect;
      const densityVal = d.units === 0 ? `${d.xDensity}:${d.yDensity} (${unitStr})` : `${d.xDensity} × ${d.yDensity} ${unitStr}`;
      summary = `JFIF ${ver} · ${densityVal}`;
      fields.push(
        { label: m.version, value: ver },
        { label: m.density, value: densityVal }
      );
      if (d.thumbW > 0 || d.thumbH > 0) {
        fields.push({ label: m.thumbnail, value: `${d.thumbW} × ${d.thumbH} px` });
      }
    } else if (d.kind === "APP0_JFXX") {
      summary = `JFXX (0x${d.extCode.toString(16).toUpperCase()})`;
      fields.push({ label: m.payloadSize, value: `${seg.segLen - 2} B` });
    } else if (d.kind === "APP1_EXIF") {
      if (d.exif && d.exif.tags.length > 0) {
        const previewVals = d.exif.tags
          .filter((t) => t.name === "Make" || t.name === "Model" || t.name === "Software")
          .slice(0, 2)
          .map((t) => t.value);
        summary =
          previewVals.length > 0
            ? `EXIF (${previewVals.join(" / ")})`
            : `EXIF (${d.exif.tags.length} tags)`;
        fields.push({ label: m.byteOrder, value: d.exif.byteOrder });
        for (const tag of d.exif.tags) {
          fields.push({ label: `EXIF ${tag.name}`, value: tag.value });
        }
      } else {
        summary = m.exifMetadata;
        fields.push({ label: m.payloadSize, value: `${seg.segLen - 2} B` });
      }
    } else if (d.kind === "APP1_XMP") {
      summary = d.xml ? `XMP · ${clipText(d.xml, 52)}` : m.xmpMetadata;
      fields.push({ label: m.xmpXml, value: d.xml, wide: true });
    } else if (d.kind === "APP2_ICC") {
      const csPart = d.colorSpace ? ` · ${d.colorSpace}` : "";
      summary = `ICC_PROFILE (${d.seq}/${d.total})${csPart}`;
      fields.push(
        { label: m.iccChunk, value: `${d.seq} / ${d.total}` },
        { label: m.iccProfileSize, value: `${d.profileBytes.toLocaleString("en-US")} B` }
      );
      if (d.colorSpace) {
        fields.push({
          label: m.iccColorSpace,
          value: d.pcs ? `${d.colorSpace} → ${d.pcs}` : d.colorSpace,
        });
      }
    } else if (d.kind === "APP14_ADOBE") {
      const transformNames: Record<number, string> = {
        0: "Unknown (RGB/CMYK)",
        1: "YCbCr",
        2: "YCCK",
      };
      const tName = transformNames[d.transform] ?? String(d.transform);
      summary = `Adobe APP14 · ${tName}`;
      fields.push(
        { label: m.version, value: String(d.version) },
        { label: m.adobeTransform, value: tName }
      );
    } else if (d.kind === "COM") {
      summary = clipText(d.text, 64) || "(empty)";
      fields.push({ label: m.comment, value: d.text, wide: true });
    } else if (d.kind === "DQT") {
      const count = d.tables.length || 1;
      summary = m.dqtSummary(count);
      fields.push({ label: m.tables, value: String(count) });
      if (d.tables.length > 0) {
        fields.push({
          label: m.tableDetails,
          value: d.tables
            .map((t) => `#${t.id} (${t.precisionBits}-bit, DC=${t.dcQuant})`)
            .join(", "),
          wide: d.tables.length > 2,
        });
      }
    } else if (d.kind === "SOF") {
      const profile = getSofProfileName(d.marker);
      const chLabel = getJpegChannelsLabel(d.components.length, d.subsampling);
      summary = `${d.width} × ${d.height} · ${d.precision}-bit ${profile}${chLabel ? ` (${chLabel})` : ""}`;
      fields.push(
        { label: m.dimensions, value: `${d.width} × ${d.height} px` },
        { label: m.precision, value: `${d.precision}-bit` },
        { label: m.encoding, value: profile },
        {
          label: m.components,
          value: `${d.components.length}${chLabel ? ` (${chLabel})` : ""}`,
        }
      );
      if (d.subsampling) {
        fields.push({ label: m.subsampling, value: d.subsampling });
      }
    } else if (d.kind === "DHT") {
      summary = m.dhtSummary(d.tables.length, seg.segLen - 2);
      if (d.tables.length > 0) {
        fields.push({
          label: m.huffmanTables,
          value: d.tables
            .map((t) => `${t.tableClass}#${t.id} (${t.symbolCount} syms)`)
            .join(", "),
          wide: d.tables.length > 2,
        });
      } else {
        fields.push({ label: m.payloadSize, value: `${seg.segLen - 2} B` });
      }
    } else if (d.kind === "DRI") {
      summary = m.driSummary(d.restartInterval);
      fields.push({ label: m.restartInterval, value: `${d.restartInterval} MCU` });
    } else if (d.kind === "SOS") {
      summary = m.sosSummary(formatCompactBytes(d.entropyBytes));
      fields.push(
        { label: m.scanComponents, value: String(d.componentCount) },
        { label: m.spectral, value: `${d.ss}–${d.se} (Ah=${d.ah}, Al=${d.al})` },
        {
          label: m.entropyStream,
          value: `${d.entropyBytes.toLocaleString("en-US")} B`,
        }
      );
    } else {
      summary = `${d.payloadBytes.toLocaleString("en-US")} B`;
      fields.push({ label: m.payloadSize, value: `${d.payloadBytes.toLocaleString("en-US")} B` });
    }

    const rawParts: StructureRawPartView[] = [
      { cls: "type", title: "Marker (2 B)", hex: formatHexBytes(seg.markerBytes) },
    ];
    if (seg.lenBytes) {
      rawParts.push({ cls: "len", title: "Length (2 B)", hex: formatHexBytes(seg.lenBytes) });
    }
    const payloadTotal = Math.max(0, seg.totalSize - (seg.lenBytes ? 4 : 2));
    if (seg.dataPreview.length > 0) {
      rawParts.push({
        cls: "data",
        title: `Payload (${payloadTotal.toLocaleString("en-US")} B)`,
        hex: formatHexPreview(seg.dataPreview, payloadTotal),
      });
    }

    return {
      tag: seg.tag,
      isCritical: seg.isCritical,
      offset: seg.offset,
      totalSize: seg.totalSize,
      summary,
      fields,
      rawParts,
    };
  });

  const warning =
    data.truncatedAt !== null && data.truncatedBytes > 0
      ? {
          tag: "EOF",
          summary: m.truncatedTrailing(data.truncatedBytes),
          offset: data.truncatedAt,
          end: Math.max(data.truncatedAt, fileSize - 1),
        }
      : data.hitLimit
        ? {
            tag: "MAX",
            summary: m.limitReached(data.segments.length),
          }
        : undefined;

  return {
    barMapAria: m.barMapAria,
    signature: {
      tag: "SOI",
      offset: 0,
      length: 2,
      hex: "FF D8",
      title: m.soiTitle,
      ariaLabel: m.soiAria,
    },
    items,
    warning,
  };
}
