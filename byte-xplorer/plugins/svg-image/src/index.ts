import type { PreviewPluginModule } from "../../../src/types/plugin";
import {
  formatBytes,
  MAX_IMAGE_BYTES,
  readAllFileBytes,
  toBlobPart,
} from "../../_icon-vec-shared/common";
import { createImageViewerPlugin } from "../../_icon-vec-shared/image-viewer";
import {
  getSvgMessages,
  getSvgReasonText,
  parseSvgBytes,
} from "../../_icon-vec-shared/svg-parser";

const plugin: PreviewPluginModule = createImageViewerPlugin({
  rootClass: "svg-image-root",
  formatLabel: "SVG",
  allowPixelation: false,
  svgFitMode: true,
  structureViewerId: "svg-structure",
  showTextButton: true,
  getStageAria: (locale) => getSvgMessages(locale).stageAria,
  getStructureBtnLabel: (locale) => getSvgMessages(locale).structureBtn,
  getStructureBtnAria: (locale) => getSvgMessages(locale).structureBtnAria,
  async load(ctx, isCancelled) {
    const fileSize = ctx.file.size;
    if (fileSize <= 0) {
      return { kind: "empty" };
    }

    if (fileSize > MAX_IMAGE_BYTES) {
      return {
        kind: "oversize",
        showStructureBtn: false,
        hexRange: { start: 0, end: 15 },
      };
    }

    const bytes = await readAllFileBytes(fileSize, ctx.file.readSlice, isCancelled, MAX_IMAGE_BYTES);
    if (!bytes || isCancelled()) return { kind: "empty" };
    if (bytes.byteLength === 0) return { kind: "empty" };

    const parsed = parseSvgBytes(bytes, fileSize);
    if (!parsed.ok) {
      return {
        kind: "mismatch",
        expectedHeader: parsed.expectedHeader,
        actualBytesHex: parsed.actualBytesHex,
        getReason: (locale) => getSvgReasonText(parsed.reasonKey, locale),
      };
    }

    const { info } = parsed;
    // Render safely through Blob URL inside <img> so embedded SVG scripts never execute in host DOM
    const blob = new Blob([toBlobPart(bytes)], { type: "image/svg+xml" });
    const hexStart = info.rootOffset;
    const hexEnd = Math.min(
      bytes.byteLength - 1,
      Math.max(hexStart, hexStart + info.rootTagLength - 1)
    );

    return {
      kind: "ready",
      getSnapshot(locale) {
        const m = getSvgMessages(locale);
        const badges: Array<{ text: string; primary?: boolean }> = [];
        if (info.width > 0 && info.height > 0) {
          badges.push({ text: `${info.width} × ${info.height}`, primary: true });
        }
        if (info.viewBox) {
          badges.push({ text: `viewBox ${info.viewBox}`, primary: badges.length === 0 });
        }
        badges.push({ text: m.elementsCount(info.totalElements) });
        badges.push({ text: formatBytes(fileSize) });

        return {
          blob,
          blobKey: "svg-main",
          fallbackWidth: info.width || 160,
          fallbackHeight: info.height || 160,
          badges,
          hexRange: { start: hexStart, end: hexEnd },
        };
      },
    };
  },
});

export default plugin;
