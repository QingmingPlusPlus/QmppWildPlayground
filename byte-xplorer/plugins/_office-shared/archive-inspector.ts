import type { PreviewLocale } from "../../src/types/plugin";
import {
  archiveEntryBlobUrl,
  extractArchiveEntryBytes,
  type ArchiveEntry,
  type ParsedArchive,
} from "./archive";
import { getOfficeMessages } from "./i18n";
import { renderMarkdownBlocksDom } from "./markdown-view";
import { formatXmlPretty } from "./ooxml";
import { parseCsvBytes, parseMarkdownBytes } from "./parsers";
import {
  appendHighlightedLine,
  decodeTextBytes,
  detectCodeLanguage,
  detectMagicLabel,
  detectTextInfo,
  formatBytes,
  inferImageMime,
  tokenizeCodeLine,
} from "./text";
import { copyToClipboard } from "./ui";

export interface ArchiveInspectorOptions {
  locale: PreviewLocale;
  viewMode?: "preview" | "source";
  trackBlobUrl?: (url: string) => void;
  onToast?: (message: string) => void;
}

function renderHighlightedTextBox(rawText: string, fileName: string): HTMLElement {
  const lower = (fileName || "").toLowerCase();
  const dotIdx = lower.lastIndexOf(".");
  const ext = dotIdx >= 0 ? lower.slice(dotIdx + 1) : "";
  const formatted =
    lower.endsWith(".xml") || lower.endsWith(".rels") ? formatXmlPretty(rawText) : rawText;
  const lang = lower.endsWith(".rels")
    ? { id: "markup", label: "XML" }
    : detectCodeLanguage(fileName, ext, formatted);
  const lines = formatted.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();

  const codeBox = document.createElement("div");
  codeBox.className = "text-scroller pptx-xml-scroller";
  const mlState = { inBlockComment: false };
  const maxLines = Math.min(lines.length, 2500);
  for (let li = 0; li < maxLines; li++) {
    const lineText = lines[li];
    const row = document.createElement("div");
    row.className = "text-line";
    const num = document.createElement("span");
    num.className = "text-line-num";
    num.textContent = String(li + 1);
    const code = document.createElement("span");
    code.className = "text-line-code";
    const tokens = tokenizeCodeLine(lineText, lang.id, mlState);
    appendHighlightedLine(code, tokens, lineText, "", { running: 0, target: -1, currentEl: null });
    row.appendChild(num);
    row.appendChild(code);
    codeBox.appendChild(row);
  }
  return codeBox;
}

function renderMiniBinaryDump(bytes: Uint8Array, locale: PreviewLocale, maxBytes = 256): HTMLElement {
  const m = getOfficeMessages(locale);
  const wrap = document.createElement("div");
  wrap.className = "zip-bin-preview";
  const bar = document.createElement("div");
  bar.className = "zip-bin-head";
  const badge1 = document.createElement("span");
  badge1.className = "badge badge-mono";
  badge1.textContent = detectMagicLabel(bytes);
  const badge2 = document.createElement("span");
  badge2.className = "badge badge-mono badge-outline";
  badge2.textContent = m.zipBinarySlice(formatBytes(bytes.length));
  bar.appendChild(badge1);
  bar.appendChild(badge2);
  wrap.appendChild(bar);

  const scroller = document.createElement("div");
  scroller.className = "hex-scroller zip-mini-hex";
  const limit = Math.min(bytes.length, maxBytes);
  const bpr = 16;
  for (let rowStart = 0; rowStart < limit; rowStart += bpr) {
    const rowEl = document.createElement("div");
    rowEl.className = "hex-row";
    const offEl = document.createElement("span");
    offEl.className = "hex-offset";
    offEl.textContent = rowStart.toString(16).padStart(6, "0").toUpperCase();
    const hexParts: string[] = [];
    let asc = "";
    for (let i = 0; i < bpr; i++) {
      const idx = rowStart + i;
      if (idx < limit) {
        const b = bytes[idx];
        hexParts.push(b.toString(16).padStart(2, "0").toUpperCase());
        asc += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".";
      } else {
        hexParts.push("  ");
        asc += " ";
      }
    }
    const hexEl = document.createElement("span");
    hexEl.className = "zip-mini-hex-bytes";
    hexEl.textContent = hexParts.join(" ");
    const ascEl = document.createElement("span");
    ascEl.className = "hex-ascii";
    ascEl.textContent = asc;
    rowEl.appendChild(offEl);
    rowEl.appendChild(hexEl);
    rowEl.appendChild(ascEl);
    scroller.appendChild(rowEl);
  }
  wrap.appendChild(scroller);
  return wrap;
}

export async function renderArchiveInspectorBody(
  bodyEl: HTMLElement,
  archive: ParsedArchive,
  entry: ArchiveEntry,
  opts: ArchiveInspectorOptions
): Promise<void> {
  const m = getOfficeMessages(opts.locale);
  bodyEl.innerHTML = "";
  const loading = document.createElement("div");
  loading.className = "preview-empty";
  const loadingLbl = document.createElement("span");
  loadingLbl.textContent = m.pkgDecompressing;
  loading.appendChild(loadingLbl);
  bodyEl.appendChild(loading);

  let bytes: Uint8Array;
  try {
    bytes = await extractArchiveEntryBytes(archive, entry);
  } catch (err) {
    bodyEl.innerHTML = "";
    const errEl = document.createElement("div");
    errEl.className = "preview-empty";
    errEl.setAttribute("role", "alert");
    const span = document.createElement("span");
    span.textContent = m.pkgDecompressFailed(err instanceof Error ? err.message : String(err));
    errEl.appendChild(span);
    bodyEl.appendChild(errEl);
    return;
  }

  bodyEl.innerHTML = "";
  const mime = inferImageMime(entry.name, bytes);
  if (mime) {
    const url = archiveEntryBlobUrl(bytes, mime);
    opts.trackBlobUrl?.(url);
    const wrap = document.createElement("div");
    wrap.className = "image-preview-wrap";
    const inner = document.createElement("div");
    inner.className = "image-stage-inner";
    const frame = document.createElement("div");
    frame.className = "image-canvas-frame";
    const img = document.createElement("img");
    img.src = url;
    img.className = "is-pixelated";
    img.style.minWidth = "96px";
    img.style.maxWidth = "260px";
    img.style.height = "auto";
    img.alt = entry.name;
    frame.appendChild(img);
    const badge = document.createElement("span");
    badge.className = "badge badge-mono";
    badge.textContent = `${mime} · ${formatBytes(entry.uncompressedSize)}`;
    img.addEventListener("load", () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        badge.textContent = `${img.naturalWidth} × ${img.naturalHeight} · ${mime} · ${formatBytes(entry.uncompressedSize)}`;
      }
    });
    inner.appendChild(frame);
    inner.appendChild(badge);
    wrap.appendChild(inner);
    bodyEl.appendChild(wrap);
    return;
  }

  if (entry.entryKind === "markdown" && opts.viewMode !== "source") {
    const parsedMd = parseMarkdownBytes(bytes, opts.locale);
    if (parsedMd.ok) {
      const scroll = document.createElement("div");
      scroll.className = "doc-reader-scroll";
      scroll.appendChild(
        renderMarkdownBlocksDom(parsedMd.blocks, {
          locale: opts.locale,
          onCopyCode: (code) => {
            void copyToClipboard(code).then((ok) => {
              opts.onToast?.(ok ? m.copied : m.copyFailed);
            });
          },
        })
      );
      bodyEl.appendChild(scroll);
      return;
    }
  }

  if (entry.entryKind === "csv" && opts.viewMode !== "source") {
    const parsedCsv = parseCsvBytes(bytes, { locale: opts.locale });
    if (parsedCsv.ok) {
      const gridWrap = document.createElement("div");
      gridWrap.className = "data-grid-wrap";
      const tbl = document.createElement("table");
      tbl.className = "data-grid-table";
      const thead = document.createElement("thead");
      const htr = document.createElement("tr");
      const corner = document.createElement("th");
      corner.className = "grid-row-num";
      corner.textContent = "#";
      htr.appendChild(corner);
      parsedCsv.headers.forEach((h) => {
        const th = document.createElement("th");
        th.textContent = h;
        htr.appendChild(th);
      });
      thead.appendChild(htr);
      tbl.appendChild(thead);
      const tbody = document.createElement("tbody");
      parsedCsv.rows.forEach((r, ri) => {
        const tr = document.createElement("tr");
        const num = document.createElement("td");
        num.className = "grid-row-num";
        num.textContent = String(ri + 1);
        tr.appendChild(num);
        r.cells.forEach((c, ci) => {
          const td = document.createElement("td");
          if (parsedCsv.colTypes[ci] === "number") td.className = "is-num";
          td.textContent = c;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      gridWrap.appendChild(tbl);
      bodyEl.appendChild(gridWrap);
      return;
    }
  }

  const textInfo = detectTextInfo(bytes);
  if (textInfo.isText) {
    bodyEl.appendChild(renderHighlightedTextBox(decodeTextBytes(bytes, textInfo), entry.name));
    return;
  }

  bodyEl.appendChild(renderMiniBinaryDump(bytes, opts.locale));
}
