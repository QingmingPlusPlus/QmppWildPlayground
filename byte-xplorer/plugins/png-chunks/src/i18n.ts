import type { PreviewLocale } from "../../../src/types/plugin";

export interface PngMessages {
  barMapAria: string;
  sigTitle: string;
  sigButtonAria: string;
  chunkTypeLabel: string;
  critical: string;
  ancillary: string;
  locateInHex: string;
  inspectInHex: string;
  loading: string;
  invalidSigTitle: string;
  tooShortTitle: string;
  corruptTitle: string;
  readFailedTitle: string;
  truncatedTrailing: (bytes: number) => string;
  chunkLimitReached: (limit: number) => string;
  crcValid: string;
  crcInvalid: string;
  crcSkipped: string;
  dataLength: string;
  // IHDR
  dimensions: string;
  bitDepth: string;
  colorType: string;
  compression: string;
  filter: string;
  interlace: string;
  colorTypes: Record<number, string>;
  interlaceMethods: Record<number, string>;
  // PLTE
  paletteSummary: (count: number) => string;
  paletteEntries: string;
  paletteAria: string;
  // sRGB
  renderingIntent: string;
  renderingIntentSummary: (intent: string) => string;
  srgbIntents: Record<number, string>;
  // gAMA
  gamma: string;
  rawValue: string;
  // pHYs
  xyDensity: string;
  unit: string;
  unitMeter: (dpiText: string) => string;
  unitUnknown: string;
  // tEXt / iTXt / zTXt
  keyword: string;
  text: string;
  languageTag: string;
  translatedKeyword: string;
  compressedPayload: string;
  compressionMethod: string;
  // tIME
  lastModified: string;
  // cHRM
  whitePoint: string;
  chromaticityRed: string;
  chromaticityGreen: string;
  chromaticityBlue: string;
  // bKGD
  backgroundColor: string;
  paletteIndex: string;
  grayscaleValue: string;
  // tRNS
  transparency: string;
  transparencyEntries: (count: number) => string;
  // iCCP
  profileName: string;
  // IDAT / IEND
  zlibHeader: string;
  idatSummary: (sizeLabel: string) => string;
  iendSummary: string;
  lengthLabel: string;
  unknown: string;
  none: string;
  rawLenTitle: string;
  rawTypeTitle: string;
  rawDataTitle: (bytes: number) => string;
  rawCrcTitle: string;
}

const EN: PngMessages = {
  barMapAria: "PNG Chunk Byte Map",
  sigTitle: "PNG Signature (8 B)",
  sigButtonAria: "Locate PNG File Signature",
  chunkTypeLabel: "Chunk Class",
  critical: "Critical",
  ancillary: "Ancillary",
  locateInHex: "Locate in Hex",
  inspectInHex: "Inspect in Hex",
  loading: "Parsing PNG chunks…",
  invalidSigTitle: "Invalid PNG signature",
  tooShortTitle: "File too short to be a PNG",
  corruptTitle: "Corrupted or truncated PNG stream",
  readFailedTitle: "Failed to read PNG data",
  truncatedTrailing: (bytes) => `Truncated trailing data (${bytes.toLocaleString("en-US")} B)`,
  chunkLimitReached: (limit) => `Stopped after ${limit.toLocaleString("en-US")} chunks`,
  crcValid: "Valid",
  crcInvalid: "Mismatch",
  crcSkipped: "Unverified",
  dataLength: "Data Length",
  dimensions: "Dimensions",
  bitDepth: "Bit Depth",
  colorType: "Color Type",
  compression: "Compression",
  filter: "Filter",
  interlace: "Interlace",
  colorTypes: {
    0: "Grayscale",
    2: "Truecolor (RGB)",
    3: "Indexed",
    4: "Grayscale+Alpha",
    6: "Truecolor+Alpha (RGBA)",
  },
  interlaceMethods: {
    0: "None",
    1: "Adam7",
  },
  paletteSummary: (count) => `${count} palette colors`,
  paletteEntries: "Palette Entries",
  paletteAria: "Palette color swatches",
  renderingIntent: "Rendering Intent",
  renderingIntentSummary: (intent) => `Rendering intent: ${intent}`,
  srgbIntents: {
    0: "Perceptual",
    1: "Relative colorimetric",
    2: "Saturation",
    3: "Absolute colorimetric",
  },
  gamma: "Gamma",
  rawValue: "Raw Value",
  xyDensity: "X / Y Density",
  unit: "Unit",
  unitMeter: (dpiText) => `Meter (${dpiText})`,
  unitUnknown: "Unknown (aspect ratio)",
  keyword: "Keyword",
  text: "Text",
  languageTag: "Language Tag",
  translatedKeyword: "Translated Keyword",
  compressedPayload: "Compressed Payload",
  compressionMethod: "Compression",
  lastModified: "Last Modified",
  whitePoint: "White Point",
  chromaticityRed: "Red",
  chromaticityGreen: "Green",
  chromaticityBlue: "Blue",
  backgroundColor: "Background",
  paletteIndex: "Palette Index",
  grayscaleValue: "Grayscale",
  transparency: "Transparency",
  transparencyEntries: (count) => `${count} alpha entries`,
  profileName: "ICC Profile",
  zlibHeader: "Zlib Header",
  idatSummary: (sizeLabel) => `Zlib image stream (${sizeLabel})`,
  iendSummary: "Image trailer marker",
  lengthLabel: "Length",
  unknown: "Unknown",
  none: "(none)",
  rawLenTitle: "Length (4 B)",
  rawTypeTitle: "Type (4 B)",
  rawDataTitle: (bytes) => `Data (${bytes.toLocaleString("en-US")} B)`,
  rawCrcTitle: "CRC-32 (4 B)",
};

const ZH_CN: PngMessages = {
  barMapAria: "PNG 区块字节分布",
  sigTitle: "PNG 文件签名 (8 B)",
  sigButtonAria: "定位 PNG 文件签名",
  chunkTypeLabel: "区块类型",
  critical: "Critical (关键)",
  ancillary: "Ancillary (辅助)",
  locateInHex: "在 Hex 中定位",
  inspectInHex: "在 Hex 中查看",
  loading: "正在解析 PNG 区块…",
  invalidSigTitle: "无效的 PNG 文件签名",
  tooShortTitle: "文件长度不足，非有效 PNG",
  corruptTitle: "PNG 区块损坏或已截断",
  readFailedTitle: "读取 PNG 数据失败",
  truncatedTrailing: (bytes) => `末尾存在未完整区块 (${bytes.toLocaleString("en-US")} B)`,
  chunkLimitReached: (limit) => `已达解析上限 (${limit.toLocaleString("en-US")} 个区块)`,
  crcValid: "校验通过",
  crcInvalid: "校验失败",
  crcSkipped: "未校验",
  dataLength: "数据长度",
  dimensions: "宽度 / 高度",
  bitDepth: "位深",
  colorType: "色彩类型",
  compression: "压缩方式",
  filter: "滤波方式",
  interlace: "隔行扫描",
  colorTypes: {
    0: "灰度 (Grayscale)",
    2: "真彩色 (RGB)",
    3: "索引色 (Indexed)",
    4: "灰度+透明 (Grayscale+Alpha)",
    6: "真彩色+透明 (RGBA)",
  },
  interlaceMethods: {
    0: "无 (None)",
    1: "Adam7",
  },
  paletteSummary: (count) => `${count} 色调色板`,
  paletteEntries: "调色板颜色数",
  paletteAria: "调色板色块预览",
  renderingIntent: "渲染意图",
  renderingIntentSummary: (intent) => `渲染意图: ${intent}`,
  srgbIntents: {
    0: "感知 (Perceptual)",
    1: "相对色度 (Relative colorimetric)",
    2: "饱和度 (Saturation)",
    3: "绝对色度 (Absolute colorimetric)",
  },
  gamma: "Gamma 值",
  rawValue: "原始整数值",
  xyDensity: "X / Y 像素密度",
  unit: "单位",
  unitMeter: (dpiText) => `米 (${dpiText})`,
  unitUnknown: "未知 (仅宽高比)",
  keyword: "键 (Keyword)",
  text: "值 (Text)",
  languageTag: "语言标签",
  translatedKeyword: "译名关键字",
  compressedPayload: "压缩负载",
  compressionMethod: "压缩方式",
  lastModified: "修改时间",
  whitePoint: "白点",
  chromaticityRed: "红 (Red)",
  chromaticityGreen: "绿 (Green)",
  chromaticityBlue: "蓝 (Blue)",
  backgroundColor: "背景色",
  paletteIndex: "调色板索引",
  grayscaleValue: "灰度值",
  transparency: "透明通道",
  transparencyEntries: (count) => `${count} 项透明索引`,
  profileName: "ICC 配置文件",
  zlibHeader: "Zlib 头部",
  idatSummary: (sizeLabel) => `Zlib 图像数据流 (${sizeLabel})`,
  iendSummary: "图像数据流结束标记",
  lengthLabel: "长度",
  unknown: "未知",
  none: "(空)",
  rawLenTitle: "长度 (4 B)",
  rawTypeTitle: "类型 (4 B)",
  rawDataTitle: (bytes) => `数据 (${bytes.toLocaleString("en-US")} B)`,
  rawCrcTitle: "CRC-32 (4 B)",
};

const ZH_TW: PngMessages = {
  barMapAria: "PNG 區塊位元組分布",
  sigTitle: "PNG 檔案簽章 (8 B)",
  sigButtonAria: "定位 PNG 檔案簽章",
  chunkTypeLabel: "區塊類型",
  critical: "Critical (關鍵)",
  ancillary: "Ancillary (輔助)",
  locateInHex: "在 Hex 中定位",
  inspectInHex: "在 Hex 中檢視",
  loading: "正在解析 PNG 區塊…",
  invalidSigTitle: "無效的 PNG 檔案簽章",
  tooShortTitle: "檔案長度不足，非有效 PNG",
  corruptTitle: "PNG 區塊毀損或已截斷",
  readFailedTitle: "讀取 PNG 資料失敗",
  truncatedTrailing: (bytes) => `尾端存在不完整區塊 (${bytes.toLocaleString("en-US")} B)`,
  chunkLimitReached: (limit) => `已達解析上限 (${limit.toLocaleString("en-US")} 個區塊)`,
  crcValid: "校驗通過",
  crcInvalid: "校驗失敗",
  crcSkipped: "未校驗",
  dataLength: "資料長度",
  dimensions: "寬度 / 高度",
  bitDepth: "位元深度",
  colorType: "色彩類型",
  compression: "壓縮方式",
  filter: "濾波方式",
  interlace: "交錯掃描",
  colorTypes: {
    0: "灰階 (Grayscale)",
    2: "全彩 (RGB)",
    3: "索引色 (Indexed)",
    4: "灰階+透明 (Grayscale+Alpha)",
    6: "全彩+透明 (RGBA)",
  },
  interlaceMethods: {
    0: "無 (None)",
    1: "Adam7",
  },
  paletteSummary: (count) => `${count} 色調色盤`,
  paletteEntries: "調色盤顏色數",
  paletteAria: "調色盤色塊預覽",
  renderingIntent: "彩現意圖",
  renderingIntentSummary: (intent) => `彩現意圖: ${intent}`,
  srgbIntents: {
    0: "感知 (Perceptual)",
    1: "相對色度 (Relative colorimetric)",
    2: "飽和度 (Saturation)",
    3: "絕對色度 (Absolute colorimetric)",
  },
  gamma: "Gamma 值",
  rawValue: "原始整數值",
  xyDensity: "X / Y 像素密度",
  unit: "單位",
  unitMeter: (dpiText) => `公尺 (${dpiText})`,
  unitUnknown: "未知 (僅長寬比)",
  keyword: "鍵 (Keyword)",
  text: "值 (Text)",
  languageTag: "語言標籤",
  translatedKeyword: "譯名關鍵字",
  compressedPayload: "壓縮負載",
  compressionMethod: "壓縮方式",
  lastModified: "修改時間",
  whitePoint: "白點",
  chromaticityRed: "紅 (Red)",
  chromaticityGreen: "綠 (Green)",
  chromaticityBlue: "藍 (Blue)",
  backgroundColor: "背景色",
  paletteIndex: "調色盤索引",
  grayscaleValue: "灰階值",
  transparency: "透明通道",
  transparencyEntries: (count) => `${count} 項透明索引`,
  profileName: "ICC 設定檔",
  zlibHeader: "Zlib 標頭",
  idatSummary: (sizeLabel) => `Zlib 影像資料流 (${sizeLabel})`,
  iendSummary: "影像資料流結束標記",
  lengthLabel: "長度",
  unknown: "未知",
  none: "(空)",
  rawLenTitle: "長度 (4 B)",
  rawTypeTitle: "類型 (4 B)",
  rawDataTitle: (bytes) => `資料 (${bytes.toLocaleString("en-US")} B)`,
  rawCrcTitle: "CRC-32 (4 B)",
};

export const PNG_I18N: Record<PreviewLocale, PngMessages> = {
  en: EN,
  "zh-CN": ZH_CN,
  "zh-TW": ZH_TW,
};

export function getPngMessages(locale: PreviewLocale): PngMessages {
  return PNG_I18N[locale] ?? PNG_I18N.en;
}
