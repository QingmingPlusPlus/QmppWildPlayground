import type { PreviewPluginModule } from "../../../src/types/plugin";
import {
  getBmpMessages,
  getBmpReasonText,
  parseBmpFromHeaderAndPreview,
  parseBmpStream,
} from "../../_icon-vec-shared/bmp-parser";
import {
  formatBytes,
  MAX_IMAGE_BYTES,
  readAllFileBytes,
  toBlobPart,
} from "../../_icon-vec-shared/common";
import { createImageViewerPlugin } from "../../_icon-vec-shared/image-viewer";

const plugin: PreviewPluginModule = createImageViewerPlugin({
  rootClass: "bmp-image-root",
  formatLabel: "BMP",
  allowPixelation: true,
  structureViewerId: "bmp-layout",
  getStageAria: (locale) => getBmpMessages(locale).stageAria,
  getStructureBtnLabel: (locale) => getBmpMessages(locale).layoutBtn,
  getStructureBtnAria: (locale) => getBmpMessages(locale).layoutBtnAria,
  async load(ctx, isCancelled) {
    const fileSize = ctx.file.size;
    if (fileSize <= 0) {
      return { kind: "empty" };
    }

    if (fileSize > MAX_IMAGE_BYTES) {
      const parsed = await parseBmpStream(fileSize, ctx.file.readSlice, isCancelled);
      if (isCancelled()) return { kind: "empty" };
      if (!parsed.ok) {
        return {
          kind: "mismatch",
          expectedHeader: parsed.expectedHeader,
          actualBytesHex: parsed.actualBytesHex,
          getReason: (locale) => getBmpReasonText(parsed.reasonKey, locale),
        };
      }
      const { info } = parsed;
      return {
        kind: "oversize",
        showStructureBtn: true,
        hexRange: { start: 0, end: 13 },
        getMetaBadges: (locale) => {
          const m = getBmpMessages(locale);
          return [
            `${info.width} × ${info.height} · ${info.bpp}-bit`,
            info.compressionShort,
            info.isTopDown ? m.topDown : m.bottomUp,
          ];
        },
      };
    }

    const bytes = await readAllFileBytes(fileSize, ctx.file.readSlice, isCancelled, MAX_IMAGE_BYTES);
    if (!bytes || isCancelled()) return { kind: "empty" };
    if (bytes.byteLength === 0) return { kind: "empty" };

    const parsed = parseBmpFromHeaderAndPreview(bytes, bytes.byteLength, new Uint8Array(0));
    if (!parsed.ok) {
      return {
        kind: "mismatch",
        expectedHeader: parsed.expectedHeader,
        actualBytesHex: parsed.actualBytesHex,
        getReason: (locale) => getBmpReasonText(parsed.reasonKey, locale),
      };
    }

    const { info } = parsed;
    const blob = new Blob([toBlobPart(bytes)], { type: "image/bmp" });
    const hexEnd = Math.min(13, bytes.byteLength - 1);

    return {
      kind: "ready",
      getSnapshot(locale) {
        const m = getBmpMessages(locale);
        return {
          blob,
          blobKey: "bmp-main",
          fallbackWidth: info.width,
          fallbackHeight: info.height,
          badges: [
            { text: `${info.width} × ${info.height} · ${info.bpp}-bit`, primary: true },
            { text: info.compressionShort },
            { text: info.isTopDown ? m.topDown : m.bottomUp },
            { text: formatBytes(fileSize) },
          ],
          hexRange: { start: 0, end: hexEnd },
        };
      },
    };
  },
});

export default plugin;
