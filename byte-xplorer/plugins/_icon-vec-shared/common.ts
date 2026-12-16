import type { PreviewLocale, PreviewPluginContext } from "../../src/types/plugin";

export const MAX_SLICE_BYTES = 4 * 1024 * 1024; // 4 MB host slice ceiling
export const MAX_IMAGE_BYTES = 64 * 1024 * 1024; // 64 MB safe image preview ceiling
export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16] as const;

export const ICONS = {
  zoomOut: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" x2="19" y1="12" y2="12"/></svg>`,
  zoomIn: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/></svg>`,
  layers: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  hex: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>`,
  text: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 13H8"/><path d="M16 17H8"/><path d="M16 13h-2"/></svg>`,
  image: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`,
  imageLg: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`,
  alert: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`,
  crosshair: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>`,
  chevronRight: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
} as const;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatHexOffset(offset: number, minWidth = 4): string {
  return "0x" + Math.max(0, offset).toString(16).padStart(minWidth, "0").toUpperCase();
}

export function formatHexBytes(bytes: Uint8Array, maxLen = bytes.length): string {
  if (bytes.length === 0) return "";
  const count = Math.min(bytes.length, maxLen);
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    parts.push(bytes[i].toString(16).padStart(2, "0").toUpperCase());
  }
  const suffix = bytes.length > maxLen ? ` … (+${(bytes.length - maxLen).toLocaleString("en-US")} B)` : "";
  return parts.join(" ") + suffix;
}

export function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export function toBlobPart(slice: Uint8Array): BlobPart {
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

export function concatBytes(chunks: Uint8Array[], totalLength?: number): Uint8Array {
  const total = totalLength ?? chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    if (offset >= total) break;
    const take = Math.min(c.byteLength, total - offset);
    out.set(c.subarray(0, take), offset);
    offset += take;
  }
  return out;
}

export async function readAllFileBytes(
  fileSize: number,
  readSlice: (offset: number, length: number) => Promise<Uint8Array>,
  isCancelled: () => boolean,
  maxBytes = MAX_IMAGE_BYTES
): Promise<Uint8Array | null> {
  const target = Math.min(fileSize, maxBytes);
  if (target <= 0) return new Uint8Array(0);
  if (target <= MAX_SLICE_BYTES) {
    const slice = await readSlice(0, target);
    return isCancelled() ? null : slice;
  }
  const slices: Uint8Array[] = [];
  let offset = 0;
  while (offset < target) {
    if (isCancelled()) return null;
    const reqLen = Math.min(MAX_SLICE_BYTES, target - offset);
    const slice = await readSlice(offset, reqLen);
    if (isCancelled()) return null;
    if (slice.byteLength === 0) break;
    slices.push(slice);
    offset += slice.byteLength;
  }
  return concatBytes(slices, offset);
}

export function openHexRange(ctx: PreviewPluginContext, start: number, end: number): void {
  if (ctx.file.size <= 0) {
    ctx.actions.openViewer("hex-viewer", { start: 0, end: 0 });
    return;
  }
  const clampedStart = Math.max(0, Math.min(ctx.file.size - 1, start));
  const clampedEnd = Math.max(clampedStart, Math.min(ctx.file.size - 1, end));
  ctx.actions.openViewer("hex-viewer", { start: clampedStart, end: clampedEnd });
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    r.toString(16).padStart(2, "0") +
    g.toString(16).padStart(2, "0") +
    b.toString(16).padStart(2, "0")
  ).toUpperCase();
}

export interface CommonUiMessages {
  toolbarAria: string;
  statusbarAria: string;
  zoomGroupAria: string;
  fit: string;
  fitAria: string;
  actualAria: string;
  zoomOutAria: string;
  zoomInAria: string;
  backdropGroupAria: string;
  bgCheckerAria: string;
  bgLightAria: string;
  bgDarkAria: string;
  hexBtn: string;
  hexBtnAria: string;
  textBtn: string;
  textBtnAria: string;
  locateInHex: string;
  inspectInHex: string;
  loadingImage: string;
  parsingStructure: string;
  emptyFile: string;
  oversize: (sizeLabel: string, limitLabel: string) => string;
  decodeFailed: (format: string) => string;
  readFailed: (msg: string) => string;
  expectedHeader: string;
  actualBytes: string;
  formatMismatchTitle: (format: string) => string;
}

const COMMON_I18N: Record<PreviewLocale, CommonUiMessages> = {
  en: {
    toolbarAria: "Image preview controls",
    statusbarAria: "Image metadata",
    zoomGroupAria: "Zoom mode",
    fit: "Fit",
    fitAria: "Fit image to view",
    actualAria: "Actual size (100%)",
    zoomOutAria: "Zoom out",
    zoomInAria: "Zoom in",
    backdropGroupAria: "Stage background",
    bgCheckerAria: "Checkerboard transparency background",
    bgLightAria: "Light solid background",
    bgDarkAria: "Dark solid background",
    hexBtn: "Hex",
    hexBtnAria: "Inspect in Hex",
    textBtn: "Text",
    textBtnAria: "View source in Text",
    locateInHex: "Locate in Hex",
    inspectInHex: "Inspect in Hex",
    loadingImage: "Loading image…",
    parsingStructure: "Parsing structure…",
    emptyFile: "Empty file (0 B)",
    oversize: (sizeLabel, limitLabel) => `Image exceeds ${limitLabel} preview limit (${sizeLabel})`,
    decodeFailed: (format) => `Failed to decode ${format} image`,
    readFailed: (msg) => `Failed to read file: ${msg}`,
    expectedHeader: "Expected Header",
    actualBytes: "Actual Leading Bytes",
    formatMismatchTitle: (format) => `Format Mismatch (Expected ${format})`,
  },
  "zh-CN": {
    toolbarAria: "图像预览控制栏",
    statusbarAria: "图像元数据",
    zoomGroupAria: "缩放模式",
    fit: "适应",
    fitAria: "适应窗口大小",
    actualAria: "原始大小 (100%)",
    zoomOutAria: "缩小",
    zoomInAria: "放大",
    backdropGroupAria: "背景样式",
    bgCheckerAria: "棋盘格透明背景",
    bgLightAria: "浅色纯色背景",
    bgDarkAria: "深色纯色背景",
    hexBtn: "Hex",
    hexBtnAria: "在 Hex 中查看",
    textBtn: "文本",
    textBtnAria: "在文本视图中查看源码",
    locateInHex: "在 Hex 中定位",
    inspectInHex: "在 Hex 中查看",
    loadingImage: "正在加载图像…",
    parsingStructure: "正在解析结构…",
    emptyFile: "空文件 (0 B)",
    oversize: (sizeLabel, limitLabel) => `图像超过 ${limitLabel} 预览上限 (${sizeLabel})`,
    decodeFailed: (format) => `${format} 图像解码失败`,
    readFailed: (msg) => `读取文件失败: ${msg}`,
    expectedHeader: "期望文件头",
    actualBytes: "实际起始字节",
    formatMismatchTitle: (format) => `文件格式不匹配（期望 ${format}）`,
  },
  "zh-TW": {
    toolbarAria: "影像預覽控制列",
    statusbarAria: "影像中繼資料",
    zoomGroupAria: "縮放模式",
    fit: "適應",
    fitAria: "適應視窗大小",
    actualAria: "原始大小 (100%)",
    zoomOutAria: "縮小",
    zoomInAria: "放大",
    backdropGroupAria: "背景樣式",
    bgCheckerAria: "棋盤格透明背景",
    bgLightAria: "淺色純色背景",
    bgDarkAria: "深色純色背景",
    hexBtn: "Hex",
    hexBtnAria: "在 Hex 中檢視",
    textBtn: "文字",
    textBtnAria: "在文字檢視中查看原始碼",
    locateInHex: "在 Hex 中定位",
    inspectInHex: "在 Hex 中檢視",
    loadingImage: "正在載入影像…",
    parsingStructure: "正在解析結構…",
    emptyFile: "空檔案 (0 B)",
    oversize: (sizeLabel, limitLabel) => `影像超過 ${limitLabel} 預覽上限 (${sizeLabel})`,
    decodeFailed: (format) => `${format} 影像解碼失敗`,
    readFailed: (msg) => `讀取檔案失敗: ${msg}`,
    expectedHeader: "期望檔案標頭",
    actualBytes: "實際起始位元組",
    formatMismatchTitle: (format) => `檔案格式不符（期望 ${format}）`,
  },
};

export function getCommonMessages(locale: PreviewLocale): CommonUiMessages {
  return COMMON_I18N[locale] ?? COMMON_I18N.en;
}
