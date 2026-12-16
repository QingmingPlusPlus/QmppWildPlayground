import {
  buildJpegStructureView,
  getJpegStructureLabels,
  JPEG_EXPECTED_SIG,
  parseJpegStream,
  type ParsedJpegData,
} from "../../_raster-shared/jpeg-parser";
import { createRasterStructurePlugin } from "../../_raster-shared/structure-viewer";

const plugin = createRasterStructurePlugin<ParsedJpegData>({
  rootClass: "jpeg-segments-root",
  idPrefix: "jpeg-seg",
  expectedSignatureText: JPEG_EXPECTED_SIG,
  parse: parseJpegStream,
  buildView: buildJpegStructureView,
  getLabels: getJpegStructureLabels,
});

export default plugin;
