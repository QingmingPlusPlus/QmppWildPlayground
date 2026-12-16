import type { PreviewPluginContext } from "../../src/types/plugin";
import {
  extractEntryText,
  findZipEntry,
  parseZipArchive,
  readFullFileBytes,
  type ZipArchive,
  type ZipEntry,
} from "./zip";

export interface SlideParagraph {
  text: string;
  level: number;
  isBullet: boolean;
}

export interface ParsedSlide {
  index: number; // 1-based
  xmlPath: string;
  notesPath: string | null;
  zipOffset: number;
  zipEndOffset: number;
  name: string;
  title: string;
  subtitle: string;
  paragraphs: SlideParagraph[];
  tables: string[][][];
  notes: string;
  mediaPaths: string[];
  backgroundColor: string | null;
}

export interface ThemeColor {
  role: string;
  hex: string;
}

export interface PptxTheme {
  name: string;
  majorFontLatin: string;
  majorFontEa: string;
  minorFontLatin: string;
  minorFontEa: string;
  colors: ThemeColor[];
  colorMap: Map<string, string>;
}

export interface PptxMediaAsset {
  entry: ZipEntry;
  path: string;
  fileName: string;
  mime: string;
  isImage: boolean;
  referencedBySlides: number[]; // 1-based slide indices
}

export interface PptxExternalLink {
  source: string;
  target: string;
  type: string;
}

export interface PptxMetadata {
  title: string;
  creator: string;
  lastModifiedBy: string;
  revision: string;
  created: string;
  modified: string;
  application: string;
  appVersion: string;
  presentationFormat: string;
  aspectRatioLabel: string;
  aspectRatio: number; // width / height
  slideWidthEmu: number;
  slideHeightEmu: number;
  slideCount: number;
  noteCount: number;
  hiddenSlides: number;
  words: number;
}

export interface ParsedPptxDocument {
  archive: ZipArchive;
  slides: ParsedSlide[];
  metadata: PptxMetadata;
  theme: PptxTheme;
  media: PptxMediaAsset[];
  externalLinks: PptxExternalLink[];
  hasMacros: boolean;
}

export type LoadPptxResult =
  | { ok: true; doc: ParsedPptxDocument }
  | {
      ok: false;
      kind: "empty" | "oversize" | "invalid-pptx" | "read-error" | "cancelled";
      message?: string;
      leadingHex?: string;
    };

interface OoxmlRel {
  id: string;
  type: string;
  target: string;
  targetMode: string;
}

const MAX_CACHE_ENTRIES = 2;
const docCache = new Map<string, ParsedPptxDocument>();

function parseXmlDoc(xml: string): Document | null {
  if (!xml || !xml.trim()) return null;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) {
      return null;
    }
    return doc;
  } catch {
    return null;
  }
}

function getElementsByLocalName(parent: Document | Element, localName: string): Element[] {
  const all = parent.getElementsByTagName("*");
  const out: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName) {
      out.push(el);
    }
  }
  return out;
}

function getFirstByLocalName(parent: Document | Element, localName: string): Element | null {
  const all = parent.getElementsByTagName("*");
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === localName) {
      return all[i];
    }
  }
  return null;
}

function getDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === localName) {
      out.push(child);
    }
  }
  return out;
}

function getAttr(el: Element, localName: string): string {
  const direct = el.getAttribute(localName);
  if (direct !== null) return direct;
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    if (a.localName === localName || a.name.endsWith(`:${localName}`)) {
      return a.value;
    }
  }
  return "";
}

function extractTagFallback(xml: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
  const m = xml.match(re);
  return m ? decodeBasicXmlEntities(m[1].trim()) : "";
}

function decodeBasicXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseRelsXml(xml: string): OoxmlRel[] {
  const out: OoxmlRel[] = [];
  const doc = parseXmlDoc(xml);
  if (doc) {
    const rels = getElementsByLocalName(doc, "Relationship");
    for (const r of rels) {
      out.push({
        id: getAttr(r, "Id"),
        type: getAttr(r, "Type"),
        target: getAttr(r, "Target"),
        targetMode: getAttr(r, "TargetMode"),
      });
    }
    return out;
  }

  // Regex fallback if malformed XML
  const tagRe = /<Relationship\b([^>]*)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(xml)) !== null) {
    const attrs = m[1];
    const id = /\bId="([^"]*)"/i.exec(attrs)?.[1] ?? "";
    const type = /\bType="([^"]*)"/i.exec(attrs)?.[1] ?? "";
    const target = /\bTarget="([^"]*)"/i.exec(attrs)?.[1] ?? "";
    const targetMode = /\bTargetMode="([^"]*)"/i.exec(attrs)?.[1] ?? "";
    if (target) {
      out.push({ id, type, target: decodeBasicXmlEntities(target), targetMode });
    }
  }
  return out;
}

export function resolveOoxmlPath(basePartPath: string, target: string): string {
  if (!target) return "";
  if (target.startsWith("/")) {
    return target.replace(/^\/+/, "");
  }
  const baseParts = basePartPath.split("/");
  baseParts.pop(); // drop filename
  const targetParts = target.split("/");
  for (const part of targetParts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      baseParts.pop();
    } else {
      baseParts.push(part);
    }
  }
  return baseParts.join("/");
}

function relsPathForPart(partPath: string): string {
  const idx = partPath.lastIndexOf("/");
  if (idx < 0) return `_rels/${partPath}.rels`;
  const dir = partPath.slice(0, idx);
  const file = partPath.slice(idx + 1);
  return `${dir}/_rels/${file}.rels`;
}

export function inferMediaMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".jfif")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".bmp")) return "image/bmp";
  if (lower.endsWith(".ico") || lower.endsWith(".cur")) return "image/x-icon";
  if (lower.endsWith(".tif") || lower.endsWith(".tiff")) return "image/tiff";
  if (lower.endsWith(".avif")) return "image/avif";
  if (lower.endsWith(".emf")) return "image/emf";
  if (lower.endsWith(".wmf")) return "image/wmf";
  if (lower.endsWith(".mp4") || lower.endsWith(".m4v")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  return "application/octet-stream";
}

export function isRenderableImageMime(mime: string): boolean {
  return (
    mime === "image/png" ||
    mime === "image/jpeg" ||
    mime === "image/gif" ||
    mime === "image/webp" ||
    mime === "image/svg+xml" ||
    mime === "image/bmp" ||
    mime === "image/x-icon" ||
    mime === "image/avif"
  );
}

function computeAspectRatioInfo(
  cx: number,
  cy: number,
  typeAttr: string,
  appFormat: string
): { aspectRatio: number; label: string } {
  if (cx > 0 && cy > 0) {
    const ratio = cx / cy;
    if (Math.abs(ratio - 16 / 9) < 0.04) return { aspectRatio: 16 / 9, label: "16:9" };
    if (Math.abs(ratio - 4 / 3) < 0.04) return { aspectRatio: 4 / 3, label: "4:3" };
    if (Math.abs(ratio - 16 / 10) < 0.04) return { aspectRatio: 16 / 10, label: "16:10" };
    if (Math.abs(ratio - 1) < 0.03) return { aspectRatio: 1, label: "1:1" };
    return { aspectRatio: ratio, label: `${ratio.toFixed(2)}:1` };
  }
  const combined = `${typeAttr} ${appFormat}`.toLowerCase();
  if (combined.includes("4x3") || combined.includes("4:3")) {
    return { aspectRatio: 4 / 3, label: "4:3" };
  }
  if (combined.includes("16x10") || combined.includes("16:10")) {
    return { aspectRatio: 16 / 10, label: "16:10" };
  }
  return { aspectRatio: 16 / 9, label: "16:9" };
}

function formatIsoDate(raw: string): string {
  if (!raw) return "";
  return raw.replace("T", " ").replace(/\.\d+Z?$/, "").replace(/Z$/, "").trim();
}

function parseThemeXml(themeXml: string): PptxTheme {
  const empty: PptxTheme = {
    name: "",
    majorFontLatin: "",
    majorFontEa: "",
    minorFontLatin: "",
    minorFontEa: "",
    colors: [],
    colorMap: new Map(),
  };
  if (!themeXml) return empty;

  const doc = parseXmlDoc(themeXml);
  const colors: ThemeColor[] = [];
  const colorMap = new Map<string, string>();
  const roles = [
    "dk1",
    "lt1",
    "dk2",
    "lt2",
    "accent1",
    "accent2",
    "accent3",
    "accent4",
    "accent5",
    "accent6",
    "hlink",
    "folHlink",
  ];

  if (doc) {
    const themeEl = getFirstByLocalName(doc, "theme");
    const name = themeEl ? getAttr(themeEl, "name") : "";

    const clrScheme = getFirstByLocalName(doc, "clrScheme");
    if (clrScheme) {
      for (const role of roles) {
        const roleEl = getFirstByLocalName(clrScheme, role);
        if (!roleEl) continue;
        const srgb = getFirstByLocalName(roleEl, "srgbClr");
        const sys = getFirstByLocalName(roleEl, "sysClr");
        const val = srgb
          ? getAttr(srgb, "val")
          : sys
          ? getAttr(sys, "lastClr") || getAttr(sys, "val")
          : "";
        if (/^[0-9a-fA-F]{6}$/.test(val)) {
          const hex = `#${val.toUpperCase()}`;
          colors.push({ role, hex });
          colorMap.set(role, hex);
        }
      }
    }

    const majorFont = getFirstByLocalName(doc, "majorFont");
    const minorFont = getFirstByLocalName(doc, "minorFont");
    const readTypeface = (parent: Element | null, tag: string): string => {
      if (!parent) return "";
      const el = getFirstByLocalName(parent, tag);
      const tf = el ? getAttr(el, "typeface").trim() : "";
      return tf;
    };

    return {
      name,
      majorFontLatin: readTypeface(majorFont, "latin"),
      majorFontEa: readTypeface(majorFont, "ea"),
      minorFontLatin: readTypeface(minorFont, "latin"),
      minorFontEa: readTypeface(minorFont, "ea"),
      colors,
      colorMap,
    };
  }

  // Regex fallback
  const nameMatch = themeXml.match(/<a:theme[^>]*name="([^"]+)"/i);
  const colorRegex = /<a:(dk1|lt1|dk2|lt2|accent\d|hlink|folHlink)>[\s\S]*?(?:val|lastClr)="([0-9A-Fa-f]{6})"[\s\S]*?<\/a:\1>/g;
  let cm: RegExpExecArray | null;
  while ((cm = colorRegex.exec(themeXml)) !== null) {
    const hex = `#${cm[2].toUpperCase()}`;
    colors.push({ role: cm[1], hex });
    colorMap.set(cm[1], hex);
  }
  const majorLatin = themeXml.match(/<a:majorFont>[\s\S]*?<a:latin[^>]*typeface="([^"]+)"/i)?.[1] ?? "";
  const majorEa = themeXml.match(/<a:majorFont>[\s\S]*?<a:ea[^>]*typeface="([^"]+)"/i)?.[1] ?? "";
  const minorLatin = themeXml.match(/<a:minorFont>[\s\S]*?<a:latin[^>]*typeface="([^"]+)"/i)?.[1] ?? "";
  const minorEa = themeXml.match(/<a:minorFont>[\s\S]*?<a:ea[^>]*typeface="([^"]+)"/i)?.[1] ?? "";

  return {
    name: nameMatch ? nameMatch[1] : "",
    majorFontLatin: majorLatin,
    majorFontEa: majorEa,
    minorFontLatin: minorLatin,
    minorFontEa: minorEa,
    colors,
    colorMap,
  };
}

function resolveColorElement(el: Element | null, theme: PptxTheme): string | null {
  if (!el) return null;
  const srgb = getFirstByLocalName(el, "srgbClr");
  if (srgb) {
    const val = getAttr(srgb, "val");
    if (/^[0-9a-fA-F]{6}$/.test(val)) return `#${val.toUpperCase()}`;
  }
  const scheme = getFirstByLocalName(el, "schemeClr");
  if (scheme) {
    const val = getAttr(scheme, "val");
    const mapped =
      theme.colorMap.get(val) ??
      (val === "bg1"
        ? theme.colorMap.get("lt1")
        : val === "bg2"
        ? theme.colorMap.get("lt2")
        : val === "tx1"
        ? theme.colorMap.get("dk1")
        : val === "tx2"
        ? theme.colorMap.get("dk2")
        : undefined);
    if (mapped) return mapped;
  }
  return null;
}

function extractParagraphText(pEl: Element): string {
  const parts: string[] = [];
  for (let i = 0; i < pEl.childNodes.length; i++) {
    const node = pEl.childNodes[i];
    if (node.nodeType !== 1) continue;
    const child = node as Element;
    const ln = child.localName;
    if (ln === "r" || ln === "fld") {
      const tEls = getElementsByLocalName(child, "t");
      for (const t of tEls) {
        parts.push(t.textContent ?? "");
      }
    } else if (ln === "br") {
      parts.push("\n");
    } else if (ln === "t") {
      parts.push(child.textContent ?? "");
    }
  }
  return parts.join("").replace(/\s+/g, " ").trim();
}

function parseSlideXml(
  slideXml: string,
  slideIdx: number,
  xmlPath: string,
  entry: ZipEntry,
  slideRels: Map<string, OoxmlRel>,
  archive: ZipArchive,
  theme: PptxTheme,
  notes: string,
  notesPath: string | null
): ParsedSlide {
  const doc = parseXmlDoc(slideXml);
  let slideName = "";
  let title = "";
  let subtitle = "";
  const paragraphs: SlideParagraph[] = [];
  const tables: string[][][] = [];
  const mediaPathsSet = new Set<string>();
  let backgroundColor: string | null = null;

  if (doc) {
    const cSld = getFirstByLocalName(doc, "cSld");
    slideName = cSld ? getAttr(cSld, "name") : "";

    // Slide background color if explicitly specified
    const bgEl = getFirstByLocalName(doc, "bg");
    if (bgEl) {
      const bgPr = getFirstByLocalName(bgEl, "bgPr");
      const solidFill = bgPr ? getFirstByLocalName(bgPr, "solidFill") : null;
      backgroundColor = resolveColorElement(solidFill, theme);
    }

    // Collect shapes (<p:sp>) in document order
    const spEls = getElementsByLocalName(doc, "sp");
    for (const sp of spEls) {
      const ph = getFirstByLocalName(sp, "ph");
      const phType = ph ? getAttr(ph, "type").toLowerCase() : "";
      const isSlideNumOrFooter =
        phType === "sldnum" || phType === "dt" || phType === "ftr" || phType === "hdr";

      const txBody = getFirstByLocalName(sp, "txBody");
      const pEls = txBody
        ? getDirectChildrenByLocalName(txBody, "p")
        : getElementsByLocalName(sp, "p");

      // Handle synthetic/simplified slides where <a:t> sits directly inside <p:sp> without <a:p>
      if (pEls.length === 0) {
        const directT = getElementsByLocalName(sp, "t");
        for (const t of directT) {
          const text = (t.textContent ?? "").trim();
          if (!text) continue;
          if (!title) {
            title = text;
          } else if (!subtitle && paragraphs.length === 0) {
            subtitle = text;
          } else {
            paragraphs.push({ text, level: 0, isBullet: true });
          }
        }
        continue;
      }

      if (isSlideNumOrFooter) continue;

      const isTitlePlaceholder = phType === "title" || phType === "ctrtitle";
      const isSubtitlePlaceholder = phType === "subtitle";

      for (const pEl of pEls) {
        const text = extractParagraphText(pEl);
        if (!text) continue;

        const pPr = getFirstByLocalName(pEl, "pPr");
        const lvlRaw = pPr ? Number(getAttr(pPr, "lvl")) : 0;
        const level = Number.isFinite(lvlRaw) && lvlRaw > 0 ? Math.min(4, lvlRaw) : 0;
        const hasBuNone = pPr ? getFirstByLocalName(pPr, "buNone") !== null : false;
        const hasExplicitBullet =
          pPr !== null &&
          (getFirstByLocalName(pPr, "buChar") !== null ||
            getFirstByLocalName(pPr, "buAutoNum") !== null ||
            getFirstByLocalName(pPr, "buBlip") !== null);

        if (isTitlePlaceholder && !title) {
          title = text;
        } else if (isSubtitlePlaceholder && !subtitle) {
          subtitle = text;
        } else {
          const isBullet = !hasBuNone && (hasExplicitBullet || level > 0 || phType === "body" || phType === "");
          paragraphs.push({ text, level, isBullet });
        }
      }
    }

    // Collect tables (<a:tbl>)
    const tblEls = getElementsByLocalName(doc, "tbl");
    for (const tbl of tblEls) {
      const rows: string[][] = [];
      const trEls = getDirectChildrenByLocalName(tbl, "tr");
      for (const tr of trEls) {
        const cells: string[] = [];
        const tcEls = getDirectChildrenByLocalName(tr, "tc");
        for (const tc of tcEls) {
          const cellPs = getElementsByLocalName(tc, "p");
          const cellText = cellPs
            .map((p) => extractParagraphText(p))
            .filter(Boolean)
            .join(" ");
          cells.push(cellText);
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) tables.push(rows);
    }

    // Collect embedded media references via <a:blip r:embed="..."> or <p:pic r:embed="..." name="...">
    const blipEls = getElementsByLocalName(doc, "blip");
    for (const blip of blipEls) {
      const rId = getAttr(blip, "embed") || getAttr(blip, "link");
      if (rId) {
        const rel = slideRels.get(rId);
        if (rel && rel.targetMode.toLowerCase() !== "external") {
          const resolved = resolveOoxmlPath(xmlPath, rel.target);
          const mediaEntry = findZipEntry(archive, resolved);
          if (mediaEntry) mediaPathsSet.add(mediaEntry.name);
        }
      }
    }

    const picEls = getElementsByLocalName(doc, "pic");
    for (const pic of picEls) {
      const directEmbed = getAttr(pic, "embed");
      if (directEmbed) {
        const rel = slideRels.get(directEmbed);
        if (rel && rel.targetMode.toLowerCase() !== "external") {
          const resolved = resolveOoxmlPath(xmlPath, rel.target);
          const mediaEntry = findZipEntry(archive, resolved);
          if (mediaEntry) mediaPathsSet.add(mediaEntry.name);
        }
      }
      const picName = getAttr(pic, "name");
      if (picName) {
        const candidate = findZipEntry(archive, `ppt/media/${picName}`);
        if (candidate) mediaPathsSet.add(candidate.name);
      }
    }
  } else {
    // Regex fallback if XML cannot be parsed by DOMParser
    const tRe = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi;
    let m: RegExpExecArray | null;
    while ((m = tRe.exec(slideXml)) !== null) {
      const text = decodeBasicXmlEntities(m[1]).trim();
      if (!text) continue;
      if (!title) title = text;
      else paragraphs.push({ text, level: 0, isBullet: true });
    }
  }

  // Promote first paragraph to title if no title placeholder was found
  if (!title && paragraphs.length > 0) {
    title = paragraphs.shift()!.text;
  }
  if (!title) {
    title = slideName || `Slide ${slideIdx}`;
  }

  return {
    index: slideIdx,
    xmlPath,
    notesPath,
    zipOffset: entry.localHeaderOffset,
    zipEndOffset: entry.endOffset,
    name: slideName,
    title,
    subtitle,
    paragraphs,
    tables,
    notes,
    mediaPaths: Array.from(mediaPathsSet),
    backgroundColor,
  };
}

function parseNotesXml(notesXml: string): string {
  const doc = parseXmlDoc(notesXml);
  if (doc) {
    const lines: string[] = [];
    const spEls = getElementsByLocalName(doc, "sp");
    if (spEls.length > 0) {
      for (const sp of spEls) {
        const ph = getFirstByLocalName(sp, "ph");
        const phType = ph ? getAttr(ph, "type").toLowerCase() : "";
        if (phType === "sldimg" || phType === "sldnum" || phType === "hdr" || phType === "ftr" || phType === "dt") {
          continue;
        }
        const pEls = getElementsByLocalName(sp, "p");
        for (const p of pEls) {
          const text = extractParagraphText(p);
          if (text) lines.push(text);
        }
      }
    } else {
      const tEls = getElementsByLocalName(doc, "t");
      for (const t of tEls) {
        const text = (t.textContent ?? "").trim();
        if (text) lines.push(text);
      }
    }
    return lines.join("\n").trim();
  }

  // Regex fallback
  const parts: string[] = [];
  const tRe = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi;
  let m: RegExpExecArray | null;
  while ((m = tRe.exec(notesXml)) !== null) {
    const text = decodeBasicXmlEntities(m[1]).trim();
    if (text) parts.push(text);
  }
  return parts.join("\n").trim();
}

function countWords(slides: ParsedSlide[]): number {
  let total = 0;
  const countStr = (s: string) => {
    if (!s) return;
    // Count CJK characters individually + space-delimited Latin words
    const cjk = s.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g);
    const nonCjk = s
      .replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    total += (cjk ? cjk.length : 0) + nonCjk.length;
  };
  for (const s of slides) {
    countStr(s.title);
    countStr(s.subtitle);
    for (const p of s.paragraphs) countStr(p.text);
    for (const tbl of s.tables) {
      for (const row of tbl) {
        for (const cell of row) countStr(cell);
      }
    }
  }
  return total;
}

function formatLeadingHex(bytes: Uint8Array): string {
  const n = Math.min(12, bytes.length);
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    parts.push(bytes[i].toString(16).padStart(2, "0").toUpperCase());
  }
  return parts.join(" ");
}

export async function parsePptxFromBytes(bytes: Uint8Array): Promise<ParsedPptxDocument | null> {
  const archive = parseZipArchive(bytes);
  if (!archive) return null;

  const presEntry = findZipEntry(archive, "ppt/presentation.xml");
  const contentTypesEntry = findZipEntry(archive, "[Content_Types].xml");
  const hasAnySlide = archive.entries.some((e) => e.category === "slides");

  // Must look like a valid PPTX (OOXML presentation)
  if (!presEntry && (!contentTypesEntry || !hasAnySlide)) {
    return null;
  }

  const readOptText = async (path: string): Promise<string> => {
    const entry = findZipEntry(archive, path);
    if (!entry) return "";
    try {
      return await extractEntryText(archive, entry);
    } catch {
      return "";
    }
  };

  const [contentTypesXml, coreXml, appXml, presXml, presRelsXml] = await Promise.all([
    readOptText("[Content_Types].xml"),
    readOptText("docProps/core.xml"),
    readOptText("docProps/app.xml"),
    readOptText("ppt/presentation.xml"),
    readOptText("ppt/_rels/presentation.xml.rels"),
  ]);

  // If presentation.xml is missing, verify Content_Types mentions presentationml or slides exist
  if (!presEntry && !contentTypesXml.includes("presentationml") && !hasAnySlide) {
    return null;
  }

  // Parse presentation.xml (slide dimensions + ordered slide rIds)
  let cx = 0;
  let cy = 0;
  let sldSzType = "";
  const orderedSlideRIds: string[] = [];

  const presDoc = parseXmlDoc(presXml);
  if (presDoc) {
    const sldSz = getFirstByLocalName(presDoc, "sldSz");
    if (sldSz) {
      cx = Number(getAttr(sldSz, "cx")) || 0;
      cy = Number(getAttr(sldSz, "cy")) || 0;
      sldSzType = getAttr(sldSz, "type");
    }
    const sldIds = getElementsByLocalName(presDoc, "sldId");
    for (const el of sldIds) {
      const rId = getAttr(el, "id");
      // Prefer r:id attribute over numeric id
      let relId = "";
      for (let i = 0; i < el.attributes.length; i++) {
        const attr = el.attributes[i];
        if (attr.name === "r:id" || (attr.localName === "id" && attr.prefix === "r")) {
          relId = attr.value;
          break;
        }
      }
      if (relId) orderedSlideRIds.push(relId);
      else if (rId && rId.startsWith("rId")) orderedSlideRIds.push(rId);
    }
  } else if (presXml) {
    const szMatch = presXml.match(/<p:sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/i);
    if (szMatch) {
      cx = Number(szMatch[1]) || 0;
      cy = Number(szMatch[2]) || 0;
    }
    const sldIdRe = /r:id="([^"]+)"/gi;
    let m: RegExpExecArray | null;
    while ((m = sldIdRe.exec(presXml)) !== null) {
      orderedSlideRIds.push(m[1]);
    }
  }

  const presRels = parseRelsXml(presRelsXml);
  const presRelMap = new Map(presRels.map((r) => [r.id, r]));

  // Resolve ordered slide XML paths
  const slidePaths: string[] = [];
  const seenSlidePaths = new Set<string>();
  for (const rId of orderedSlideRIds) {
    const rel = presRelMap.get(rId);
    if (!rel) continue;
    const resolved = resolveOoxmlPath("ppt/presentation.xml", rel.target);
    const entry = findZipEntry(archive, resolved);
    if (entry && !seenSlidePaths.has(entry.name)) {
      slidePaths.push(entry.name);
      seenSlidePaths.add(entry.name);
    }
  }

  // Fallback: discover ppt/slides/slideN.xml sorted numerically
  if (slidePaths.length === 0) {
    const discovered = archive.entries
      .filter((e) => e.category === "slides")
      .sort((a, b) => {
        const na = Number(/slide(\d+)\.xml$/i.exec(a.name)?.[1] ?? 9999);
        const nb = Number(/slide(\d+)\.xml$/i.exec(b.name)?.[1] ?? 9999);
        return na - nb || a.name.localeCompare(b.name);
      });
    for (const e of discovered) {
      slidePaths.push(e.name);
    }
  }

  // Find & parse theme
  const themeEntry =
    findZipEntry(archive, "ppt/theme/theme1.xml") ??
    archive.entries.find((e) => e.category === "theme" && e.name.toLowerCase().endsWith(".xml")) ??
    null;
  const themeXml = themeEntry ? await readOptText(themeEntry.name) : "";
  const theme = parseThemeXml(themeXml);

  // Parse all slides in parallel
  const slides: ParsedSlide[] = await Promise.all(
    slidePaths.map(async (xmlPath, idx) => {
      const slideIdx = idx + 1;
      const entry = findZipEntry(archive, xmlPath)!;
      const relsXml = await readOptText(relsPathForPart(xmlPath));
      const rels = parseRelsXml(relsXml);
      const relMap = new Map(rels.map((r) => [r.id, r]));

      // Resolve speaker notes
      let notesPath: string | null = null;
      const notesRel = rels.find((r) => r.type.toLowerCase().includes("notesslide"));
      if (notesRel) {
        const candidate = resolveOoxmlPath(xmlPath, notesRel.target);
        const notesEntry = findZipEntry(archive, candidate);
        if (notesEntry) notesPath = notesEntry.name;
      }
      if (!notesPath) {
        const slideNum = /slide(\d+)\.xml$/i.exec(xmlPath)?.[1];
        if (slideNum) {
          const fallbackNotes = findZipEntry(archive, `ppt/notesSlides/notesSlide${slideNum}.xml`);
          if (fallbackNotes) notesPath = fallbackNotes.name;
        }
      }

      const [slideXml, notesXml] = await Promise.all([
        readOptText(xmlPath),
        notesPath ? readOptText(notesPath) : Promise.resolve(""),
      ]);

      const notes = notesXml ? parseNotesXml(notesXml) : "";
      return parseSlideXml(
        slideXml,
        slideIdx,
        xmlPath,
        entry,
        relMap,
        archive,
        theme,
        notes,
        notesPath
      );
    })
  );

  // Collect all external hyperlinks across every .rels entry
  const externalLinks: PptxExternalLink[] = [];
  const relEntries = archive.entries.filter((e) => e.name.toLowerCase().endsWith(".rels"));
  await Promise.all(
    relEntries.map(async (entry) => {
      const xml = await readOptText(entry.name);
      if (!xml) return;
      const rels = parseRelsXml(xml);
      for (const r of rels) {
        if (r.targetMode.toLowerCase() === "external" && r.target) {
          externalLinks.push({
            source: entry.name,
            target: r.target,
            type: r.type,
          });
        }
      }
    })
  );
  externalLinks.sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target));

  // Detect VBA macros
  const hasMacros =
    archive.entries.some((e) => e.name.toLowerCase().includes("vbaproject.bin")) ||
    /macroEnabled|vbaProject/i.test(contentTypesXml);

  // Build embedded media list with reverse slide references
  const mediaRefsByPath = new Map<string, number[]>();
  for (const s of slides) {
    for (const mp of s.mediaPaths) {
      const key = mp.toLowerCase();
      const arr = mediaRefsByPath.get(key) ?? [];
      if (!arr.includes(s.index)) arr.push(s.index);
      mediaRefsByPath.set(key, arr);
    }
  }

  const media: PptxMediaAsset[] = archive.entries
    .filter((e) => e.category === "media")
    .map((entry) => {
      const mime = inferMediaMime(entry.name);
      const fileName = entry.name.split("/").pop() || entry.name;
      return {
        entry,
        path: entry.name,
        fileName,
        mime,
        isImage: isRenderableImageMime(mime),
        referencedBySlides: mediaRefsByPath.get(entry.name.toLowerCase()) ?? [],
      };
    });

  // Document Metadata
  const appFormat = extractTagFallback(appXml, "PresentationFormat");
  const aspect = computeAspectRatioInfo(cx, cy, sldSzType, appFormat);
  const declaredWords = Number(extractTagFallback(appXml, "Words")) || 0;
  const computedWords = declaredWords > 0 ? declaredWords : countWords(slides);

  const metadata: PptxMetadata = {
    title: extractTagFallback(coreXml, "dc:title"),
    creator: extractTagFallback(coreXml, "dc:creator"),
    lastModifiedBy: extractTagFallback(coreXml, "cp:lastModifiedBy"),
    revision: extractTagFallback(coreXml, "cp:revision"),
    created: formatIsoDate(extractTagFallback(coreXml, "dcterms:created")),
    modified: formatIsoDate(extractTagFallback(coreXml, "dcterms:modified")),
    application: extractTagFallback(appXml, "Application"),
    appVersion: extractTagFallback(appXml, "AppVersion"),
    presentationFormat: appFormat || aspect.label,
    aspectRatioLabel: aspect.label,
    aspectRatio: aspect.aspectRatio,
    slideWidthEmu: cx,
    slideHeightEmu: cy,
    slideCount: slides.length || Number(extractTagFallback(appXml, "Slides")) || 0,
    noteCount: Number(extractTagFallback(appXml, "Notes")) || slides.filter((s) => Boolean(s.notes)).length,
    hiddenSlides: Number(extractTagFallback(appXml, "HiddenSlides")) || 0,
    words: computedWords,
  };

  return {
    archive,
    slides,
    metadata,
    theme,
    media,
    externalLinks,
    hasMacros,
  };
}

export async function loadPptxDocument(
  ctx: PreviewPluginContext,
  isCancelled: () => boolean
): Promise<LoadPptxResult> {
  const cacheKey = `${ctx.file.path}:${ctx.file.size}`;
  const cached = docCache.get(cacheKey);
  if (cached) {
    // Refresh LRU order
    docCache.delete(cacheKey);
    docCache.set(cacheKey, cached);
    return { ok: true, doc: cached };
  }

  const read = await readFullFileBytes(ctx.file, isCancelled);
  if (!read.ok) {
    return {
      ok: false,
      kind: read.kind,
      message: read.message,
    };
  }

  if (isCancelled()) {
    return { ok: false, kind: "cancelled" };
  }

  const doc = await parsePptxFromBytes(read.bytes);
  if (isCancelled()) {
    return { ok: false, kind: "cancelled" };
  }

  if (!doc) {
    return {
      ok: false,
      kind: "invalid-pptx",
      leadingHex: formatLeadingHex(read.bytes),
    };
  }

  docCache.set(cacheKey, doc);
  while (docCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = docCache.keys().next().value;
    if (oldestKey !== undefined) docCache.delete(oldestKey);
    else break;
  }

  return { ok: true, doc };
}
