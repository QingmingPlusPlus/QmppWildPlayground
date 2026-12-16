import {
  buildGifStructureView,
  getGifStructureLabels,
  GIF_EXPECTED_SIG,
  parseGifStream,
  type ParsedGifData,
} from "../../_raster-shared/gif-parser";
import { createRasterStructurePlugin } from "../../_raster-shared/structure-viewer";

const plugin = createRasterStructurePlugin<ParsedGifData>({
  rootClass: "gif-blocks-root",
  idPrefix: "gif-blk",
  expectedSignatureText: GIF_EXPECTED_SIG,
  parse: parseGifStream,
  buildView: buildGifStructureView,
  getLabels: getGifStructureLabels,
});

export default plugin;
