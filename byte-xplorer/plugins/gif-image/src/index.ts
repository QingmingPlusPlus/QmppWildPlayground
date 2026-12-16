import type { PreviewLocale } from "../../../src/types/plugin";
import {
  GIF_EXPECTED_SIG,
  hasValidGifSignature,
  parseGifStream,
  type GifSummaryMeta,
} from "../../_raster-shared/gif-parser";
import {
  createRasterImagePlugin,
  type FormatImageLabels,
  type ImageBadgeItem,
} from "../../_raster-shared/image-viewer";
import { formatBytes } from "../../_raster-shared/utils";

interface GifImageLabels extends FormatImageLabels {
  singleFrame: string;
  animatedFrames: (count: number, totalDelayMs: number) => string;
  loopInfinite: string;
  loopCount: (n: number) => string;
  paletteColors: (n: number) => string;
  blocksCount: (n: number) => string;
}

const FORMAT_LABELS: Record<PreviewLocale, GifImageLabels> = {
  en: {
    stageAria: "GIF image preview",
    structureBtn: "Blocks",
    structureBtnAria: "Inspect GIF blocks",
    invalidSignature: "Not a valid GIF signature",
    decodeFailed: "Failed to decode GIF image",
    singleFrame: "1 Frame",
    animatedFrames: (count, ms) => (ms > 0 ? `${count} Frames (${ms} ms)` : `${count} Frames`),
    loopInfinite: "Loop ∞",
    loopCount: (n) => `Loop ${n}×`,
    paletteColors: (n) => `${n} Colors`,
    blocksCount: (n) => (n === 1 ? "1 Block" : `${n} Blocks`),
  },
  "zh-CN": {
    stageAria: "GIF 图像预览",
    structureBtn: "数据块",
    structureBtnAria: "查看 GIF 数据块结构",
    invalidSignature: "无效的 GIF 文件签名",
    decodeFailed: "GIF 图像解码失败",
    singleFrame: "静态单帧",
    animatedFrames: (count, ms) =>
      ms > 0 ? `${count} 帧动画 (${ms} ms)` : `${count} 帧动画`,
    loopInfinite: "无限循环",
    loopCount: (n) => `循环 ${n} 次`,
    paletteColors: (n) => `${n} 色`,
    blocksCount: (n) => `${n} 个数据块`,
  },
  "zh-TW": {
    stageAria: "GIF 影像預覽",
    structureBtn: "資料區塊",
    structureBtnAria: "檢視 GIF 資料區塊結構",
    invalidSignature: "無效的 GIF 檔案簽章",
    decodeFailed: "GIF 影像解碼失敗",
    singleFrame: "靜態單影格",
    animatedFrames: (count, ms) =>
      ms > 0 ? `${count} 影格動畫 (${ms} ms)` : `${count} 影格動畫`,
    loopInfinite: "無限循環",
    loopCount: (n) => `循環 ${n} 次`,
    paletteColors: (n) => `${n} 色`,
    blocksCount: (n) => `${n} 個資料區塊`,
  },
};

const plugin = createRasterImagePlugin<GifSummaryMeta>({
  formatName: "GIF",
  mime: "image/gif",
  rootClass: "gif-image-root",
  structureViewerId: "gif-blocks",
  expectedSignatureText: GIF_EXPECTED_SIG,
  signatureEndOffset: 5,
  minSignatureBytes: 6,
  hasValidSignature: hasValidGifSignature,
  async extractMeta(fileSize, readSlice, isCancelled) {
    const res = await parseGifStream(fileSize, readSlice, isCancelled);
    return res.ok ? res.data.summary : null;
  },
  formatBadges(meta, naturalWidth, naturalHeight, fileSize, locale) {
    const labels = FORMAT_LABELS[locale] ?? FORMAT_LABELS.en;
    const badges: ImageBadgeItem[] = [];

    const w = naturalWidth || meta?.width || 0;
    const h = naturalHeight || meta?.height || 0;
    if (w > 0 && h > 0) {
      badges.push({ text: `${w} × ${h}`, primary: true });
    }

    if (meta) {
      badges.push({ text: meta.version, primary: badges.length === 0 });

      if (meta.frameCount > 1) {
        badges.push({ text: labels.animatedFrames(meta.frameCount, meta.totalDelayMs) });
        if (meta.loopCount === 0) {
          badges.push({ text: labels.loopInfinite });
        } else if (meta.loopCount !== null) {
          badges.push({ text: labels.loopCount(meta.loopCount) });
        }
      } else if (meta.frameCount === 1) {
        badges.push({ text: labels.singleFrame });
      }

      if (meta.gctCount > 0) {
        badges.push({ text: labels.paletteColors(meta.gctCount) });
      }
    }

    badges.push({ text: formatBytes(fileSize), primary: false });

    if (meta && meta.blockCount > 0) {
      badges.push({ text: labels.blocksCount(meta.blockCount) });
    }

    return badges;
  },
  getFormatLabels(locale) {
    return FORMAT_LABELS[locale] ?? FORMAT_LABELS.en;
  },
});

export default plugin;
