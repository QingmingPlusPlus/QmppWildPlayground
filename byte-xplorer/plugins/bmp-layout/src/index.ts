import type { PreviewPluginModule } from "../../../src/types/plugin";
import {
  buildBmpStructureModel,
  getBmpMessages,
  getBmpReasonText,
  parseBmpStream,
} from "../../_icon-vec-shared/bmp-parser";
import { createStructureViewerPlugin } from "../../_icon-vec-shared/structure-viewer";

const plugin: PreviewPluginModule = createStructureViewerPlugin({
  rootClass: "bmp-layout-root",
  formatLabel: "BMP",
  getBarMapAria: (locale) => getBmpMessages(locale).barMapAria,
  getLoadingText: (locale) => getBmpMessages(locale).loading,
  async load(ctx, isCancelled) {
    const parsed = await parseBmpStream(ctx.file.size, ctx.file.readSlice, isCancelled);
    if (!parsed.ok) {
      return {
        kind: "mismatch",
        expectedHeader: parsed.expectedHeader,
        actualBytesHex: parsed.actualBytesHex,
        getReason: (locale) => getBmpReasonText(parsed.reasonKey, locale),
      };
    }

    return {
      kind: "ok",
      getModel: (locale) => buildBmpStructureModel(parsed.info, locale),
    };
  },
});

export default plugin;
