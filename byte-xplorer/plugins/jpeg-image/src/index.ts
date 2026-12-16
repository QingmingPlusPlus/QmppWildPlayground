import type { PreviewLocale } from "../../../src/types/plugin";
import {
  createRasterImagePlugin,
  type FormatImageLabels,
  type ImageBadgeItem,
} from "../../_raster-shared/image-viewer";
import {
  getJpegChannelsLabel,
  getSofProfileName,
  hasValidJpegSignature,
  JPEG_EXPECTED_SIG,
  parseJpegStream,
  type JpegSummaryMeta,
} from "../../_raster-shared/jpeg-parser";
import { formatBytes } from "../../_raster-shared/utils";

const FORMAT_LABELS: Record<
  PreviewLocale,
  FormatImageLabels & { segmentsCount: (n: number) => string }
> = {
  en: {
    stageAria: "JPEG image preview",
    structureBtn: "Segments",
    structureBtnAria: "Inspect JPEG segments",
    invalidSignature: "Not a valid JPEG signature",
    decodeFailed: "Failed to decode JPEG image",
    segmentsCount: (n) => (n === 1 ? "1 Segment" : `${n} Segments`),
  },
  "zh-CN": {
    stageAria: "JPEG 图像预览",
    structureBtn: "标记段",
    structureBtnAria: "查看 JPEG 标记段结构",
    invalidSignature: "无效的 JPEG 文件签名",
    decodeFailed: "JPEG 图像解码失败",
    segmentsCount: (n) => `${n} 个标记段`,
  },
  "zh-TW": {
    stageAria: "JPEG 影像預覽",
    structureBtn: "標記段",
    structureBtnAria: "檢視 JPEG 標記段結構",
    invalidSignature: "無效的 JPEG 檔案簽章",
    decodeFailed: "JPEG 影像解碼失敗",
    segmentsCount: (n) => `${n} 個標記段`,
  },
};

const plugin = createRasterImagePlugin<JpegSummaryMeta>({
  formatName: "JPEG",
  mime: "image/jpeg",
  rootClass: "jpeg-image-root",
  structureViewerId: "jpeg-segments",
  expectedSignatureText: JPEG_EXPECTED_SIG,
  signatureEndOffset: 1,
  minSignatureBytes: 3,
  hasValidSignature: hasValidJpegSignature,
  async extractMeta(fileSize, readSlice, isCancelled) {
    const res = await parseJpegStream(fileSize, readSlice, isCancelled);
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

    if (meta && meta.sofMarker !== null) {
      const profile = getSofProfileName(meta.sofMarker);
      const ch = getJpegChannelsLabel(meta.componentCount, meta.subsampling);
      badges.push({
        text: `${meta.precision}-bit ${profile}${ch ? ` · ${ch}` : ""}`,
        primary: badges.length === 0,
      });
    }

    if (meta?.exifCamera) {
      badges.push({ text: meta.exifCamera });
    }

    badges.push({ text: formatBytes(fileSize), primary: false });

    if (meta && meta.segmentCount > 0) {
      badges.push({ text: labels.segmentsCount(meta.segmentCount) });
    }

    return badges;
  },
  getFormatLabels(locale) {
    return FORMAT_LABELS[locale] ?? FORMAT_LABELS.en;
  },
});

export default plugin;
