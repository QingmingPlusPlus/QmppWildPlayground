import type { PreviewLocale, PreviewPluginContext } from "../../src/types/plugin";
import { formatBytes, formatHexBytes, formatHexOffset, toBlobPart } from "./common";
import type { StructureItem, StructureModel } from "./structure-viewer";

export interface IcoEntryInfo {
  index: number;
  rawWidth: number;
  rawHeight: number;
  width: number;
  height: number;
  colorCount: number;
  reserved: number;
  planes: number;
  bpp: number;
  effectiveBpp: number;
  encoding: "PNG" | "BMP/DIB";
  dirOffset: number;
  payloadOffset: number;
  payloadSize: number;
  payloadInBounds: boolean;
  dirBytes: Uint8Array;
  payloadHeadBytes: Uint8Array;
  payloadBodyPreview: Uint8Array;
}

export interface ParsedIcoInfo {
  fileSize: number;
  reserved: number;
  resType: number; // 1 = ICO, 2 = CUR
  count: number;
  iconDirBytes: Uint8Array;
  entries: IcoEntryInfo[];
  maxWidth: number;
  maxHeight: number;
}

export type ParseIcoResult =
  | { ok: true; info: ParsedIcoInfo }
  | {
      ok: false;
      expectedHeader: string;
      actualBytesHex: string;
      reasonKey: "invalid-header" | "invalid-count";
    };

export interface IcoMessages {
  stageAria: string;
  sizesAria: string;
  directoryBtn: string;
  directoryBtnAria: string;
  viewInImage: string;
  barMapAria: string;
  loading: string;
  invalidHeader: string;
  invalidCount: string;
  icondirTitle: (typeName: string, count: number) => string;
  icondirAria: string;
  iconSize: string;
  zeroMeans256: string;
  bitDepthPlanes: string;
  hotspot: string;
  colorPalette: string;
  payloadCodec: string;
  payloadRange: string;
  embeddedFormat: string;
  payloadLength: string;
  headerBytes: string;
  payloadSummary: (w: number, h: number, encoding: string) => string;
  entriesCount: (n: number) => string;
  outOfBounds: string;
}

const ICO_I18N: Record<PreviewLocale, IcoMessages> = {
  en: {
    stageAria: "ICO icon preview",
    sizesAria: "Embedded icon sizes",
    directoryBtn: "Icon Directory",
    directoryBtnAria: "Inspect ICO directory structure",
    viewInImage: "View in Image",
    barMapAria: "ICO Directory Byte Map",
    loading: "Parsing ICO directory…",
    invalidHeader: "Header does not match ICO/CUR directory header (00 00 01 00).",
    invalidCount: "ICO directory entry count is invalid or truncated.",
    icondirTitle: (typeName, count) => `ICONDIR Header (${typeName}, ${count} images)`,
    icondirAria: "Locate ICONDIR Header in Hex",
    iconSize: "Icon Size",
    zeroMeans256: "raw 0 → 256",
    bitDepthPlanes: "Bit Depth / Planes",
    hotspot: "Hotspot X / Y",
    colorPalette: "Palette Colors",
    payloadCodec: "Encoding",
    payloadRange: "Payload Offset / Size",
    embeddedFormat: "Embedded Format",
    payloadLength: "Payload Size",
    headerBytes: "Leading Bytes",
    payloadSummary: (w, h, enc) => `${w} × ${h} Embedded ${enc} Payload`,
    entriesCount: (n) => (n === 1 ? "1 Entry" : `${n} Entries`),
    outOfBounds: "Out of file bounds",
  },
  "zh-CN": {
    stageAria: "ICO 图标预览",
    sizesAria: "内嵌图标尺寸",
    directoryBtn: "图标目录",
    directoryBtnAria: "查看 ICO 图标目录结构",
    viewInImage: "在图像中查看",
    barMapAria: "ICO 图标目录字节分布",
    loading: "正在解析 ICO 图标目录…",
    invalidHeader: "文件头不符合 ICO/CUR 目录头 (00 00 01 00)，无法解析图标目录。",
    invalidCount: "ICO 目录条目数异常或文件被截断。",
    icondirTitle: (typeName, count) => `ICONDIR 目录头 (${typeName}, ${count} 项图像)`,
    icondirAria: "在 Hex 中定位 ICONDIR 目录头",
    iconSize: "图标分辨率",
    zeroMeans256: "原始值 0 → 256",
    bitDepthPlanes: "位深 / 平面",
    hotspot: "热点坐标 X / Y",
    colorPalette: "调色板色数",
    payloadCodec: "内嵌图像编码",
    payloadRange: "图像数据偏移 / 大小",
    embeddedFormat: "内嵌格式",
    payloadLength: "数据大小",
    headerBytes: "起始签名",
    payloadSummary: (w, h, enc) => `${w} × ${h} 内嵌 ${enc} 图像数据`,
    entriesCount: (n) => `${n} 个图标项`,
    outOfBounds: "超出文件范围",
  },
  "zh-TW": {
    stageAria: "ICO 圖示預覽",
    sizesAria: "內嵌圖示尺寸",
    directoryBtn: "圖示目錄",
    directoryBtnAria: "檢視 ICO 圖示目錄結構",
    viewInImage: "在影像中檢視",
    barMapAria: "ICO 圖示目錄位元組分布",
    loading: "正在解析 ICO 圖示目錄…",
    invalidHeader: "檔案標頭不符合 ICO/CUR 目錄標頭 (00 00 01 00)，無法解析圖示目錄。",
    invalidCount: "ICO 目錄項目數異常或檔案已截斷。",
    icondirTitle: (typeName, count) => `ICONDIR 目錄標頭 (${typeName}, ${count} 項影像)`,
    icondirAria: "在 Hex 中定位 ICONDIR 目錄標頭",
    iconSize: "圖示解析度",
    zeroMeans256: "原始值 0 → 256",
    bitDepthPlanes: "位元深度 / 平面",
    hotspot: "熱點座標 X / Y",
    colorPalette: "調色盤色數",
    payloadCodec: "內嵌影像編碼",
    payloadRange: "影像資料偏移 / 大小",
    embeddedFormat: "內嵌格式",
    payloadLength: "資料大小",
    headerBytes: "起始簽章",
    payloadSummary: (w, h, enc) => `${w} × ${h} 內嵌 ${enc} 影像資料`,
    entriesCount: (n) => `${n} 個圖示項目`,
    outOfBounds: "超出檔案範圍",
  },
};

export function getIcoMessages(locale: PreviewLocale): IcoMessages {
  return ICO_I18N[locale] ?? ICO_I18N.en;
}

export function getIcoReasonText(
  reasonKey: "invalid-header" | "invalid-count",
  locale: PreviewLocale
): string {
  const m = getIcoMessages(locale);
  return reasonKey === "invalid-count" ? m.invalidCount : m.invalidHeader;
}

function inferPngBpp(bytes: Uint8Array, payloadOffset: number, payloadSize: number): number {
  if (payloadSize < 26 || payloadOffset + 26 > bytes.byteLength) return 32;
  const isIhdr =
    bytes[payloadOffset + 12] === 0x49 &&
    bytes[payloadOffset + 13] === 0x48 &&
    bytes[payloadOffset + 14] === 0x44 &&
    bytes[payloadOffset + 15] === 0x52;
  if (!isIhdr) return 32;
  const bitDepth = bytes[payloadOffset + 24];
  const colorType = bytes[payloadOffset + 25];
  const channels =
    colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : 4;
  return bitDepth * channels;
}

function inferDibBpp(bytes: Uint8Array, payloadOffset: number, payloadSize: number): number {
  if (payloadSize < 16 || payloadOffset + 16 > bytes.byteLength) return 32;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dibSize = view.getUint32(payloadOffset, true);
  if (dibSize >= 40) {
    return view.getUint16(payloadOffset + 14, true) || 32;
  }
  return 32;
}

export function parseIcoBytes(bytes: Uint8Array, fileSize = bytes.byteLength): ParseIcoResult {
  const actualBytesHex =
    bytes.byteLength > 0
      ? formatHexBytes(bytes.subarray(0, Math.min(12, bytes.byteLength)))
      : "(empty)";

  if (
    bytes.byteLength < 6 ||
    bytes[0] !== 0x00 ||
    bytes[1] !== 0x00 ||
    (bytes[2] !== 0x01 && bytes[2] !== 0x02) ||
    bytes[3] !== 0x00
  ) {
    return {
      ok: false,
      expectedHeader: "00 00 01 00 (ICO) / 00 00 02 00 (CUR)",
      actualBytesHex,
      reasonKey: "invalid-header",
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reserved = view.getUint16(0, true);
  const resType = view.getUint16(2, true);
  const count = view.getUint16(4, true);

  if (count === 0 || 6 + count * 16 > bytes.byteLength) {
    return {
      ok: false,
      expectedHeader: "00 00 01 00 (ICO)",
      actualBytesHex,
      reasonKey: "invalid-count",
    };
  }

  const entries: IcoEntryInfo[] = [];
  let maxWidth = 0;
  let maxHeight = 0;

  for (let i = 0; i < count; i++) {
    const dirOffset = 6 + i * 16;
    const rawWidth = bytes[dirOffset];
    const rawHeight = bytes[dirOffset + 1];
    const width = rawWidth === 0 ? 256 : rawWidth;
    const height = rawHeight === 0 ? 256 : rawHeight;
    const colorCount = bytes[dirOffset + 2];
    const reservedByte = bytes[dirOffset + 3];
    const planes = view.getUint16(dirOffset + 4, true);
    const bpp = view.getUint16(dirOffset + 6, true);
    const payloadSize = view.getUint32(dirOffset + 8, true);
    const payloadOffset = view.getUint32(dirOffset + 12, true);

    const payloadInBounds =
      payloadSize > 0 && payloadOffset < bytes.byteLength && payloadOffset + payloadSize <= bytes.byteLength;

    const isPngPayload =
      payloadOffset + 4 <= bytes.byteLength &&
      bytes[payloadOffset] === 0x89 &&
      bytes[payloadOffset + 1] === 0x50 &&
      bytes[payloadOffset + 2] === 0x4e &&
      bytes[payloadOffset + 3] === 0x47;
    const encoding: "PNG" | "BMP/DIB" = isPngPayload ? "PNG" : "BMP/DIB";

    const effectiveBpp =
      bpp > 0
        ? bpp
        : encoding === "PNG"
          ? inferPngBpp(bytes, payloadOffset, payloadSize)
          : inferDibBpp(bytes, payloadOffset, payloadSize);

    if (width >= maxWidth) {
      maxWidth = width;
      maxHeight = height;
    }

    const headEnd = Math.min(bytes.byteLength, payloadOffset + Math.min(8, payloadSize));
    const bodyStart = Math.min(bytes.byteLength, payloadOffset + 8);
    const bodyEnd = Math.min(bytes.byteLength, payloadOffset + Math.min(payloadSize, 36));

    entries.push({
      index: i,
      rawWidth,
      rawHeight,
      width,
      height,
      colorCount,
      reserved: reservedByte,
      planes,
      bpp,
      effectiveBpp,
      encoding,
      dirOffset,
      payloadOffset,
      payloadSize,
      payloadInBounds,
      dirBytes: bytes.slice(dirOffset, dirOffset + 16),
      payloadHeadBytes: payloadOffset < bytes.byteLength ? bytes.slice(payloadOffset, headEnd) : new Uint8Array(0),
      payloadBodyPreview: bodyStart < bodyEnd ? bytes.slice(bodyStart, bodyEnd) : new Uint8Array(0),
    });
  }

  return {
    ok: true,
    info: {
      fileSize,
      reserved,
      resType,
      count,
      iconDirBytes: bytes.slice(0, 6),
      entries,
      maxWidth,
      maxHeight,
    },
  };
}

export function extractSingleIcoEntryBlob(icoBytes: Uint8Array, entry: IcoEntryInfo): Blob {
  const safeStart = Math.min(entry.payloadOffset, icoBytes.byteLength);
  const safeEnd = Math.min(icoBytes.byteLength, safeStart + entry.payloadSize);
  const payload = icoBytes.subarray(safeStart, safeEnd);

  if (entry.encoding === "PNG") {
    return new Blob([toBlobPart(payload)], { type: "image/png" });
  }

  // Wrap single DIB/BMP payload into a valid 1-entry .ico file (6 B ICONDIR + 16 B ICONDIRENTRY + payload)
  const header = new Uint8Array(22);
  const view = new DataView(header.buffer);
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type = 1 (ICO)
  view.setUint16(4, 1, true); // count = 1
  header[6] = entry.width >= 256 ? 0 : entry.width;
  header[7] = entry.height >= 256 ? 0 : entry.height;
  header[8] = entry.colorCount;
  header[9] = 0;
  view.setUint16(10, entry.planes || 1, true);
  view.setUint16(12, entry.effectiveBpp || 32, true);
  view.setUint32(14, payload.byteLength, true);
  view.setUint32(18, 22, true);

  return new Blob([header.buffer, toBlobPart(payload)], { type: "image/x-icon" });
}

export function buildIcoStructureModel(
  info: ParsedIcoInfo,
  thumbnailUrls: ReadonlyArray<string | undefined>,
  locale: PreviewLocale,
  ctx: PreviewPluginContext
): StructureModel {
  const m = getIcoMessages(locale);
  const typeName = info.resType === 2 ? "CUR" : "ICO";
  const items: StructureItem[] = [];

  // Directory entries (DIR #1..N)
  for (const e of info.entries) {
    const thumb = thumbnailUrls[e.index];
    const sizeText =
      e.rawWidth === 0 || e.rawHeight === 0
        ? `${e.width} × ${e.height} px (${m.zeroMeans256})`
        : `${e.width} × ${e.height} px`;

    const fields: StructureItem["fields"] = [
      { label: m.iconSize, value: sizeText },
      info.resType === 2
        ? { label: m.hotspot, value: `${e.planes}, ${e.bpp}` }
        : { label: m.bitDepthPlanes, value: `${e.effectiveBpp}-bit · ${e.planes || 1} plane` },
      { label: m.payloadCodec, value: e.encoding },
      {
        label: m.payloadRange,
        value: e.payloadInBounds
          ? `${formatHexOffset(e.payloadOffset)} (${e.payloadSize.toLocaleString("en-US")} B)`
          : `${formatHexOffset(e.payloadOffset)} (${m.outOfBounds})`,
      },
    ];
    if (e.colorCount > 0) {
      fields.push({ label: m.colorPalette, value: `${e.colorCount} colors` });
    }

    const entryIndex = e.index;
    items.push({
      tag: `DIR #${e.index + 1}`,
      isCritical: true,
      offset: e.dirOffset,
      totalSize: 16,
      summary: `${e.width} × ${e.height} · ${e.effectiveBpp}-bit · ${e.encoding} (${formatBytes(e.payloadSize)})`,
      thumbnailUrl: thumb,
      thumbnailAlt: `${e.width}×${e.height} ${e.encoding}`,
      fields,
      rawParts: [
        { cls: "type", title: "W/H/Colors/Res (4 B)", hex: formatHexBytes(e.dirBytes.subarray(0, 4)) },
        { cls: "len", title: "Planes/BPP (4 B)", hex: formatHexBytes(e.dirBytes.subarray(4, 8)) },
        { cls: "data", title: "Payload Size LE (4 B)", hex: formatHexBytes(e.dirBytes.subarray(8, 12)) },
        { cls: "crc", title: "Payload Offset LE (4 B)", hex: formatHexBytes(e.dirBytes.subarray(12, 16)) },
      ],
      extraActions: e.payloadInBounds
        ? [
            {
              label: m.viewInImage,
              icon: "image",
              onClick: () => ctx.actions.openViewer("ico-image", { entryIndex }),
            },
          ]
        : undefined,
    });
  }

  // Embedded image payloads (IMG #1..N)
  for (const e of info.entries) {
    if (!e.payloadInBounds) continue;
    const thumb = thumbnailUrls[e.index];
    const entryIndex = e.index;
    const bodyRemain = Math.max(0, e.payloadSize - 8 - e.payloadBodyPreview.byteLength);

    items.push({
      tag: `IMG #${e.index + 1}`,
      isCritical: false,
      offset: e.payloadOffset,
      totalSize: e.payloadSize,
      summary: m.payloadSummary(e.width, e.height, e.encoding),
      thumbnailUrl: thumb,
      thumbnailAlt: `${e.width}×${e.height} ${e.encoding}`,
      fields: [
        { label: m.iconSize, value: `${e.width} × ${e.height} px` },
        { label: m.embeddedFormat, value: e.encoding },
        {
          label: m.payloadLength,
          value: `${e.payloadSize.toLocaleString("en-US")} B (${formatBytes(e.payloadSize)})`,
        },
        { label: m.headerBytes, value: formatHexBytes(e.payloadHeadBytes) },
      ],
      rawParts: [
        { cls: "type", title: "Payload Head (8 B)", hex: formatHexBytes(e.payloadHeadBytes) },
        ...(e.payloadBodyPreview.byteLength > 0
          ? [
              {
                cls: "data" as const,
                title: `Body (${Math.max(0, e.payloadSize - 8)} B)`,
                hex:
                  formatHexBytes(e.payloadBodyPreview) +
                  (bodyRemain > 0 ? ` … (+${bodyRemain.toLocaleString("en-US")} B)` : ""),
              },
            ]
          : []),
      ],
      extraActions: [
        {
          label: m.viewInImage,
          icon: "image",
          onClick: () => ctx.actions.openViewer("ico-image", { entryIndex }),
        },
      ],
    });
  }

  return {
    fileSize: info.fileSize,
    signature: {
      tag: "ICONDIR",
      offset: 0,
      length: 6,
      hex: `${formatHexBytes(info.iconDirBytes)}  (${typeName} · ${m.entriesCount(info.count)})`,
      title: m.icondirTitle(typeName, info.count),
      ariaLabel: m.icondirAria,
    },
    items,
  };
}
