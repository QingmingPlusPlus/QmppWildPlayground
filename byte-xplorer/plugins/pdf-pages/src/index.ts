import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes, toBlobPart } from "../../_pptx-shared/zip";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import { parsePdfBytes, type ParsedPdf } from "../../_office-shared/parsers";
import { escapeHtml } from "../../_office-shared/text";
import {
  copyWithToast,
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

type PdfError = Extract<ReturnType<typeof parsePdfBytes>, { ok: false }>;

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

    let pdfPageIdx = 0;
    let zoomMode: "fit" | "manual" = "fit";
    let manualZoom = 1;
    let nativeEmbed = false;
    let nativeBlobUrl: string | null = null;

    const root = document.createElement("div");
    root.className = "office-root doc-viewer-root";
    root.dataset.theme = ctx.theme.mode;
    container.appendChild(root);

    function getNativeBlobUrl(): string | null {
      if (!rawBytes) return null;
      if (!nativeBlobUrl) {
        nativeBlobUrl = URL.createObjectURL(
          new Blob([toBlobPart(rawBytes)], { type: "application/pdf" })
        );
      }
      return nativeBlobUrl;
    }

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
      const pages = doc.pages;
      pdfPageIdx = Math.max(0, Math.min(pdfPageIdx, Math.max(0, pages.length - 1)));
      const curPage = pages[pdfPageIdx] || null;
      root.innerHTML = "";

      const toolbar = document.createElement("div");
      toolbar.className = "image-toolbar";

      const leftGroup = document.createElement("div");
      leftGroup.className = "image-toolbar-group";
      if (!nativeEmbed) {
        const zoomSeg = document.createElement("div");
        zoomSeg.className = "seg-control";
        zoomSeg.setAttribute("role", "group");
        for (const z of [
          { id: "fit", label: m.fit },
          { id: "1", label: "100%" },
          { id: "1.25", label: "125%" },
        ]) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "seg-btn";
          const active =
            z.id === "fit"
              ? zoomMode === "fit"
              : zoomMode === "manual" && String(manualZoom) === z.id;
          b.setAttribute("aria-pressed", String(active));
          b.textContent = z.label;
          b.addEventListener("click", () => {
            if (z.id === "fit") {
              zoomMode = "fit";
            } else {
              zoomMode = "manual";
              manualZoom = Number(z.id);
            }
            render();
          });
          zoomSeg.appendChild(b);
        }
        leftGroup.appendChild(zoomSeg);
      }

      const verBadge = document.createElement("span");
      verBadge.className = "badge badge-mono badge-outline";
      verBadge.textContent = curPage
        ? `PDF ${doc.version} · ${curPage.widthPt} × ${curPage.heightPt} pt`
        : `PDF ${doc.version}`;
      leftGroup.appendChild(verBadge);

      const rightGroup = document.createElement("div");
      rightGroup.className = "image-toolbar-group";
      const nativeBtn = document.createElement("button");
      nativeBtn.type = "button";
      nativeBtn.className = "btn btn-outline text-toolbar-btn";
      nativeBtn.setAttribute("aria-pressed", String(nativeEmbed));
      nativeBtn.title = m.pdfNativeToggleTitle;
      nativeBtn.innerHTML = `${ICONS.eye}<span>${escapeHtml(m.pdfNativeToggle)}</span>`;
      nativeBtn.addEventListener("click", () => {
        nativeEmbed = !nativeEmbed;
        render();
      });
      rightGroup.appendChild(nativeBtn);

      if (curPage && curPage.textLines.length > 0) {
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "btn btn-outline text-toolbar-btn";
        copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(m.copy)}</span>`;
        copyBtn.addEventListener("click", () => {
          void copyWithToast(ctx, currentLocale, curPage.textLines.map((l) => l.text).join("\n"));
        });
        rightGroup.appendChild(copyBtn);
      }

      toolbar.appendChild(leftGroup);
      toolbar.appendChild(rightGroup);
      root.appendChild(toolbar);

      if (nativeEmbed) {
        const pdfUrl = getNativeBlobUrl();
        const embedWrap = document.createElement("div");
        embedWrap.className = "pdf-native-wrap";
        if (pdfUrl) {
          const embed = document.createElement("embed");
          embed.className = "pdf-native-embed";
          embed.type = "application/pdf";
          embed.src = `${pdfUrl}#toolbar=0&navpanes=0`;
          embedWrap.appendChild(embed);
        }
        root.appendChild(embedWrap);
      } else {
        const layout = document.createElement("div");
        layout.className = "pptx-layout";

        const thumbs = document.createElement("div");
        thumbs.className = "pptx-thumbs pdf-thumbs";
        thumbs.setAttribute("aria-label", m.pdfThumbsAria);
        pages.forEach((p, idx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "slide-thumb";
          if (idx === pdfPageIdx) btn.setAttribute("aria-current", "page");
          const lead = p.textLines[0] ? p.textLines[0].text : `Page ${p.pageNumber}`;
          btn.innerHTML = `
            <div class="pdf-thumb-preview">
              <div class="slide-thumb-title">${escapeHtml(lead)}</div>
              <div class="slide-thumb-bars">
                <div class="slide-thumb-bar" style="width:88%"></div>
                <div class="slide-thumb-bar" style="width:72%"></div>
                <div class="slide-thumb-bar" style="width:80%"></div>
                <div class="slide-thumb-bar" style="width:54%"></div>
              </div>
            </div>
            <div class="slide-thumb-meta">
              <span>P.${p.pageNumber}</span>
              <span>${p.pageObj.id} 0 obj</span>
            </div>
          `;
          btn.addEventListener("click", () => {
            pdfPageIdx = idx;
            render();
          });
          thumbs.appendChild(btn);
        });
        layout.appendChild(thumbs);

        const stageWrap = document.createElement("div");
        stageWrap.className = "pptx-stage-wrap";

        const stage = document.createElement("div");
        stage.className = "pdf-stage";
        if (curPage) {
          const sheet = document.createElement("article");
          sheet.className = "pdf-page-sheet";
          if (zoomMode === "manual") {
            sheet.style.transform = `scale(${manualZoom})`;
            sheet.style.transformOrigin = "top center";
          }
          for (const ln of curPage.textLines) {
            const lineEl = document.createElement("div");
            let cls = "pdf-line-body";
            if (ln.fontSize >= 14) cls = "pdf-line-title";
            else if (ln.fontSize >= 11.5 && ln.isBold) cls = "pdf-line-section";
            else if (ln.y < 80) cls = "pdf-line-footer";
            else if (ln.y > 760 && ln.fontSize <= 9.5) cls = "pdf-line-subhead";
            else if (ln.isMono) cls = "pdf-line-mono";
            lineEl.className = cls;
            lineEl.textContent = ln.text;
            sheet.appendChild(lineEl);
          }
          stage.appendChild(sheet);
        }
        stageWrap.appendChild(stage);

        const controls = document.createElement("div");
        controls.className = "pptx-controls";
        const navGroup = document.createElement("div");
        navGroup.className = "hex-toolbar-group";
        const prevBtn = document.createElement("button");
        prevBtn.type = "button";
        prevBtn.className = "btn btn-icon-sm btn-outline";
        prevBtn.setAttribute("aria-label", m.pdfPrevPage);
        prevBtn.disabled = pdfPageIdx <= 0;
        prevBtn.innerHTML = ICONS.chevronLeft;
        prevBtn.addEventListener("click", () => {
          pdfPageIdx--;
          render();
        });
        const pageBadge = document.createElement("span");
        pageBadge.className = "badge badge-mono badge-outline";
        pageBadge.textContent = `${pages.length ? pdfPageIdx + 1 : 0} / ${pages.length}`;
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "btn btn-icon-sm btn-outline";
        nextBtn.setAttribute("aria-label", m.pdfNextPage);
        nextBtn.disabled = pdfPageIdx >= pages.length - 1;
        nextBtn.innerHTML = ICONS.chevronRight;
        nextBtn.addEventListener("click", () => {
          pdfPageIdx++;
          render();
        });
        navGroup.appendChild(prevBtn);
        navGroup.appendChild(pageBadge);
        navGroup.appendChild(nextBtn);

        const linkGroup = document.createElement("div");
        linkGroup.className = "hex-toolbar-group";
        if (curPage) {
          const objBtn = document.createElement("button");
          objBtn.type = "button";
          objBtn.className = "btn btn-outline text-toolbar-btn";
          objBtn.innerHTML = `${ICONS.layers}<span>${escapeHtml(m.pdfInspectObj)} (${curPage.pageObj.id} 0 obj)</span>`;
          objBtn.addEventListener("click", () => {
            ctx.actions.openViewer("pdf-objects", { focusTag: curPage.pageObj.tag });
          });
          const hexBtn = document.createElement("button");
          hexBtn.type = "button";
          hexBtn.className = "btn btn-outline text-toolbar-btn";
          hexBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.locateZipBytes)}</span>`;
          hexBtn.addEventListener("click", () => {
            const targetObj = curPage.streamObj || curPage.pageObj;
            openHexRange(ctx, targetObj.offset, targetObj.endOffset);
          });
          linkGroup.appendChild(objBtn);
          linkGroup.appendChild(hexBtn);
        }
        controls.appendChild(navGroup);
        controls.appendChild(linkGroup);
        stageWrap.appendChild(controls);
        layout.appendChild(stageWrap);
        root.appendChild(layout);
      }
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
      if (nativeBlobUrl) {
        URL.revokeObjectURL(nativeBlobUrl);
        nativeBlobUrl = null;
      }
      removeThemeListener();
      removeLocaleListener?.();
      root.remove();
    };
  },
};

export default plugin;
