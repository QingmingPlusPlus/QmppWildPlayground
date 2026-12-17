import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes, toBlobPart } from "../../_pptx-shared/zip";
import {
  extractArchiveEntryBytes,
  entryImageMime,
  type ArchiveEntry,
} from "../../_office-shared/archive";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import {
  parseDocx,
  type DocxBlock,
  type DocxRun,
  type ParsedDocx,
} from "../../_office-shared/parsers";
import {
  escapeHtml,
  formatHexOffset,
} from "../../_office-shared/text";
import {
  copyWithToast,
  openHexRange,
  prefersReducedMotion,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

function appendDocxRuns(parent: HTMLElement, runs: DocxRun[]): void {
  for (const r of runs) {
    if (r.text === "\n") {
      parent.appendChild(document.createElement("br"));
      continue;
    }
    let el: HTMLElement;
    if (r.code) {
      el = document.createElement("code");
      el.className = "doc-inline-code";
      el.textContent = r.text;
    } else if (r.href) {
      el = document.createElement("span");
      el.className = "doc-inline-link";
      el.title = r.href;
      el.innerHTML = `${ICONS.link}<span></span>`;
      const lbl = el.querySelector("span");
      if (lbl) lbl.textContent = r.text;
    } else {
      el = document.createElement("span");
      if (r.bold) el.style.fontWeight = "600";
      if (r.italic) el.style.fontStyle = "italic";
      if (r.underline) el.style.textDecoration = "underline";
      el.textContent = r.text;
    }
    parent.appendChild(el);
  }
}

type DocxError = Extract<Awaited<ReturnType<typeof parseDocx>>, { ok: false }>;

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let rawBytes: Uint8Array | null = null;
    let parsed: ParsedDocx | null = null;
    let parseError: DocxError | null = null;
    let readError: { kind: "empty" | "oversize" | "read-error"; message?: string } | null = null;
    let isLoading = true;
    let showOutline = false;
    let searchQuery = "";
    let loadToken = 0;

    const blobUrls = new Map<string, string>();
    const pendingBlobs = new Map<string, Promise<string | null>>();

    function revokeAllBlobs() {
      for (const url of blobUrls.values()) URL.revokeObjectURL(url);
      blobUrls.clear();
      pendingBlobs.clear();
    }

    async function getMediaUrl(entry: ArchiveEntry): Promise<string | null> {
      if (!parsed || unmounted) return null;
      const key = entry.name;
      const existing = blobUrls.get(key);
      if (existing) return existing;
      const inflight = pendingBlobs.get(key);
      if (inflight) return inflight;
      const promise = extractArchiveEntryBytes(parsed.archive, entry)
        .then((bytes) => {
          if (unmounted) return null;
          const mime = entryImageMime(entry, bytes) || "image/png";
          const url = URL.createObjectURL(new Blob([toBlobPart(bytes)], { type: mime }));
          blobUrls.set(key, url);
          return url;
        })
        .catch(() => null)
        .finally(() => {
          pendingBlobs.delete(key);
        });
      pendingBlobs.set(key, promise);
      return promise;
    }

    const root = document.createElement("div");
    root.className = "office-root doc-viewer-root";
    root.dataset.theme = ctx.theme.mode;
    container.appendChild(root);

    function render() {
      const m = getOfficeMessages(currentLocale);
      if (isLoading) {
        renderLoadingState(root, currentLocale);
        return;
      }
      if (readError) {
        renderErrorState(root, ctx, currentLocale, {
          title: readError.kind === "empty" ? m.emptyFile : m.readFailedTitle,
          reason:
            readError.kind === "oversize"
              ? m.oversize(`${(ctx.file.size / (1024 * 1024)).toFixed(2)} MB`, "64.00 MB")
              : readError.message || "",
          foundHex: readError.kind === "empty" ? "—" : undefined,
        });
        return;
      }
      if (parseError) {
        renderErrorState(root, ctx, currentLocale, {
          title: parseError.invalidTitle,
          reason: parseError.reason,
          expectedMagic: parseError.expectedMagic,
          foundHex: parseError.foundHex,
        });
        return;
      }
      if (!parsed) return;
      const doc = parsed;
      root.innerHTML = "";

      const toolbar = document.createElement("div");
      toolbar.className = "hex-toolbar text-toolbar";

      const leftGroup = document.createElement("div");
      leftGroup.className = "hex-toolbar-group";

      if (doc.outline.length > 0) {
        const outlineBtn = document.createElement("button");
        outlineBtn.type = "button";
        outlineBtn.className = "btn btn-outline text-toolbar-btn";
        outlineBtn.setAttribute("aria-pressed", String(showOutline));
        outlineBtn.innerHTML = `${ICONS.sidebar}<span>${escapeHtml(m.docxOutlineToggle)}</span>`;
        outlineBtn.addEventListener("click", () => {
          showOutline = !showOutline;
          render();
        });
        leftGroup.appendChild(outlineBtn);
      }

      const searchWrap = document.createElement("div");
      searchWrap.className = "text-find-wrap";
      searchWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;
      const searchInput = document.createElement("input");
      searchInput.type = "text";
      searchInput.className = "input text-find-input office-doc-search-input";
      searchInput.placeholder = m.docxSearchPlaceholder;
      searchInput.value = searchQuery;
      searchInput.setAttribute("aria-label", m.docxSearchAria);
      searchInput.autocomplete = "off";
      searchWrap.appendChild(searchInput);
      leftGroup.appendChild(searchWrap);

      const rightGroup = document.createElement("div");
      rightGroup.className = "hex-toolbar-group";

      const statBadge = document.createElement("span");
      statBadge.className = "badge badge-mono badge-outline";
      statBadge.textContent = m.docxStatsBadge(
        doc.stats.words,
        doc.stats.tables,
        doc.stats.images
      );

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-outline text-toolbar-btn";
      copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(m.copy)}</span>`;
      copyBtn.addEventListener("click", () => {
        const plain = doc.blocks
          .map((b) => {
            if (b.type === "table") return b.rows.map((r) => r.map((c) => c.text).join("\t")).join("\n");
            if (b.type === "image") return b.alt || "";
            return b.text || "";
          })
          .filter(Boolean)
          .join("\n\n");
        void copyWithToast(ctx, currentLocale, plain);
      });

      rightGroup.appendChild(statBadge);
      rightGroup.appendChild(copyBtn);
      toolbar.appendChild(leftGroup);
      toolbar.appendChild(rightGroup);
      root.appendChild(toolbar);

      const bodySplit = document.createElement("div");
      bodySplit.className = "doc-split-body";

      const scrollStage = document.createElement("div");
      scrollStage.className = "doc-reader-scroll";

      if (showOutline && doc.outline.length > 0) {
        const rail = document.createElement("nav");
        rail.className = "doc-outline-rail";
        rail.setAttribute("aria-label", m.docxOutlineAria);
        for (const item of doc.outline) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `doc-outline-item is-lv-${item.level}`;
          btn.textContent = item.text;
          btn.title = item.text;
          btn.addEventListener("click", () => {
            const target = scrollStage.querySelector(`#${item.id}`);
            target?.scrollIntoView({
              behavior: prefersReducedMotion() ? "auto" : "smooth",
              block: "start",
            });
          });
          rail.appendChild(btn);
        }
        bodySplit.appendChild(rail);
      }

      function buildBlockElement(b: DocxBlock): HTMLElement | null {
        if (b.type === "heading") {
          const h = document.createElement("div");
          const lvl = Math.min(4, Math.max(1, b.level ?? 1));
          h.className = `doc-heading doc-h${lvl}`;
          h.id = b.id || "";
          h.setAttribute("role", "heading");
          h.setAttribute("aria-level", String(lvl));
          appendDocxRuns(h, b.runs);
          return h;
        }
        if (b.type === "paragraph") {
          const p = document.createElement("p");
          p.className = "doc-paragraph";
          appendDocxRuns(p, b.runs);
          return p;
        }
        if (b.type === "list-item") {
          const row = document.createElement("div");
          row.className = "doc-bullet-row";
          row.style.paddingLeft = `${14 + (b.level || 0) * 16}px`;
          const body = document.createElement("span");
          appendDocxRuns(body, b.runs);
          row.appendChild(body);
          return row;
        }
        if (b.type === "table") {
          const tw = document.createElement("div");
          tw.className = "doc-table-wrap";
          const tbl = document.createElement("table");
          tbl.className = "doc-table";
          b.rows.forEach((rCells, rIdx) => {
            const tr = document.createElement("tr");
            for (const c of rCells) {
              const cellEl = document.createElement(rIdx === 0 ? "th" : "td");
              appendDocxRuns(cellEl, c.runs);
              tr.appendChild(cellEl);
            }
            tbl.appendChild(tr);
          });
          tw.appendChild(tbl);
          return tw;
        }
        if (b.type === "image") {
          const fig = document.createElement("figure");
          fig.className = "doc-inline-figure";
          const frame = document.createElement("div");
          frame.className = "image-canvas-frame";
          const fallback = document.createElement("span");
          fallback.innerHTML = ICONS.fileImage;
          frame.appendChild(fallback);
          fig.appendChild(frame);
          const caption = document.createElement("figcaption");
          caption.className = "doc-figure-caption";
          const pathBadge = document.createElement("span");
          pathBadge.className = "badge badge-mono badge-outline";
          pathBadge.textContent = b.path;
          caption.appendChild(pathBadge);
          if (b.entry) {
            const entry = b.entry;
            const img = document.createElement("img");
            img.alt = b.alt;
            img.style.minWidth = "120px";
            img.style.maxWidth = "260px";
            img.style.height = "auto";
            void getMediaUrl(entry).then((url) => {
              if (unmounted) return;
              if (url) {
                img.src = url;
                frame.innerHTML = "";
                frame.appendChild(img);
              }
            });
            const hexBtn = document.createElement("button");
            hexBtn.type = "button";
            hexBtn.className = "btn btn-outline text-toolbar-btn docx-media-link-btn";
            hexBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.hexShort)}</span>`;
            hexBtn.addEventListener("click", () => {
              openHexRange(ctx, entry.localHeaderOffset, entry.endOffset);
            });
            caption.appendChild(hexBtn);
          }
          fig.appendChild(caption);
          return fig;
        }
        return null;
      }

      function renderBlocks() {
        scrollStage.innerHTML = "";
        const q = searchQuery.trim().toLowerCase();
        const sheet = document.createElement("article");
        sheet.className = "doc-reader-sheet";
        let shown = 0;

        for (const b of doc.blocks) {
          if (q) {
            const hay =
              b.type === "table"
                ? b.rows.map((r) => r.map((c) => c.text).join(" ")).join(" ").toLowerCase()
                : (b.type === "image" ? b.alt || b.path : b.text || "").toLowerCase();
            if (!hay.includes(q)) continue;
          }
          const el = buildBlockElement(b);
          if (!el) continue;
          shown++;
          sheet.appendChild(el);
        }

        if (shown === 0) {
          const empty = document.createElement("div");
          empty.className = "preview-empty";
          const span = document.createElement("span");
          span.textContent = m.docxNoMatch;
          empty.appendChild(span);
          scrollStage.appendChild(empty);
        } else {
          scrollStage.appendChild(sheet);
        }
      }

      searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value;
        renderBlocks();
      });

      renderBlocks();
      bodySplit.appendChild(scrollStage);
      root.appendChild(bodySplit);

      const footer = document.createElement("div");
      footer.className = "pptx-controls docx-status-footer";

      const leftFoot = document.createElement("div");
      leftFoot.className = "hex-toolbar-group";
      const nameBadge = document.createElement("span");
      nameBadge.className = "badge badge-mono badge-outline";
      nameBadge.textContent = doc.docEntry.name;
      const rangeBadge = document.createElement("span");
      rangeBadge.className = "badge badge-mono badge-outline";
      rangeBadge.textContent = `${formatHexOffset(doc.docEntry.localHeaderOffset)}–${formatHexOffset(doc.docEntry.endOffset)}`;
      leftFoot.appendChild(nameBadge);
      leftFoot.appendChild(rangeBadge);

      const rightFoot = document.createElement("div");
      rightFoot.className = "hex-toolbar-group";
      const xmlBtn = document.createElement("button");
      xmlBtn.type = "button";
      xmlBtn.className = "btn btn-outline text-toolbar-btn";
      xmlBtn.innerHTML = `${ICONS.packageBox}<span>${escapeHtml(m.inspectXml)}</span>`;
      xmlBtn.addEventListener("click", () => {
        ctx.actions.openViewer("docx-package", { entryName: doc.docEntry.name });
      });
      const hexBtn = document.createElement("button");
      hexBtn.type = "button";
      hexBtn.className = "btn btn-outline text-toolbar-btn";
      hexBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.locateZipBytes)}</span>`;
      hexBtn.addEventListener("click", () => {
        openHexRange(ctx, doc.docEntry.localHeaderOffset, doc.docEntry.endOffset);
      });
      rightFoot.appendChild(xmlBtn);
      rightFoot.appendChild(hexBtn);

      footer.appendChild(leftFoot);
      footer.appendChild(rightFoot);
      root.appendChild(footer);
    }

    async function readAndParse() {
      const token = ++loadToken;
      isLoading = true;
      parseError = null;
      readError = null;
      parsed = null;
      render();
      const read = await readFullFileBytes(ctx.file, () => unmounted || token !== loadToken);
      if (unmounted || token !== loadToken) return;
      if (!read.ok) {
        isLoading = false;
        if (read.kind === "cancelled") return;
        readError = {
          kind: read.kind === "empty" ? "empty" : read.kind === "oversize" ? "oversize" : "read-error",
          message: read.message,
        };
        render();
        return;
      }
      rawBytes = read.bytes;
      const res = await parseDocx(rawBytes, currentLocale);
      if (unmounted || token !== loadToken) return;
      isLoading = false;
      if (res.ok) parsed = res;
      else parseError = res;
      render();
    }

    async function reparseForLocale() {
      if (!rawBytes) {
        render();
        return;
      }
      const res = await parseDocx(rawBytes, currentLocale);
      if (unmounted) return;
      if (res.ok) {
        parsed = res;
        parseError = null;
      } else {
        parseError = res;
      }
      render();
    }

    void readAndParse();

    const removeThemeListener = ctx.theme.onChange((next) => {
      if (unmounted) return;
      root.dataset.theme = next.mode;
    });
    const removeLocaleListener = ctx.locale?.onChange((next) => {
      if (unmounted) return;
      currentLocale = next;
      void reparseForLocale();
    });

    return () => {
      unmounted = true;
      loadToken++;
      revokeAllBlobs();
      removeThemeListener();
      removeLocaleListener?.();
      root.remove();
    };
  },
};

export default plugin;
