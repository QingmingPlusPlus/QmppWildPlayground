import type { PreviewLocale } from "../../src/types/plugin";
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
  readU16LE,
  type ReadSliceFn,
} from "./utils";

const MAX_BLOCKS = 2000;
const MAX_PALETTE_SWATCHES = 64;
const MAX_TEXT_DISPLAY = 2000;
const MAX_PREVIEW_DATA = 28;

export const GIF_EXPECTED_SIG = "47 49 46 38 39 61 (GIF89a / GIF87a)";

export function hasValidGifSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 6) return false;
  const sig = decodeAscii(bytes, 0, 6);
  return sig === "GIF87a" || sig === "GIF89a";
}

export type DecodedGifBlock =
  | {
      kind: "LSD";
      width: number;
      height: number;
      hasGct: boolean;
      colorRes: number;
      sortFlag: boolean;
      gctCount: number;
      bgColorIndex: number;
      pixelAspectRatio: number;
    }
  | {
      kind: "GCT";
      colorCount: number;
      swatches: Array<[number, number, number]>;
    }
  | {
      kind: "GCE";
      delayCs: number;
      delayMs: number;
      disposal: number;
      userInput: boolean;
      hasTransparency: boolean;
      transparentIndex: number;
    }
  | {
      kind: "APP";
      appId: string;
      loopCount: number | null;
      subBlockCount: number;
      payloadBytes: number;
      xmpText?: string;
    }
  | {
      kind: "CMT";
      text: string;
      subBlockCount: number;
      payloadBytes: number;
    }
  | {
      kind: "PTE";
      left: number;
      top: number;
      width: number;
      height: number;
      text: string;
    }
  | {
      kind: "EXT";
      label: number;
      subBlockCount: number;
      payloadBytes: number;
    }
  | {
      kind: "FRM";
      frameIndex: number;
      left: number;
      top: number;
      width: number;
      height: number;
      hasLct: boolean;
      interlaced: boolean;
      lctCount: number;
      lctSwatches: Array<[number, number, number]>;
      minCodeSize: number;
      subBlockCount: number;
      lzwPayloadBytes: number;
      lzwOffset: number;
      lzwTotalBytes: number;
    }
  | {
      kind: "END";
    };

export interface ParsedGifBlock {
  tag: string;
  isCritical: boolean;
  offset: number;
  totalSize: number;
  headerBytes: Uint8Array;
  dataPreview: Uint8Array;
  dataTotalBytes: number;
  decoded: DecodedGifBlock;
}

export interface GifSummaryMeta {
  version: "GIF87a" | "GIF89a";
  width: number;
  height: number;
  frameCount: number;
  totalDelayMs: number;
  loopCount: number | null;
  gctCount: number;
  blockCount: number;
}

export interface ParsedGifData {
  version: "GIF87a" | "GIF89a";
  signatureBytes: Uint8Array;
  blocks: ParsedGifBlock[];
  summary: GifSummaryMeta;
  truncatedAt: number | null;
  truncatedBytes: number;
  hitLimit: boolean;
}

async function readSubBlocks(
  reader: BufferedSliceReader,
  startPos: number,
  collectUpToBytes: number
): Promise<{
  end: number;
  subBlockCount: number;
  payloadBytes: number;
  collected: Uint8Array;
}> {
  let pos = startPos;
  let subBlockCount = 0;
  let payloadBytes = 0;
  const parts: Uint8Array[] = [];
  let collectedLen = 0;

  while (pos < reader.fileSize) {
    if (reader.cancelled) break;
    const subLen = await reader.readByte(pos);
    if (subLen === null) break;
    pos++;
    if (subLen === 0) break;

    subBlockCount++;
    const avail = Math.min(subLen, reader.fileSize - pos);
    payloadBytes += avail;

    if (collectedLen < collectUpToBytes && avail > 0) {
      const take = Math.min(avail, collectUpToBytes - collectedLen);
      const bytes = await reader.readBytes(pos, take);
      parts.push(bytes);
      collectedLen += bytes.length;
    }

    pos += avail;
    if (avail < subLen) break;
  }

  let collected: Uint8Array;
  if (parts.length === 0) {
    collected = new Uint8Array(0);
  } else if (parts.length === 1) {
    collected = parts[0];
  } else {
    collected = new Uint8Array(collectedLen);
    let writePos = 0;
    for (const p of parts) {
      collected.set(p, writePos);
      writePos += p.length;
    }
  }

  return {
    end: Math.min(pos, reader.fileSize),
    subBlockCount,
    payloadBytes,
    collected,
  };
}

export async function parseGifStream(
  fileSize: number,
  readSlice: ReadSliceFn,
  isCancelled: () => boolean
): Promise<StructureParseResult<ParsedGifData>> {
  if (fileSize < 13) {
    const found = fileSize > 0 ? await readSlice(0, Math.min(16, fileSize)) : new Uint8Array(0);
    return {
      ok: false,
      reason: fileSize >= 6 && !hasValidGifSignature(found) ? "invalid-signature" : "too-short",
      foundBytes: found,
    };
  }

  const reader = new BufferedSliceReader(fileSize, readSlice, isCancelled);
  const headerAndLsd = await reader.readBytes(0, 13);
  if (isCancelled()) return { ok: false, reason: "corrupt" };
  if (headerAndLsd.length < 13) {
    return { ok: false, reason: "too-short", foundBytes: headerAndLsd };
  }
  if (!hasValidGifSignature(headerAndLsd)) {
    return { ok: false, reason: "invalid-signature", foundBytes: headerAndLsd };
  }

  const version = decodeAscii(headerAndLsd, 0, 6) as "GIF87a" | "GIF89a";
  const signatureBytes = headerAndLsd.slice(0, 6);
  const lsdBytes = headerAndLsd.slice(6, 13);

  const width = readU16LE(lsdBytes, 0);
  const height = readU16LE(lsdBytes, 2);
  const packed = lsdBytes[4];
  const hasGct = (packed & 0x80) !== 0;
  const colorRes = ((packed >> 4) & 0x07) + 1;
  const sortFlag = (packed & 0x08) !== 0;
  const gctCount = hasGct ? 1 << ((packed & 0x07) + 1) : 0;
  const bgColorIndex = lsdBytes[5];
  const pixelAspectRatio = lsdBytes[6];

  const blocks: ParsedGifBlock[] = [
    {
      tag: "LSD",
      isCritical: true,
      offset: 6,
      totalSize: 7,
      headerBytes: new Uint8Array(0),
      dataPreview: lsdBytes,
      dataTotalBytes: 7,
      decoded: {
        kind: "LSD",
        width,
        height,
        hasGct,
        colorRes,
        sortFlag,
        gctCount,
        bgColorIndex,
        pixelAspectRatio,
      },
    },
  ];

  let offset = 13;
  if (hasGct) {
    const gctByteLen = gctCount * 3;
    if (offset + gctByteLen <= fileSize) {
      const gctBytes = await reader.readBytes(offset, gctByteLen);
      if (isCancelled()) return { ok: false, reason: "corrupt" };
      const swatchCount = Math.min(gctCount, MAX_PALETTE_SWATCHES, Math.floor(gctBytes.length / 3));
      const swatches: Array<[number, number, number]> = [];
      for (let i = 0; i < swatchCount; i++) {
        swatches.push([gctBytes[i * 3], gctBytes[i * 3 + 1], gctBytes[i * 3 + 2]]);
      }
      blocks.push({
        tag: "GCT",
        isCritical: true,
        offset,
        totalSize: gctByteLen,
        headerBytes: new Uint8Array(0),
        dataPreview: gctBytes.slice(0, Math.min(gctBytes.length, 24)),
        dataTotalBytes: gctByteLen,
        decoded: {
          kind: "GCT",
          colorCount: gctCount,
          swatches,
        },
      });
      offset += gctByteLen;
    } else {
      return {
        ok: true,
        fileSize,
        data: {
          version,
          signatureBytes,
          blocks,
          summary: {
            version,
            width,
            height,
            frameCount: 0,
            totalDelayMs: 0,
            loopCount: null,
            gctCount,
            blockCount: blocks.length,
          },
          truncatedAt: offset,
          truncatedBytes: fileSize - offset,
          hitLimit: false,
        },
      };
    }
  }

  let frameCount = 0;
  let totalDelayMs = 0;
  let loopCount: number | null = null;
  let truncatedAt: number | null = null;
  let truncatedBytes = 0;
  let hitLimit = false;

  while (offset < fileSize) {
    if (isCancelled()) return { ok: false, reason: "corrupt" };
    if (blocks.length >= MAX_BLOCKS) {
      hitLimit = true;
      break;
    }

    const intro = await reader.readByte(offset);
    if (intro === null) break;

    if (intro === 0x3b) {
      blocks.push({
        tag: "END",
        isCritical: true,
        offset,
        totalSize: 1,
        headerBytes: new Uint8Array([0x3b]),
        dataPreview: new Uint8Array(0),
        dataTotalBytes: 0,
        decoded: { kind: "END" },
      });
      offset += 1;
      break;
    }

    if (intro === 0x21 && offset + 2 < fileSize) {
      const label = await reader.readByte(offset + 1);
      if (label === null) break;

      // Graphic Control Extension (0x21 0xF9)
      if (label === 0xf9) {
        if (offset + 8 > fileSize) {
          truncatedAt = offset;
          truncatedBytes = fileSize - offset;
          break;
        }
        const gce = await reader.readBytes(offset, 8);
        const blockSize = gce[2];
        const totalSize = blockSize === 4 ? 8 : Math.min(fileSize - offset, 3 + blockSize + 1);
        const gcePacked = gce[3];
        const delayCs = readU16LE(gce, 4);
        const delayMs = delayCs * 10;
        totalDelayMs += delayMs;
        const disposal = (gcePacked >> 2) & 0x07;
        const userInput = (gcePacked & 0x02) !== 0;
        const hasTransparency = (gcePacked & 0x01) !== 0;
        const transparentIndex = gce[6];

        blocks.push({
          tag: "GCE",
          isCritical: false,
          offset,
          totalSize,
          headerBytes: gce.slice(0, 2),
          dataPreview: gce.slice(2, Math.min(gce.length, totalSize)),
          dataTotalBytes: Math.max(0, totalSize - 2),
          decoded: {
            kind: "GCE",
            delayCs,
            delayMs,
            disposal,
            userInput,
            hasTransparency,
            transparentIndex,
          },
        });
        offset += totalSize;
        continue;
      }

      // Application Extension (0x21 0xFF)
      if (label === 0xff) {
        const appLen = (await reader.readByte(offset + 2)) ?? 0;
        const appIdStart = offset + 3;
        const appIdEnd = Math.min(fileSize, appIdStart + appLen);
        const appIdBytes = await reader.readBytes(appIdStart, appIdEnd - appIdStart);
        const appId = decodeAscii(appIdBytes).replace(/\0+$/g, "").trim();

        const isXmp = appId.startsWith("XMP Data");
        const sub = await readSubBlocks(reader, appIdEnd, isXmp ? 4096 : 64);
        let thisLoopCount: number | null = null;
        if (
          (appId.startsWith("NETSCAPE") || appId.startsWith("ANIMEXTS")) &&
          sub.collected.length >= 3 &&
          sub.collected[0] === 0x01
        ) {
          thisLoopCount = readU16LE(sub.collected, 1);
          if (loopCount === null) loopCount = thisLoopCount;
        }

        const xmpText =
          isXmp && sub.collected.length > 0
            ? clipText(decodeUtf8(sub.collected).replace(/\0+$/g, "").trim(), MAX_TEXT_DISPLAY)
            : undefined;

        const totalSize = Math.max(3, sub.end - offset);
        const preview = await reader.readBytes(
          offset + 2,
          Math.min(MAX_PREVIEW_DATA, Math.max(0, totalSize - 2))
        );

        blocks.push({
          tag: "APP",
          isCritical: false,
          offset,
          totalSize,
          headerBytes: new Uint8Array([0x21, 0xff]),
          dataPreview: preview,
          dataTotalBytes: Math.max(0, totalSize - 2),
          decoded: {
            kind: "APP",
            appId: appId || "(unknown)",
            loopCount: thisLoopCount,
            subBlockCount: sub.subBlockCount,
            payloadBytes: sub.payloadBytes,
            xmpText,
          },
        });
        offset = sub.end;
        continue;
      }

      // Comment Extension (0x21 0xFE)
      if (label === 0xfe) {
        const sub = await readSubBlocks(reader, offset + 2, 4096);
        const text = clipText(
          decodeUtf8(sub.collected).replace(/\0+$/g, ""),
          MAX_TEXT_DISPLAY
        );
        const totalSize = Math.max(2, sub.end - offset);
        const preview = await reader.readBytes(
          offset + 2,
          Math.min(MAX_PREVIEW_DATA, Math.max(0, totalSize - 2))
        );

        blocks.push({
          tag: "CMT",
          isCritical: false,
          offset,
          totalSize,
          headerBytes: new Uint8Array([0x21, 0xfe]),
          dataPreview: preview,
          dataTotalBytes: Math.max(0, totalSize - 2),
          decoded: {
            kind: "CMT",
            text,
            subBlockCount: sub.subBlockCount,
            payloadBytes: sub.payloadBytes,
          },
        });
        offset = sub.end;
        continue;
      }

      // Plain Text Extension (0x21 0x01)
      if (label === 0x01 && offset + 15 <= fileSize) {
        const hdr = await reader.readBytes(offset + 2, 13);
        const blkLen = hdr[0];
        const sub = await readSubBlocks(reader, offset + 3 + blkLen, 2048);
        const text = clipText(decodeUtf8(sub.collected).replace(/\0+$/g, ""), MAX_TEXT_DISPLAY);
        const totalSize = Math.max(2, sub.end - offset);
        const preview = await reader.readBytes(
          offset + 2,
          Math.min(MAX_PREVIEW_DATA, Math.max(0, totalSize - 2))
        );

        blocks.push({
          tag: "PTE",
          isCritical: false,
          offset,
          totalSize,
          headerBytes: new Uint8Array([0x21, 0x01]),
          dataPreview: preview,
          dataTotalBytes: Math.max(0, totalSize - 2),
          decoded: {
            kind: "PTE",
            left: readU16LE(hdr, 1),
            top: readU16LE(hdr, 3),
            width: readU16LE(hdr, 5),
            height: readU16LE(hdr, 7),
            text,
          },
        });
        offset = sub.end;
        continue;
      }

      // Generic Extension
      const sub = await readSubBlocks(reader, offset + 2, 0);
      const totalSize = Math.max(2, sub.end - offset);
      const preview = await reader.readBytes(
        offset + 2,
        Math.min(MAX_PREVIEW_DATA, Math.max(0, totalSize - 2))
      );

      blocks.push({
        tag: "EXT",
        isCritical: false,
        offset,
        totalSize,
        headerBytes: new Uint8Array([0x21, label]),
        dataPreview: preview,
        dataTotalBytes: Math.max(0, totalSize - 2),
        decoded: {
          kind: "EXT",
          label,
          subBlockCount: sub.subBlockCount,
          payloadBytes: sub.payloadBytes,
        },
      });
      offset = sub.end;
      continue;
    }

    // Image Descriptor (0x2C)
    if (intro === 0x2c) {
      if (offset + 10 > fileSize) {
        truncatedAt = offset;
        truncatedBytes = fileSize - offset;
        break;
      }
      frameCount++;
      const desc = await reader.readBytes(offset, 10);
      const left = readU16LE(desc, 1);
      const top = readU16LE(desc, 3);
      const fw = readU16LE(desc, 5);
      const fh = readU16LE(desc, 7);
      const fPacked = desc[9];
      const hasLct = (fPacked & 0x80) !== 0;
      const interlaced = (fPacked & 0x40) !== 0;
      const lctCount = hasLct ? 1 << ((fPacked & 0x07) + 1) : 0;
      const lctByteLen = lctCount * 3;
      const lctSwatches: Array<[number, number, number]> = [];

      if (hasLct && offset + 10 + lctByteLen <= fileSize) {
        const lctBytes = await reader.readBytes(offset + 10, lctByteLen);
        const swatchCount = Math.min(lctCount, MAX_PALETTE_SWATCHES, Math.floor(lctBytes.length / 3));
        for (let i = 0; i < swatchCount; i++) {
          lctSwatches.push([lctBytes[i * 3], lctBytes[i * 3 + 1], lctBytes[i * 3 + 2]]);
        }
      }

      const lzwStart = offset + 10 + lctByteLen;
      if (lzwStart >= fileSize) {
        truncatedAt = offset;
        truncatedBytes = fileSize - offset;
        break;
      }

      const minCodeSize = (await reader.readByte(lzwStart)) ?? 0;
      const sub = await readSubBlocks(reader, lzwStart + 1, 0);
      const totalSize = Math.max(10, sub.end - offset);
      const lzwTotalBytes = Math.max(0, sub.end - lzwStart);
      const lzwPreview = await reader.readBytes(
        lzwStart,
        Math.min(MAX_PREVIEW_DATA, lzwTotalBytes)
      );

      blocks.push({
        tag: `FRM #${frameCount}`,
        isCritical: true,
        offset,
        totalSize,
        headerBytes: desc,
        dataPreview: lzwPreview,
        dataTotalBytes: lzwTotalBytes,
        decoded: {
          kind: "FRM",
          frameIndex: frameCount,
          left,
          top,
          width: fw,
          height: fh,
          hasLct,
          interlaced,
          lctCount,
          lctSwatches,
          minCodeSize,
          subBlockCount: sub.subBlockCount,
          lzwPayloadBytes: sub.payloadBytes,
          lzwOffset: lzwStart,
          lzwTotalBytes,
        },
      });
      offset = sub.end;
      continue;
    }

    // Unknown trailing bytes
    truncatedAt = offset;
    truncatedBytes = fileSize - offset;
    break;
  }

  return {
    ok: true,
    fileSize,
    data: {
      version,
      signatureBytes,
      blocks,
      summary: {
        version,
        width,
        height,
        frameCount,
        totalDelayMs,
        loopCount,
        gctCount,
        blockCount: blocks.length,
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

interface GifLabels {
  barMapAria: string;
  sigTitle: (ver: string) => string;
  sigAria: string;
  canvas: string;
  colorRes: string;
  globalColorTable: string;
  bgColorIndex: string;
  aspectRatio: string;
  aspectDefault: string;
  sortFlag: string;
  yes: string;
  no: string;
  none: string;
  paletteEntries: string;
  tableSize: string;
  paletteAria: string;
  frameDelay: string;
  disposalMethod: string;
  disposals: Record<number, string>;
  userInput: string;
  transparentIndex: string;
  disabled: string;
  application: string;
  loopCount: string;
  loopInfinite: string;
  subBlocks: string;
  payloadBytes: string;
  comment: string;
  xmpData: string;
  frameRect: string;
  interlace: string;
  interlaced: string;
  sequential: string;
  localColorTable: string;
  usesGlobal: string;
  lzwMinCode: string;
  lzwPayload: string;
  trailerSummary: string;
  markerByte: string;
  extLabel: string;
  lsdColors: (n: number) => string;
  lsdNoGct: string;
  gctSummary: (n: number) => string;
  gceSummary: (ms: number, disp: number) => string;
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
}

const GIF_I18N: Record<PreviewLocale, GifLabels> = {
  en: {
    barMapAria: "GIF Block Byte Map",
    sigTitle: (v) => `${v} Header (6 B)`,
    sigAria: "Locate GIF Header Signature",
    canvas: "Logical Canvas",
    colorRes: "Color Resolution",
    globalColorTable: "Global Color Table",
    bgColorIndex: "Bg Color Index",
    aspectRatio: "Pixel Aspect Ratio",
    aspectDefault: "1:1 (Default)",
    sortFlag: "Sorted",
    yes: "Yes",
    no: "No",
    none: "None",
    paletteEntries: "Palette Entries",
    tableSize: "Table Size",
    paletteAria: "GIF color palette swatches",
    frameDelay: "Frame Delay",
    disposalMethod: "Disposal Method",
    disposals: {
      0: "0 (Unspecified)",
      1: "1 (Do not dispose)",
      2: "2 (Restore background)",
      3: "3 (Restore previous)",
    },
    userInput: "User Input Flag",
    transparentIndex: "Transparent Index",
    disabled: "Disabled",
    application: "Application",
    loopCount: "Loop Count",
    loopInfinite: "Infinite (0)",
    subBlocks: "Sub-blocks",
    payloadBytes: "Payload",
    comment: "Comment",
    xmpData: "XMP XML",
    frameRect: "Frame Rect",
    interlace: "Scan Mode",
    interlaced: "Interlaced (4-pass)",
    sequential: "Sequential",
    localColorTable: "Local Color Table",
    usesGlobal: "Uses Global",
    lzwMinCode: "LZW Min Code",
    lzwPayload: "LZW Data",
    trailerSummary: "GIF Trailer (0x3B)",
    markerByte: "Byte",
    extLabel: "Extension Label",
    lsdColors: (n) => `${n} colors`,
    lsdNoGct: "No GCT",
    gctSummary: (n) => `Global Color Table (${n} RGB entries)`,
    gceSummary: (ms, d) => `Delay ${ms} ms · Disposal #${d}`,
    truncatedTrailing: (b) => `Trailing or truncated data (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `Stopped after ${n.toLocaleString("en-US")} blocks`,
    loading: "Parsing GIF blocks…",
    invalidSigTitle: "Invalid GIF signature",
    tooShortTitle: "File too short to be a GIF",
    corruptTitle: "Corrupted or truncated GIF stream",
    readFailedTitle: "Failed to read GIF data",
    expectedMagicLabel: "Expected Header",
    actualBytesLabel: "Actual Leading Bytes",
    locateInHex: "Locate in Hex",
    inspectInHex: "Inspect in Hex",
  },
  "zh-CN": {
    barMapAria: "GIF 数据块字节分布",
    sigTitle: (v) => `${v} 文件头 (6 B)`,
    sigAria: "定位 GIF 文件头签名",
    canvas: "逻辑画布尺寸",
    colorRes: "色彩精度",
    globalColorTable: "全局调色板",
    bgColorIndex: "背景色索引",
    aspectRatio: "像素宽高比",
    aspectDefault: "1:1 (默认)",
    sortFlag: "按重要度排序",
    yes: "是",
    no: "否",
    none: "无",
    paletteEntries: "颜色数量",
    tableSize: "占用字节",
    paletteAria: "GIF 调色板色块预览",
    frameDelay: "帧间隔",
    disposalMethod: "帧处置方式",
    disposals: {
      0: "0 (未指定)",
      1: "1 (保留当前帧)",
      2: "2 (恢复背景色)",
      3: "3 (恢复上一帧)",
    },
    userInput: "等待用户输入",
    transparentIndex: "透明色索引",
    disabled: "未启用",
    application: "应用扩展标识",
    loopCount: "循环次数",
    loopInfinite: "无限循环 (0)",
    subBlocks: "子块数",
    payloadBytes: "负载字节",
    comment: "注释文本",
    xmpData: "XMP XML",
    frameRect: "帧区域",
    interlace: "扫描方式",
    interlaced: "隔行交错 (4-pass)",
    sequential: "顺序扫描",
    localColorTable: "局部色表",
    usesGlobal: "复用全局表",
    lzwMinCode: "LZW 最小码宽",
    lzwPayload: "LZW 压缩负载",
    trailerSummary: "GIF 数据流结束符 (0x3B)",
    markerByte: "标记字节",
    extLabel: "扩展标签",
    lsdColors: (n) => `${n} 色全局表`,
    lsdNoGct: "无全局色表",
    gctSummary: (n) => `全局调色板 (${n} 组 RGB 色值)`,
    gceSummary: (ms, d) => `帧延迟 ${ms} ms · 处置方式 #${d}`,
    truncatedTrailing: (b) => `末尾存在未解析或截断数据 (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `已达解析上限 (${n.toLocaleString("en-US")} 个数据块)`,
    loading: "正在解析 GIF 数据块…",
    invalidSigTitle: "无效的 GIF 文件签名",
    tooShortTitle: "文件长度不足，非有效 GIF",
    corruptTitle: "GIF 数据流损坏或已截断",
    readFailedTitle: "读取 GIF 数据失败",
    expectedMagicLabel: "期望文件头",
    actualBytesLabel: "实际起始字节",
    locateInHex: "在 Hex 中定位",
    inspectInHex: "在 Hex 中查看",
  },
  "zh-TW": {
    barMapAria: "GIF 資料區塊位元組分布",
    sigTitle: (v) => `${v} 檔案頭 (6 B)`,
    sigAria: "定位 GIF 檔案頭簽章",
    canvas: "邏輯畫布尺寸",
    colorRes: "色彩精度",
    globalColorTable: "全域調色盤",
    bgColorIndex: "背景色索引",
    aspectRatio: "像素長寬比",
    aspectDefault: "1:1 (預設)",
    sortFlag: "已排序",
    yes: "是",
    no: "否",
    none: "無",
    paletteEntries: "顏色數量",
    tableSize: "佔用位元組",
    paletteAria: "GIF 調色盤色塊預覽",
    frameDelay: "影格延遲",
    disposalMethod: "影格處置方式",
    disposals: {
      0: "0 (未指定)",
      1: "1 (保留目前影格)",
      2: "2 (還原背景色)",
      3: "3 (還原前一影格)",
    },
    userInput: "等待使用者輸入",
    transparentIndex: "透明色索引",
    disabled: "未啟用",
    application: "應用擴充識別",
    loopCount: "循環次數",
    loopInfinite: "無限循環 (0)",
    subBlocks: "子區塊數",
    payloadBytes: "負載位元組",
    comment: "註解文字",
    xmpData: "XMP XML",
    frameRect: "影格區域",
    interlace: "掃描方式",
    interlaced: "交錯掃描 (4-pass)",
    sequential: "循序掃描",
    localColorTable: "區域色表",
    usesGlobal: "沿用全域表",
    lzwMinCode: "LZW 最小碼寬",
    lzwPayload: "LZW 壓縮負載",
    trailerSummary: "GIF 資料流結束符 (0x3B)",
    markerByte: "標記位元組",
    extLabel: "擴充標籤",
    lsdColors: (n) => `${n} 色全域表`,
    lsdNoGct: "無全域色表",
    gctSummary: (n) => `全域調色盤 (${n} 組 RGB 色值)`,
    gceSummary: (ms, d) => `影格延遲 ${ms} ms · 處置方式 #${d}`,
    truncatedTrailing: (b) => `尾端存在未解析或截斷資料 (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `已達解析上限 (${n.toLocaleString("en-US")} 個資料區塊)`,
    loading: "正在解析 GIF 資料區塊…",
    invalidSigTitle: "無效的 GIF 檔案簽章",
    tooShortTitle: "檔案長度不足，非有效 GIF",
    corruptTitle: "GIF 資料流毀損或已截斷",
    readFailedTitle: "讀取 GIF 資料失敗",
    expectedMagicLabel: "預期檔案頭",
    actualBytesLabel: "實際起始位元組",
    locateInHex: "在 Hex 中定位",
    inspectInHex: "在 Hex 中檢視",
  },
};

export function getGifStructureLabels(locale: PreviewLocale) {
  return GIF_I18N[locale] ?? GIF_I18N.en;
}

export function buildGifStructureView(
  data: ParsedGifData,
  fileSize: number,
  locale: PreviewLocale
): StructureViewModel {
  const m = getGifStructureLabels(locale);

  const items: StructureItemView[] = data.blocks.map((blk) => {
    const fields: StructureFieldView[] = [];
    const rawParts: StructureRawPartView[] = [];
    let summary = "";
    let swatches: StructureItemView["swatches"];

    const d = blk.decoded;
    if (d.kind === "LSD") {
      const aspect =
        d.pixelAspectRatio === 0
          ? m.aspectDefault
          : `${((d.pixelAspectRatio + 15) / 64).toFixed(2)} (raw ${d.pixelAspectRatio})`;
      summary = `${d.width} × ${d.height} · ${d.hasGct ? m.lsdColors(d.gctCount) : m.lsdNoGct}`;
      fields.push(
        { label: m.canvas, value: `${d.width} × ${d.height} px` },
        { label: m.colorRes, value: `${d.colorRes}-bit` },
        {
          label: m.globalColorTable,
          value: d.hasGct ? `${d.gctCount} (${d.gctCount * 3} B)` : m.none,
        },
        { label: m.bgColorIndex, value: String(d.bgColorIndex) },
        { label: m.aspectRatio, value: aspect },
        { label: m.sortFlag, value: d.sortFlag ? m.yes : m.no }
      );
      rawParts.push({
        cls: "data",
        title: "Logical Screen Descriptor (7 B)",
        hex: formatHexBytes(blk.dataPreview),
      });
    } else if (d.kind === "GCT") {
      summary = m.gctSummary(d.colorCount);
      fields.push(
        { label: m.paletteEntries, value: String(d.colorCount) },
        { label: m.tableSize, value: `${(d.colorCount * 3).toLocaleString("en-US")} B` }
      );
      if (d.swatches.length > 0) {
        swatches = {
          colors: d.swatches,
          totalCount: d.colorCount,
          ariaLabel: m.paletteAria,
          showIndexChips: d.colorCount <= 32,
        };
      }
      rawParts.push({
        cls: "data",
        title: `RGB Palette (${blk.dataTotalBytes} B)`,
        hex: formatHexPreview(blk.dataPreview, blk.dataTotalBytes),
      });
    } else if (d.kind === "GCE") {
      summary = m.gceSummary(d.delayMs, d.disposal);
      fields.push(
        { label: m.frameDelay, value: `${d.delayMs} ms (${d.delayCs} cs)` },
        { label: m.disposalMethod, value: m.disposals[d.disposal] ?? String(d.disposal) },
        {
          label: m.transparentIndex,
          value: d.hasTransparency ? String(d.transparentIndex) : m.disabled,
        },
        { label: m.userInput, value: d.userInput ? m.yes : m.no }
      );
      rawParts.push(
        { cls: "type", title: "Extension (2 B)", hex: formatHexBytes(blk.headerBytes) },
        { cls: "data", title: "GCE Payload", hex: formatHexBytes(blk.dataPreview) }
      );
    } else if (d.kind === "APP") {
      const loopTag =
        d.loopCount === 0
          ? ` · ${m.loopInfinite}`
          : d.loopCount !== null
            ? ` · ${d.loopCount}×`
            : "";
      summary = `${d.appId}${loopTag}`;
      fields.push({ label: m.application, value: d.appId });
      if (d.loopCount !== null) {
        fields.push({
          label: m.loopCount,
          value: d.loopCount === 0 ? m.loopInfinite : String(d.loopCount),
        });
      }
      fields.push(
        { label: m.subBlocks, value: String(d.subBlockCount) },
        { label: m.payloadBytes, value: `${d.payloadBytes.toLocaleString("en-US")} B` }
      );
      if (d.xmpText) {
        fields.push({ label: m.xmpData, value: d.xmpText, wide: true });
      }
      rawParts.push(
        { cls: "type", title: "App Extension (2 B)", hex: formatHexBytes(blk.headerBytes) },
        {
          cls: "data",
          title: `Payload (${blk.dataTotalBytes} B)`,
          hex: formatHexPreview(blk.dataPreview, blk.dataTotalBytes),
        }
      );
    } else if (d.kind === "CMT") {
      summary = clipText(d.text, 64) || "(empty)";
      fields.push(
        { label: m.comment, value: d.text, wide: true },
        { label: m.subBlocks, value: String(d.subBlockCount) },
        { label: m.payloadBytes, value: `${d.payloadBytes.toLocaleString("en-US")} B` }
      );
      rawParts.push(
        { cls: "type", title: "Comment Extension (2 B)", hex: formatHexBytes(blk.headerBytes) },
        {
          cls: "data",
          title: `Comment Sub-blocks (${blk.dataTotalBytes} B)`,
          hex: formatHexPreview(blk.dataPreview, blk.dataTotalBytes),
        }
      );
    } else if (d.kind === "PTE") {
      summary = `${d.width} × ${d.height} @ (${d.left},${d.top})${d.text ? ` · ${clipText(d.text, 40)}` : ""}`;
      fields.push(
        { label: m.frameRect, value: `${d.width} × ${d.height} @ (${d.left}, ${d.top})` },
        { label: m.comment, value: d.text || "(empty)", wide: true }
      );
      rawParts.push(
        { cls: "type", title: "Plain Text Extension (2 B)", hex: formatHexBytes(blk.headerBytes) },
        {
          cls: "data",
          title: `Payload (${blk.dataTotalBytes} B)`,
          hex: formatHexPreview(blk.dataPreview, blk.dataTotalBytes),
        }
      );
    } else if (d.kind === "EXT") {
      const hexLbl = `0x${d.label.toString(16).toUpperCase().padStart(2, "0")}`;
      summary = `Extension ${hexLbl} (${formatCompactBytes(d.payloadBytes)})`;
      fields.push(
        { label: m.extLabel, value: hexLbl },
        { label: m.subBlocks, value: String(d.subBlockCount) },
        { label: m.payloadBytes, value: `${d.payloadBytes.toLocaleString("en-US")} B` }
      );
      rawParts.push(
        { cls: "type", title: "Extension (2 B)", hex: formatHexBytes(blk.headerBytes) },
        {
          cls: "data",
          title: `Payload (${blk.dataTotalBytes} B)`,
          hex: formatHexPreview(blk.dataPreview, blk.dataTotalBytes),
        }
      );
    } else if (d.kind === "FRM") {
      summary = `${d.width} × ${d.height} @ (${d.left},${d.top}) · LZW ${formatCompactBytes(d.lzwPayloadBytes)}`;
      fields.push(
        { label: m.frameRect, value: `${d.width} × ${d.height} @ (${d.left}, ${d.top})` },
        { label: m.interlace, value: d.interlaced ? m.interlaced : m.sequential },
        {
          label: m.localColorTable,
          value: d.hasLct ? `${d.lctCount} (${d.lctCount * 3} B)` : m.usesGlobal,
        },
        { label: m.lzwMinCode, value: `${d.minCodeSize}-bit` },
        { label: m.subBlocks, value: String(d.subBlockCount) },
        { label: m.lzwPayload, value: `${d.lzwPayloadBytes.toLocaleString("en-US")} B` }
      );
      if (d.hasLct && d.lctSwatches.length > 0) {
        swatches = {
          colors: d.lctSwatches,
          totalCount: d.lctCount,
          ariaLabel: m.paletteAria,
          showIndexChips: d.lctCount <= 32,
        };
      }
      rawParts.push(
        { cls: "type", title: "Image Descriptor (10 B)", hex: formatHexBytes(blk.headerBytes) },
        {
          cls: "data",
          title: `LZW Data (${blk.dataTotalBytes.toLocaleString("en-US")} B)`,
          hex: formatHexPreview(blk.dataPreview, blk.dataTotalBytes),
        }
      );
    } else if (d.kind === "END") {
      summary = m.trailerSummary;
      fields.push({ label: m.markerByte, value: "0x3B" });
      rawParts.push({ cls: "type", title: "Trailer (1 B)", hex: "3B" });
    }

    return {
      tag: blk.tag,
      isCritical: blk.isCritical,
      offset: blk.offset,
      totalSize: blk.totalSize,
      summary,
      fields,
      swatches,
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
            summary: m.limitReached(data.blocks.length),
          }
        : undefined;

  return {
    barMapAria: m.barMapAria,
    signature: {
      tag: "SIG",
      offset: 0,
      length: 6,
      hex: `${formatHexBytes(data.signatureBytes)} (${data.version})`,
      title: m.sigTitle(data.version),
      ariaLabel: m.sigAria,
    },
    items,
    warning,
  };
}
