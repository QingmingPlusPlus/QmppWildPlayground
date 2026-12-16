import type { PreviewLocale } from "../../../src/types/plugin";
import {
  createRasterImagePlugin,
  type FormatImageLabels,
  type ImageBadgeItem,
} from "../../_raster-shared/image-viewer";
import { formatBytes } from "../../_raster-shared/utils";
import {
  hasValidWebpSignature,
  parseWebpStream,
  WEBP_EXPECTED_SIG,
  type WebpSummaryMeta,
} from "../../_raster-shared/webp-parser";

interface WebpImageLabels extends FormatImageLabels {
  vp8Lossy: string;
  vp8lLossless: string;
  vp8xExtended: string;
  alphaBadge: string;
  animatedFrames: (n: number) => string;
  animated: string;
  chunksCount: (n: number) => string;
}

const FORMAT_LABELS: Record<PreviewLocale, WebpImageLabels> = {
  en: {
    stageAria: "WebP image preview",
    structureBtn: "RIFF Chunks",
    structureBtnAria: "Inspect WebP RIFF chunks",
    invalidSignature: "Not a valid WebP RIFF signature",
    decodeFailed: "Failed to decode WebP image",
    vp8Lossy: "VP8 Lossy",
    vp8lLossless: "VP8L Lossless",
    vp8xExtended: "VP8X",
    alphaBadge: "Alpha",
    animatedFrames: (n) => `Animated · ${n} Frames`,
    animated: "Animated",
    chunksCount: (n) => (n === 1 ? "1 Chunk" : `${n} Chunks`),
  },
  "zh-CN": {
    stageAria: "WebP 图像预览",
    structureBtn: "RIFF 区块",
    structureBtnAria: "查看 WebP RIFF 区块结构",
    invalidSignature: "无效的 WebP RIFF 文件签名",
    decodeFailed: "WebP 图像解码失败",
    vp8Lossy: "VP8 有损",
    vp8lLossless: "VP8L 无损",
    vp8xExtended: "VP8X",
    alphaBadge: "Alpha 透明",
    animatedFrames: (n) => `动画 · ${n} 帧`,
    animated: "动画",
    chunksCount: (n) => `${n} 个区块`,
  },
  "zh-TW": {
    stageAria: "WebP 影像預覽",
    structureBtn: "RIFF 區塊",
    structureBtnAria: "檢視 WebP RIFF 區塊結構",
    invalidSignature: "無效的 WebP RIFF 檔案簽章",
    decodeFailed: "WebP 影像解碼失敗",
    vp8Lossy: "VP8 有損",
    vp8lLossless: "VP8L 無損",
    vp8xExtended: "VP8X",
    alphaBadge: "Alpha 透明",
    animatedFrames: (n) => `動畫 · ${n} 影格`,
    animated: "動畫",
    chunksCount: (n) => `${n} 個區塊`,
  },
};

const plugin = createRasterImagePlugin<WebpSummaryMeta>({
  formatName: "WebP",
  mime: "image/webp",
  rootClass: "webp-image-root",
  structureViewerId: "webp-chunks",
  expectedSignatureText: WEBP_EXPECTED_SIG,
  signatureEndOffset: 11,
  minSignatureBytes: 12,
  hasValidSignature: hasValidWebpSignature,
  async extractMeta(fileSize, readSlice, isCancelled) {
    const res = await parseWebpStream(fileSize, readSlice, isCancelled);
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
      let modeText = "";
      if (meta.mode === "VP8L") {
        modeText = labels.vp8lLossless;
      } else if (meta.mode === "VP8") {
        modeText = labels.vp8Lossy;
      } else if (meta.mode === "VP8X") {
        const sub =
          meta.codec === "VP8L"
            ? labels.vp8lLossless
            : meta.codec === "VP8"
              ? labels.vp8Lossy
              : "";
        modeText = sub ? `${labels.vp8xExtended} · ${sub}` : labels.vp8xExtended;
      }
      if (modeText) {
        badges.push({ text: modeText, primary: badges.length === 0 });
      }

      if (meta.hasAlpha) {
        badges.push({ text: labels.alphaBadge });
      }

      if (meta.isAnimated) {
        badges.push({
          text:
            meta.frameCount > 0
              ? labels.animatedFrames(meta.frameCount)
              : labels.animated,
        });
      }
    }

    badges.push({ text: formatBytes(fileSize), primary: false });

    if (meta && meta.chunkCount > 0) {
      badges.push({ text: labels.chunksCount(meta.chunkCount) });
    }

    return badges;
  },
  getFormatLabels(locale) {
    return FORMAT_LABELS[locale] ?? FORMAT_LABELS.en;
  },
});

export default plugin;
