import type { PreviewPluginModule } from "../../../src/types/plugin";
import { MAX_IMAGE_BYTES, readAllFileBytes } from "../../_icon-vec-shared/common";
import {
  buildIcoStructureModel,
  extractSingleIcoEntryBlob,
  getIcoMessages,
  getIcoReasonText,
  parseIcoBytes,
} from "../../_icon-vec-shared/ico-parser";
import { createStructureViewerPlugin } from "../../_icon-vec-shared/structure-viewer";

const plugin: PreviewPluginModule = createStructureViewerPlugin({
  rootClass: "ico-directory-root",
  formatLabel: "ICO",
  getBarMapAria: (locale) => getIcoMessages(locale).barMapAria,
  getLoadingText: (locale) => getIcoMessages(locale).loading,
  async load(ctx, isCancelled) {
    const fileSize = ctx.file.size;
    const bytes = await readAllFileBytes(fileSize, ctx.file.readSlice, isCancelled, MAX_IMAGE_BYTES);
    if (!bytes || isCancelled()) {
      return {
        kind: "mismatch",
        expectedHeader: "00 00 01 00 (ICO) / 00 00 02 00 (CUR)",
        actualBytesHex: "(empty)",
        getReason: (locale) => getIcoReasonText("invalid-header", locale),
      };
    }

    const parsed = parseIcoBytes(bytes, fileSize);
    if (!parsed.ok) {
      return {
        kind: "mismatch",
        expectedHeader: parsed.expectedHeader,
        actualBytesHex: parsed.actualBytesHex,
        getReason: (locale) => getIcoReasonText(parsed.reasonKey, locale),
      };
    }

    const { info } = parsed;
    const createdUrls: string[] = [];
    const thumbnailUrls: Array<string | undefined> = info.entries.map((entry) => {
      if (!entry.payloadInBounds) return undefined;
      const blob = extractSingleIcoEntryBlob(bytes, entry);
      const url = URL.createObjectURL(blob);
      createdUrls.push(url);
      return url;
    });

    if (isCancelled()) {
      for (const u of createdUrls) URL.revokeObjectURL(u);
      return {
        kind: "read-error",
        message: "Cancelled",
      };
    }

    return {
      kind: "ok",
      getModel: (locale) => buildIcoStructureModel(info, thumbnailUrls, locale, ctx),
      cleanup() {
        for (const u of createdUrls) {
          URL.revokeObjectURL(u);
        }
        createdUrls.length = 0;
      },
    };
  },
});

export default plugin;
