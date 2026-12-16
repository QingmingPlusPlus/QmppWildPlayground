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
  readU16LE,
  readU24LE,
  readU32BE,
  readU32LE,
  toHexColor,
  type ReadSliceFn,
} from "./utils";

const MAX_CHUNKS = 2000;
const MAX_METADATA_READ = 256 * 1024; // 256 KB cap for EXIF/XMP/ICCP text/tag decode
const MAX_PREVIEW_DATA = 32;
const MAX_TEXT_DISPLAY = 2000;

export const WEBP_EXPECTED_SIG = "52 49 46 46 ?? ?? ?? ?? 57 45 50 50 (RIFF....WEBP)";

export function hasValidWebpSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

export type DecodedWebpChunk =
  | {
      kind: "VP8X";
      flags: number;
      hasIccp: boolean;
      hasAlpha: boolean;
      hasExif: boolean;
      hasXmp: boolean;
      hasAnimation: boolean;
      width: number;
      height: number;
    }
  | {
      kind: "VP8";
      isKeyframe: boolean;
      version: number;
      showFrame: boolean;
      width: number;
      height: number;
      horizScale: number;
      vertScale: number;
    }
  | {
      kind: "VP8L";
      width: number;
      height: number;
      hasAlpha: boolean;
      version: number;
    }
  | {
      kind: "ALPH";
      preprocessing: number;
      filtering: number;
      compression: number;
      payloadBytes: number;
    }
  | {
      kind: "ANIM";
      bgR: number;
      bgG: number;
      bgB: number;
      bgA: number;
      loopCount: number;
    }
  | {
      kind: "ANMF";
      frameIndex: number;
      x: number;
      y: number;
      width: number;
      height: number;
      durationMs: number;
      blending: "alpha" | "none";
      disposal: "none" | "background";
      subChunks: string[];
    }
  | {
      kind: "ICCP";
      profileBytes: number;
      colorSpace?: string;
      pcs?: string;
      profileClass?: string;
    }
  | {
      kind: "EXIF";
      exif: ParsedExifInfo | null;
      payloadBytes: number;
    }
  | {
      kind: "XMP";
      xml: string;
    }
  | {
      kind: "generic";
      payloadBytes: number;
    };

export interface ParsedWebpChunk {
  fourcc: string;
  tag: string;
  isCritical: boolean;
  offset: number;
  length: number;
  paddedSize: number;
  hasPadByte: boolean;
  fourccBytes: Uint8Array;
  lenBytes: Uint8Array;
  dataPreview: Uint8Array;
  decoded: DecodedWebpChunk;
}

export interface WebpSummaryMeta {
  width: number;
  height: number;
  mode: "VP8" | "VP8L" | "VP8X" | "WebP";
  codec: "VP8" | "VP8L" | null;
  hasAlpha: boolean;
  isAnimated: boolean;
  frameCount: number;
  loopCount: number | null;
  chunkCount: number;
}

export interface ParsedWebpData {
  riffHeaderBytes: Uint8Array;
  riffDeclaredSize: number;
  chunks: ParsedWebpChunk[];
  summary: WebpSummaryMeta;
  truncatedAt: number | null;
  truncatedBytes: number;
  hitLimit: boolean;
}

const CRITICAL_FOURCCS = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF"]);
const FULL_META_FOURCCS = new Set(["VP8X", "ANIM", "ICCP", "EXIF", "XMP "]);

export async function parseWebpStream(
  fileSize: number,
  readSlice: ReadSliceFn,
  isCancelled: () => boolean
): Promise<StructureParseResult<ParsedWebpData>> {
  if (fileSize < 12) {
    const found = fileSize > 0 ? await readSlice(0, fileSize) : new Uint8Array(0);
    return { ok: false, reason: "too-short", foundBytes: found };
  }

  const reader = new BufferedSliceReader(fileSize, readSlice, isCancelled);
  const riffHeader = await reader.readBytes(0, 12);
  if (isCancelled()) return { ok: false, reason: "corrupt" };
  if (riffHeader.length < 12) {
    return { ok: false, reason: "too-short", foundBytes: riffHeader };
  }
  if (!hasValidWebpSignature(riffHeader)) {
    return { ok: false, reason: "invalid-signature", foundBytes: riffHeader };
  }

  const riffDeclaredSize = readU32LE(riffHeader, 4);
  const chunks: ParsedWebpChunk[] = [];
  let offset = 12;
  let width = 0;
  let height = 0;
  let mode: WebpSummaryMeta["mode"] = "WebP";
  let codec: WebpSummaryMeta["codec"] = null;
  let hasAlpha = false;
  let isAnimated = false;
  let frameCount = 0;
  let loopCount: number | null = null;
  let truncatedAt: number | null = null;
  let truncatedBytes = 0;
  let hitLimit = false;

  while (offset + 8 <= fileSize) {
    if (isCancelled()) return { ok: false, reason: "corrupt" };
    if (chunks.length >= MAX_CHUNKS) {
      hitLimit = true;
      break;
    }

    const hdr = await reader.readBytes(offset, 8);
    if (hdr.length < 8) {
      truncatedAt = offset;
      truncatedBytes = fileSize - offset;
      break;
    }

    const fourccBytes = hdr.slice(0, 4);
    const lenBytes = hdr.slice(4, 8);
    const fourcc = decodeAscii(fourccBytes, 0, 4);
    const length = readU32LE(lenBytes, 0);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const hasPadByte = (length & 1) === 1;
    const paddedSize = 8 + length + (hasPadByte ? 1 : 0);

    if (dataEnd > fileSize) {
      truncatedAt = offset;
      truncatedBytes = fileSize - offset;
      break;
    }

    const wantFullMeta = FULL_META_FOURCCS.has(fourcc) && length <= MAX_METADATA_READ;
    const readLen = wantFullMeta ? length : Math.min(length, 64);
    const sample = readLen > 0 ? await reader.readBytes(dataStart, readLen) : new Uint8Array(0);
    if (isCancelled()) return { ok: false, reason: "corrupt" };

    const dataPreview = sample.slice(0, Math.min(sample.length, MAX_PREVIEW_DATA));
    let decoded: DecodedWebpChunk = { kind: "generic", payloadBytes: length };

    if (fourcc === "VP8X" && sample.length >= 10) {
      const flags = sample[0];
      const hasIccp = (flags & 0x20) !== 0;
      const alphaFlag = (flags & 0x10) !== 0;
      const hasExif = (flags & 0x08) !== 0;
      const hasXmp = (flags & 0x04) !== 0;
      const animFlag = (flags & 0x02) !== 0;
      const w = readU24LE(sample, 4) + 1;
      const h = readU24LE(sample, 7) + 1;
      width = w;
      height = h;
      mode = "VP8X";
      if (alphaFlag) hasAlpha = true;
      if (animFlag) isAnimated = true;
      decoded = {
        kind: "VP8X",
        flags,
        hasIccp,
        hasAlpha: alphaFlag,
        hasExif,
        hasXmp,
        hasAnimation: animFlag,
        width: w,
        height: h,
      };
    } else if (fourcc === "VP8 " && sample.length >= 10) {
      const frameTag = sample[0] | (sample[1] << 8) | (sample[2] << 16);
      const isKeyframe = (frameTag & 1) === 0;
      const version = (frameTag >> 1) & 0x07;
      const showFrame = ((frameTag >> 4) & 1) === 1;
      let w = 0;
      let h = 0;
      let horizScale = 0;
      let vertScale = 0;
      if (isKeyframe && sample[3] === 0x9d && sample[4] === 0x01 && sample[5] === 0x2a) {
        const rawW = readU16LE(sample, 6);
        const rawH = readU16LE(sample, 8);
        w = rawW & 0x3fff;
        horizScale = (rawW >> 14) & 0x03;
        h = rawH & 0x3fff;
        vertScale = (rawH >> 14) & 0x03;
      }
      if (!width && w > 0) width = w;
      if (!height && h > 0) height = h;
      if (mode === "WebP") mode = "VP8";
      codec = "VP8";
      decoded = {
        kind: "VP8",
        isKeyframe,
        version,
        showFrame,
        width: w,
        height: h,
        horizScale,
        vertScale,
      };
    } else if (fourcc === "VP8L" && sample.length >= 5 && sample[0] === 0x2f) {
      const bits = readU32LE(sample, 1);
      const w = (bits & 0x3fff) + 1;
      const h = ((bits >>> 14) & 0x3fff) + 1;
      const alpha = ((bits >>> 28) & 1) === 1;
      const version = (bits >>> 29) & 0x07;
      if (!width) width = w;
      if (!height) height = h;
      if (alpha) hasAlpha = true;
      if (mode === "WebP") mode = "VP8L";
      codec = "VP8L";
      decoded = {
        kind: "VP8L",
        width: w,
        height: h,
        hasAlpha: alpha,
        version,
      };
    } else if (fourcc === "ALPH" && sample.length >= 1) {
      hasAlpha = true;
      const b0 = sample[0];
      decoded = {
        kind: "ALPH",
        preprocessing: (b0 >> 4) & 0x03,
        filtering: (b0 >> 2) & 0x03,
        compression: b0 & 0x03,
        payloadBytes: Math.max(0, length - 1),
      };
    } else if (fourcc === "ANIM" && sample.length >= 6) {
      isAnimated = true;
      // WebP ANIM background color is stored in BGRA byte order
      const bgB = sample[0];
      const bgG = sample[1];
      const bgR = sample[2];
      const bgA = sample[3];
      loopCount = readU16LE(sample, 4);
      decoded = {
        kind: "ANIM",
        bgR,
        bgG,
        bgB,
        bgA,
        loopCount,
      };
    } else if (fourcc === "ANMF" && sample.length >= 16) {
      isAnimated = true;
      frameCount++;
      const x = readU24LE(sample, 0) * 2;
      const y = readU24LE(sample, 3) * 2;
      const fw = readU24LE(sample, 6) + 1;
      const fh = readU24LE(sample, 9) + 1;
      const durationMs = readU24LE(sample, 12);
      const flags = sample[15];
      const blending: "alpha" | "none" = (flags & 0x02) === 0 ? "alpha" : "none";
      const disposal: "none" | "background" = (flags & 0x01) === 1 ? "background" : "none";

      // Inspect sub-chunk FourCCs inside ANMF payload
      const subChunks: string[] = [];
      let subPos = dataStart + 16;
      const subEnd = dataEnd;
      let subGuard = 0;
      while (subPos + 8 <= subEnd && subGuard < 16) {
        subGuard++;
        const subHdr = await reader.readBytes(subPos, 8);
        if (subHdr.length < 8) break;
        const subTag = decodeAscii(subHdr, 0, 4);
        const subLen = readU32LE(subHdr, 4);
        subChunks.push(subTag.trim());
        if (subTag === "ALPH") hasAlpha = true;
        if (subTag === "VP8 " && !codec) codec = "VP8";
        if (subTag === "VP8L" && !codec) codec = "VP8L";
        subPos += 8 + subLen + (subLen & 1);
      }

      decoded = {
        kind: "ANMF",
        frameIndex: frameCount,
        x,
        y,
        width: fw,
        height: fh,
        durationMs,
        blending,
        disposal,
        subChunks,
      };
    } else if (fourcc === "ICCP") {
      let profileBytes = length;
      let profileClass: string | undefined;
      let colorSpace: string | undefined;
      let pcs: string | undefined;
      if (sample.length >= 24) {
        profileBytes = readU32BE(sample, 0);
        profileClass = decodeAscii(sample, 12, 4).trim();
        colorSpace = decodeAscii(sample, 16, 4).trim();
        pcs = decodeAscii(sample, 20, 4).trim();
      }
      decoded = {
        kind: "ICCP",
        profileBytes,
        colorSpace,
        pcs,
        profileClass,
      };
    } else if (fourcc === "EXIF") {
      decoded = {
        kind: "EXIF",
        exif: wantFullMeta ? parseExifTiff(sample) : null,
        payloadBytes: length,
      };
    } else if (fourcc === "XMP ") {
      const xmlBytes = wantFullMeta ? sample : await reader.readBytes(dataStart, Math.min(length, 4096));
      decoded = {
        kind: "XMP",
        xml: clipText(decodeUtf8(xmlBytes).replace(/\0+$/g, "").trim(), MAX_TEXT_DISPLAY),
      };
    }

    chunks.push({
      fourcc,
      tag: fourcc.trim() || fourcc,
      isCritical: CRITICAL_FOURCCS.has(fourcc),
      offset,
      length,
      paddedSize: Math.min(paddedSize, fileSize - offset),
      hasPadByte,
      fourccBytes,
      lenBytes,
      dataPreview,
      decoded,
    });

    offset += paddedSize;
  }

  if (chunks.length === 0) {
    return { ok: false, reason: "corrupt", foundBytes: riffHeader };
  }

  return {
    ok: true,
    fileSize,
    data: {
      riffHeaderBytes: riffHeader,
      riffDeclaredSize,
      chunks,
      summary: {
        width,
        height,
        mode,
        codec,
        hasAlpha,
        isAnimated,
        frameCount,
        loopCount,
        chunkCount: chunks.length,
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

interface WebpLabels {
  barMapAria: string;
  riffTitle: (size: number) => string;
  riffAria: string;
  fourcc: string;
  payloadSize: string;
  canvas: string;
  featureFlags: string;
  dimensions: string;
  compression: string;
  alphaChannel: string;
  frameType: string;
  keyframe: string;
  interframe: string;
  version: string;
  scale: string;
  yes: string;
  no: string;
  none: string;
  preprocessing: string;
  filtering: string;
  alphaComp: string;
  bgColor: string;
  loopCount: string;
  loopInfinite: string;
  frameRect: string;
  duration: string;
  blending: string;
  blendAlpha: string;
  blendNone: string;
  disposal: string;
  disposeNone: string;
  disposeBg: string;
  subChunks: string;
  profileSize: string;
  colorSpace: string;
  byteOrder: string;
  xmpXml: string;
  vp8LossySummary: (w: number, h: number) => string;
  vp8lLosslessSummary: (w: number, h: number, alpha: boolean) => string;
  alphSummary: (comp: string, filter: string) => string;
  animSummary: (loopStr: string, bgHex: string) => string;
  anmfSummary: (idx: number, w: number, h: number, ms: number) => string;
  exifMetadata: string;
  xmpMetadata: string;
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

const WEBP_I18N: Record<PreviewLocale, WebpLabels> = {
  en: {
    barMapAria: "WebP RIFF Chunk Byte Map",
    riffTitle: (size) => `RIFF / WEBP Container (${size.toLocaleString("en-US")} B)`,
    riffAria: "Locate RIFF / WEBP Container Header",
    fourcc: "FourCC",
    payloadSize: "Payload Size",
    canvas: "Canvas",
    featureFlags: "Feature Flags",
    dimensions: "Dimensions",
    compression: "Compression",
    alphaChannel: "Alpha Channel",
    frameType: "Frame Type",
    keyframe: "Keyframe",
    interframe: "Interframe",
    version: "Version",
    scale: "H / V Scale",
    yes: "Yes",
    no: "No",
    none: "None",
    preprocessing: "Preprocessing",
    filtering: "Filtering",
    alphaComp: "Alpha Compression",
    bgColor: "Background Color",
    loopCount: "Loop Count",
    loopInfinite: "Infinite (0)",
    frameRect: "Frame Rect",
    duration: "Duration",
    blending: "Blending",
    blendAlpha: "Alpha Blend",
    blendNone: "No Blend (Replace)",
    disposal: "Disposal",
    disposeNone: "Do not dispose",
    disposeBg: "Dispose to background",
    subChunks: "Sub-chunks",
    profileSize: "Profile Size",
    colorSpace: "Color Space",
    byteOrder: "TIFF Byte Order",
    xmpXml: "XMP XML",
    vp8LossySummary: (w, h) => (w && h ? `Lossy Keyframe ${w} × ${h}` : "VP8 Lossy Bitstream"),
    vp8lLosslessSummary: (w, h, alpha) => `Lossless ${w} × ${h}${alpha ? " (Alpha)" : ""}`,
    alphSummary: (comp, filter) => `Alpha Plane · ${comp} / ${filter}`,
    animSummary: (loop, bg) => `Animation · ${loop} · BG ${bg}`,
    anmfSummary: (idx, w, h, ms) => `Frame #${idx} · ${w} × ${h} · ${ms} ms`,
    exifMetadata: "EXIF Metadata",
    xmpMetadata: "XMP Metadata",
    truncatedTrailing: (b) => `Truncated trailing chunk (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `Stopped after ${n.toLocaleString("en-US")} RIFF chunks`,
    loading: "Parsing WebP RIFF chunks…",
    invalidSigTitle: "Invalid WebP RIFF signature",
    tooShortTitle: "File too short to be a WebP",
    corruptTitle: "Corrupted or truncated WebP container",
    readFailedTitle: "Failed to read WebP data",
    expectedMagicLabel: "Expected Header",
    actualBytesLabel: "Actual Leading Bytes",
    locateInHex: "Locate in Hex",
    inspectInHex: "Inspect in Hex",
  },
  "zh-CN": {
    barMapAria: "WebP RIFF 区块字节分布",
    riffTitle: (size) => `RIFF / WEBP 容器头 (${size.toLocaleString("en-US")} B)`,
    riffAria: "定位 RIFF / WEBP 容器头",
    fourcc: "FourCC",
    payloadSize: "负载字节",
    canvas: "画布尺寸",
    featureFlags: "扩展标志位",
    dimensions: "解码尺寸",
    compression: "压缩模式",
    alphaChannel: "透明通道",
    frameType: "帧类型",
    keyframe: "关键帧 (Keyframe)",
    interframe: "帧间预测帧",
    version: "版本",
    scale: "水平 / 垂直缩放",
    yes: "是",
    no: "否",
    none: "无",
    preprocessing: "预处理",
    filtering: "滤波方式",
    alphaComp: "Alpha 压缩",
    bgColor: "背景色",
    loopCount: "循环次数",
    loopInfinite: "无限循环 (0)",
    frameRect: "帧区域",
    duration: "持续时间",
    blending: "混合方式",
    blendAlpha: "Alpha 混合",
    blendNone: "直接覆盖",
    disposal: "处置方式",
    disposeNone: "保留当前帧",
    disposeBg: "恢复背景色",
    subChunks: "内部子区块",
    profileSize: "配置大小",
    colorSpace: "色彩空间",
    byteOrder: "TIFF 字节序",
    xmpXml: "XMP XML",
    vp8LossySummary: (w, h) => (w && h ? `有损关键帧 ${w} × ${h}` : "VP8 有损码流"),
    vp8lLosslessSummary: (w, h, alpha) => `无损编码 ${w} × ${h}${alpha ? " (含透明通道)" : ""}`,
    alphSummary: (comp, filter) => `透明通道 · ${comp} / ${filter}`,
    animSummary: (loop, bg) => `动画参数 · ${loop} · 背景 ${bg}`,
    anmfSummary: (idx, w, h, ms) => `动画帧 #${idx} · ${w} × ${h} · ${ms} ms`,
    exifMetadata: "EXIF 元数据",
    xmpMetadata: "XMP 元数据",
    truncatedTrailing: (b) => `末尾存在未完整区块 (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `已达解析上限 (${n.toLocaleString("en-US")} 个 RIFF 区块)`,
    loading: "正在解析 WebP RIFF 区块…",
    invalidSigTitle: "无效的 WebP RIFF 文件签名",
    tooShortTitle: "文件长度不足，非有效 WebP",
    corruptTitle: "WebP 容器损坏或已截断",
    readFailedTitle: "读取 WebP 数据失败",
    expectedMagicLabel: "期望文件头",
    actualBytesLabel: "实际起始字节",
    locateInHex: "在 Hex 中定位",
    inspectInHex: "在 Hex 中查看",
  },
  "zh-TW": {
    barMapAria: "WebP RIFF 區塊位元組分布",
    riffTitle: (size) => `RIFF / WEBP 容器標頭 (${size.toLocaleString("en-US")} B)`,
    riffAria: "定位 RIFF / WEBP 容器標頭",
    fourcc: "FourCC",
    payloadSize: "負載位元組",
    canvas: "畫布尺寸",
    featureFlags: "擴充旗標",
    dimensions: "解碼尺寸",
    compression: "壓縮模式",
    alphaChannel: "透明色版",
    frameType: "影格類型",
    keyframe: "關鍵影格 (Keyframe)",
    interframe: "影格間預測",
    version: "版本",
    scale: "水平 / 垂直縮放",
    yes: "是",
    no: "否",
    none: "無",
    preprocessing: "前處理",
    filtering: "濾波方式",
    alphaComp: "Alpha 壓縮",
    bgColor: "背景色",
    loopCount: "循環次數",
    loopInfinite: "無限循環 (0)",
    frameRect: "影格區域",
    duration: "持續時間",
    blending: "混合方式",
    blendAlpha: "Alpha 混合",
    blendNone: "直接覆蓋",
    disposal: "處置方式",
    disposeNone: "保留目前影格",
    disposeBg: "還原背景色",
    subChunks: "內部子區塊",
    profileSize: "設定檔大小",
    colorSpace: "色彩空間",
    byteOrder: "TIFF 位元組序",
    xmpXml: "XMP XML",
    vp8LossySummary: (w, h) => (w && h ? `有損關鍵影格 ${w} × ${h}` : "VP8 有損碼流"),
    vp8lLosslessSummary: (w, h, alpha) => `無損編碼 ${w} × ${h}${alpha ? " (含透明色版)" : ""}`,
    alphSummary: (comp, filter) => `透明色版 · ${comp} / ${filter}`,
    animSummary: (loop, bg) => `動畫參數 · ${loop} · 背景 ${bg}`,
    anmfSummary: (idx, w, h, ms) => `動畫影格 #${idx} · ${w} × ${h} · ${ms} ms`,
    exifMetadata: "EXIF 中繼資料",
    xmpMetadata: "XMP 中繼資料",
    truncatedTrailing: (b) => `尾端存在不完整區塊 (${b.toLocaleString("en-US")} B)`,
    limitReached: (n) => `已達解析上限 (${n.toLocaleString("en-US")} 個 RIFF 區塊)`,
    loading: "正在解析 WebP RIFF 區塊…",
    invalidSigTitle: "無效的 WebP RIFF 檔案簽章",
    tooShortTitle: "檔案長度不足，非有效 WebP",
    corruptTitle: "WebP 容器毀損或已截斷",
    readFailedTitle: "讀取 WebP 資料失敗",
    expectedMagicLabel: "預期檔案頭",
    actualBytesLabel: "實際起始位元組",
    locateInHex: "在 Hex 中定位",
    inspectInHex: "在 Hex 中檢視",
  },
};

export function getWebpStructureLabels(locale: PreviewLocale) {
  return WEBP_I18N[locale] ?? WEBP_I18N.en;
}

const ALPH_FILTER_NAMES: Record<number, string> = {
  0: "None",
  1: "Horizontal",
  2: "Vertical",
  3: "Gradient",
};

export function buildWebpStructureView(
  data: ParsedWebpData,
  fileSize: number,
  locale: PreviewLocale
): StructureViewModel {
  const m = getWebpStructureLabels(locale);

  const items: StructureItemView[] = data.chunks.map((ch) => {
    const fields: StructureFieldView[] = [
      { label: m.fourcc, value: `"${ch.fourcc}"` },
      {
        label: m.payloadSize,
        value: `${ch.length.toLocaleString("en-US")} B${ch.hasPadByte ? " (+1 B pad)" : ""}`,
      },
    ];
    let summary = formatCompactBytes(ch.length);
    let swatches: StructureItemView["swatches"];

    const d = ch.decoded;
    if (d.kind === "VP8X") {
      const flagsList: string[] = [];
      if (d.hasIccp) flagsList.push("ICCP");
      if (d.hasAlpha) flagsList.push("Alpha");
      if (d.hasExif) flagsList.push("EXIF");
      if (d.hasXmp) flagsList.push("XMP");
      if (d.hasAnimation) flagsList.push("Animation");
      summary = `${d.width} × ${d.height} · ${flagsList.join(" + ") || "Extended"}`;
      fields.push(
        { label: m.canvas, value: `${d.width} × ${d.height} px` },
        {
          label: m.featureFlags,
          value: `0x${d.flags.toString(16).padStart(2, "0").toUpperCase()} (${flagsList.join(", ") || m.none})`,
        }
      );
    } else if (d.kind === "VP8") {
      summary = m.vp8LossySummary(d.width, d.height);
      fields.push(
        { label: m.compression, value: "VP8 (Lossy)" },
        { label: m.frameType, value: d.isKeyframe ? m.keyframe : m.interframe },
        { label: m.version, value: String(d.version) }
      );
      if (d.width > 0 && d.height > 0) {
        fields.push({ label: m.dimensions, value: `${d.width} × ${d.height} px` });
      }
      if (d.horizScale > 0 || d.vertScale > 0) {
        fields.push({ label: m.scale, value: `${d.horizScale} / ${d.vertScale}` });
      }
    } else if (d.kind === "VP8L") {
      summary = m.vp8lLosslessSummary(d.width, d.height, d.hasAlpha);
      fields.push(
        { label: m.dimensions, value: `${d.width} × ${d.height} px` },
        { label: m.compression, value: "VP8L (Lossless)" },
        { label: m.alphaChannel, value: d.hasAlpha ? m.yes : m.no },
        { label: m.version, value: String(d.version) }
      );
    } else if (d.kind === "ALPH") {
      const prepStr = d.preprocessing === 1 ? "Level Reduction" : "None";
      const filterStr = ALPH_FILTER_NAMES[d.filtering] ?? String(d.filtering);
      const compStr = d.compression === 1 ? "WebP Lossless" : "Uncompressed";
      summary = m.alphSummary(compStr, filterStr);
      fields.push(
        { label: m.alphaComp, value: compStr },
        { label: m.filtering, value: filterStr },
        { label: m.preprocessing, value: prepStr }
      );
    } else if (d.kind === "ANIM") {
      const bgHex = `${toHexColor(d.bgR, d.bgG, d.bgB)}${d.bgA.toString(16).padStart(2, "0").toUpperCase()}`;
      const loopStr = d.loopCount === 0 ? m.loopInfinite : `${d.loopCount}×`;
      summary = m.animSummary(loopStr, bgHex);
      fields.push(
        { label: m.bgColor, value: `${bgHex} (rgba(${d.bgR}, ${d.bgG}, ${d.bgB}, ${d.bgA}))` },
        { label: m.loopCount, value: d.loopCount === 0 ? m.loopInfinite : String(d.loopCount) }
      );
      swatches = {
        colors: [[d.bgR, d.bgG, d.bgB]],
        totalCount: 1,
        ariaLabel: m.bgColor,
        showIndexChips: true,
      };
    } else if (d.kind === "ANMF") {
      summary = m.anmfSummary(d.frameIndex, d.width, d.height, d.durationMs);
      fields.push(
        { label: m.frameRect, value: `${d.width} × ${d.height} @ (${d.x}, ${d.y})` },
        { label: m.duration, value: `${d.durationMs} ms` },
        { label: m.blending, value: d.blending === "alpha" ? m.blendAlpha : m.blendNone },
        { label: m.disposal, value: d.disposal === "background" ? m.disposeBg : m.disposeNone }
      );
      if (d.subChunks.length > 0) {
        fields.push({ label: m.subChunks, value: d.subChunks.join(" · ") });
      }
    } else if (d.kind === "ICCP") {
      summary = d.colorSpace
        ? `ICC Profile · ${d.colorSpace} (${formatCompactBytes(ch.length)})`
        : `ICC Profile (${formatCompactBytes(ch.length)})`;
      fields.push({
        label: m.profileSize,
        value: `${d.profileBytes.toLocaleString("en-US")} B`,
      });
      if (d.colorSpace) {
        fields.push({
          label: m.colorSpace,
          value: d.pcs ? `${d.colorSpace} → ${d.pcs}` : d.colorSpace,
        });
      }
    } else if (d.kind === "EXIF") {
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
        summary = `${m.exifMetadata} (${formatCompactBytes(ch.length)})`;
      }
    } else if (d.kind === "XMP") {
      summary = d.xml ? clipText(d.xml, 56) : m.xmpMetadata;
      fields.push({ label: m.xmpXml, value: d.xml, wide: true });
    }

    const rawParts: StructureRawPartView[] = [
      { cls: "type", title: "FourCC (4 B)", hex: formatHexBytes(ch.fourccBytes) },
      { cls: "len", title: "Length LE (4 B)", hex: formatHexBytes(ch.lenBytes) },
    ];
    if (ch.dataPreview.length > 0) {
      rawParts.push({
        cls: "data",
        title: `Payload (${ch.length.toLocaleString("en-US")} B)`,
        hex: formatHexPreview(ch.dataPreview, ch.length),
      });
    }

    return {
      tag: ch.tag,
      isCritical: ch.isCritical,
      offset: ch.offset,
      totalSize: ch.paddedSize,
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
            summary: m.limitReached(data.chunks.length),
          }
        : undefined;

  return {
    barMapAria: m.barMapAria,
    signature: {
      tag: "RIFF",
      offset: 0,
      length: 12,
      hex: `${formatHexBytes(data.riffHeaderBytes)} (RIFF · WEBP · ${(data.riffDeclaredSize + 8).toLocaleString("en-US")} B)`,
      title: m.riffTitle(data.riffDeclaredSize + 8),
      ariaLabel: m.riffAria,
    },
    items,
    warning,
  };
}
