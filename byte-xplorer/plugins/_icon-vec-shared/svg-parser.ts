import type { PreviewLocale, PreviewPluginContext } from "../../src/types/plugin";
import { formatHexBytes } from "./common";
import type { StructureItem, StructureModel, StructureSwatch } from "./structure-viewer";

export const MAX_SVG_STRUCTURE_BYTES = 16 * 1024 * 1024; // 16 MB DOM inspection ceiling
const MAX_NODE_CARDS = 150;

export interface SvgColorEntry {
  normalized: string;
  raw: string;
  count: number;
  firstByteOffset: number;
  firstByteEnd: number;
}

export interface SvgXmlDeclInfo {
  raw: string;
  version: string | null;
  encoding: string | null;
  standalone: string | null;
  offset: number;
  length: number;
  previewHex: string;
}

export interface SvgNodeRecord {
  tagName: string;
  attributes: Array<[string, string]>;
  textSnippet: string;
  colors: string[];
  offset: number;
  tagLength: number;
  fullLength: number;
  previewHex: string;
}

export interface SvgDefsSummary {
  offset: number;
  fullLength: number;
  previewHex: string;
  counts: {
    gradients: number;
    filters: number;
    clipPaths: number;
    masks: number;
    symbols: number;
    patterns: number;
    styles: number;
    other: number;
  };
  ids: string[];
  gradientSwatches: Array<{ color: string; label: string }>;
}

export interface ParsedSvgInfo {
  fileSize: number;
  encoding: string;
  bomLength: number;
  width: number;
  height: number;
  widthAttr: string;
  heightAttr: string;
  viewBox: string;
  xmlns: string;
  version: string;
  preserveAspectRatio: string;
  rootAttributes: Array<[string, string]>;
  rootOffset: number;
  rootTagLength: number;
  rootFullLength: number;
  rootPreviewHex: string;
  xmlDecl: SvgXmlDeclInfo | null;
  titles: Array<{ tag: "title" | "desc"; text: string; offset: number; length: number; previewHex: string }>;
  defs: SvgDefsSummary[];
  topStyles: Array<{ offset: number; length: number; snippet: string; previewHex: string }>;
  totalElements: number;
  tagCounts: Array<[string, number]>;
  shapeNodes: SvgNodeRecord[];
  totalShapeNodes: number;
  colors: SvgColorEntry[];
}

export type ParseSvgResult =
  | { ok: true; info: ParsedSvgInfo }
  | {
      ok: false;
      expectedHeader: string;
      actualBytesHex: string;
      reasonKey: "binary-bytes" | "invalid-xml" | "no-svg-root";
    };

export interface SvgMessages {
  stageAria: string;
  structureBtn: string;
  structureBtnAria: string;
  barMapAria: string;
  loading: string;
  binaryBytes: string;
  invalidXml: string;
  noSvgRoot: string;
  elementsCount: (n: number) => string;
  xmlDeclLabel: string;
  versionLabel: string;
  encodingLabel: string;
  standaloneLabel: string;
  dimensionsLabel: string;
  viewBoxLabel: string;
  namespaceLabel: string;
  preserveAspectLabel: string;
  titleCardSummary: (tag: string, text: string) => string;
  textContentLabel: string;
  paletteSummary: (n: number) => string;
  uniqueColorsLabel: string;
  colorRefsLabel: string;
  defsSummary: (parts: string[]) => string;
  gradientsLabel: string;
  filtersLabel: string;
  clipMaskLabel: string;
  symbolsPatternsLabel: string;
  stylesLabel: string;
  definedIdsLabel: string;
  inventoryTag: string;
  inventorySummary: (total: number, kinds: number) => string;
  totalElementsLabel: string;
  uniqueTagTypesLabel: string;
  tagBreakdownLabel: string;
  elementLabel: string;
  truncatedNodesNotice: (shown: number, total: number) => string;
  viewSourceBtn: string;
}

const SVG_I18N: Record<PreviewLocale, SvgMessages> = {
  en: {
    stageAria: "SVG vector preview",
    structureBtn: "DOM Structure",
    structureBtnAria: "Inspect SVG DOM structure",
    barMapAria: "SVG Structural Byte Map",
    loading: "Parsing SVG DOM structure…",
    binaryBytes: "File contains binary non-text bytes and is not a valid XML SVG.",
    invalidXml: "File could not be parsed as well-formed SVG XML.",
    noSvgRoot: "No <svg> root element found in XML document.",
    elementsCount: (n) => (n === 1 ? "1 Element" : `${n} Elements`),
    xmlDeclLabel: "XML Declaration",
    versionLabel: "Version",
    encodingLabel: "Encoding",
    standaloneLabel: "Standalone",
    dimensionsLabel: "Dimensions",
    viewBoxLabel: "viewBox",
    namespaceLabel: "Namespace",
    preserveAspectLabel: "preserveAspectRatio",
    titleCardSummary: (_tag, text) => text || "(empty)",
    textContentLabel: "Content",
    paletteSummary: (n) => `${n} extracted palette color${n === 1 ? "" : "s"}`,
    uniqueColorsLabel: "Unique Colors",
    colorRefsLabel: "Color References",
    defsSummary: (parts) => (parts.length > 0 ? parts.join(" · ") : "Definitions container"),
    gradientsLabel: "Gradients",
    filtersLabel: "Filters",
    clipMaskLabel: "ClipPaths / Masks",
    symbolsPatternsLabel: "Symbols / Patterns",
    stylesLabel: "Style Blocks",
    definedIdsLabel: "Defined IDs",
    inventoryTag: "NODES",
    inventorySummary: (total, kinds) => `${total} elements across ${kinds} tag types`,
    totalElementsLabel: "Total Elements",
    uniqueTagTypesLabel: "Tag Types",
    tagBreakdownLabel: "Element Counts",
    elementLabel: "Element",
    truncatedNodesNotice: (shown, total) =>
      `Showing first ${shown} of ${total.toLocaleString("en-US")} shape/group nodes`,
    viewSourceBtn: "Text",
  },
  "zh-CN": {
    stageAria: "SVG 矢量图预览",
    structureBtn: "节点结构",
    structureBtnAria: "查看 SVG DOM 节点结构",
    barMapAria: "SVG 节点结构字节分布",
    loading: "正在解析 SVG 节点结构…",
    binaryBytes: "文件包含二进制非文本字节，不符合 SVG (XML) 矢量图格式。",
    invalidXml: "XML 解析失败，文件不是格式良好的 SVG 文档。",
    noSvgRoot: "文档中未找到 <svg> 根节点，无法按 SVG 矢量结构解析。",
    elementsCount: (n) => `${n} 个节点`,
    xmlDeclLabel: "XML 声明",
    versionLabel: "版本",
    encodingLabel: "编码",
    standaloneLabel: "独立声明",
    dimensionsLabel: "画布尺寸",
    viewBoxLabel: "viewBox",
    namespaceLabel: "命名空间",
    preserveAspectLabel: "缩放对齐",
    titleCardSummary: (_tag, text) => text || "(空)",
    textContentLabel: "文本内容",
    paletteSummary: (n) => `提取到 ${n} 种色板颜色`,
    uniqueColorsLabel: "独立色值数",
    colorRefsLabel: "颜色引用总数",
    defsSummary: (parts) => (parts.length > 0 ? parts.join(" · ") : "资源定义容器"),
    gradientsLabel: "渐变",
    filtersLabel: "滤镜",
    clipMaskLabel: "裁剪 / 蒙版",
    symbolsPatternsLabel: "符号 / 图案",
    stylesLabel: "样式表",
    definedIdsLabel: "已定义 ID",
    inventoryTag: "NODES",
    inventorySummary: (total, kinds) => `共 ${total} 个元素，涵盖 ${kinds} 种标签`,
    totalElementsLabel: "元素总数",
    uniqueTagTypesLabel: "标签种类",
    tagBreakdownLabel: "标签分布统计",
    elementLabel: "节点标签",
    truncatedNodesNotice: (shown, total) =>
      `仅展示前 ${shown} 个图形/分组节点（共 ${total.toLocaleString("en-US")} 个）`,
    viewSourceBtn: "文本",
  },
  "zh-TW": {
    stageAria: "SVG 向量圖預覽",
    structureBtn: "節點結構",
    structureBtnAria: "檢視 SVG DOM 節點結構",
    barMapAria: "SVG 節點結構位元組分布",
    loading: "正在解析 SVG 節點結構…",
    binaryBytes: "檔案包含二進位非文字位元組，不符合 SVG (XML) 向量圖格式。",
    invalidXml: "XML 解析失敗，檔案不是格式良好的 SVG 文件。",
    noSvgRoot: "文件中未找到 <svg> 根節點，無法按 SVG 向量結構解析。",
    elementsCount: (n) => `${n} 個節點`,
    xmlDeclLabel: "XML 宣告",
    versionLabel: "版本",
    encodingLabel: "編碼",
    standaloneLabel: "獨立宣告",
    dimensionsLabel: "畫布尺寸",
    viewBoxLabel: "viewBox",
    namespaceLabel: "命名空間",
    preserveAspectLabel: "縮放對齊",
    titleCardSummary: (_tag, text) => text || "(空)",
    textContentLabel: "文字內容",
    paletteSummary: (n) => `擷取到 ${n} 種色盤顏色`,
    uniqueColorsLabel: "獨立色值數",
    colorRefsLabel: "顏色參照總數",
    defsSummary: (parts) => (parts.length > 0 ? parts.join(" · ") : "資源定義容器"),
    gradientsLabel: "漸層",
    filtersLabel: "濾鏡",
    clipMaskLabel: "裁切 / 遮罩",
    symbolsPatternsLabel: "符號 / 圖樣",
    stylesLabel: "樣式表",
    definedIdsLabel: "已定義 ID",
    inventoryTag: "NODES",
    inventorySummary: (total, kinds) => `共 ${total} 個元素，涵蓋 ${kinds} 種標籤`,
    totalElementsLabel: "元素總數",
    uniqueTagTypesLabel: "標籤種類",
    tagBreakdownLabel: "標籤分布統計",
    elementLabel: "節點標籤",
    truncatedNodesNotice: (shown, total) =>
      `僅顯示前 ${shown} 個圖形/群組節點（共 ${total.toLocaleString("en-US")} 個）`,
    viewSourceBtn: "文字",
  },
};

export function getSvgMessages(locale: PreviewLocale): SvgMessages {
  return SVG_I18N[locale] ?? SVG_I18N.en;
}

export function getSvgReasonText(
  reasonKey: "binary-bytes" | "invalid-xml" | "no-svg-root",
  locale: PreviewLocale
): string {
  const m = getSvgMessages(locale);
  if (reasonKey === "binary-bytes") return m.binaryBytes;
  if (reasonKey === "invalid-xml") return m.invalidXml;
  return m.noSvgRoot;
}

interface TextDecodeResult {
  isText: boolean;
  encoding: "UTF-8" | "UTF-8 BOM" | "UTF-16 LE" | "UTF-16 BE";
  bomLength: number;
  text: string;
}

function decodeSvgText(bytes: Uint8Array): TextDecodeResult {
  if (bytes.byteLength === 0) {
    return { isText: false, encoding: "UTF-8", bomLength: 0, text: "" };
  }

  // BOM checks
  if (bytes.byteLength >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const body = bytes.subarray(3);
    if (!looksLikeTextSample(body)) {
      return { isText: false, encoding: "UTF-8 BOM", bomLength: 3, text: "" };
    }
    return {
      isText: true,
      encoding: "UTF-8 BOM",
      bomLength: 3,
      text: new TextDecoder("utf-8", { fatal: false }).decode(body),
    };
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      isText: true,
      encoding: "UTF-16 LE",
      bomLength: 2,
      text: new TextDecoder("utf-16le", { fatal: false }).decode(bytes.subarray(2)),
    };
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      isText: true,
      encoding: "UTF-16 BE",
      bomLength: 2,
      text: new TextDecoder("utf-16be", { fatal: false }).decode(bytes.subarray(2)),
    };
  }

  if (!looksLikeTextSample(bytes)) {
    return { isText: false, encoding: "UTF-8", bomLength: 0, text: "" };
  }

  try {
    const sampleLen = Math.min(bytes.byteLength, 8192);
    // Validate strict UTF-8 on trimmed head sample
    const sample = trimIncompleteUtf8Tail(bytes.subarray(0, sampleLen));
    new TextDecoder("utf-8", { fatal: true }).decode(sample);
  } catch {
    return { isText: false, encoding: "UTF-8", bomLength: 0, text: "" };
  }

  return {
    isText: true,
    encoding: "UTF-8",
    bomLength: 0,
    text: new TextDecoder("utf-8", { fatal: false }).decode(bytes),
  };
}

function looksLikeTextSample(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.byteLength, 8192);
  let controlCount = 0;
  for (let i = 0; i < limit; i++) {
    const b = bytes[i];
    if (b === 0x00) return false;
    if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d && b !== 0x0c && b !== 0x0b) {
      controlCount++;
    }
  }
  return limit > 0 && controlCount / limit <= 0.01;
}

function trimIncompleteUtf8Tail(sample: Uint8Array): Uint8Array {
  let end = sample.byteLength;
  let cont = 0;
  while (end > 0 && cont < 3 && (sample[end - 1] & 0xc0) === 0x80) {
    end--;
    cont++;
  }
  if (end > 0) {
    const lead = sample[end - 1];
    let needed = 0;
    if ((lead & 0xe0) === 0xc0) needed = 2;
    else if ((lead & 0xf0) === 0xe0) needed = 3;
    else if ((lead & 0xf8) === 0xf0) needed = 4;
    if (needed > 0 && cont + 1 < needed) {
      return sample.subarray(0, end - 1);
    }
  }
  return sample;
}

function utf8ByteLenOfSlice(text: string, start: number, end: number): number {
  let bytes = 0;
  for (let i = start; i < end; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < end) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

interface CharToByteMapper {
  at(charIdx: number): number;
}

function createCharToByteMapper(
  text: string,
  encoding: TextDecodeResult["encoding"],
  bomLength: number
): CharToByteMapper {
  if (encoding === "UTF-16 LE" || encoding === "UTF-16 BE") {
    return {
      at(charIdx: number): number {
        return bomLength + Math.max(0, charIdx) * 2;
      },
    };
  }

  // Forward-cached UTF-8 byte offset mapper with sparse checkpoints every 256 chars
  const STEP = 256;
  const checkpoints: number[] = [bomLength];
  let acc = bomLength;
  for (let i = 0; i < text.length; i += STEP) {
    const end = Math.min(text.length, i + STEP);
    acc += utf8ByteLenOfSlice(text, i, end);
    checkpoints.push(acc);
  }

  return {
    at(charIdx: number): number {
      const clamped = Math.max(0, Math.min(text.length, charIdx));
      const bucket = Math.floor(clamped / STEP);
      const bucketStart = bucket * STEP;
      return checkpoints[bucket] + utf8ByteLenOfSlice(text, bucketStart, clamped);
    },
  };
}

interface TagSpan {
  tagName: string;
  startChar: number;
  openEndChar: number;
  fullEndChar: number;
}

interface ScannedXmlTokens {
  xmlDecl: { raw: string; startChar: number; endChar: number } | null;
  elements: TagSpan[];
}

function scanXmlTags(text: string): ScannedXmlTokens {
  let xmlDecl: { raw: string; startChar: number; endChar: number } | null = null;
  const elements: TagSpan[] = [];
  const stack: TagSpan[] = [];

  const n = text.length;
  let i = 0;
  while (i < n) {
    const lt = text.indexOf("<", i);
    if (lt < 0) break;

    // Comment <!-- ... -->
    if (text.startsWith("<!--", lt)) {
      const end = text.indexOf("-->", lt + 4);
      i = end >= 0 ? end + 3 : n;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (text.startsWith("<![CDATA[", lt)) {
      const end = text.indexOf("]]>", lt + 9);
      i = end >= 0 ? end + 3 : n;
      continue;
    }

    // DOCTYPE or other declaration <! ... >
    if (text.startsWith("<!", lt)) {
      const gt = text.indexOf(">", lt + 2);
      i = gt >= 0 ? gt + 1 : n;
      continue;
    }

    // Processing instruction <? ... ?>
    if (text.startsWith("<?", lt)) {
      const end = text.indexOf("?>", lt + 2);
      const closePos = end >= 0 ? end + 2 : n;
      const raw = text.slice(lt, closePos);
      if (!xmlDecl && /^<\?xml(?:\s|\?>)/i.test(raw)) {
        xmlDecl = { raw, startChar: lt, endChar: closePos };
      }
      i = closePos;
      continue;
    }

    // Closing tag </name>
    if (text.startsWith("</", lt)) {
      const gt = text.indexOf(">", lt + 2);
      const closeEnd = gt >= 0 ? gt + 1 : n;
      const rawName = text.slice(lt + 2, gt >= 0 ? gt : n).trim();
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].tagName === rawName || stack[s].tagName.toLowerCase() === rawName.toLowerCase()) {
          stack[s].fullEndChar = closeEnd;
          stack.splice(s, 1);
          break;
        }
      }
      i = closeEnd;
      continue;
    }

    // Opening or self-closing tag: scan respecting quoted attribute values
    let pos = lt + 1;
    while (pos < n && /[a-zA-Z0-9_.:-]/.test(text[pos])) pos++;
    const tagName = text.slice(lt + 1, pos);
    if (!tagName) {
      i = lt + 1;
      continue;
    }

    let quote: string | null = null;
    while (pos < n) {
      const ch = text[pos];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        pos++;
        break;
      }
      pos++;
    }

    const openEndChar = pos;
    const isSelfClosing = openEndChar >= 2 && text[openEndChar - 2] === "/";
    const span: TagSpan = {
      tagName,
      startChar: lt,
      openEndChar,
      fullEndChar: openEndChar,
    };
    elements.push(span);
    if (!isSelfClosing) {
      stack.push(span);
    }
    i = openEndChar;
  }

  return { xmlDecl, elements };
}

const CSS_NAMED_COLORS = new Set([
  "black", "silver", "gray", "grey", "white", "maroon", "red", "purple", "fuchsia",
  "green", "lime", "olive", "yellow", "navy", "blue", "teal", "aqua", "orange",
  "aliceblue", "antiquewhite", "aquamarine", "azure", "beige", "bisque", "blanchedalmond",
  "blueviolet", "brown", "burlywood", "cadetblue", "chartreuse", "chocolate", "coral",
  "cornflowerblue", "cornsilk", "crimson", "cyan", "darkblue", "darkcyan", "darkgoldenrod",
  "darkgray", "darkgreen", "darkgrey", "darkkhaki", "darkmagenta", "darkolivegreen",
  "darkorange", "darkorchid", "darkred", "darksalmon", "darkseagreen", "darkslateblue",
  "darkslategray", "darkslategrey", "darkturquoise", "darkviolet", "deeppink", "deepskyblue",
  "dimgray", "dimgrey", "dodgerblue", "firebrick", "floralwhite", "forestgreen", "gainsboro",
  "ghostwhite", "gold", "goldenrod", "greenyellow", "honeydew", "hotpink", "indianred",
  "indigo", "ivory", "khaki", "lavender", "lavenderblush", "lawngreen", "lemonchiffon",
  "lightblue", "lightcoral", "lightcyan", "lightgoldenrodyellow", "lightgray", "lightgreen",
  "lightgrey", "lightpink", "lightsalmon", "lightseagreen", "lightskyblue", "lightslategray",
  "lightslategrey", "lightsteelblue", "lightyellow", "limegreen", "linen", "magenta",
  "mediumaquamarine", "mediumblue", "mediumorchid", "mediumpurple", "mediumseagreen",
  "mediumslateblue", "mediumspringgreen", "mediumturquoise", "mediumvioletred", "midnightblue",
  "mintcream", "mistyrose", "moccasin", "navajowhite", "oldlace", "olivedrab", "orangered",
  "orchid", "palegoldenrod", "palegreen", "paleturquoise", "palevioletred", "papayawhip",
  "peachpuff", "peru", "pink", "plum", "powderblue", "rebeccapurple", "rosybrown", "royalblue",
  "saddlebrown", "salmon", "sandybrown", "seagreen", "seashell", "sienna", "skyblue",
  "slateblue", "slategray", "slategrey", "snow", "springgreen", "steelblue", "tan", "thistle",
  "tomato", "turquoise", "violet", "wheat", "whitesmoke", "yellowgreen",
]);

function normalizeColorValue(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower === "none" ||
    lower === "transparent" ||
    lower === "currentcolor" ||
    lower === "inherit" ||
    lower === "initial" ||
    lower === "unset" ||
    lower.startsWith("url(") ||
    lower.startsWith("var(")
  ) {
    return null;
  }

  // Hex color #RGB, #RGBA, #RRGGBB, #RRGGBBAA
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  // rgb(...) / rgba(...) / hsl(...) / hsla(...)
  if (/^(?:rgba?|hsla?)\(\s*[\d.%+\-,\s/]+\)$/i.test(trimmed)) {
    return lower.replace(/\s+/g, " ");
  }

  if (CSS_NAMED_COLORS.has(lower)) {
    return lower;
  }

  return null;
}

const COLOR_ATTRS = new Set(["fill", "stroke", "stop-color", "flood-color", "lighting-color", "color"]);
const SHAPE_AND_GROUP_TAGS = new Set([
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "use",
  "image",
  "a",
  "switch",
  "foreignobject",
]);

function extractColorsFromStyleText(styleText: string): string[] {
  const out: string[] = [];
  const re = /(?:^|[;{\s])(fill|stroke|stop-color|flood-color|lighting-color|color)\s*:\s*([^;!}]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(styleText)) !== null) {
    const norm = normalizeColorValue(m[2]);
    if (norm) out.push(norm);
  }
  return out;
}

function parseNumericLength(val: string | null): number {
  if (!val) return 0;
  const trimmed = val.trim();
  if (trimmed.endsWith("%")) return 0;
  const parsed = parseFloat(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function clipStr(s: string, maxLen: number): string {
  const compact = s.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  return compact.slice(0, maxLen) + "…";
}

export function parseSvgBytes(bytes: Uint8Array, fileSize = bytes.byteLength): ParseSvgResult {
  const actualBytesHex =
    bytes.byteLength > 0
      ? formatHexBytes(bytes.subarray(0, Math.min(12, bytes.byteLength)))
      : "(empty)";

  const decoded = decodeSvgText(bytes);
  if (!decoded.isText || !decoded.text.trim()) {
    return {
      ok: false,
      expectedHeader: "UTF-8 XML (<svg ...>)",
      actualBytesHex,
      reasonKey: "binary-bytes",
    };
  }

  const fullText = decoded.text;
  const parser = new DOMParser();
  const doc = parser.parseFromString(fullText, "image/svg+xml");

  const parserError = doc.querySelector("parsererror");
  if (parserError) {
    return {
      ok: false,
      expectedHeader: '<svg xmlns="http://www.w3.org/2000/svg" ...>',
      actualBytesHex,
      reasonKey: "invalid-xml",
    };
  }

  const rootEl = doc.documentElement;
  if (!rootEl || rootEl.localName.toLowerCase() !== "svg") {
    return {
      ok: false,
      expectedHeader: '<svg xmlns="http://www.w3.org/2000/svg" ...>',
      actualBytesHex,
      reasonKey: "no-svg-root",
    };
  }

  const byteMap = createCharToByteMapper(fullText, decoded.encoding, decoded.bomLength);
  const scanned = scanXmlTags(fullText);

  const sliceHexPreview = (startByte: number, length: number): string => {
    const safeStart = Math.max(0, Math.min(bytes.byteLength, startByte));
    const safeEnd = Math.max(safeStart, Math.min(bytes.byteLength, safeStart + length));
    return formatHexBytes(bytes.subarray(safeStart, safeEnd), 28);
  };

  let xmlDecl: SvgXmlDeclInfo | null = null;
  if (scanned.xmlDecl) {
    const raw = scanned.xmlDecl.raw;
    const offset = byteMap.at(scanned.xmlDecl.startChar);
    const endByte = byteMap.at(scanned.xmlDecl.endChar);
    const length = Math.max(1, endByte - offset);
    const verMatch = /\bversion\s*=\s*["']([^"']+)["']/i.exec(raw);
    const encMatch = /\bencoding\s*=\s*["']([^"']+)["']/i.exec(raw);
    const stMatch = /\bstandalone\s*=\s*["']([^"']+)["']/i.exec(raw);
    xmlDecl = {
      raw,
      version: verMatch ? verMatch[1] : null,
      encoding: encMatch ? encMatch[1] : null,
      standalone: stMatch ? stMatch[1] : null,
      offset,
      length,
      previewHex: sliceHexPreview(offset, length),
    };
  }

  // Pair DOM elements in preorder with scanned XML tags
  const allDomElements: Element[] = [];
  function collectElements(el: Element) {
    allDomElements.push(el);
    for (let c = 0; c < el.children.length; c++) {
      collectElements(el.children[c]);
    }
  }
  collectElements(rootEl);

  // Align scanned tag list starting at the first <svg tag
  let tagCursor = scanned.elements.findIndex((t) => t.tagName.toLowerCase().endsWith("svg"));
  if (tagCursor < 0) tagCursor = 0;

  const elementSpans = new Map<Element, { offset: number; tagLength: number; fullLength: number }>();
  for (const el of allDomElements) {
    const localLower = el.localName.toLowerCase();
    const fullLower = el.tagName.toLowerCase();
    let matched: TagSpan | null = null;
    for (let look = tagCursor; look < Math.min(scanned.elements.length, tagCursor + 12); look++) {
      const cand = scanned.elements[look];
      const candLower = cand.tagName.toLowerCase();
      if (candLower === fullLower || candLower === localLower || candLower.endsWith(`:${localLower}`)) {
        matched = cand;
        tagCursor = look + 1;
        break;
      }
    }
    if (matched) {
      const startByte = byteMap.at(matched.startChar);
      const openEndByte = byteMap.at(matched.openEndChar);
      const fullEndByte = byteMap.at(matched.fullEndChar);
      elementSpans.set(el, {
        offset: startByte,
        tagLength: Math.max(1, openEndByte - startByte),
        fullLength: Math.max(1, fullEndByte - startByte),
      });
    } else {
      elementSpans.set(el, { offset: 0, tagLength: 1, fullLength: 1 });
    }
  }

  const rootSpan = elementSpans.get(rootEl) ?? { offset: 0, tagLength: bytes.byteLength, fullLength: bytes.byteLength };
  const rootAttributes: Array<[string, string]> = [];
  for (let i = 0; i < rootEl.attributes.length; i++) {
    const attr = rootEl.attributes[i];
    rootAttributes.push([attr.name, attr.value]);
  }

  const widthAttr = rootEl.getAttribute("width") ?? "";
  const heightAttr = rootEl.getAttribute("height") ?? "";
  const viewBox = rootEl.getAttribute("viewBox") ?? rootEl.getAttribute("viewbox") ?? "";
  const xmlns = rootEl.getAttribute("xmlns") ?? "";
  const version = rootEl.getAttribute("version") ?? "";
  const preserveAspectRatio = rootEl.getAttribute("preserveAspectRatio") ?? "";

  let width = parseNumericLength(widthAttr);
  let height = parseNumericLength(heightAttr);
  if ((!width || !height) && viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every((v) => Number.isFinite(v))) {
      if (!width && parts[2] > 0) width = parts[2];
      if (!height && parts[3] > 0) height = parts[3];
    }
  }

  // Collect metadata, defs, inventory, shapes, and color palette
  const tagCountMap = new Map<string, number>();
  const colorMap = new Map<string, SvgColorEntry>();
  const titles: ParsedSvgInfo["titles"] = [];
  const defs: SvgDefsSummary[] = [];
  const topStyles: ParsedSvgInfo["topStyles"] = [];
  const shapeNodes: SvgNodeRecord[] = [];
  let totalShapeNodes = 0;

  function recordColor(norm: string, raw: string, offset: number, length: number) {
    const existing = colorMap.get(norm);
    if (existing) {
      existing.count++;
    } else {
      colorMap.set(norm, {
        normalized: norm,
        raw,
        count: 1,
        firstByteOffset: offset,
        firstByteEnd: Math.max(offset, offset + length - 1),
      });
    }
  }

  // Track descendants inside <defs> so we don't duplicate them as top-level shape cards
  const insideDefsSet = new Set<Element>();
  for (const el of allDomElements) {
    if (el.localName.toLowerCase() === "defs") {
      const markSubtree = (node: Element) => {
        for (let c = 0; c < node.children.length; c++) {
          insideDefsSet.add(node.children[c]);
          markSubtree(node.children[c]);
        }
      };
      markSubtree(el);
    }
  }

  for (const el of allDomElements) {
    const lower = el.localName.toLowerCase();
    tagCountMap.set(lower, (tagCountMap.get(lower) ?? 0) + 1);
    const span = elementSpans.get(el) ?? { offset: 0, tagLength: 1, fullLength: 1 };

    // Extract colors from attributes & style
    const elColors: string[] = [];
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      const attrLower = a.name.toLowerCase();
      if (COLOR_ATTRS.has(attrLower)) {
        const norm = normalizeColorValue(a.value);
        if (norm) {
          elColors.push(norm);
          recordColor(norm, a.value.trim(), span.offset, span.tagLength);
        }
      } else if (attrLower === "style") {
        const styleColors = extractColorsFromStyleText(a.value);
        for (const c of styleColors) {
          elColors.push(c);
          recordColor(c, c, span.offset, span.tagLength);
        }
      }
    }

    if (lower === "style") {
      const cssText = el.textContent ?? "";
      for (const c of extractColorsFromStyleText(cssText)) {
        recordColor(c, c, span.offset, span.fullLength);
      }
      if (!insideDefsSet.has(el)) {
        topStyles.push({
          offset: span.offset,
          length: span.fullLength,
          snippet: clipStr(cssText, 120),
          previewHex: sliceHexPreview(span.offset, span.fullLength),
        });
      }
      continue;
    }

    if ((lower === "title" || lower === "desc") && el.parentElement === rootEl) {
      titles.push({
        tag: lower,
        text: clipStr(el.textContent ?? "", 240),
        offset: span.offset,
        length: span.fullLength,
        previewHex: sliceHexPreview(span.offset, span.fullLength),
      });
      continue;
    }

    if (lower === "defs") {
      const counts = {
        gradients: 0,
        filters: 0,
        clipPaths: 0,
        masks: 0,
        symbols: 0,
        patterns: 0,
        styles: 0,
        other: 0,
      };
      const ids: string[] = [];
      const gradientSwatches: Array<{ color: string; label: string }> = [];
      const seenGradColors = new Set<string>();

      for (let c = 0; c < el.children.length; c++) {
        const child = el.children[c];
        const cTag = child.localName.toLowerCase();
        const cid = child.getAttribute("id");
        if (cid && ids.length < 16) ids.push(`#${cid}`);

        if (cTag === "lineargradient" || cTag === "radialgradient") {
          counts.gradients++;
          const stops = child.querySelectorAll("stop");
          stops.forEach((st) => {
            const rawStop =
              st.getAttribute("stop-color") ??
              extractColorsFromStyleText(st.getAttribute("style") ?? "")[0] ??
              "";
            const norm = normalizeColorValue(rawStop);
            if (norm && !seenGradColors.has(norm) && gradientSwatches.length < 24) {
              seenGradColors.add(norm);
              const offAttr = st.getAttribute("offset");
              gradientSwatches.push({
                color: norm,
                label: offAttr ? `${norm} (${offAttr})` : norm,
              });
            }
          });
        } else if (cTag === "filter") {
          counts.filters++;
        } else if (cTag === "clippath") {
          counts.clipPaths++;
        } else if (cTag === "mask") {
          counts.masks++;
        } else if (cTag === "symbol") {
          counts.symbols++;
        } else if (cTag === "pattern") {
          counts.patterns++;
        } else if (cTag === "style") {
          counts.styles++;
        } else {
          counts.other++;
        }
      }

      defs.push({
        offset: span.offset,
        fullLength: span.fullLength,
        previewHex: sliceHexPreview(span.offset, span.fullLength),
        counts,
        ids,
        gradientSwatches,
      });
      continue;
    }

    if (el !== rootEl && !insideDefsSet.has(el) && SHAPE_AND_GROUP_TAGS.has(lower)) {
      totalShapeNodes++;
      if (shapeNodes.length < MAX_NODE_CARDS) {
        const attrs: Array<[string, string]> = [];
        for (let i = 0; i < el.attributes.length; i++) {
          const a = el.attributes[i];
          attrs.push([a.name, a.value]);
        }
        const textSnippet =
          lower === "text" || lower === "tspan" ? clipStr(el.textContent ?? "", 80) : "";

        shapeNodes.push({
          tagName: el.localName,
          attributes: attrs,
          textSnippet,
          colors: Array.from(new Set(elColors)),
          offset: span.offset,
          tagLength: span.tagLength,
          fullLength: span.fullLength,
          previewHex: sliceHexPreview(span.offset, span.tagLength),
        });
      }
    }
  }

  const tagCounts = Array.from(tagCountMap.entries()).sort((a, b) => b[1] - a[1]);
  const colors = Array.from(colorMap.values()).sort((a, b) => b.count - a.count);

  return {
    ok: true,
    info: {
      fileSize,
      encoding: decoded.encoding,
      bomLength: decoded.bomLength,
      width: Math.round(width),
      height: Math.round(height),
      widthAttr,
      heightAttr,
      viewBox,
      xmlns,
      version,
      preserveAspectRatio,
      rootAttributes,
      rootOffset: rootSpan.offset,
      rootTagLength: rootSpan.tagLength,
      rootFullLength: rootSpan.fullLength,
      rootPreviewHex: sliceHexPreview(rootSpan.offset, rootSpan.tagLength),
      xmlDecl,
      titles,
      defs,
      topStyles,
      totalElements: allDomElements.length,
      tagCounts,
      shapeNodes,
      totalShapeNodes,
      colors,
    },
  };
}

export function buildSvgStructureModel(
  info: ParsedSvgInfo,
  locale: PreviewLocale,
  ctx: PreviewPluginContext
): StructureModel {
  const m = getSvgMessages(locale);
  const items: StructureItem[] = [];

  // 1. XML Declaration (if present)
  if (info.xmlDecl) {
    const d = info.xmlDecl;
    const fields: StructureItem["fields"] = [{ label: m.xmlDeclLabel, value: d.raw, wide: true }];
    if (d.version) fields.push({ label: m.versionLabel, value: d.version });
    if (d.encoding) fields.push({ label: m.encodingLabel, value: d.encoding });
    if (d.standalone) fields.push({ label: m.standaloneLabel, value: d.standalone });

    items.push({
      tag: "<?xml?>",
      isCritical: false,
      offset: d.offset,
      totalSize: d.length,
      summary: d.raw,
      summaryMono: true,
      fields,
      rawParts: [{ cls: "data", title: `UTF-8 (${d.length} B)`, hex: d.previewHex }],
    });
  }

  // 2. <svg> Root Attributes
  const rootFields: StructureItem["fields"] = [];
  if (info.widthAttr || info.heightAttr || (info.width > 0 && info.height > 0)) {
    const dimVal =
      info.widthAttr || info.heightAttr
        ? `${info.widthAttr || "auto"} × ${info.heightAttr || "auto"}`
        : `${info.width} × ${info.height}`;
    rootFields.push({ label: m.dimensionsLabel, value: dimVal });
  }
  if (info.viewBox) {
    rootFields.push({ label: m.viewBoxLabel, value: info.viewBox });
  }
  if (info.xmlns) {
    rootFields.push({ label: m.namespaceLabel, value: info.xmlns });
  }
  if (info.version) {
    rootFields.push({ label: m.versionLabel, value: info.version });
  }
  if (info.preserveAspectRatio) {
    rootFields.push({ label: m.preserveAspectLabel, value: info.preserveAspectRatio });
  }
  const coreRootSet = new Set(["width", "height", "viewbox", "xmlns", "version", "preserveaspectratio"]);
  for (const [k, v] of info.rootAttributes) {
    if (!coreRootSet.has(k.toLowerCase())) {
      rootFields.push({ label: k, value: clipStr(v, 160) });
    }
  }

  const rootSummaryParts: string[] = [];
  if (info.width > 0 && info.height > 0) rootSummaryParts.push(`${info.width} × ${info.height}`);
  if (info.viewBox) rootSummaryParts.push(`viewBox="${info.viewBox}"`);
  if (info.version) rootSummaryParts.push(`v${info.version}`);

  items.push({
    tag: "<svg>",
    isCritical: true,
    offset: info.rootOffset,
    totalSize: info.rootTagLength,
    summary: rootSummaryParts.join(" · ") || "<svg>",
    fields: rootFields,
    rawParts: [{ cls: "data", title: `Root Tag (${info.rootTagLength} B)`, hex: info.rootPreviewHex }],
    extraActions: [
      {
        label: m.viewSourceBtn,
        icon: "text",
        onClick: () => ctx.actions.openViewer("text-viewer"),
      },
    ],
  });

  // 3. <title> / <desc>
  for (const t of info.titles) {
    items.push({
      tag: `<${t.tag}>`,
      isCritical: false,
      offset: t.offset,
      totalSize: t.length,
      summary: m.titleCardSummary(t.tag, t.text),
      fields: [{ label: m.textContentLabel, value: t.text || "(empty)", wide: true }],
      rawParts: [{ cls: "data", title: `UTF-8 (${t.length} B)`, hex: t.previewHex }],
    });
  }

  // 4. <defs> Definitions
  for (const def of info.defs) {
    const summaryParts: string[] = [];
    const fields: StructureItem["fields"] = [];
    if (def.counts.gradients > 0) {
      summaryParts.push(`${def.counts.gradients} ${m.gradientsLabel}`);
      fields.push({ label: m.gradientsLabel, value: String(def.counts.gradients) });
    }
    if (def.counts.filters > 0) {
      summaryParts.push(`${def.counts.filters} ${m.filtersLabel}`);
      fields.push({ label: m.filtersLabel, value: String(def.counts.filters) });
    }
    if (def.counts.clipPaths + def.counts.masks > 0) {
      summaryParts.push(`${def.counts.clipPaths + def.counts.masks} ${m.clipMaskLabel}`);
      fields.push({
        label: m.clipMaskLabel,
        value: `${def.counts.clipPaths} / ${def.counts.masks}`,
      });
    }
    if (def.counts.symbols + def.counts.patterns > 0) {
      summaryParts.push(`${def.counts.symbols + def.counts.patterns} ${m.symbolsPatternsLabel}`);
      fields.push({
        label: m.symbolsPatternsLabel,
        value: `${def.counts.symbols} / ${def.counts.patterns}`,
      });
    }
    if (def.counts.styles > 0) {
      summaryParts.push(`${def.counts.styles} ${m.stylesLabel}`);
      fields.push({ label: m.stylesLabel, value: String(def.counts.styles) });
    }
    if (def.ids.length > 0) {
      fields.push({ label: m.definedIdsLabel, value: def.ids.join(", "), wide: true });
    }

    const swatches: StructureSwatch[] | undefined =
      def.gradientSwatches.length > 0
        ? def.gradientSwatches.map((sw) => ({ color: sw.color, label: sw.label, title: sw.color }))
        : undefined;

    items.push({
      tag: "<defs>",
      isCritical: false,
      offset: def.offset,
      totalSize: def.fullLength,
      summary: m.defsSummary(summaryParts),
      fields,
      swatches,
      rawParts: [{ cls: "data", title: `<defs> (${def.fullLength} B)`, hex: def.previewHex }],
    });
  }

  // Top-level <style> blocks
  for (const st of info.topStyles) {
    items.push({
      tag: "<style>",
      isCritical: false,
      offset: st.offset,
      totalSize: st.length,
      summary: st.snippet || "<style>",
      summaryMono: true,
      fields: [{ label: m.stylesLabel, value: st.snippet || "(empty)", wide: true }],
      rawParts: [{ cls: "data", title: `<style> (${st.length} B)`, hex: st.previewHex }],
    });
  }

  // 5. Color Palette Swatches
  if (info.colors.length > 0) {
    const totalRefs = info.colors.reduce((sum, c) => sum + c.count, 0);
    const firstColor = info.colors[0];
    const swatches: StructureSwatch[] = info.colors.slice(0, 64).map((c) => ({
      color: c.normalized,
      label: c.count > 1 ? `${c.normalized} ×${c.count}` : c.normalized,
      title: `${c.raw} (${c.count})`,
    }));

    items.push({
      tag: "PALETTE",
      isCritical: false,
      offset: firstColor.firstByteOffset,
      totalSize: Math.max(1, firstColor.firstByteEnd - firstColor.firstByteOffset + 1),
      end: firstColor.firstByteEnd,
      summary: m.paletteSummary(info.colors.length),
      fields: [
        { label: m.uniqueColorsLabel, value: String(info.colors.length) },
        { label: m.colorRefsLabel, value: String(totalRefs) },
      ],
      swatches,
      hexRange: { start: firstColor.firstByteOffset, end: firstColor.firstByteEnd },
    });
  }

  // 6. Element Inventory Summary
  const breakdownText = info.tagCounts
    .slice(0, 16)
    .map(([tag, cnt]) => `<${tag}> ×${cnt}`)
    .join(" · ");

  items.push({
    tag: m.inventoryTag,
    isCritical: false,
    offset: info.rootOffset,
    totalSize: info.rootFullLength,
    summary: m.inventorySummary(info.totalElements, info.tagCounts.length),
    fields: [
      { label: m.totalElementsLabel, value: String(info.totalElements) },
      { label: m.uniqueTagTypesLabel, value: String(info.tagCounts.length) },
      { label: m.tagBreakdownLabel, value: breakdownText, wide: true },
    ],
    hexRange: {
      start: info.rootOffset,
      end: Math.max(info.rootOffset, info.rootOffset + info.rootFullLength - 1),
    },
  });

  // 7. Shape & Group Nodes
  for (const node of info.shapeNodes) {
    const attrSummary = node.attributes
      .slice(0, 3)
      .map(([k, v]) => `${k}="${v.length > 22 ? v.slice(0, 22) + "…" : v}"`)
      .join(" ");
    const summary = node.textSnippet
      ? `"${node.textSnippet}"${attrSummary ? ` · ${attrSummary}` : ""}`
      : attrSummary || `<${node.tagName}>`;

    const fields: StructureItem["fields"] = [
      { label: m.elementLabel, value: `<${node.tagName}>` },
    ];
    if (node.textSnippet) {
      fields.push({ label: m.textContentLabel, value: node.textSnippet, wide: true });
    }
    for (const [k, v] of node.attributes) {
      const clipped = clipStr(v, 180);
      fields.push({
        label: k,
        value: clipped,
        wide: k === "d" || k === "points" || k === "style" || clipped.length > 48,
      });
    }

    const swatches: StructureSwatch[] | undefined =
      node.colors.length > 0
        ? node.colors.map((c) => ({ color: c, label: c, title: c }))
        : undefined;

    items.push({
      tag: `<${node.tagName}>`,
      isCritical: true,
      offset: node.offset,
      totalSize: node.tagLength,
      summary,
      fields,
      swatches,
      rawParts: [{ cls: "data", title: `UTF-8 Tag (${node.tagLength} B)`, hex: node.previewHex }],
    });
  }

  const notice =
    info.totalShapeNodes > info.shapeNodes.length
      ? {
          tag: "LIMIT",
          summary: m.truncatedNodesNotice(info.shapeNodes.length, info.totalShapeNodes),
        }
      : null;

  return {
    fileSize: info.fileSize,
    signature: null,
    items,
    notice,
  };
}
