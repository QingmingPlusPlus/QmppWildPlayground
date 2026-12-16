import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { getPptxMessages, type PptxMessages } from "../../_pptx-shared/i18n";
import { PPTX_ICONS } from "../../_pptx-shared/icons";
import {
  inferMediaMime,
  isRenderableImageMime,
  loadPptxDocument,
  type LoadPptxResult,
  type ParsedPptxDocument,
} from "../../_pptx-shared/pptx";
import {
  formatBytes,
  formatHexOffset,
  openHexRange,
  prefersReducedMotion,
  renderErrorState,
  renderLoadingState,
} from "../../_pptx-shared/utils";
import {
  formatHexDumpLines,
  formatXmlPretty,
  tokenizeXmlLine,
} from "../../_pptx-shared/xml";
import {
  extractEntryBytes,
  toBlobPart,
  type ZipEntry,
  type ZipEntryCategory,
} from "../../_pptx-shared/zip";

type PackageFilter = "all" | "slides" | "media" | "meta";

interface PackagePayload {
  entryName?: string;
}

const MAX_XML_RENDER_LINES = 2500;
const LIST_WIDTH_DEFAULT = 248;
const LIST_WIDTH_MIN = 160;
const INSPECTOR_WIDTH_MIN = 240;
const LIST_WIDTH_STEP = 16;
const LIST_WIDTH_STORAGE_KEY = "byte-xplorer:pptx-package:list-width";
const MAX_XML_PRETTY_CHARS = 512 * 1024;
const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

function parseInitialEntryName(payload: unknown): string | null {
  if (payload && typeof payload === "object" && "entryName" in payload) {
    const raw = (payload as PackagePayload).entryName;
    if (typeof raw === "string" && raw.trim().length > 0) {
      return raw.trim();
    }
  }
  return null;
}

function readStoredListWidth(): number {
  try {
    const raw = Number(window.localStorage.getItem(LIST_WIDTH_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= LIST_WIDTH_MIN) return Math.round(raw);
  } catch {
    /* storage unavailable */
  }
  return LIST_WIDTH_DEFAULT;
}

function storeListWidth(width: number): void {
  try {
    window.localStorage.setItem(LIST_WIDTH_STORAGE_KEY, String(width));
  } catch {
    /* storage unavailable */
  }
}

function matchesFilter(entry: ZipEntry, filter: PackageFilter): boolean {
  if (filter === "all") return true;
  if (filter === "slides") return entry.category === "slides" || entry.category === "notes";
  if (filter === "media") return entry.category === "media";
  return entry.category !== "slides" && entry.category !== "notes" && entry.category !== "media";
}

function getCategoryLabel(cat: ZipEntryCategory, m: PptxMessages): string {
  switch (cat) {
    case "slides":
      return m.catSlides;
    case "notes":
      return m.catNotes;
    case "media":
      return m.catMedia;
    case "theme":
      return m.catTheme;
    case "props":
      return m.catProps;
    case "rels":
      return m.catRels;
    default:
      return m.catMeta;
  }
}

function isXmlLikeName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".xml") || lower.endsWith(".rels") || lower.endsWith(".svg");
}

function isTextLikeName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    isXmlLikeName(lower) ||
    lower.endsWith(".txt") ||
    lower.endsWith(".json") ||
    lower.endsWith(".csv") ||
    lower.endsWith(".css") ||
    lower.endsWith(".vml")
  );
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let doc: ParsedPptxDocument | null = null;
    let loadError: Extract<LoadPptxResult, { ok: false }> | null = null;
    let isLoading = true;
    let activeFilter: PackageFilter = "all";
    let selectedEntryName: string | null = parseInitialEntryName(ctx.payload);
    let inspectToken = 0;

    let activeBlobUrl: string | null = null;
    function revokeActiveBlobUrl() {
      if (activeBlobUrl !== null) {
        URL.revokeObjectURL(activeBlobUrl);
        activeBlobUrl = null;
      }
    }

    const root = document.createElement("div");
    root.className = "pptx-pkg-root";
    root.dataset.theme = ctx.theme.mode;
    container.appendChild(root);

    let listWidth = readStoredListWidth();
    function applyListWidth() {
      root.style.setProperty("--pkg-list-width", `${listWidth}px`);
    }
    applyListWidth();

    let entryListEl: HTMLElement | null = null;

    function getFilteredEntries(parsedDoc: ParsedPptxDocument): ZipEntry[] {
      return parsedDoc.archive.entries.filter((e) => matchesFilter(e, activeFilter));
    }

    async function populateInspectorBody(
      parsedDoc: ParsedPptxDocument,
      entry: ZipEntry,
      bodyEl: HTMLElement,
      token: number
    ) {
      const m = getPptxMessages(currentLocale);
      revokeActiveBlobUrl();
      bodyEl.innerHTML = "";

      const loading = document.createElement("div");
      loading.className = "pptx-insp-state";
      loading.setAttribute("role", "status");
      loading.textContent = m.zipDecompressing;
      bodyEl.appendChild(loading);

      let rawBytes: Uint8Array;
      try {
        rawBytes = await extractEntryBytes(parsedDoc.archive, entry);
      } catch (err) {
        if (unmounted || token !== inspectToken) return;
        const msg = err instanceof Error ? err.message : String(err);
        bodyEl.innerHTML = "";
        const errBox = document.createElement("div");
        errBox.className = "pptx-insp-state is-error";
        errBox.setAttribute("role", "alert");
        errBox.textContent = getPptxMessages(currentLocale).zipDecompressFailed(msg);
        bodyEl.appendChild(errBox);
        return;
      }

      if (unmounted || token !== inspectToken) return;
      bodyEl.innerHTML = "";

      const mime = inferMediaMime(entry.name);
      const isSvg = mime === "image/svg+xml";

      // Renderable image media preview (non-SVG images render directly as image; SVG also renders visually)
      if (entry.category === "media" && isRenderableImageMime(mime)) {
        const blobUrl = URL.createObjectURL(new Blob([toBlobPart(rawBytes)], { type: mime }));
        activeBlobUrl = blobUrl;

        const wrap = document.createElement("div");
        wrap.className = "pkg-image-wrap";

        const frame = document.createElement("div");
        frame.className = "pkg-image-frame";

        const img = document.createElement("img");
        img.src = blobUrl;
        img.alt = entry.name;
        img.decoding = "async";

        const dimBadge = document.createElement("span");
        dimBadge.className = "badge badge-mono badge-outline";
        dimBadge.textContent = `${mime} · ${formatBytes(rawBytes.byteLength)}`;

        img.addEventListener("load", () => {
          if (unmounted || token !== inspectToken) return;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            dimBadge.textContent = `${img.naturalWidth} × ${img.naturalHeight} · ${mime} · ${formatBytes(rawBytes.byteLength)}`;
          }
        });

        frame.appendChild(img);
        wrap.appendChild(frame);
        wrap.appendChild(dimBadge);
        bodyEl.appendChild(wrap);
        return;
      }

      // XML / .rels / text preview with syntax highlighting
      if (isTextLikeName(entry.name) || isSvg) {
        const rawText = utf8Decoder.decode(rawBytes);
        const shouldPretty =
          isXmlLikeName(entry.name) && rawText.length <= MAX_XML_PRETTY_CHARS;
        const formatted = shouldPretty ? formatXmlPretty(rawText) : rawText;
        const allLines = formatted.split("\n");
        const shownCount = Math.min(allLines.length, MAX_XML_RENDER_LINES);

        const scroller = document.createElement("div");
        scroller.className = "xml-scroller";
        scroller.style.setProperty(
          "--line-num-width",
          `${Math.max(42, String(shownCount).length * 8 + 18)}px`
        );

        const frag = document.createDocumentFragment();
        const tokState = { inComment: false };
        const highlightXml = isXmlLikeName(entry.name);

        for (let i = 0; i < shownCount; i++) {
          const lineText = allLines[i];
          const row = document.createElement("div");
          row.className = "xml-line";

          const num = document.createElement("span");
          num.className = "xml-line-num";
          num.textContent = String(i + 1);

          const code = document.createElement("span");
          code.className = "xml-line-code";

          if (highlightXml) {
            const tokens = tokenizeXmlLine(lineText, tokState);
            for (const tok of tokens) {
              if (!tok.text) continue;
              if (tok.cls) {
                const span = document.createElement("span");
                span.className = tok.cls;
                span.textContent = tok.text;
                code.appendChild(span);
              } else {
                code.appendChild(document.createTextNode(tok.text));
              }
            }
          } else {
            code.textContent = lineText;
          }

          row.appendChild(num);
          row.appendChild(code);
          frag.appendChild(row);
        }

        if (shownCount < allLines.length) {
          const notice = document.createElement("div");
          notice.className = "xml-truncated-notice";
          notice.textContent = getPptxMessages(currentLocale).zipTruncatedXml(
            shownCount,
            allLines.length
          );
          frag.appendChild(notice);
        }

        scroller.appendChild(frag);
        bodyEl.appendChild(scroller);
        return;
      }

      // Binary entry hex dump summary
      const dumpWrap = document.createElement("div");
      dumpWrap.className = "pkg-binary-wrap";

      const maxDumpBytes = 4096;
      const shownBytes = Math.min(rawBytes.byteLength, maxDumpBytes);
      const summaryBar = document.createElement("div");
      summaryBar.className = "pkg-binary-bar";
      summaryBar.textContent = getPptxMessages(currentLocale).zipBinaryPreview(
        formatBytes(shownBytes),
        formatBytes(rawBytes.byteLength)
      );
      dumpWrap.appendChild(summaryBar);

      const pre = document.createElement("pre");
      pre.className = "pkg-hex-dump";
      pre.textContent = formatHexDumpLines(rawBytes, maxDumpBytes).join("\n");
      dumpWrap.appendChild(pre);

      bodyEl.appendChild(dumpWrap);
    }

    function createSplitHandle(
      split: HTMLElement,
      listEl: HTMLElement,
      m: PptxMessages
    ): HTMLElement {
      listEl.id = "pptx-pkg-entry-list";

      const handle = document.createElement("div");
      handle.className = "pkg-split-handle";
      handle.setAttribute("role", "separator");
      handle.setAttribute("aria-orientation", "vertical");
      handle.setAttribute("aria-label", m.zipSplitAria);
      handle.setAttribute("aria-controls", listEl.id);
      handle.tabIndex = 0;

      const getMaxWidth = () =>
        Math.max(LIST_WIDTH_MIN, split.clientWidth - INSPECTOR_WIDTH_MIN);
      const clamp = (w: number) =>
        Math.round(Math.min(getMaxWidth(), Math.max(LIST_WIDTH_MIN, w)));

      const syncAria = () => {
        handle.setAttribute("aria-valuemin", String(LIST_WIDTH_MIN));
        handle.setAttribute("aria-valuemax", String(getMaxWidth()));
        handle.setAttribute("aria-valuenow", String(Math.round(listEl.offsetWidth || listWidth)));
      };

      const setWidth = (w: number, persist: boolean) => {
        listWidth = clamp(w);
        applyListWidth();
        syncAria();
        if (persist) storeListWidth(listWidth);
      };

      let dragStartX = 0;
      let dragStartWidth = 0;
      let dragging = false;

      handle.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        dragging = true;
        dragStartX = e.clientX;
        dragStartWidth = listEl.getBoundingClientRect().width;
        handle.setPointerCapture(e.pointerId);
        handle.classList.add("is-dragging");
        split.classList.add("is-resizing");
        handle.focus({ preventScroll: true });
      });

      handle.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        setWidth(dragStartWidth + (e.clientX - dragStartX), false);
      });

      const endDrag = (e: PointerEvent) => {
        if (!dragging) return;
        dragging = false;
        if (handle.hasPointerCapture(e.pointerId)) {
          handle.releasePointerCapture(e.pointerId);
        }
        handle.classList.remove("is-dragging");
        split.classList.remove("is-resizing");
        storeListWidth(listWidth);
      };
      handle.addEventListener("pointerup", endDrag);
      handle.addEventListener("pointercancel", endDrag);

      handle.addEventListener("dblclick", () => setWidth(LIST_WIDTH_DEFAULT, true));

      handle.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? LIST_WIDTH_STEP * 4 : LIST_WIDTH_STEP;
        const current = listEl.getBoundingClientRect().width;
        if (e.key === "ArrowLeft") {
          setWidth(current - step, true);
        } else if (e.key === "ArrowRight") {
          setWidth(current + step, true);
        } else if (e.key === "Home") {
          setWidth(LIST_WIDTH_MIN, true);
        } else if (e.key === "End") {
          setWidth(getMaxWidth(), true);
        } else if (e.key === "Enter") {
          setWidth(LIST_WIDTH_DEFAULT, true);
        } else {
          return;
        }
        e.preventDefault();
      });

      handle.addEventListener("focus", syncAria);
      handle.addEventListener("pointerenter", syncAria);
      handle.setAttribute("aria-valuemin", String(LIST_WIDTH_MIN));
      handle.setAttribute("aria-valuenow", String(listWidth));

      return handle;
    }

    function render(opts?: { scrollSelected?: boolean }) {
      const m = getPptxMessages(currentLocale);
      const token = ++inspectToken;
      entryListEl = null;

      if (isLoading) {
        renderLoadingState(root, currentLocale);
        return;
      }

      if (loadError) {
        renderErrorState(root, ctx, currentLocale, loadError);
        return;
      }

      if (!doc) return;
      const parsedDoc = doc;
      const archive = parsedDoc.archive;
      const offsetPad = Math.max(4, Math.max(0, archive.totalBytes - 1).toString(16).length);

      // Ensure selectedEntryName resolves cleanly
      if (selectedEntryName) {
        const match =
          archive.entryMap.get(selectedEntryName) ??
          archive.entryMapLower.get(selectedEntryName.toLowerCase());
        if (match) {
          selectedEntryName = match.name;
          if (!matchesFilter(match, activeFilter)) {
            activeFilter = "all";
          }
        }
      }

      const filteredEntries = getFilteredEntries(parsedDoc);
      if (
        !selectedEntryName ||
        !filteredEntries.some((e) => e.name === selectedEntryName)
      ) {
        const defaultEntry =
          filteredEntries.find((e) => e.name === "ppt/presentation.xml") ??
          filteredEntries[0] ??
          archive.entries[0] ??
          null;
        selectedEntryName = defaultEntry ? defaultEntry.name : null;
      }

      const selected =
        (selectedEntryName ? archive.entryMap.get(selectedEntryName) : null) ?? null;

      root.innerHTML = "";

      const view = document.createElement("div");
      view.className = "pptx-pkg-view";

      // 1. Top Proportional ZIP Bar + Category Filter
      const topBar = document.createElement("div");
      topBar.className = "pptx-pkg-top";

      const barMap = document.createElement("div");
      barMap.className = "chunk-bar-map";
      barMap.setAttribute("role", "group");
      barMap.setAttribute("aria-label", m.packageBarAria);

      const minSegWeight =
        archive.totalBytes * Math.min(0.025, 0.5 / Math.max(1, archive.entries.length));

      for (const entry of archive.entries) {
        const seg = document.createElement("button");
        seg.type = "button";
        const catClass =
          entry.category === "media"
            ? "is-media"
            : entry.category === "slides" || entry.category === "notes"
            ? "is-slide"
            : entry.category === "theme" || entry.category === "props"
            ? "is-meta"
            : "is-other";
        const isActive = entry.name === selectedEntryName;
        seg.className = `chunk-bar-seg ${catClass}${isActive ? " is-active" : ""}`;
        seg.style.flexGrow = String(Math.max(entry.totalSize, minSegWeight));
        seg.title = `${entry.name} (${formatBytes(entry.compressedSize)} / ${formatBytes(entry.uncompressedSize)})`;
        seg.setAttribute("aria-label", `${entry.name} (${formatBytes(entry.uncompressedSize)})`);
        seg.setAttribute("aria-pressed", String(isActive));
        seg.addEventListener("click", () => {
          activeFilter = "all";
          selectedEntryName = entry.name;
          render({ scrollSelected: true });
        });
        barMap.appendChild(seg);
      }
      topBar.appendChild(barMap);

      const filterRow = document.createElement("div");
      filterRow.className = "pptx-pkg-filter-row";

      const segControl = document.createElement("div");
      segControl.className = "seg-control";
      segControl.setAttribute("role", "group");
      segControl.setAttribute("aria-label", m.filterGroupAria);

      const filters: Array<{ id: PackageFilter; label: string }> = [
        { id: "all", label: m.filterAll },
        { id: "slides", label: m.filterSlides },
        { id: "media", label: m.filterMedia },
        { id: "meta", label: m.filterMeta },
      ];

      for (const f of filters) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "seg-btn";
        btn.textContent = f.label;
        btn.setAttribute("aria-pressed", String(activeFilter === f.id));
        btn.addEventListener("click", () => {
          if (activeFilter === f.id) return;
          activeFilter = f.id;
          render({ scrollSelected: true });
        });
        segControl.appendChild(btn);
      }

      const countBadge = document.createElement("span");
      countBadge.className = "badge badge-mono badge-outline";
      countBadge.setAttribute("role", "status");
      countBadge.textContent = m.zipEntriesCount(filteredEntries.length);

      filterRow.appendChild(segControl);
      filterRow.appendChild(countBadge);
      topBar.appendChild(filterRow);
      view.appendChild(topBar);

      // 2. Split Pane: Entry List (left) + Entry Inspector (right)
      const split = document.createElement("div");
      split.className = "pptx-pkg-split";

      const listEl = document.createElement("div");
      listEl.className = "pptx-pkg-list";
      listEl.setAttribute("role", "listbox");
      listEl.setAttribute("aria-label", m.zipEntriesListAria);
      listEl.tabIndex = 0;
      entryListEl = listEl;

      let selectedBtnEl: HTMLButtonElement | null = null;

      for (const entry of filteredEntries) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pptx-pkg-item";
        btn.setAttribute("role", "option");
        const isSelected = entry.name === selectedEntryName;
        btn.setAttribute("aria-selected", String(isSelected));
        if (isSelected) selectedBtnEl = btn;

        const topLine = document.createElement("span");
        topLine.className = "pptx-pkg-item-main";

        const iconSpan = document.createElement("span");
        iconSpan.className = "pkg-entry-icon";
        iconSpan.innerHTML =
          entry.category === "media"
            ? PPTX_ICONS.fileImage
            : entry.category === "slides"
            ? PPTX_ICONS.slides
            : isTextLikeName(entry.name)
            ? PPTX_ICONS.fileCode
            : PPTX_ICONS.fileBinary;

        const pathSpan = document.createElement("span");
        pathSpan.className = "pptx-pkg-path";
        pathSpan.title = entry.name;
        pathSpan.textContent = entry.name;

        topLine.appendChild(iconSpan);
        topLine.appendChild(pathSpan);

        const bottomLine = document.createElement("span");
        bottomLine.className = "pptx-pkg-item-sub";

        const catBadge = document.createElement("span");
        catBadge.className = `pkg-cat-pill is-${entry.category}`;
        catBadge.textContent = getCategoryLabel(entry.category, m);

        const methodSpan = document.createElement("span");
        methodSpan.className = "pptx-pkg-method";
        methodSpan.textContent = entry.methodLabel;

        const sizeSpan = document.createElement("span");
        sizeSpan.className = "pptx-pkg-size";
        sizeSpan.textContent =
          entry.compressedSize !== entry.uncompressedSize
            ? `${formatBytes(entry.compressedSize)} → ${formatBytes(entry.uncompressedSize)}`
            : formatBytes(entry.uncompressedSize);

        bottomLine.appendChild(catBadge);
        bottomLine.appendChild(methodSpan);
        bottomLine.appendChild(sizeSpan);

        btn.appendChild(topLine);
        btn.appendChild(bottomLine);
        btn.addEventListener("click", () => {
          if (selectedEntryName === entry.name) return;
          selectedEntryName = entry.name;
          render();
        });
        listEl.appendChild(btn);
      }

      listEl.addEventListener("keydown", (e) => {
        if (filteredEntries.length === 0) return;
        const curIdx = filteredEntries.findIndex((x) => x.name === selectedEntryName);
        let nextIdx = curIdx;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          nextIdx = Math.min(filteredEntries.length - 1, curIdx + 1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          nextIdx = Math.max(0, curIdx - 1);
        } else if (e.key === "Home") {
          e.preventDefault();
          nextIdx = 0;
        } else if (e.key === "End") {
          e.preventDefault();
          nextIdx = filteredEntries.length - 1;
        } else {
          return;
        }
        if (nextIdx >= 0 && nextIdx !== curIdx) {
          selectedEntryName = filteredEntries[nextIdx].name;
          render({ scrollSelected: true });
          entryListEl?.focus({ preventScroll: true });
        }
      });

      const inspectorEl = document.createElement("div");
      inspectorEl.className = "pptx-pkg-inspector";

      if (!selected) {
        const empty = document.createElement("div");
        empty.className = "pptx-insp-state";
        empty.textContent = m.zipSelectEntry;
        inspectorEl.appendChild(empty);
      } else {
        const head = document.createElement("div");
        head.className = "pptx-pkg-insp-head";

        const meta = document.createElement("div");
        meta.className = "pptx-pkg-insp-meta";

        const nameEl = document.createElement("span");
        nameEl.className = "pptx-pkg-insp-name";
        nameEl.title = selected.name;
        nameEl.textContent = selected.name;

        const methodBadge = document.createElement("span");
        methodBadge.className = "badge badge-mono";
        methodBadge.textContent = selected.methodLabel;

        const sizeBadge = document.createElement("span");
        sizeBadge.className = "badge badge-mono badge-outline";
        sizeBadge.textContent =
          selected.compressedSize !== selected.uncompressedSize
            ? `${formatBytes(selected.compressedSize)} / ${formatBytes(selected.uncompressedSize)}`
            : formatBytes(selected.uncompressedSize);

        const rangeBadge = document.createElement("span");
        rangeBadge.className = "badge badge-mono badge-outline";
        rangeBadge.textContent = `${formatHexOffset(selected.localHeaderOffset, offsetPad)}–${formatHexOffset(selected.endOffset, offsetPad)}`;

        const crcBadge = document.createElement("span");
        crcBadge.className = "badge badge-mono badge-outline";
        crcBadge.textContent = `CRC ${selected.crcHex}`;

        meta.appendChild(nameEl);
        meta.appendChild(methodBadge);
        meta.appendChild(sizeBadge);
        meta.appendChild(rangeBadge);
        meta.appendChild(crcBadge);

        const hexBtn = document.createElement("button");
        hexBtn.type = "button";
        hexBtn.className = "btn btn-outline";
        hexBtn.innerHTML = PPTX_ICONS.crosshair;
        const hexLbl = document.createElement("span");
        hexLbl.textContent = m.locateInHex;
        hexBtn.appendChild(hexLbl);
        hexBtn.addEventListener("click", () => {
          openHexRange(ctx, selected.localHeaderOffset, selected.endOffset);
        });

        head.appendChild(meta);
        head.appendChild(hexBtn);
        inspectorEl.appendChild(head);

        const bodyEl = document.createElement("div");
        bodyEl.className = "pptx-pkg-insp-body";
        inspectorEl.appendChild(bodyEl);

        void populateInspectorBody(parsedDoc, selected, bodyEl, token);
      }

      const handle = createSplitHandle(split, listEl, m);

      split.appendChild(listEl);
      split.appendChild(handle);
      split.appendChild(inspectorEl);
      view.appendChild(split);
      root.appendChild(view);

      if (opts?.scrollSelected && selectedBtnEl) {
        selectedBtnEl.scrollIntoView({
          block: "nearest",
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
      }
    }

    render();

    void loadPptxDocument(ctx, () => unmounted).then((res) => {
      if (unmounted) return;
      isLoading = false;
      if (res.ok) {
        doc = res.doc;
      } else if (res.kind !== "cancelled") {
        loadError = res;
      }
      render({ scrollSelected: true });
    });

    const removeThemeListener = ctx.theme.onChange((nextTheme) => {
      if (unmounted) return;
      root.dataset.theme = nextTheme.mode;
    });

    const removeLocaleListener = ctx.locale?.onChange((nextLocale) => {
      if (unmounted) return;
      currentLocale = nextLocale;
      render();
    });

    return () => {
      unmounted = true;
      inspectToken++;
      entryListEl = null;
      revokeActiveBlobUrl();
      removeThemeListener();
      if (removeLocaleListener) removeLocaleListener();
      root.remove();
    };
  },
};

export default plugin;
