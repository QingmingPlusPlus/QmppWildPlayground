import type { PreviewPluginModule } from "../../../src/types/plugin";
import { formatBytes, readAllFileBytes } from "../../_icon-vec-shared/common";
import { createStructureViewerPlugin } from "../../_icon-vec-shared/structure-viewer";
import {
  buildSvgStructureModel,
  getSvgMessages,
  getSvgReasonText,
  MAX_SVG_STRUCTURE_BYTES,
  parseSvgBytes,
} from "../../_icon-vec-shared/svg-parser";

const plugin: PreviewPluginModule = createStructureViewerPlugin({
  rootClass: "svg-structure-root",
  formatLabel: "SVG",
  getBarMapAria: (locale) => getSvgMessages(locale).barMapAria,
  getLoadingText: (locale) => getSvgMessages(locale).loading,
  async load(ctx, isCancelled) {
    const fileSize = ctx.file.size;
    if (fileSize > MAX_SVG_STRUCTURE_BYTES) {
      return {
        kind: "read-error",
        message: `SVG exceeds ${formatBytes(MAX_SVG_STRUCTURE_BYTES)} DOM inspection limit (${formatBytes(fileSize)})`,
      };
    }

    const bytes = await readAllFileBytes(
      fileSize,
      ctx.file.readSlice,
      isCancelled,
      MAX_SVG_STRUCTURE_BYTES
    );
    if (!bytes || isCancelled()) {
      return {
        kind: "mismatch",
        expectedHeader: "UTF-8 XML (<svg ...>)",
        actualBytesHex: "(empty)",
        getReason: (locale) => getSvgReasonText("binary-bytes", locale),
        showTextBtn: true,
      };
    }

    const parsed = parseSvgBytes(bytes, fileSize);
    if (!parsed.ok) {
      return {
        kind: "mismatch",
        expectedHeader: parsed.expectedHeader,
        actualBytesHex: parsed.actualBytesHex,
        getReason: (locale) => getSvgReasonText(parsed.reasonKey, locale),
        showTextBtn: true,
      };
    }

    return {
      kind: "ok",
      getModel: (locale) => buildSvgStructureModel(parsed.info, locale, ctx),
    };
  },
});

export default plugin;
