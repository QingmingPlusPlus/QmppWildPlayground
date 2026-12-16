import type { PreviewLocale } from "../../src/types/plugin";
import { formatBytes, formatHexBytes, formatHexOffset, rgbToHex } from "./common";
import type { StructureItem, StructureModel, StructureSwatch } from "./structure-viewer";

export interface BmpBitmasks {
  offset: number;
  length: number;
  red: number;
  green: number;
  blue: number;
  alpha: number | null;
  rawBytes: Uint8Array;
}

export interface BmpColorTable {
  offset: number;
  length: number;
  entrySize: 3 | 4;
  entryCount: number;
  swatches: Array<[number, number, number]>;
  rawPreview: Uint8Array;
}

export interface ParsedBmpInfo {
  fileSize: number;
  declaredSize: number;
  reserved1: number;
  reserved2: number;
  pixelOffset: number;
  fileHeaderBytes: Uint8Array;

  dibSize: number;
  dibHeaderName: string;
  dibBytesPreview: Uint8Array;
  dibSizeBytes: Uint8Array;
  width: number;
  rawHeight: number;
  height: number;
  isTopDown: boolean;
  planes: number;
  bpp: number;
  compression: number;
  compressionShort: string;
  imageSize: number;
  xPpm: number;
  yPpm: number;
  colorsUsed: number;
  importantColors: number;
  v4Masks: { red: number; green: number; blue: number; alpha: number } | null;
  colorSpace: string | null;

  bitmasks: BmpBitmasks | null;
  colorTable: BmpColorTable | null;

  rowRaw: number;
  rowStride: number;
  padPerRow: number;
  pixelBytes: number;
  pixelPreview: Uint8Array;
}

export type ParseBmpResult =
  | { ok: true; info: ParsedBmpInfo }
  | { ok: false; expectedHeader: string; actualBytesHex: string; reasonKey: "too-short" | "invalid-sig" | "invalid-dib" };

export interface BmpMessages {
  stageAria: string;
  layoutBtn: string;
  layoutBtnAria: string;
  barMapAria: string;
  loading: string;
  tooShort: string;
  invalidSig: string;
  invalidDib: string;
  bottomUp: string;
  topDown: string;
  signatureLabel: string;
  declaredSize: string;
  actualSize: string;
  reserved: string;
  pixelOffset: string;
  headerType: string;
  dimensions: string;
  bitDepthPlanes: string;
  compression: string;
  resolution: string;
  declaredImage: string;
  colorsUsed: string;
  importantColors: string;
  colorSpace: string;
  channelMasks: string;
  bitmasksSummary: (count: number) => string;
  paletteSummary: (count: number) => string;
  paletteEntries: string;
  entryFormat: string;
  tableSize: string;
  pixelsSummary: (height: number, stride: number, pad: number) => string;
  rowRawBytes: string;
  rowStride4B: string;
  scanlineOrder: string;
  totalPixelData: string;
  uncompressed: string;
  sectionsCount: (n: number) => string;
  sizeMismatchNote: (actual: number) => string;
}

const BMP_I18N: Record<PreviewLocale, BmpMessages> = {
  en: {
    stageAria: "BMP image preview",
    layoutBtn: "Bitmap Layout",
    layoutBtnAria: "Inspect BMP binary layout",
    barMapAria: "BMP Binary Layout Map",
    loading: "Parsing BMP headers…",
    tooShort: "File is too short to contain a valid BMP header.",
    invalidSig: 'Header does not start with valid BMP signature (42 4D / "BM").',
    invalidDib: "Unsupported or truncated DIB header.",
    bottomUp: "Bottom-Up",
    topDown: "Top-Down",
    signatureLabel: "Signature",
    declaredSize: "Declared Size",
    actualSize: "Actual Size",
    reserved: "Reserved",
    pixelOffset: "Pixel Offset",
    headerType: "DIB Header",
    dimensions: "Dimensions",
    bitDepthPlanes: "Bit Depth / Planes",
    compression: "Compression",
    resolution: "Resolution",
    declaredImage: "Declared Image",
    colorsUsed: "Colors Used",
    importantColors: "Important Colors",
    colorSpace: "Color Space",
    channelMasks: "Channel Masks",
    bitmasksSummary: (n) => `${n} RGBA Channel Bitmasks`,
    paletteSummary: (n) => `Color Table (${n} palette colors)`,
    paletteEntries: "Palette Entries",
    entryFormat: "Entry Format",
    tableSize: "Table Size",
    pixelsSummary: (h, s, p) => `${h} scanlines · ${s} B/row (${p} B pad)`,
    rowRawBytes: "Row Raw Bytes",
    rowStride4B: "Row Stride (4B)",
    scanlineOrder: "Scanline Order",
    totalPixelData: "Total Pixel Data",
    uncompressed: "Uncompressed",
    sectionsCount: (n) => (n === 1 ? "1 Section" : `${n} Sections`),
    sizeMismatchNote: (actual) => `actual ${actual.toLocaleString("en-US")} B`,
  },
  "zh-CN": {
    stageAria: "BMP 图像预览",
    layoutBtn: "位图结构",
    layoutBtnAria: "查看 BMP 位图二进制结构",
    barMapAria: "BMP 位图字节分布",
    loading: "正在解析 BMP 位图结构…",
    tooShort: "文件长度不足，无法包含有效的 BMP 位图头。",
    invalidSig: '文件头不是有效的 BMP 签名 (42 4D / "BM")，无法解析位图头。',
    invalidDib: "DIB 信息头不完整或长度异常。",
    bottomUp: "倒序存储 (Bottom-Up)",
    topDown: "正序存储 (Top-Down)",
    signatureLabel: "文件魔数",
    declaredSize: "声明文件大小",
    actualSize: "实际文件大小",
    reserved: "保留字段",
    pixelOffset: "像素数据偏移",
    headerType: "DIB 头类型",
    dimensions: "宽度 / 高度",
    bitDepthPlanes: "色深 / 平面",
    compression: "压缩方式",
    resolution: "像素密度",
    declaredImage: "声明图像字节",
    colorsUsed: "调色板色数",
    importantColors: "重要颜色数",
    colorSpace: "色彩空间",
    channelMasks: "通道位掩码",
    bitmasksSummary: (n) => `${n} 组颜色通道位掩码`,
    paletteSummary: (n) => `颜色表 (${n} 色调色板)`,
    paletteEntries: "颜色数量",
    entryFormat: "条目格式",
    tableSize: "占用字节",
    pixelsSummary: (h, s, p) => `${h} 行像素 · 每行 ${s} B (含 ${p} B 对齐填充)`,
    rowRawBytes: "单行有效像素",
    rowStride4B: "4 字节对齐步幅",
    scanlineOrder: "扫描行方向",
    totalPixelData: "像素区总大小",
    uncompressed: "无压缩",
    sectionsCount: (n) => `${n} 个区段`,
    sizeMismatchNote: (actual) => `实际 ${actual.toLocaleString("en-US")} B`,
  },
  "zh-TW": {
    stageAria: "BMP 影像預覽",
    layoutBtn: "點陣圖結構",
    layoutBtnAria: "檢視 BMP 點陣圖二進位結構",
    barMapAria: "BMP 點陣圖位元組分布",
    loading: "正在解析 BMP 點陣圖結構…",
    tooShort: "檔案長度不足，無法包含有效的 BMP 點陣圖標頭。",
    invalidSig: '檔案標頭不是有效的 BMP 簽章 (42 4D / "BM")，無法解析點陣圖標頭。',
    invalidDib: "DIB 資訊標頭不完整或長度異常。",
    bottomUp: "倒序儲存 (Bottom-Up)",
    topDown: "正序儲存 (Top-Down)",
    signatureLabel: "檔案魔數",
    declaredSize: "宣告檔案大小",
    actualSize: "實際檔案大小",
    reserved: "保留欄位",
    pixelOffset: "像素資料偏移",
    headerType: "DIB 標頭類型",
    dimensions: "寬度 / 高度",
    bitDepthPlanes: "色彩深度 / 平面",
    compression: "壓縮方式",
    resolution: "像素密度",
    declaredImage: "宣告影像位元組",
    colorsUsed: "調色盤色數",
    importantColors: "重要顏色數",
    colorSpace: "色彩空間",
    channelMasks: "通道位元遮罩",
    bitmasksSummary: (n) => `${n} 組色彩通道位元遮罩`,
    paletteSummary: (n) => `色彩表 (${n} 色調色盤)`,
    paletteEntries: "顏色數量",
    entryFormat: "項目格式",
    tableSize: "佔用位元組",
    pixelsSummary: (h, s, p) => `${h} 列像素 · 每列 ${s} B (含 ${p} B 對齊填補)`,
    rowRawBytes: "單列有效像素",
    rowStride4B: "4 位元組對齊步幅",
    scanlineOrder: "掃描列方向",
    totalPixelData: "像素區總大小",
    uncompressed: "無壓縮",
    sectionsCount: (n) => `${n} 個區段`,
    sizeMismatchNote: (actual) => `實際 ${actual.toLocaleString("en-US")} B`,
  },
};

export function getBmpMessages(locale: PreviewLocale): BmpMessages {
  return BMP_I18N[locale] ?? BMP_I18N.en;
}

const DIB_HEADER_NAMES: Record<number, string> = {
  12: "BITMAPCOREHEADER",
  40: "BITMAPINFOHEADER",
  52: "BITMAPV2INFOHEADER",
  56: "BITMAPV3INFOHEADER",
  64: "OS22XBITMAPHEADER",
  108: "BITMAPV4HEADER",
  124: "BITMAPV5HEADER",
};

const COMP_SHORT_NAMES: Record<number, string> = {
  0: "BI_RGB",
  1: "BI_RLE8",
  2: "BI_RLE4",
  3: "BI_BITFIELDS",
  4: "BI_JPEG",
  5: "BI_PNG",
  6: "BI_ALPHABITFIELDS",
  11: "BI_CMYK",
  12: "BI_CMYKRLE8",
  13: "BI_CMYKRLE4",
};

function formatMaskHex(val: number): string {
  return "0x" + (val >>> 0).toString(16).padStart(8, "0").toUpperCase();
}

function decodeColorSpace(csType: number): string {
  if (csType === 0x73524742) return "LCS_sRGB (sRGB)";
  if (csType === 0x57696e20) return "LCS_WINDOWS_COLOR_SPACE";
  if (csType === 0x00000000) return "LCS_CALIBRATED_RGB";
  if (csType === 0x4c494e4b) return "PROFILE_LINKED";
  if (csType === 0x4d424544) return "PROFILE_EMBEDDED";
  return formatMaskHex(csType);
}

export function hasBmpSignature(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d;
}

export function parseBmpFromHeaderAndPreview(
  headerBytes: Uint8Array,
  fileSize: number,
  pixelPreview: Uint8Array
): ParseBmpResult {
  const actualBytesHex =
    headerBytes.byteLength > 0
      ? formatHexBytes(headerBytes.subarray(0, Math.min(12, headerBytes.byteLength)))
      : "(empty)";

  if (fileSize < 26 || headerBytes.byteLength < 26) {
    return {
      ok: false,
      expectedHeader: '42 4D ("BM")',
      actualBytesHex,
      reasonKey: hasBmpSignature(headerBytes) ? "too-short" : "invalid-sig",
    };
  }

  if (!hasBmpSignature(headerBytes)) {
    return {
      ok: false,
      expectedHeader: '42 4D ("BM")',
      actualBytesHex,
      reasonKey: "invalid-sig",
    };
  }

  const view = new DataView(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength);
  const declaredSize = view.getUint32(2, true);
  const reserved1 = view.getUint16(6, true);
  const reserved2 = view.getUint16(8, true);
  const pixelOffset = view.getUint32(10, true);
  const dibSize = view.getUint32(14, true);

  if (dibSize < 12 || 14 + dibSize > fileSize) {
    return {
      ok: false,
      expectedHeader: '42 4D ("BM") + DIB Header',
      actualBytesHex,
      reasonKey: "invalid-dib",
    };
  }

  const dibHeaderName = DIB_HEADER_NAMES[dibSize] ?? `DIB Header (${dibSize} B)`;
  let width = 0;
  let rawHeight = 0;
  let planes = 1;
  let bpp = 0;
  let compression = 0;
  let imageSize = 0;
  let xPpm = 0;
  let yPpm = 0;
  let colorsUsed = 0;
  let importantColors = 0;
  let v4Masks: { red: number; green: number; blue: number; alpha: number } | null = null;
  let colorSpace: string | null = null;

  if (dibSize === 12) {
    // BITMAPCOREHEADER
    width = view.getUint16(18, true);
    rawHeight = view.getUint16(20, true);
    planes = view.getUint16(22, true);
    bpp = view.getUint16(24, true);
    compression = 0;
  } else if (headerBytes.byteLength >= 54) {
    width = view.getInt32(18, true);
    rawHeight = view.getInt32(22, true);
    planes = view.getUint16(26, true);
    bpp = view.getUint16(28, true);
    compression = view.getUint32(30, true);
    imageSize = view.getUint32(34, true);
    xPpm = view.getInt32(38, true);
    yPpm = view.getInt32(42, true);
    colorsUsed = view.getUint32(46, true);
    importantColors = view.getUint32(50, true);

    if (dibSize >= 52 && headerBytes.byteLength >= 66) {
      const red = view.getUint32(54, true);
      const green = view.getUint32(58, true);
      const blue = view.getUint32(62, true);
      const alpha = dibSize >= 56 && headerBytes.byteLength >= 70 ? view.getUint32(66, true) : 0;
      v4Masks = { red, green, blue, alpha };
    }
    if (dibSize >= 108 && headerBytes.byteLength >= 74) {
      colorSpace = decodeColorSpace(view.getUint32(70, true));
    }
  } else {
    return {
      ok: false,
      expectedHeader: '42 4D ("BM") + BITMAPINFOHEADER',
      actualBytesHex,
      reasonKey: "invalid-dib",
    };
  }

  const absWidth = Math.abs(width);
  const absHeight = Math.abs(rawHeight);
  const isTopDown = rawHeight < 0;
  const compressionShort = COMP_SHORT_NAMES[compression] ?? `#${compression}`;

  // Optional external bitmasks (when dibSize === 40 and BI_BITFIELDS / BI_ALPHABITFIELDS)
  let cursor = 14 + dibSize;
  let bitmasks: BmpBitmasks | null = null;
  if (
    dibSize === 40 &&
    (compression === 3 || compression === 6) &&
    pixelOffset > cursor
  ) {
    const maskLen = compression === 6 ? 16 : Math.min(12, pixelOffset - cursor);
    if (maskLen >= 12 && cursor + maskLen <= headerBytes.byteLength) {
      bitmasks = {
        offset: cursor,
        length: maskLen,
        red: view.getUint32(cursor, true),
        green: view.getUint32(cursor + 4, true),
        blue: view.getUint32(cursor + 8, true),
        alpha: maskLen >= 16 ? view.getUint32(cursor + 12, true) : null,
        rawBytes: headerBytes.slice(cursor, cursor + maskLen),
      };
      cursor += maskLen;
    }
  }

  // Optional color table between cursor and pixelOffset
  let colorTable: BmpColorTable | null = null;
  if (pixelOffset > cursor && pixelOffset <= fileSize) {
    const tableLen = pixelOffset - cursor;
    const entrySize: 3 | 4 = dibSize === 12 ? 3 : 4;
    const maxEntriesFromGap = Math.floor(tableLen / entrySize);
    const entryCount =
      colorsUsed > 0 && colorsUsed <= maxEntriesFromGap ? colorsUsed : maxEntriesFromGap;
    if (entryCount > 0 && cursor < headerBytes.byteLength) {
      const availBytes = Math.min(tableLen, headerBytes.byteLength - cursor);
      const swatchLimit = Math.min(entryCount, 64, Math.floor(availBytes / entrySize));
      const swatches: Array<[number, number, number]> = [];
      for (let i = 0; i < swatchLimit; i++) {
        const base = cursor + i * entrySize;
        // BMP palette entries are stored in B, G, R (, Reserved) order
        swatches.push([headerBytes[base + 2], headerBytes[base + 1], headerBytes[base]]);
      }
      colorTable = {
        offset: cursor,
        length: tableLen,
        entrySize,
        entryCount,
        swatches,
        rawPreview: headerBytes.slice(cursor, cursor + Math.min(availBytes, 32)),
      };
    }
  }

  const rowRaw = Math.ceil((absWidth * bpp) / 8);
  const rowStride = (rowRaw + 3) & ~3;
  const padPerRow = rowStride - rowRaw;
  const pixelBytes = pixelOffset < fileSize ? fileSize - pixelOffset : 0;

  const dibEnd = Math.min(headerBytes.byteLength, 14 + dibSize);
  return {
    ok: true,
    info: {
      fileSize,
      declaredSize,
      reserved1,
      reserved2,
      pixelOffset,
      fileHeaderBytes: headerBytes.slice(0, 14),

      dibSize,
      dibHeaderName,
      dibSizeBytes: headerBytes.slice(14, 18),
      dibBytesPreview: headerBytes.slice(18, Math.min(dibEnd, 18 + 32)),
      width: absWidth,
      rawHeight,
      height: absHeight,
      isTopDown,
      planes,
      bpp,
      compression,
      compressionShort,
      imageSize,
      xPpm,
      yPpm,
      colorsUsed,
      importantColors,
      v4Masks,
      colorSpace,

      bitmasks,
      colorTable,

      rowRaw,
      rowStride,
      padPerRow,
      pixelBytes,
      pixelPreview,
    },
  };
}

export async function parseBmpStream(
  fileSize: number,
  readSlice: (offset: number, length: number) => Promise<Uint8Array>,
  isCancelled: () => boolean
): Promise<ParseBmpResult> {
  if (fileSize <= 0) {
    return {
      ok: false,
      expectedHeader: '42 4D ("BM")',
      actualBytesHex: "(empty)",
      reasonKey: "too-short",
    };
  }

  // Read initial 256 B to determine DIB header size & pixelOffset
  const probeLen = Math.min(fileSize, 256);
  const probe = await readSlice(0, probeLen);
  if (isCancelled()) {
    return { ok: false, expectedHeader: '42 4D ("BM")', actualBytesHex: "", reasonKey: "too-short" };
  }

  if (probe.byteLength < 14 || !hasBmpSignature(probe)) {
    return {
      ok: false,
      expectedHeader: '42 4D ("BM")',
      actualBytesHex: formatHexBytes(probe.subarray(0, Math.min(12, probe.byteLength))),
      reasonKey: "invalid-sig",
    };
  }

  const probeView = new DataView(probe.buffer, probe.byteOffset, probe.byteLength);
  const pixelOffset = probeView.getUint32(10, true);
  const dibSize = probe.byteLength >= 18 ? probeView.getUint32(14, true) : 0;

  // Read full headers + color table (capped safely at 64 KB for layout inspection)
  const headerWant = Math.min(fileSize, Math.max(probeLen, Math.min(Math.max(14 + dibSize, pixelOffset), 64 * 1024)));
  const headerBytes = headerWant > probe.byteLength ? await readSlice(0, headerWant) : probe;
  if (isCancelled()) {
    return { ok: false, expectedHeader: '42 4D ("BM")', actualBytesHex: "", reasonKey: "too-short" };
  }

  let pixelPreview: Uint8Array = new Uint8Array(0);
  if (pixelOffset < fileSize) {
    const pxLen = Math.min(32, fileSize - pixelOffset);
    if (pixelOffset + pxLen <= headerBytes.byteLength) {
      pixelPreview = headerBytes.slice(pixelOffset, pixelOffset + pxLen);
    } else {
      pixelPreview = await readSlice(pixelOffset, pxLen);
      if (isCancelled()) {
        return { ok: false, expectedHeader: '42 4D ("BM")', actualBytesHex: "", reasonKey: "too-short" };
      }
    }
  }

  return parseBmpFromHeaderAndPreview(headerBytes, fileSize, pixelPreview);
}

export function getBmpReasonText(reasonKey: "too-short" | "invalid-sig" | "invalid-dib", locale: PreviewLocale): string {
  const m = getBmpMessages(locale);
  if (reasonKey === "too-short") return m.tooShort;
  if (reasonKey === "invalid-dib") return m.invalidDib;
  return m.invalidSig;
}

export function buildBmpStructureModel(info: ParsedBmpInfo, locale: PreviewLocale): StructureModel {
  const m = getBmpMessages(locale);
  const items: StructureItem[] = [];

  const compLabel =
    info.compression === 0 ? `${info.compressionShort} (${m.uncompressed})` : info.compressionShort;

  const sizeMismatch =
    info.declaredSize > 0 && info.declaredSize !== info.fileSize
      ? ` (${m.sizeMismatchNote(info.fileSize)})`
      : "";

  // 1. BITMAPFILEHEADER (14 B)
  items.push({
    tag: "FILEHDR",
    isCritical: true,
    offset: 0,
    totalSize: 14,
    summary: `BM · ${formatBytes(info.declaredSize)} · Pixels @ ${formatHexOffset(info.pixelOffset)}`,
    fields: [
      { label: m.signatureLabel, value: "BM (0x42 0x4D)" },
      { label: m.declaredSize, value: `${info.declaredSize.toLocaleString("en-US")} B${sizeMismatch}` },
      {
        label: m.reserved,
        value: `0x${info.reserved1.toString(16).padStart(4, "0").toUpperCase()} / 0x${info.reserved2.toString(16).padStart(4, "0").toUpperCase()}`,
      },
      {
        label: m.pixelOffset,
        value: `${formatHexOffset(info.pixelOffset)} (${info.pixelOffset.toLocaleString("en-US")} B)`,
      },
    ],
    rawParts: [
      { cls: "type", title: "Signature (2 B)", hex: formatHexBytes(info.fileHeaderBytes.subarray(0, 2)) },
      { cls: "len", title: "File Size LE (4 B)", hex: formatHexBytes(info.fileHeaderBytes.subarray(2, 6)) },
      { cls: "data", title: "Reserved (4 B)", hex: formatHexBytes(info.fileHeaderBytes.subarray(6, 10)) },
      { cls: "crc", title: "Pixel Offset LE (4 B)", hex: formatHexBytes(info.fileHeaderBytes.subarray(10, 14)) },
    ],
  });

  // 2. DIB Header
  const dpiX = info.xPpm > 0 ? Math.round(info.xPpm / 39.3701) : 0;
  const dpiY = info.yPpm > 0 ? Math.round(info.yPpm / 39.3701) : 0;
  const resText =
    info.xPpm > 0 || info.yPpm > 0
      ? `${info.xPpm} × ${info.yPpm} px/m${dpiX > 0 ? ` (~${dpiX}×${dpiY} DPI)` : ""}`
      : "0 × 0 px/m";

  const dibFields: StructureItem["fields"] = [
    { label: m.headerType, value: `${info.dibHeaderName} (${info.dibSize} B)` },
    {
      label: m.dimensions,
      value: `${info.width} × ${info.height} px (${info.isTopDown ? m.topDown : m.bottomUp})`,
    },
    { label: m.bitDepthPlanes, value: `${info.bpp}-bit · ${info.planes} plane` },
    { label: m.compression, value: compLabel },
  ];

  if (info.dibSize >= 40) {
    dibFields.push(
      { label: m.declaredImage, value: `${info.imageSize.toLocaleString("en-US")} B` },
      { label: m.resolution, value: resText },
      { label: m.colorsUsed, value: info.colorsUsed === 0 ? "0 (default)" : String(info.colorsUsed) },
      { label: m.importantColors, value: info.importantColors === 0 ? "0 (all)" : String(info.importantColors) }
    );
  }
  if (info.v4Masks) {
    dibFields.push({
      label: m.channelMasks,
      value: `R ${formatMaskHex(info.v4Masks.red)} · G ${formatMaskHex(info.v4Masks.green)} · B ${formatMaskHex(info.v4Masks.blue)} · A ${formatMaskHex(info.v4Masks.alpha)}`,
      wide: true,
    });
  }
  if (info.colorSpace) {
    dibFields.push({ label: m.colorSpace, value: info.colorSpace });
  }

  items.push({
    tag: "DIB",
    isCritical: true,
    offset: 14,
    totalSize: Math.min(info.dibSize, Math.max(0, info.fileSize - 14)),
    summary: `${info.width} × ${info.height} · ${info.bpp}-bit · ${info.compressionShort} (${info.dibHeaderName})`,
    fields: dibFields,
    rawParts: [
      { cls: "len", title: "DIB Size LE (4 B)", hex: formatHexBytes(info.dibSizeBytes) },
      {
        cls: "data",
        title: `DIB Fields (${Math.max(0, info.dibSize - 4)} B)`,
        hex:
          formatHexBytes(info.dibBytesPreview) +
          (info.dibSize - 4 > info.dibBytesPreview.byteLength
            ? ` … (+${(info.dibSize - 4 - info.dibBytesPreview.byteLength).toLocaleString("en-US")} B)`
            : ""),
      },
    ],
  });

  // 3. Optional External Bitmasks
  if (info.bitmasks) {
    const bm = info.bitmasks;
    const maskFields: StructureItem["fields"] = [
      { label: "Red Mask", value: formatMaskHex(bm.red) },
      { label: "Green Mask", value: formatMaskHex(bm.green) },
      { label: "Blue Mask", value: formatMaskHex(bm.blue) },
    ];
    if (bm.alpha !== null) {
      maskFields.push({ label: "Alpha Mask", value: formatMaskHex(bm.alpha) });
    }
    items.push({
      tag: "MASKS",
      isCritical: false,
      offset: bm.offset,
      totalSize: bm.length,
      summary: m.bitmasksSummary(bm.alpha !== null ? 4 : 3),
      fields: maskFields,
      rawParts: [{ cls: "data", title: `Bitmasks (${bm.length} B)`, hex: formatHexBytes(bm.rawBytes) }],
    });
  }

  // 4. Optional Color Table / Palette
  if (info.colorTable) {
    const ct = info.colorTable;
    const swatches: StructureSwatch[] = ct.swatches.map(([r, g, b], idx) => {
      const hex = rgbToHex(r, g, b);
      return {
        color: `rgb(${r}, ${g}, ${b})`,
        label: `#${idx} ${hex}`,
        title: `${hex} · rgb(${r}, ${g}, ${b})`,
      };
    });
    items.push({
      tag: "PALETTE",
      isCritical: false,
      offset: ct.offset,
      totalSize: ct.length,
      summary: m.paletteSummary(ct.entryCount),
      fields: [
        { label: m.paletteEntries, value: String(ct.entryCount) },
        { label: m.entryFormat, value: ct.entrySize === 4 ? "RGBQUAD (4 B: B G R 0)" : "RGBTRIPLE (3 B: B G R)" },
        { label: m.tableSize, value: `${ct.length.toLocaleString("en-US")} B` },
      ],
      swatches,
      rawParts: [
        {
          cls: "data",
          title: `Color Table (${ct.length} B)`,
          hex:
            formatHexBytes(ct.rawPreview) +
            (ct.length > ct.rawPreview.byteLength
              ? ` … (+${(ct.length - ct.rawPreview.byteLength).toLocaleString("en-US")} B)`
              : ""),
        },
      ],
    });
  }

  // 5. Pixel Data
  if (info.pixelOffset < info.fileSize) {
    items.push({
      tag: "PIXELS",
      isCritical: true,
      offset: info.pixelOffset,
      totalSize: info.pixelBytes,
      summary: m.pixelsSummary(info.height, info.rowStride, info.padPerRow),
      fields: [
        { label: m.rowRawBytes, value: `${info.rowRaw.toLocaleString("en-US")} B` },
        { label: m.rowStride4B, value: `${info.rowStride.toLocaleString("en-US")} B (+${info.padPerRow} B pad)` },
        { label: m.scanlineOrder, value: info.isTopDown ? m.topDown : m.bottomUp },
        { label: m.totalPixelData, value: `${info.pixelBytes.toLocaleString("en-US")} B (${formatBytes(info.pixelBytes)})` },
      ],
      rawParts: [
        {
          cls: "data",
          title: `Pixel Array (${info.pixelBytes} B)`,
          hex:
            formatHexBytes(info.pixelPreview) +
            (info.pixelBytes > info.pixelPreview.byteLength
              ? ` … (+${(info.pixelBytes - info.pixelPreview.byteLength).toLocaleString("en-US")} B)`
              : ""),
        },
      ],
    });
  }

  return {
    fileSize: info.fileSize,
    signature: null,
    items,
  };
}
