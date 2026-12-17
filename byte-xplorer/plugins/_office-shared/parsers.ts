import type { PreviewLocale } from "../../src/types/plugin";
import {
  extractArchiveEntryText,
  findArchiveEntry,
  parseArchive,
  type ArchiveEntry,
  type ParsedArchive,
} from "./archive";
import { getOfficeMessages } from "./i18n";
import {
  collectXmlText,
  decodeXmlEntities,
  extractXmlTag,
  findFirstXmlChild,
  findXmlNodes,
  formatIsoDate,
  parseXmlSimple,
  type XmlNode,
} from "./ooxml";
import { decodeTextBytes, detectMagicLabel, detectTextInfo, formatLeadingHex, type TextInfo } from "./text";

export interface CommonProps {
  title: string;
  creator: string;
  lastModifiedBy: string;
  revision: string;
  created: string;
  modified: string;
  application: string;
  appVersion: string;
  pages: number;
  words: number;
  characters: number;
  externalLinks: Array<{ source: string; target: string }>;
  hasMacros: boolean;
  mediaEntries: ArchiveEntry[];
}

export async function parseCommonProps(archive: ParsedArchive): Promise<CommonProps> {
  const coreEntry = findArchiveEntry(archive, "docProps/core.xml");
  const appEntry = findArchiveEntry(archive, "docProps/app.xml");
  const coreXml = coreEntry ? await extractArchiveEntryText(archive, coreEntry).catch(() => "") : "";
  const appXml = appEntry ? await extractArchiveEntryText(archive, appEntry).catch(() => "") : "";

  const externalLinks: Array<{ source: string; target: string }> = [];
  const relsEntries = archive.entries.filter((e) => e.name.toLowerCase().endsWith(".rels"));
  for (const entry of relsEntries) {
    let xml = "";
    try {
      xml = await extractArchiveEntryText(archive, entry);
    } catch {
      continue;
    }
    const relTree = parseXmlSimple(xml);
    for (const rel of findXmlNodes(relTree, "Relationship")) {
      if ((rel.attrs.TargetMode || "").toLowerCase() === "external" && rel.attrs.Target) {
        externalLinks.push({ source: entry.name, target: rel.attrs.Target });
      }
    }
  }

  return {
    title: decodeXmlEntities(extractXmlTag(coreXml, "dc:title")),
    creator: decodeXmlEntities(extractXmlTag(coreXml, "dc:creator")),
    lastModifiedBy: decodeXmlEntities(extractXmlTag(coreXml, "cp:lastModifiedBy")),
    revision: extractXmlTag(coreXml, "cp:revision"),
    created: formatIsoDate(extractXmlTag(coreXml, "dcterms:created")),
    modified: formatIsoDate(extractXmlTag(coreXml, "dcterms:modified")),
    application: decodeXmlEntities(extractXmlTag(appXml, "Application")),
    appVersion: extractXmlTag(appXml, "AppVersion"),
    pages: Number(extractXmlTag(appXml, "Pages") || 0),
    words: Number(extractXmlTag(appXml, "Words") || 0),
    characters: Number(extractXmlTag(appXml, "Characters") || 0),
    externalLinks,
    hasMacros: archive.entries.some((e) => e.name.toLowerCase().includes("vbaproject.bin")),
    mediaEntries: archive.entries.filter((e) => e.category === "media"),
  };
}

// ============================================================================
// DOCX
// ============================================================================

export interface DocxRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
  href?: string;
}

export interface DocxImageBlock {
  type: "image";
  path: string;
  alt: string;
  entry: ArchiveEntry | null;
}

export interface DocxTableBlock {
  type: "table";
  rows: Array<Array<{ runs: DocxRun[]; text: string }>>;
}

export interface DocxTextBlock {
  type: "heading" | "paragraph" | "list-item";
  id?: string;
  level?: number;
  runs: DocxRun[];
  text: string;
}

export type DocxBlock = DocxTextBlock | DocxTableBlock | DocxImageBlock;

export interface ParsedDocx {
  ok: true;
  archive: ParsedArchive;
  docEntry: ArchiveEntry;
  blocks: DocxBlock[];
  outline: Array<{ id: string; level: number; text: string }>;
  stats: { paragraphs: number; tables: number; images: number; words: number; pages: number };
  meta: CommonProps;
}

export type ParseResult<T> =
  | T
  | {
      ok: false;
      invalidTitle: string;
      reason: string;
      expectedMagic: string;
      foundHex: string;
    };

export async function parseDocx(bytes: Uint8Array, locale: PreviewLocale): Promise<ParseResult<ParsedDocx>> {
  const m = getOfficeMessages(locale);
  const parsedArchive = parseArchive(bytes);
  const docEntry = parsedArchive ? findArchiveEntry(parsedArchive, "word/document.xml") : null;
  if (!parsedArchive || !docEntry) {
    return {
      ok: false,
      invalidTitle: m.invalidDocxTitle,
      reason: m.invalidDocxReason,
      expectedMagic: "50 4B 03 04 (OOXML word/document.xml)",
      foundHex: `${detectMagicLabel(bytes)} · ${formatLeadingHex(bytes)}`,
    };
  }
  const archive: ParsedArchive = parsedArchive;

  const relsMap = new Map<string, { target: string; external: boolean }>();
  const relsEntry = findArchiveEntry(archive, "word/_rels/document.xml.rels");
  if (relsEntry) {
    const relTree = parseXmlSimple(await extractArchiveEntryText(archive, relsEntry));
    for (const rel of findXmlNodes(relTree, "Relationship")) {
      if (rel.attrs.Id && rel.attrs.Target) {
        relsMap.set(rel.attrs.Id, {
          target: rel.attrs.Target,
          external: (rel.attrs.TargetMode || "").toLowerCase() === "external",
        });
      }
    }
  }

  const docTree = parseXmlSimple(await extractArchiveEntryText(archive, docEntry));
  const bodyNode = findXmlNodes(docTree, "body")[0];
  const blocks: DocxBlock[] = [];
  const outline: Array<{ id: string; level: number; text: string }> = [];
  let paragraphCount = 0;
  let tableCount = 0;
  let imageCount = 0;
  let charCount = 0;

  function parseParagraphRuns(
    pNode: XmlNode | null | undefined,
    inheritedHref = ""
  ): { runs: DocxRun[]; images: Array<{ path: string; alt: string; entry: ArchiveEntry | null }> } {
    const runs: DocxRun[] = [];
    const images: Array<{ path: string; alt: string; entry: ArchiveEntry | null }> = [];
    if (!pNode || !pNode.children) return { runs, images };

    for (const child of pNode.children) {
      if (child.local === "hyperlink") {
        const rId = child.attrs["r:id"] || child.attrs.id || "";
        const rel = relsMap.get(rId);
        const href = rel ? rel.target : "";
        const sub = parseParagraphRuns(child, href);
        runs.push(...sub.runs);
        images.push(...sub.images);
      } else if (child.local === "r") {
        const rPr = findFirstXmlChild(child, "rPr");
        const bold = Boolean(rPr && findFirstXmlChild(rPr, "b"));
        const italic = Boolean(rPr && findFirstXmlChild(rPr, "i"));
        const underline = Boolean(rPr && findFirstXmlChild(rPr, "u"));
        const rStyleNode = rPr ? findFirstXmlChild(rPr, "rStyle") : null;
        const rStyle = rStyleNode ? (rStyleNode.attrs.val || "").toLowerCase() : "";
        const code = rStyle.includes("code") || rStyle.includes("mono");

        const blips = findXmlNodes(child, "blip");
        const docPr = findXmlNodes(child, "docPr")[0];
        for (const blip of blips) {
          const embedId = blip.attrs["r:embed"] || blip.attrs.embed || "";
          const rel = relsMap.get(embedId);
          if (rel && !rel.external) {
            const normPath = rel.target.startsWith("/")
              ? rel.target.slice(1)
              : `word/${rel.target.replace(/^\.\//, "")}`;
            const mediaEntry = findArchiveEntry(archive, normPath);
            images.push({
              path: mediaEntry ? mediaEntry.name : normPath,
              alt: (docPr && (docPr.attrs.descr || docPr.attrs.name)) || normPath.split("/").pop() || normPath,
              entry: mediaEntry,
            });
          }
        }

        let text = "";
        for (const tNode of findXmlNodes(child, "t")) {
          text += collectXmlText(tNode);
        }
        if (text) {
          charCount += text.length;
          runs.push({ text, bold, italic, underline, code, href: inheritedHref });
        }
      }
    }
    return { runs, images };
  }

  if (bodyNode && bodyNode.children) {
    for (const el of bodyNode.children) {
      if (el.local === "p") {
        const pPr = findFirstXmlChild(el, "pPr");
        const pStyleNode = pPr ? findFirstXmlChild(pPr, "pStyle") : null;
        const styleVal = pStyleNode ? pStyleNode.attrs.val || "" : "";
        const numPr = pPr ? findFirstXmlChild(pPr, "numPr") : null;
        const ilvlNode = numPr ? findFirstXmlChild(numPr, "ilvl") : null;
        const listLevel = ilvlNode ? Number(ilvlNode.attrs.val || 0) : 0;

        const { runs, images } = parseParagraphRuns(el);
        const plainText = runs.map((r) => r.text).join("").trim();

        let headingLevel = 0;
        const hm = styleVal.match(/^(?:Heading|标题|標題)\s*([1-6])$/i);
        if (hm) headingLevel = Number(hm[1]);
        else if (/^Title$/i.test(styleVal)) headingLevel = 1;
        else if (/^Subtitle$/i.test(styleVal)) headingLevel = 2;

        if (plainText) {
          paragraphCount++;
          if (headingLevel > 0) {
            const id = `docx-h-${outline.length + 1}`;
            const level = Math.min(4, headingLevel);
            outline.push({ id, level, text: plainText });
            blocks.push({ type: "heading", id, level, runs, text: plainText });
          } else if (numPr) {
            blocks.push({ type: "list-item", level: listLevel, runs, text: plainText });
          } else {
            blocks.push({ type: "paragraph", runs, text: plainText });
          }
        }

        for (const img of images) {
          imageCount++;
          blocks.push({ type: "image", ...img });
        }
      } else if (el.local === "tbl") {
        const rows: Array<Array<{ runs: DocxRun[]; text: string }>> = [];
        for (const tr of el.children.filter((c) => c.local === "tr")) {
          const cells: Array<{ runs: DocxRun[]; text: string }> = [];
          for (const tc of tr.children.filter((c) => c.local === "tc")) {
            const cellRuns: DocxRun[] = [];
            for (const cp of tc.children.filter((c) => c.local === "p")) {
              const parsedP = parseParagraphRuns(cp);
              if (cellRuns.length > 0 && parsedP.runs.length > 0) {
                cellRuns.push({ text: "\n" });
              }
              cellRuns.push(...parsedP.runs);
            }
            cells.push({
              runs: cellRuns,
              text: cellRuns.map((r) => r.text).join("").trim(),
            });
          }
          if (cells.length > 0) rows.push(cells);
        }
        if (rows.length > 0) {
          tableCount++;
          blocks.push({ type: "table", rows });
        }
      }
    }
  }

  const common = await parseCommonProps(archive);
  return {
    ok: true,
    archive,
    docEntry,
    blocks,
    outline,
    stats: {
      paragraphs: paragraphCount,
      tables: tableCount,
      images: imageCount,
      words: common.words || Math.max(1, Math.round(charCount / 2.2)),
      pages: common.pages || 1,
    },
    meta: common,
  };
}

// ============================================================================
// XLSX
// ============================================================================

export interface XlsxCell {
  coord: string;
  row: number;
  col: number;
  kind: "number" | "sharedString" | "string" | "error" | "boolean" | "empty";
  displayValue: string;
  rawValue: string;
  formula: string;
  sstIndex: number | null;
}

export interface XlsxSheet {
  index: number;
  name: string;
  xmlPath: string;
  entry: ArchiveEntry;
  rowCount: number;
  colCount: number;
  colHeaders: string[];
  rows: XlsxCell[][];
  cellCount: number;
  formulaCount: number;
}

export interface ParsedXlsx {
  ok: true;
  archive: ParsedArchive;
  sheets: XlsxSheet[];
  sharedStringCount: number;
  meta: CommonProps;
}

export function excelColToIndex(colLetters: string): number {
  let n = 0;
  for (let i = 0; i < colLetters.length; i++) {
    n = n * 26 + (colLetters.charCodeAt(i) - 64);
  }
  return Math.max(0, n - 1);
}

export function indexToExcelCol(idx: number): string {
  let n = idx + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export async function parseXlsx(bytes: Uint8Array, locale: PreviewLocale): Promise<ParseResult<ParsedXlsx>> {
  const m = getOfficeMessages(locale);
  const archive = parseArchive(bytes);
  const wbEntry = archive ? findArchiveEntry(archive, "xl/workbook.xml") : null;
  if (!archive || !wbEntry) {
    return {
      ok: false,
      invalidTitle: m.invalidXlsxTitle,
      reason: m.invalidXlsxReason,
      expectedMagic: "50 4B 03 04 (OOXML xl/workbook.xml)",
      foundHex: `${detectMagicLabel(bytes)} · ${formatLeadingHex(bytes)}`,
    };
  }

  const sharedStrings: string[] = [];
  const sstEntry = findArchiveEntry(archive, "xl/sharedStrings.xml");
  if (sstEntry) {
    try {
      const sstTree = parseXmlSimple(await extractArchiveEntryText(archive, sstEntry));
      for (const si of findXmlNodes(sstTree, "si")) {
        sharedStrings.push(collectXmlText(si));
      }
    } catch {
      // ignore shared strings failure
    }
  }

  const wbRels = new Map<string, string>();
  const wbRelsEntry = findArchiveEntry(archive, "xl/_rels/workbook.xml.rels");
  if (wbRelsEntry) {
    const relTree = parseXmlSimple(await extractArchiveEntryText(archive, wbRelsEntry));
    for (const rel of findXmlNodes(relTree, "Relationship")) {
      if (rel.attrs.Id && rel.attrs.Target) {
        const target = rel.attrs.Target.startsWith("/")
          ? rel.attrs.Target.slice(1)
          : `xl/${rel.attrs.Target.replace(/^\.\//, "")}`;
        wbRels.set(rel.attrs.Id, target);
      }
    }
  }

  const wbTree = parseXmlSimple(await extractArchiveEntryText(archive, wbEntry));
  const sheetNodes = findXmlNodes(wbTree, "sheet");
  const sheets: XlsxSheet[] = [];

  for (let sIdx = 0; sIdx < sheetNodes.length; sIdx++) {
    const sn = sheetNodes[sIdx];
    const name = sn.attrs.name || `Sheet${sIdx + 1}`;
    const rId = sn.attrs["r:id"] || sn.attrs.id || "";
    const targetPath = wbRels.get(rId) || `xl/worksheets/sheet${sIdx + 1}.xml`;
    const sheetEntry = findArchiveEntry(archive, targetPath);
    if (!sheetEntry) continue;

    let wsXml = "";
    try {
      wsXml = await extractArchiveEntryText(archive, sheetEntry);
    } catch {
      continue;
    }
    const wsTree = parseXmlSimple(wsXml);
    const rowNodes = findXmlNodes(wsTree, "row");
    const cellMap = new Map<string, XlsxCell>();
    let maxRow = 0;
    let maxCol = 0;
    let formulaCount = 0;
    let cellCount = 0;

    rowNodes.forEach((rn, rFallback) => {
      const rowIdx = rn.attrs.r ? Math.max(0, Number(rn.attrs.r) - 1) : rFallback;
      let nextCol = 0;
      for (const cn of rn.children.filter((c) => c.local === "c")) {
        let colIdx = nextCol;
        let coord = cn.attrs.r || "";
        const cm = coord.match(/^([A-Z]+)(\d+)$/i);
        if (cm) {
          colIdx = excelColToIndex(cm[1].toUpperCase());
        } else {
          coord = `${indexToExcelCol(colIdx)}${rowIdx + 1}`;
        }
        nextCol = colIdx + 1;

        const tAttr = cn.attrs.t || "n";
        const fNode = findFirstXmlChild(cn, "f");
        const vNode = findFirstXmlChild(cn, "v");
        const isNode = findFirstXmlChild(cn, "is");
        const formula = fNode ? collectXmlText(fNode).trim() : "";
        const rawV = vNode ? collectXmlText(vNode) : "";

        let displayValue = rawV;
        let kind: XlsxCell["kind"] = "number";
        let sstIndex: number | null = null;

        if (tAttr === "s") {
          sstIndex = Number(rawV);
          displayValue = sharedStrings[sstIndex] !== undefined ? sharedStrings[sstIndex] : rawV;
          kind = "sharedString";
        } else if (tAttr === "inlineStr") {
          displayValue = isNode ? collectXmlText(isNode) : rawV;
          kind = "string";
        } else if (tAttr === "str" || tAttr === "e") {
          displayValue = rawV;
          kind = tAttr === "e" ? "error" : "string";
        } else if (tAttr === "b") {
          displayValue = rawV === "1" || rawV.toLowerCase() === "true" ? "TRUE" : "FALSE";
          kind = "boolean";
        } else if (rawV === "" && !formula) {
          displayValue = "";
          kind = "empty";
        } else {
          kind = "number";
        }

        if (formula) formulaCount++;
        if (displayValue !== "" || formula) cellCount++;
        maxRow = Math.max(maxRow, rowIdx + 1);
        maxCol = Math.max(maxCol, colIdx + 1);

        cellMap.set(`${rowIdx}:${colIdx}`, {
          coord: coord.toUpperCase(),
          row: rowIdx,
          col: colIdx,
          kind,
          displayValue,
          rawValue: rawV,
          formula,
          sstIndex,
        });
      }
    });

    const rowCount = Math.max(maxRow, 1);
    const colCount = Math.max(maxCol, 1);
    const colHeaders = Array.from({ length: colCount }, (_, c) => indexToExcelCol(c));
    const rows: XlsxCell[][] = [];
    for (let r = 0; r < rowCount; r++) {
      const rowCells: XlsxCell[] = [];
      for (let c = 0; c < colCount; c++) {
        const hit = cellMap.get(`${r}:${c}`);
        rowCells.push(
          hit || {
            coord: `${colHeaders[c]}${r + 1}`,
            row: r,
            col: c,
            kind: "empty",
            displayValue: "",
            rawValue: "",
            formula: "",
            sstIndex: null,
          }
        );
      }
      rows.push(rowCells);
    }

    sheets.push({
      index: sheets.length,
      name,
      xmlPath: sheetEntry.name,
      entry: sheetEntry,
      rowCount,
      colCount,
      colHeaders,
      rows,
      cellCount,
      formulaCount,
    });
  }

  if (sheets.length === 0) {
    return {
      ok: false,
      invalidTitle: m.invalidXlsxTitle,
      reason: m.invalidXlsxReason,
      expectedMagic: "50 4B 03 04 (OOXML xl/worksheets/sheet*.xml)",
      foundHex: `${detectMagicLabel(bytes)} · ${formatLeadingHex(bytes)}`,
    };
  }

  return {
    ok: true,
    archive,
    sheets,
    sharedStringCount: sharedStrings.length,
    meta: await parseCommonProps(archive),
  };
}

// ============================================================================
// CSV
// ============================================================================

export interface CsvRecord {
  lineNumber: number;
  cells: string[];
  startByte: number;
  endByte: number;
}

export interface ParsedCsv {
  ok: true;
  textInfo: TextInfo;
  delimiter: string;
  hasHeader: boolean;
  colCount: number;
  headers: string[];
  headerRecord: CsvRecord | null;
  rows: CsvRecord[];
  totalRecords: number;
  colTypes: Array<"number" | "text">;
}

export function parseCsvBytes(
  bytes: Uint8Array,
  opts: { delimiter?: string; hasHeader?: boolean; locale?: PreviewLocale } = {}
): ParseResult<ParsedCsv> {
  const locale = opts.locale ?? "en";
  const m = getOfficeMessages(locale);
  const textInfo = detectTextInfo(bytes);
  if (!textInfo.isText) {
    return {
      ok: false,
      invalidTitle: m.invalidCsvTitle,
      reason: m.invalidCsvReason,
      expectedMagic: "UTF-8 / ASCII Delimited Text",
      foundHex: detectMagicLabel(bytes),
    };
  }

  const text = decodeTextBytes(bytes, textInfo);
  const isUtf16 = textInfo.encoding === "UTF-16 LE" || textInfo.encoding === "UTF-16 BE";
  const encoder = new TextEncoder();

  let delimiter = opts.delimiter && opts.delimiter !== "auto" ? opts.delimiter : "";
  if (!delimiter) {
    const sampleLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 12);
    const candidates = [",", "\t", ";", "|"];
    let bestScore = -1;
    delimiter = ",";
    for (const cand of candidates) {
      if (sampleLines.length === 0) break;
      const counts = sampleLines.map((line) => {
        let inQ = false;
        let c = 0;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') inQ = !inQ;
          else if (!inQ && ch === cand) c++;
        }
        return c;
      });
      const first = counts[0];
      if (first <= 0) continue;
      const consistent = counts.filter((c) => c === first).length;
      const score = consistent * 10 + first;
      if (score > bestScore) {
        bestScore = score;
        delimiter = cand;
      }
    }
  }

  const records: CsvRecord[] = [];
  let curRow: string[] = [];
  let curCell = "";
  let inQuotes = false;
  let recordStartChar = 0;
  let recordLine = 1;
  let curLine = 1;
  let byteCursor = textInfo.bomLength || 0;
  let lastMeasuredChar = 0;

  function charByteOffset(charPos: number): number {
    if (charPos > lastMeasuredChar) {
      const chunk = text.slice(lastMeasuredChar, charPos);
      byteCursor += isUtf16 ? chunk.length * 2 : encoder.encode(chunk).length;
      lastMeasuredChar = charPos;
    }
    return byteCursor;
  }

  function pushRecord(endCharExcl: number) {
    if (curRow.length === 0 && curCell === "" && endCharExcl <= recordStartChar) return;
    curRow.push(curCell);
    const startByte = charByteOffset(recordStartChar);
    const rawEndByte = charByteOffset(endCharExcl);
    const endByte = Math.min(Math.max(startByte, rawEndByte - 1), Math.max(0, bytes.length - 1));
    records.push({
      lineNumber: recordLine,
      cells: curRow,
      startByte,
      endByte,
    });
    curRow = [];
    curCell = "";
  }

  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          curCell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      if (ch === "\n") curLine++;
      curCell += ch;
      i++;
      continue;
    }

    if (ch === '"' && curCell.length === 0) {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delimiter) {
      curRow.push(curCell);
      curCell = "";
      i++;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      const recEnd = i;
      if (ch === "\r" && text[i + 1] === "\n") i += 2;
      else i += 1;
      pushRecord(recEnd);
      curLine++;
      recordStartChar = i;
      recordLine = curLine;
      continue;
    }
    curCell += ch;
    i++;
  }

  if (inQuotes || curCell.length > 0 || curRow.length > 0) {
    pushRecord(text.length);
  }

  const maxCols = records.reduce((mx, r) => Math.max(mx, r.cells.length), 0);
  for (const r of records) {
    while (r.cells.length < maxCols) r.cells.push("");
  }

  const hasHeader = opts.hasHeader !== false;
  const headers =
    hasHeader && records.length > 0
      ? records[0].cells.map((h, idx) => h.trim() || `Col ${idx + 1}`)
      : Array.from({ length: maxCols }, (_, idx) => indexToExcelCol(idx));
  const dataRows = hasHeader && records.length > 0 ? records.slice(1) : records;

  const colTypes: Array<"number" | "text"> = Array.from({ length: maxCols }, (_, colIdx) => {
    let nonEmpty = 0;
    let numeric = 0;
    for (const r of dataRows) {
      const v = (r.cells[colIdx] || "").trim();
      if (!v) continue;
      nonEmpty++;
      if (/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v)) numeric++;
    }
    return nonEmpty > 0 && numeric === nonEmpty ? "number" : "text";
  });

  return {
    ok: true,
    textInfo,
    delimiter,
    hasHeader,
    colCount: maxCols,
    headers,
    headerRecord: hasHeader && records.length > 0 ? records[0] : null,
    rows: dataRows,
    totalRecords: records.length,
    colTypes,
  };
}

// ============================================================================
// Markdown
// ============================================================================

export interface MdLine {
  number: number;
  content: string;
  startByte: number;
  endByte: number;
}

export interface MdBlock {
  type: "heading" | "paragraph" | "blockquote" | "hr" | "list" | "table" | "code";
  id?: string;
  level?: number;
  text?: string;
  ordered?: boolean;
  items?: Array<{ text: string; task: boolean; checked: boolean; lineNumber: number; startByte: number; endByte: number }>;
  headers?: string[];
  aligns?: string[];
  rows?: string[][];
  lang?: string;
  code?: string;
  codeLines?: string[];
  lineNumber?: number;
  startByte?: number;
  endByte?: number;
}

export interface ParsedMarkdown {
  ok: true;
  textInfo: TextInfo;
  text: string;
  lineCount: number;
  wordCount: number;
  blocks: MdBlock[];
  toc: MdBlock[];
}

export function parseMarkdownBytes(bytes: Uint8Array, locale: PreviewLocale): ParseResult<ParsedMarkdown> {
  const m = getOfficeMessages(locale);
  const textInfo = detectTextInfo(bytes);
  if (!textInfo.isText) {
    return {
      ok: false,
      invalidTitle: m.invalidMdTitle,
      reason: m.invalidMdReason,
      expectedMagic: "UTF-8 Markdown Text",
      foundHex: detectMagicLabel(bytes),
    };
  }

  const text = decodeTextBytes(bytes, textInfo);
  const isUtf16 = textInfo.encoding === "UTF-16 LE" || textInfo.encoding === "UTF-16 BE";
  const encoder = new TextEncoder();
  const lines: MdLine[] = [];
  let byteCursor = textInfo.bomLength || 0;
  let pos = 0;

  while (pos <= text.length) {
    let end = pos;
    while (end < text.length && text.charCodeAt(end) !== 10) end++;
    const hasCr = end > pos && text.charCodeAt(end - 1) === 13;
    const content = text.slice(pos, hasCr ? end - 1 : end);
    const rawSlice = text.slice(pos, end < text.length ? end + 1 : end);
    const rawBytes = isUtf16 ? rawSlice.length * 2 : encoder.encode(rawSlice).length;
    const contentBytes = isUtf16 ? content.length * 2 : encoder.encode(content).length;
    const startByte = byteCursor;
    const endByte = Math.min(
      Math.max(startByte, startByte + Math.max(contentBytes, 1) - 1),
      Math.max(0, bytes.length - 1)
    );
    lines.push({ number: lines.length + 1, content, startByte, endByte });
    byteCursor += rawBytes;
    if (end >= text.length) break;
    pos = end + 1;
    if (pos === text.length) break;
  }

  const blocks: MdBlock[] = [];
  const toc: MdBlock[] = [];
  let li = 0;

  const splitTableRow = (raw: string): string[] => {
    let s = raw.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    return s.split("|").map((c) => c.trim());
  };

  const isTableSep = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed.includes("|")) return false;
    const cells = splitTableRow(trimmed);
    return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
  };

  while (li < lines.length) {
    const cur = lines[li];
    const trimmed = cur.content.trim();

    if (!trimmed) {
      li++;
      continue;
    }

    const fenceMatch = cur.content.match(/^\s*(`{3,}|~{3,})\s*([a-zA-Z0-9_+-]*)\s*$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const codeLang = (fenceMatch[2] || "").toLowerCase();
      const startLine = cur;
      const codeLines: string[] = [];
      li++;
      let endLine = startLine;
      while (li < lines.length) {
        endLine = lines[li];
        if (lines[li].content.trim().startsWith(fence)) {
          li++;
          break;
        }
        codeLines.push(lines[li].content);
        li++;
      }
      blocks.push({
        type: "code",
        lang: codeLang,
        code: codeLines.join("\n"),
        codeLines,
        lineNumber: startLine.number,
        startByte: startLine.startByte,
        endByte: endLine.endByte,
      });
      continue;
    }

    const hMatch = cur.content.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const hText = hMatch[2].trim();
      const id = `md-h-${toc.length + 1}`;
      const item: MdBlock = {
        type: "heading",
        id,
        level,
        text: hText,
        lineNumber: cur.number,
        startByte: cur.startByte,
        endByte: cur.endByte,
      };
      blocks.push(item);
      if (level <= 3) toc.push(item);
      li++;
      continue;
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr", lineNumber: cur.number, startByte: cur.startByte, endByte: cur.endByte });
      li++;
      continue;
    }

    if (cur.content.includes("|") && li + 1 < lines.length && isTableSep(lines[li + 1].content)) {
      const headers = splitTableRow(cur.content);
      const aligns = splitTableRow(lines[li + 1].content).map((c) => {
        if (c.startsWith(":") && c.endsWith(":")) return "center";
        if (c.endsWith(":")) return "right";
        return "left";
      });
      const startLine = cur;
      let endLine = lines[li + 1];
      li += 2;
      const rows: string[][] = [];
      while (li < lines.length && lines[li].content.trim().includes("|")) {
        endLine = lines[li];
        rows.push(splitTableRow(lines[li].content));
        li++;
      }
      blocks.push({
        type: "table",
        headers,
        aligns,
        rows,
        lineNumber: startLine.number,
        startByte: startLine.startByte,
        endByte: endLine.endByte,
      });
      continue;
    }

    if (/^\s*>\s?/.test(cur.content)) {
      const startLine = cur;
      let endLine = cur;
      const qLines: string[] = [];
      while (li < lines.length && /^\s*>\s?/.test(lines[li].content)) {
        endLine = lines[li];
        qLines.push(lines[li].content.replace(/^\s*>\s?/, ""));
        li++;
      }
      blocks.push({
        type: "blockquote",
        text: qLines.join("\n"),
        lineNumber: startLine.number,
        startByte: startLine.startByte,
        endByte: endLine.endByte,
      });
      continue;
    }

    const ulMatch = cur.content.match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
    if (ulMatch) {
      const ordered = /\d+\./.test(ulMatch[1]);
      const startLine = cur;
      let endLine = cur;
      const items: NonNullable<MdBlock["items"]> = [];
      while (li < lines.length) {
        const mm = lines[li].content.match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
        if (!mm) break;
        endLine = lines[li];
        let body = mm[2];
        let task = false;
        let checked = false;
        const tm = body.match(/^\[([ xX])\]\s+(.*)$/);
        if (tm) {
          task = true;
          checked = tm[1].toLowerCase() === "x";
          body = tm[2];
        }
        items.push({
          text: body,
          task,
          checked,
          lineNumber: lines[li].number,
          startByte: lines[li].startByte,
          endByte: lines[li].endByte,
        });
        li++;
      }
      blocks.push({
        type: "list",
        ordered,
        items,
        lineNumber: startLine.number,
        startByte: startLine.startByte,
        endByte: endLine.endByte,
      });
      continue;
    }

    const startLine = cur;
    let endLine = cur;
    const pLines: string[] = [];
    while (li < lines.length) {
      const l = lines[li].content;
      const lt = l.trim();
      if (
        !lt ||
        /^(#{1,6})\s+/.test(l) ||
        /^\s*(`{3,}|~{3,})/.test(l) ||
        /^\s*>\s?/.test(l) ||
        /^\s*([-*+]|\d+\.)\s+/.test(l) ||
        (l.includes("|") && li + 1 < lines.length && isTableSep(lines[li + 1].content))
      ) {
        break;
      }
      endLine = lines[li];
      pLines.push(lt);
      li++;
    }
    if (pLines.length === 0) {
      li++;
      continue;
    }
    blocks.push({
      type: "paragraph",
      text: pLines.join(" "),
      lineNumber: startLine.number,
      startByte: startLine.startByte,
      endByte: endLine.endByte,
    });
  }

  const wordMatches = text.match(/[\u4e00-\u9fa5]|[a-zA-Z0-9_]+/g);
  return {
    ok: true,
    textInfo,
    text,
    lineCount: lines.length,
    wordCount: wordMatches ? wordMatches.length : 0,
    blocks,
    toc,
  };
}

// ============================================================================
// PDF
// ============================================================================

export interface PdfTextLine {
  text: string;
  fontSize: number;
  isMono: boolean;
  isBold: boolean;
  x: number;
  y: number;
}

export interface PdfObject {
  id: number;
  gen: number;
  tag: string;
  objType: string;
  category: "page" | "stream" | "font" | "meta";
  isCritical: boolean;
  offset: number;
  totalSize: number;
  endOffset: number;
  dictPart: string;
  hasStream: boolean;
  filter: string;
  baseFont: string;
  streamText: string;
  streamByteLen: number;
  summary: string;
  fields: Array<{ label: string; value: string }>;
}

export interface PdfStructureItem {
  tag: string;
  category: "page" | "stream" | "font" | "meta" | "xref";
  isCritical: boolean;
  offset: number;
  totalSize: number;
  endOffset: number;
  summary: string;
  fields?: Array<{ label: string; value: string }>;
  dictPart?: string;
  hasStream?: boolean;
  streamText?: string;
}

export interface PdfPage {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  pageObj: PdfObject;
  streamObj: PdfObject | null;
  textLines: PdfTextLine[];
}

export interface ParsedPdf {
  ok: true;
  version: string;
  header: { tag: string; offset: number; length: number; hex: string; title: string };
  info: { title: string; author: string; creator: string; producer: string; creationDate: string };
  pages: PdfPage[];
  objects: PdfObject[];
  structureItems: PdfStructureItem[];
  totalBytes: number;
}

function decodeLatin1(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const sub = bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
    chunks.push(String.fromCharCode(...sub));
  }
  return chunks.join("");
}

function decodePdfString(raw: string): string {
  return raw
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\\/g, "\\");
}

function hexBytesStr(bytes: Uint8Array, maxLen = 32): string {
  if (!bytes || bytes.length === 0) return "";
  const n = Math.min(bytes.length, maxLen);
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(bytes[i].toString(16).padStart(2, "0").toUpperCase());
  return out.join(" ") + (bytes.length > maxLen ? ` … (+${bytes.length - maxLen} B)` : "");
}

export function parsePdfBytes(bytes: Uint8Array, locale: PreviewLocale): ParseResult<ParsedPdf> {
  const m = getOfficeMessages(locale);
  const isEn = locale === "en";
  if (
    !bytes ||
    bytes.length < 16 ||
    bytes[0] !== 0x25 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x44 ||
    bytes[3] !== 0x46 ||
    bytes[4] !== 0x2d
  ) {
    return {
      ok: false,
      invalidTitle: m.invalidPdfTitle,
      reason: m.invalidPdfReason,
      expectedMagic: "25 50 44 46 2D (%PDF-1.x)",
      foundHex: `${detectMagicLabel(bytes)} · ${formatLeadingHex(bytes)}`,
    };
  }

  const latin = decodeLatin1(bytes);
  const verMatch = latin.slice(0, 24).match(/^%PDF-(\d+\.\d+)/);
  const version = verMatch ? verMatch[1] : "1.4";
  const firstNl = latin.indexOf("\n");
  const secondNl = firstNl >= 0 ? latin.indexOf("\n", firstNl + 1) : -1;
  const headerLen = secondNl > 0 && latin[firstNl + 1] === "%" ? secondNl + 1 : Math.max(8, firstNl + 1);

  const objects: PdfObject[] = [];
  const objById = new Map<number, PdfObject>();
  const objRe = /(\d+)\s+(\d+)\s+obj\b([\s\S]*?)endobj/g;
  let match: RegExpExecArray | null;
  while ((match = objRe.exec(latin)) !== null) {
    const id = Number(match[1]);
    const gen = Number(match[2]);
    const offset = match.index;
    const totalSize = match[0].length;
    const inner = match[3];

    const streamMarker = inner.indexOf("stream");
    const endStreamMarker = streamMarker >= 0 ? inner.lastIndexOf("endstream") : -1;
    const dictPart = streamMarker >= 0 ? inner.slice(0, streamMarker) : inner;
    let streamText = "";
    let streamByteLen = 0;
    if (streamMarker >= 0 && endStreamMarker > streamMarker) {
      let sStart = streamMarker + 6;
      if (inner[sStart] === "\r") sStart++;
      if (inner[sStart] === "\n") sStart++;
      let sEnd = endStreamMarker;
      if (inner[sEnd - 1] === "\n") sEnd--;
      if (inner[sEnd - 1] === "\r") sEnd--;
      streamText = inner.slice(sStart, Math.max(sStart, sEnd));
      streamByteLen = Math.max(0, sEnd - sStart);
    }

    const typeMatch = dictPart.match(/\/Type\s*\/([A-Za-z0-9_+-]+)/);
    const subMatch = dictPart.match(/\/Subtype\s*\/([A-Za-z0-9_+-]+)/);
    const filterMatch = dictPart.match(/\/Filter\s*\/([A-Za-z0-9_+-]+)/);
    const baseFontMatch = dictPart.match(/\/BaseFont\s*\/([A-Za-z0-9_+-]+)/);
    const objType = typeMatch
      ? typeMatch[1]
      : streamMarker >= 0
      ? "Stream"
      : dictPart.includes("/Title")
      ? "Info"
      : "Dict";

    let category: PdfObject["category"] = "meta";
    if (objType === "Page" || objType === "Pages") category = "page";
    else if (streamMarker >= 0) category = "stream";
    else if (objType === "Font") category = "font";

    const fields: Array<{ label: string; value: string }> = [
      { label: isEn ? "Object ID" : "对象编号", value: `${id} ${gen} obj` },
      { label: isEn ? "Type" : "对象类型", value: subMatch ? `/${objType} (/${subMatch[1]})` : `/${objType}` },
    ];
    if (baseFontMatch) fields.push({ label: "BaseFont", value: `/${baseFontMatch[1]}` });
    if (filterMatch) fields.push({ label: "Filter", value: `/${filterMatch[1]}` });
    if (streamMarker >= 0) {
      fields.push({ label: isEn ? "Stream Payload" : "流数据长度", value: `${streamByteLen} bytes` });
    }

    let summary = `/${objType}`;
    if (baseFontMatch) summary = `/Font · ${baseFontMatch[1]}`;
    else if (objType === "Page") {
      const mb = dictPart.match(/\/MediaBox\s*\[\s*([\d.\s-]+)\]/);
      summary = mb ? `/Page · MediaBox [${mb[1].trim()}]` : "/Page";
    } else if (streamMarker >= 0) {
      summary = filterMatch ? `Stream (/${filterMatch[1]}, ${streamByteLen} B)` : `Stream (${streamByteLen} B)`;
    } else if (objType === "Info") {
      const tm = dictPart.match(/\/Title\s*\(([^)]*)\)/);
      summary = tm ? `/Info · "${decodePdfString(tm[1])}"` : "/Info Dictionary";
    } else if (objType === "Catalog") {
      summary = "/Catalog (Document Root)";
    }

    const objRec: PdfObject = {
      id,
      gen,
      tag: `${id} ${gen} obj`,
      objType,
      category,
      isCritical: objType === "Catalog" || objType === "Page" || streamMarker >= 0,
      offset,
      totalSize,
      endOffset: offset + totalSize - 1,
      dictPart: dictPart.trim(),
      hasStream: streamMarker >= 0,
      filter: filterMatch ? filterMatch[1] : "",
      baseFont: baseFontMatch ? baseFontMatch[1] : "",
      streamText,
      streamByteLen,
      summary,
      fields,
    };
    objects.push(objRec);
    objById.set(id, objRec);
  }

  const infoObj = objects.find(
    (o) => o.objType === "Info" || o.dictPart.includes("/Producer") || o.dictPart.includes("/Title")
  );
  const readPdfDictStr = (dict: string | undefined, key: string): string => {
    if (!dict) return "";
    const r = new RegExp(`\\/${key}\\s*\\(((?:\\\\.|[^\\\\)])*)\\)`);
    const hit = dict.match(r);
    return hit ? decodePdfString(hit[1]) : "";
  };
  const info = {
    title: readPdfDictStr(infoObj?.dictPart, "Title"),
    author: readPdfDictStr(infoObj?.dictPart, "Author"),
    creator: readPdfDictStr(infoObj?.dictPart, "Creator"),
    producer: readPdfDictStr(infoObj?.dictPart, "Producer"),
    creationDate: readPdfDictStr(infoObj?.dictPart, "CreationDate").replace(/^D:/, ""),
  };

  const pageObjs = objects.filter((o) => o.objType === "Page");
  const pages: PdfPage[] = pageObjs.map((pObj, idx) => {
    const mbMatch = pObj.dictPart.match(/\/MediaBox\s*\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*\]/);
    const widthPt = mbMatch ? Math.round(Number(mbMatch[3]) - Number(mbMatch[1])) : 595;
    const heightPt = mbMatch ? Math.round(Number(mbMatch[4]) - Number(mbMatch[2])) : 842;

    const fontAliases = new Map<string, string>();
    const fontBlockMatch = pObj.dictPart.match(/\/Font\s*<<([\s\S]*?)>>/);
    if (fontBlockMatch) {
      const fRe = /\/([A-Za-z0-9_]+)\s+(\d+)\s+\d+\s+R/g;
      let fm: RegExpExecArray | null;
      while ((fm = fRe.exec(fontBlockMatch[1])) !== null) {
        const fTarget = objById.get(Number(fm[2]));
        fontAliases.set(fm[1], fTarget && fTarget.baseFont ? fTarget.baseFont : fm[1]);
      }
    }

    const cRefMatch = pObj.dictPart.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
    const streamObj = cRefMatch ? objById.get(Number(cRefMatch[1])) ?? null : null;
    const textLines: PdfTextLine[] = [];

    if (streamObj && streamObj.streamText && !streamObj.filter) {
      const btRe = /BT([\s\S]*?)ET/g;
      let bm: RegExpExecArray | null;
      while ((bm = btRe.exec(streamObj.streamText)) !== null) {
        const block = bm[1];
        const tfMatch = block.match(/\/([A-Za-z0-9_]+)\s+([\d.]+)\s+Tf/);
        const fontAlias = tfMatch ? tfMatch[1] : "F1";
        const fontSize = tfMatch ? Number(tfMatch[2]) : 10;
        const fontName = fontAliases.get(fontAlias) || fontAlias;
        const posMatch =
          block.match(/([\d.-]+)\s+([\d.-]+)\s+Td/) ||
          block.match(/[\d.-]+\s+[\d.-]+\s+[\d.-]+\s+[\d.-]+\s+([\d.-]+)\s+([\d.-]+)\s+Tm/);
        const x = posMatch ? Number(posMatch[1]) : 48;
        const y = posMatch ? Number(posMatch[2]) : 700;

        const parts: string[] = [];
        const strRe = /\(((?:\\.|[^\\)])*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
        let sm: RegExpExecArray | null;
        while ((sm = strRe.exec(block)) !== null) {
          if (sm[1] !== undefined) {
            parts.push(decodePdfString(sm[1]));
          } else if (sm[2] !== undefined) {
            const subRe = /\(((?:\\.|[^\\)])*)\)/g;
            let s2: RegExpExecArray | null;
            while ((s2 = subRe.exec(sm[2])) !== null) parts.push(decodePdfString(s2[1]));
          }
        }
        const content = parts.join("");
        if (content) {
          const isMono = /courier|mono/i.test(fontName);
          const isBold = /bold/i.test(fontName);
          textLines.push({ text: content, fontSize, isMono, isBold, x, y });
        }
      }
    }

    textLines.sort((a, b) => b.y - a.y || a.x - b.x);
    return {
      pageNumber: idx + 1,
      widthPt,
      heightPt,
      pageObj: pObj,
      streamObj,
      textLines,
    };
  });

  const xrefIdx = latin.lastIndexOf("xref");
  const trailerIdx = latin.lastIndexOf("trailer");
  const startxrefMatch = latin.match(/startxref\s+(\d+)/);
  const structureItems: PdfStructureItem[] = [...objects];

  if (xrefIdx >= 0) {
    const xrefEnd = trailerIdx > xrefIdx ? trailerIdx : bytes.length;
    const xrefText = latin.slice(xrefIdx, xrefEnd).trim();
    const countMatch = xrefText.match(/xref\s+\d+\s+(\d+)/);
    structureItems.push({
      tag: "xref",
      category: "xref",
      isCritical: true,
      offset: xrefIdx,
      totalSize: xrefEnd - xrefIdx,
      endOffset: xrefEnd - 1,
      summary: isEn
        ? `Cross-Reference Table (${countMatch ? countMatch[1] : objects.length + 1} entries)`
        : `交叉引用偏移表 (${countMatch ? countMatch[1] : objects.length + 1} 项索引)`,
      fields: [
        { label: isEn ? "Section" : "结构区段", value: "xref (Byte Offset Index)" },
        { label: isEn ? "Indexed Entries" : "索引对象数", value: countMatch ? countMatch[1] : String(objects.length + 1) },
        { label: isEn ? "Table Offset" : "表起始偏移", value: `0x${xrefIdx.toString(16).padStart(4, "0").toUpperCase()}` },
      ],
      dictPart: xrefText,
    });
  }

  if (trailerIdx >= 0) {
    structureItems.push({
      tag: "trailer",
      category: "xref",
      isCritical: true,
      offset: trailerIdx,
      totalSize: bytes.length - trailerIdx,
      endOffset: bytes.length - 1,
      summary: `startxref ${startxrefMatch ? startxrefMatch[1] : "—"} · %%EOF`,
      fields: [
        {
          label: "startxref",
          value: startxrefMatch
            ? `${startxrefMatch[1]} (0x${Number(startxrefMatch[1]).toString(16).toUpperCase()})`
            : "—",
        },
        { label: "EOF Marker", value: latin.trimEnd().endsWith("%%EOF") ? "%%EOF (Valid)" : "Missing %%EOF" },
      ],
      dictPart: latin.slice(trailerIdx).trim(),
    });
  }

  return {
    ok: true,
    version,
    header: {
      tag: `%PDF-${version}`,
      offset: 0,
      length: headerLen,
      hex: `${hexBytesStr(bytes.slice(0, headerLen), 16)}`,
      title: `PDF ${version} Header (${headerLen} B)`,
    },
    info,
    pages,
    objects,
    structureItems,
    totalBytes: bytes.length,
  };
}
