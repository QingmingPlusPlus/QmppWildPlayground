import { createRasterStructurePlugin } from "../../_raster-shared/structure-viewer";
import {
  buildWebpStructureView,
  getWebpStructureLabels,
  parseWebpStream,
  WEBP_EXPECTED_SIG,
  type ParsedWebpData,
} from "../../_raster-shared/webp-parser";

const plugin = createRasterStructurePlugin<ParsedWebpData>({
  rootClass: "webp-chunks-root",
  idPrefix: "webp-chunk",
  expectedSignatureText: WEBP_EXPECTED_SIG,
  parse: parseWebpStream,
  buildView: buildWebpStructureView,
  getLabels: getWebpStructureLabels,
});

export default plugin;
