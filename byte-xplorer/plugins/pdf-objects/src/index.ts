import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes } from "../../_pptx-shared/zip";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import { parsePdfBytes, type ParsedPdf, type PdfStructureItem } from "../../_office-shared/parsers";
import { escapeHtml, formatHexOffset } from "../../_office-shared/text";
import {
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

type PdfError = Extract<ReturnType<typeof parsePdfBytes>, { ok: false }>;
type PdfFilter = "all" | "page" | "stream" | "meta" | "xref";

interface PdfObjectsPayload {
  focusTag?: string;
}

function parseInitialFocus(payload: unknown): number {
  if (payload && typeof payload === "object" && "focusTag" in payload) {
    const tag = (payload as PdfObjectsPayload).focusTag;
    if (typeof tag === "string" && tag) return -2; // resolved after parse
  }
  return 0;
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let rawBytes: Uint8Array | null = null;
    let parsed: ParsedPdf | null = null;
    let parseError: PdfError | null = null;
    let readError: { kind: "empty" | "oversize" | "read-error"; message?: string } | null = null;
    let isLoading = true;
    let loadToken = 0;
    let activeFilter: PdfFilter = "all";
    const payloadFocusTag =
      ctx.payload && typeof ctx.payload === "object" && "focusTag" in ctx.payload
        ? String((ctx.payload as PdfObjectsPayload).focusTag || "")
        : "";
    let expandedIdx = parseInitialFocus(ctx.payload);
    let focusResolved = expandedIdx !== -2;

    const root = document.createElement("div");
    root.className = "office-root";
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
      if (!focusResolved) {
        const targetIdx = doc.structureItems.findIndex((it) => it.tag === payloadFocusTag);
        expandedIdx = targetIdx >= 0 ? targetIdx : 0;
        focusResolved = true;
      }
      root.innerHTML = "";

      const totalLen = Math.max(1, doc.totalBytes);
      const wrap = document.createElement("div");
      wrap.className = "chunks-view";

      const barMap = document.createElement("div");
      barMap.className = "chunk-bar-map";
      const hdr = doc.header;
      const hdrSeg = document.createElement("button");
      hdrSeg.type = "button";
      hdrSeg.className = "chunk-bar-seg is-critical";
      hdrSeg.style.flexGrow = String(Math.max(hdr.length, totalLen * 0.03));
      hdrSeg.title = hdr.title;
      hdrSeg.addEventListener("click", () => openHexRange(ctx, 0, hdr.length - 1));
      barMap.appendChild(hdrSeg);

      doc.structureItems.forEach((item, idx) => {
        const seg = document.createElement("button");
        seg.type = "button";
        seg.className = `chunk-bar-seg${item.isCritical ? " is-critical" : ""}${expandedIdx === idx ? " is-active" : ""}`;
        seg.style.flexGrow = String(Math.max(item.totalSize, totalLen * 0.03));
        seg.title = `${item.tag} (${item.totalSize} B)`;
        seg.addEventListener("click", () => {
          activeFilter = "all";
          expandedIdx = idx;
          render();
        });
        barMap.appendChild(seg);
      });
      wrap.appendChild(barMap);

      const filterRow = document.createElement("div");
      filterRow.className = "pptx-pkg-filter-row";
      const segGroup = document.createElement("div");
      segGroup.className = "seg-control";
      segGroup.setAttribute("role", "group");
      const filterDefs: Array<{ id: PdfFilter; label: string }> = [
        { id: "all", label: m.pdfFilterAll },
        { id: "page", label: m.pdfFilterPages },
        { id: "stream", label: m.pdfFilterStreams },
        { id: "meta", label: m.pdfFilterMeta },
        { id: "xref", label: m.pdfFilterXref },
      ];
      for (const f of filterDefs) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "seg-btn";
        btn.textContent = f.label;
        btn.setAttribute("aria-pressed", String(activeFilter === f.id));
        btn.addEventListener("click", () => {
          activeFilter = f.id;
          render();
        });
        segGroup.appendChild(btn);
      }

      const matchesFilter = (it: PdfStructureItem): boolean => {
        if (activeFilter === "all") return true;
        if (activeFilter === "meta") return it.category === "font" || it.category === "meta";
        return it.category === activeFilter;
      };
      const visibleItems = doc.structureItems
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => matchesFilter(item));

      const countBadge = document.createElement("span");
      countBadge.className = "badge badge-mono badge-outline";
      countBadge.textContent = m.pdfObjectsCount(visibleItems.length);
      filterRow.appendChild(segGroup);
      filterRow.appendChild(countBadge);
      wrap.appendChild(filterRow);

      const list = document.createElement("div");
      list.className = "chunk-list";

      if (activeFilter === "all") {
        const sigCard = document.createElement("div");
        sigCard.className = "chunk-card";
        const sigBtn = document.createElement("button");
        sigBtn.type = "button";
        sigBtn.className = "chunk-card-header";
        sigBtn.innerHTML = `
          <span class="chunk-header-left">
            <span class="chunk-type-tag is-critical">${escapeHtml(hdr.tag)}</span>
            <span class="chunk-summary" style="font-family:var(--font-mono)">${escapeHtml(hdr.hex)}</span>
          </span>
          <span class="chunk-header-right">
            <span>0x0000–${formatHexOffset(hdr.length - 1)}</span>
            <span>${hdr.length} B</span>
          </span>
        `;
        sigBtn.addEventListener("click", () => openHexRange(ctx, 0, hdr.length - 1));
        sigCard.appendChild(sigBtn);
        list.appendChild(sigCard);
      }

      for (const { item, idx } of visibleItems) {
        const isExpanded = expandedIdx === idx;
        const card = document.createElement("div");
        card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;
        const headerBtn = document.createElement("button");
        headerBtn.type = "button";
        headerBtn.className = "chunk-card-header";
        headerBtn.setAttribute("aria-expanded", String(isExpanded));
        headerBtn.innerHTML = `
          <span class="chunk-header-left">
            <span class="chunk-type-tag${item.isCritical ? " is-critical" : ""}">${escapeHtml(item.tag)}</span>
            <span class="chunk-summary">${escapeHtml(item.summary)}</span>
          </span>
          <span class="chunk-header-right">
            <span>${formatHexOffset(item.offset)}–${formatHexOffset(item.endOffset)}</span>
            <span>${item.totalSize} B</span>
          </span>
        `;
        headerBtn.addEventListener("click", () => {
          expandedIdx = isExpanded ? -1 : idx;
          render();
        });
        card.appendChild(headerBtn);

        if (isExpanded) {
          const body = document.createElement("div");
          body.className = "chunk-card-body";
          if (item.fields && item.fields.length > 0) {
            const fg = document.createElement("div");
            fg.className = "chunk-fields";
            for (const f of item.fields) {
              const d = document.createElement("div");
              d.className = "chunk-field";
              const lbl = document.createElement("span");
              lbl.className = "chunk-field-label";
              lbl.textContent = f.label;
              const val = document.createElement("span");
              val.className = "chunk-field-val";
              val.textContent = f.value;
              d.appendChild(lbl);
              d.appendChild(val);
              fg.appendChild(d);
            }
            body.appendChild(fg);
          }
          const snippetText =
            item.hasStream && item.streamText
              ? `${item.dictPart || ""}\nstream\n${item.streamText.slice(0, 320)}${item.streamText.length > 320 ? "\n…" : ""}`
              : (item.dictPart || "").slice(0, 360);
          if (snippetText) {
            const strip = document.createElement("pre");
            strip.className = "chunk-raw-strip pdf-dict-snippet";
            strip.textContent = snippetText;
            body.appendChild(strip);
          }
          const actions = document.createElement("div");
          actions.className = "chunk-card-actions";
          const jumpBtn = document.createElement("button");
          jumpBtn.type = "button";
          jumpBtn.className = "btn btn-outline";
          jumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.locateInHex)}</span>`;
          jumpBtn.addEventListener("click", () => openHexRange(ctx, item.offset, item.endOffset));
          actions.appendChild(jumpBtn);
          body.appendChild(actions);
          card.appendChild(body);
        }
        list.appendChild(card);
      }

      wrap.appendChild(list);
      root.appendChild(wrap);
    }

    async function load() {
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
      const res = parsePdfBytes(rawBytes, currentLocale);
      if (unmounted || token !== loadToken) return;
      isLoading = false;
      if (res.ok) parsed = res;
      else parseError = res;
      render();
    }

    function reparseForLocale() {
      if (!rawBytes) {
        render();
        return;
      }
      const res = parsePdfBytes(rawBytes, currentLocale);
      if (res.ok) {
        parsed = res;
        parseError = null;
      } else {
        parseError = res;
      }
      render();
    }

    void load();

    const removeThemeListener = ctx.theme.onChange((next) => {
      if (unmounted) return;
      root.dataset.theme = next.mode;
    });
    const removeLocaleListener = ctx.locale?.onChange((next) => {
      if (unmounted) return;
      currentLocale = next;
      reparseForLocale();
    });

    return () => {
      unmounted = true;
      loadToken++;
      removeThemeListener();
      removeLocaleListener?.();
      root.remove();
    };
  },
};

export default plugin;
