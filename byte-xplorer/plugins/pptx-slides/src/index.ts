import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { getPptxMessages } from "../../_pptx-shared/i18n";
import { PPTX_ICONS } from "../../_pptx-shared/icons";
import {
  inferMediaMime,
  isRenderableImageMime,
  loadPptxDocument,
  type LoadPptxResult,
  type ParsedPptxDocument,
  type ParsedSlide,
} from "../../_pptx-shared/pptx";
import {
  openHexRange,
  prefersReducedMotion,
  renderErrorState,
  renderLoadingState,
} from "../../_pptx-shared/utils";
import { extractEntryBytes, findZipEntry, toBlobPart } from "../../_pptx-shared/zip";

interface SlidesPayload {
  slideIndex?: number;
}

function parseInitialSlideIndex(payload: unknown): number {
  if (payload && typeof payload === "object" && "slideIndex" in payload) {
    const raw = (payload as SlidesPayload).slideIndex;
    if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) {
      return Math.floor(raw);
    }
  }
  return 0;
}

function isLightHexColor(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.55;
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let doc: ParsedPptxDocument | null = null;
    let loadError: Extract<LoadPptxResult, { ok: false }> | null = null;
    let isLoading = true;
    let activeSlideIndex = parseInitialSlideIndex(ctx.payload);
    let showNotes = true;
    let renderToken = 0;

    // Blob URLs created during this mount, revoked on unmount
    const blobUrlMap = new Map<string, string>();
    const pendingMediaLoads = new Map<string, Promise<string | null>>();

    function revokeAllBlobUrls() {
      for (const url of blobUrlMap.values()) {
        URL.revokeObjectURL(url);
      }
      blobUrlMap.clear();
      pendingMediaLoads.clear();
    }

    async function getMediaBlobUrl(mediaPath: string): Promise<string | null> {
      if (!doc || unmounted) return null;
      const existing = blobUrlMap.get(mediaPath);
      if (existing) return existing;

      const inflight = pendingMediaLoads.get(mediaPath);
      if (inflight) return inflight;

      const mime = inferMediaMime(mediaPath);
      if (!isRenderableImageMime(mime)) return null;

      const entry = findZipEntry(doc.archive, mediaPath);
      if (!entry) return null;

      const promise = extractEntryBytes(doc.archive, entry)
        .then((bytes) => {
          if (unmounted) return null;
          const url = URL.createObjectURL(new Blob([toBlobPart(bytes)], { type: mime }));
          blobUrlMap.set(mediaPath, url);
          return url;
        })
        .catch(() => null)
        .finally(() => {
          pendingMediaLoads.delete(mediaPath);
        });

      pendingMediaLoads.set(mediaPath, promise);
      return promise;
    }

    const root = document.createElement("div");
    root.className = "pptx-slides-root";
    root.dataset.theme = ctx.theme.mode;
    root.tabIndex = 0;
    container.appendChild(root);

    function goToSlide(nextIndex: number) {
      if (!doc || doc.slides.length === 0) return;
      const clamped = Math.max(0, Math.min(doc.slides.length - 1, nextIndex));
      if (clamped === activeSlideIndex) return;
      activeSlideIndex = clamped;
      render({ scrollActiveThumb: true });
    }

    function buildSlideCanvas(
      slide: ParsedSlide,
      parsedDoc: ParsedPptxDocument,
      token: number
    ): HTMLElement {
      const m = getPptxMessages(currentLocale);
      const accentHex = parsedDoc.theme.colorMap.get("accent1") ?? "";

      const canvas = document.createElement("article");
      canvas.className = "slide-canvas";
      canvas.style.aspectRatio = String(parsedDoc.metadata.aspectRatio || 16 / 9);
      if (accentHex) {
        canvas.style.setProperty("--slide-accent", accentHex);
      }
      if (slide.backgroundColor) {
        canvas.style.backgroundColor = slide.backgroundColor;
        const lightBg = isLightHexColor(slide.backgroundColor);
        canvas.classList.toggle("is-custom-light-bg", lightBg);
        canvas.classList.toggle("is-custom-dark-bg", !lightBg);
      }

      // Subtle top accent bar from theme accent1
      const accentBar = document.createElement("div");
      accentBar.className = "slide-accent-bar";
      accentBar.setAttribute("aria-hidden", "true");
      canvas.appendChild(accentBar);

      const contentWrap = document.createElement("div");
      contentWrap.className = "slide-content";

      // Header: Kicker + Title + Subtitle
      const header = document.createElement("div");
      header.className = "slide-header";

      const kicker = document.createElement("div");
      kicker.className = "slide-kicker";
      const numStr = String(slide.index).padStart(2, "0");
      kicker.textContent = slide.name
        ? `SLIDE ${numStr} / ${slide.name}`
        : `SLIDE ${numStr}`;
      header.appendChild(kicker);

      const titleEl = document.createElement("div");
      titleEl.className = "slide-title";
      titleEl.textContent = slide.title;
      header.appendChild(titleEl);

      if (slide.subtitle) {
        const subEl = document.createElement("div");
        subEl.className = "slide-subtitle";
        subEl.textContent = slide.subtitle;
        header.appendChild(subEl);
      }
      contentWrap.appendChild(header);

      // Main body: text / tables / media
      const hasText = slide.paragraphs.length > 0 || slide.tables.length > 0;
      const renderableMedia = slide.mediaPaths.filter((p) =>
        isRenderableImageMime(inferMediaMime(p))
      );
      const hasMedia = renderableMedia.length > 0;

      if (hasText || hasMedia) {
        const body = document.createElement("div");
        body.className = hasText && hasMedia ? "slide-body is-split" : "slide-body";

        if (hasText) {
          const textCol = document.createElement("div");
          textCol.className = "slide-text-col";

          if (slide.paragraphs.length > 0) {
            const list = document.createElement("ul");
            list.className = "slide-bullets";
            const visibleParas = slide.paragraphs.slice(0, 14);
            for (const p of visibleParas) {
              const li = document.createElement("li");
              li.className = p.isBullet
                ? `slide-bullet-item lvl-${Math.min(3, p.level)}`
                : `slide-plain-item lvl-${Math.min(3, p.level)}`;
              li.textContent = p.text;
              list.appendChild(li);
            }
            if (slide.paragraphs.length > visibleParas.length) {
              const more = document.createElement("li");
              more.className = "slide-plain-item slide-more-hint";
              more.textContent = `… (+${slide.paragraphs.length - visibleParas.length})`;
              list.appendChild(more);
            }
            textCol.appendChild(list);
          }

          if (slide.tables.length > 0) {
            const firstTable = slide.tables[0];
            const tableWrap = document.createElement("div");
            tableWrap.className = "slide-table-wrap";
            const tbl = document.createElement("table");
            tbl.className = "slide-table";
            const maxRows = Math.min(firstTable.length, 6);
            for (let r = 0; r < maxRows; r++) {
              const tr = document.createElement("tr");
              const row = firstTable[r];
              const maxCols = Math.min(row.length, 6);
              for (let c = 0; c < maxCols; c++) {
                const cell = document.createElement(r === 0 ? "th" : "td");
                cell.textContent = row[c];
                tr.appendChild(cell);
              }
              tbl.appendChild(tr);
            }
            tableWrap.appendChild(tbl);
            textCol.appendChild(tableWrap);
          }

          body.appendChild(textCol);
        }

        if (hasMedia) {
          const mediaCol = document.createElement("div");
          mediaCol.className =
            renderableMedia.length === 1 ? "slide-media-col is-single" : "slide-media-col";
          const visibleMedia = renderableMedia.slice(0, 4);

          for (const mediaPath of visibleMedia) {
            const slot = document.createElement("div");
            slot.className = "slide-media-slot";
            const shortName = mediaPath.split("/").pop() || mediaPath;

            const cachedUrl = blobUrlMap.get(mediaPath);
            if (cachedUrl) {
              const img = document.createElement("img");
              img.src = cachedUrl;
              img.alt = shortName;
              img.decoding = "async";
              slot.appendChild(img);
            } else {
              const placeholder = document.createElement("span");
              placeholder.className = "slide-media-placeholder";
              placeholder.innerHTML = PPTX_ICONS.image;
              slot.appendChild(placeholder);

              void getMediaBlobUrl(mediaPath).then((url) => {
                if (unmounted || token !== renderToken || !url) return;
                slot.innerHTML = "";
                const img = document.createElement("img");
                img.src = url;
                img.alt = shortName;
                img.decoding = "async";
                slot.appendChild(img);
              });
            }
            mediaCol.appendChild(slot);
          }
          body.appendChild(mediaCol);
        }

        contentWrap.appendChild(body);
      }

      canvas.appendChild(contentWrap);

      // Slide footer
      const footer = document.createElement("div");
      footer.className = "slide-footer";
      const filePart = document.createElement("span");
      filePart.textContent = slide.xmlPath.split("/").pop() || slide.xmlPath;
      const pagePart = document.createElement("span");
      pagePart.textContent = `${slide.index} / ${parsedDoc.slides.length}`;
      pagePart.setAttribute("aria-label", m.slideNumberLabel(slide.index));
      footer.appendChild(filePart);
      footer.appendChild(pagePart);
      canvas.appendChild(footer);

      return canvas;
    }

    function render(opts?: { scrollActiveThumb?: boolean }) {
      const m = getPptxMessages(currentLocale);
      const token = ++renderToken;

      if (isLoading) {
        renderLoadingState(root, currentLocale);
        return;
      }

      if (loadError) {
        renderErrorState(root, ctx, currentLocale, loadError);
        return;
      }

      if (!doc || doc.slides.length === 0) {
        root.innerHTML = "";
        const empty = document.createElement("div");
        empty.className = "pptx-state";
        empty.setAttribute("role", "status");
        const title = document.createElement("div");
        title.className = "pptx-state-title";
        title.textContent = m.noSlides;
        empty.appendChild(title);
        root.appendChild(empty);
        return;
      }

      activeSlideIndex = Math.max(0, Math.min(doc.slides.length - 1, activeSlideIndex));
      const slide = doc.slides[activeSlideIndex];
      const parsedDoc = doc;

      root.innerHTML = "";

      // Top Toolbar
      const toolbar = document.createElement("div");
      toolbar.className = "pptx-toolbar";
      toolbar.setAttribute("role", "toolbar");
      toolbar.setAttribute("aria-label", m.slidesToolbarAria);

      const leftGroup = document.createElement("div");
      leftGroup.className = "pptx-toolbar-group";

      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "btn btn-icon-sm btn-outline";
      prevBtn.innerHTML = PPTX_ICONS.chevronLeft;
      prevBtn.title = m.prevSlide;
      prevBtn.setAttribute("aria-label", m.prevSlide);
      prevBtn.disabled = activeSlideIndex <= 0;
      prevBtn.addEventListener("click", () => goToSlide(activeSlideIndex - 1));

      const counterBadge = document.createElement("span");
      counterBadge.className = "badge badge-mono badge-outline";
      counterBadge.setAttribute("role", "status");
      counterBadge.setAttribute("aria-live", "polite");
      counterBadge.textContent = `${activeSlideIndex + 1} / ${parsedDoc.slides.length}`;

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn btn-icon-sm btn-outline";
      nextBtn.innerHTML = PPTX_ICONS.chevronRight;
      nextBtn.title = m.nextSlide;
      nextBtn.setAttribute("aria-label", m.nextSlide);
      nextBtn.disabled = activeSlideIndex >= parsedDoc.slides.length - 1;
      nextBtn.addEventListener("click", () => goToSlide(activeSlideIndex + 1));

      const aspectBadge = document.createElement("span");
      aspectBadge.className = "badge badge-mono";
      aspectBadge.textContent = parsedDoc.metadata.aspectRatioLabel;

      leftGroup.appendChild(prevBtn);
      leftGroup.appendChild(counterBadge);
      leftGroup.appendChild(nextBtn);
      leftGroup.appendChild(aspectBadge);

      const rightGroup = document.createElement("div");
      rightGroup.className = "pptx-toolbar-group";

      const notesBtn = document.createElement("button");
      notesBtn.type = "button";
      notesBtn.className = "btn btn-outline";
      notesBtn.setAttribute("aria-pressed", String(showNotes));
      notesBtn.innerHTML = PPTX_ICONS.notes;
      const notesLbl = document.createElement("span");
      notesLbl.textContent = m.notesToggle;
      notesBtn.appendChild(notesLbl);
      notesBtn.addEventListener("click", () => {
        showNotes = !showNotes;
        render();
      });

      const inspectXmlBtn = document.createElement("button");
      inspectXmlBtn.type = "button";
      inspectXmlBtn.className = "btn btn-outline";
      inspectXmlBtn.innerHTML = PPTX_ICONS.packageBox;
      const xmlLbl = document.createElement("span");
      xmlLbl.textContent = m.inspectXml;
      inspectXmlBtn.appendChild(xmlLbl);
      inspectXmlBtn.addEventListener("click", () => {
        ctx.actions.openViewer("pptx-package", { entryName: slide.xmlPath });
      });

      const locateBtn = document.createElement("button");
      locateBtn.type = "button";
      locateBtn.className = "btn btn-outline";
      locateBtn.innerHTML = PPTX_ICONS.crosshair;
      const locateLbl = document.createElement("span");
      locateLbl.textContent = m.locateBytes;
      locateBtn.appendChild(locateLbl);
      locateBtn.addEventListener("click", () => {
        openHexRange(ctx, slide.zipOffset, slide.zipEndOffset);
      });

      rightGroup.appendChild(notesBtn);
      rightGroup.appendChild(inspectXmlBtn);
      rightGroup.appendChild(locateBtn);

      toolbar.appendChild(leftGroup);
      toolbar.appendChild(rightGroup);
      root.appendChild(toolbar);

      // Main Layout: Left Thumbnail Strip + Right Stage Column
      const layout = document.createElement("div");
      layout.className = "pptx-layout";

      const thumbs = document.createElement("div");
      thumbs.className = "pptx-thumbs";
      thumbs.setAttribute("role", "navigation");
      thumbs.setAttribute("aria-label", m.thumbsAria);

      let activeThumbBtn: HTMLButtonElement | null = null;
      const accentHex = parsedDoc.theme.colorMap.get("accent1") ?? "";

      parsedDoc.slides.forEach((s, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "slide-thumb";
        const isCurrent = idx === activeSlideIndex;
        if (isCurrent) {
          btn.setAttribute("aria-current", "page");
          activeThumbBtn = btn;
        }
        btn.setAttribute("aria-label", `${m.slideNumberLabel(s.index)}: ${s.title}`);

        const preview = document.createElement("div");
        preview.className = "slide-thumb-preview";
        preview.style.aspectRatio = String(parsedDoc.metadata.aspectRatio || 16 / 9);
        if (accentHex) {
          preview.style.setProperty("--slide-accent", accentHex);
        }

        const thumbAccent = document.createElement("div");
        thumbAccent.className = "slide-thumb-accent";
        preview.appendChild(thumbAccent);

        const thumbTitle = document.createElement("div");
        thumbTitle.className = "slide-thumb-title";
        thumbTitle.textContent = s.title;
        preview.appendChild(thumbTitle);

        const bars = document.createElement("div");
        bars.className = "slide-thumb-bars";
        const bar1 = document.createElement("div");
        bar1.className = "slide-thumb-bar";
        bar1.style.width = s.paragraphs.length > 0 || s.subtitle ? "78%" : "42%";
        const bar2 = document.createElement("div");
        bar2.className = "slide-thumb-bar";
        bar2.style.width = s.paragraphs.length > 1 ? "56%" : "30%";
        bars.appendChild(bar1);
        bars.appendChild(bar2);
        preview.appendChild(bars);

        const meta = document.createElement("div");
        meta.className = "slide-thumb-meta";
        const numSpan = document.createElement("span");
        numSpan.textContent = `#${String(s.index).padStart(2, "0")}`;
        const fileSpan = document.createElement("span");
        fileSpan.textContent = s.xmlPath.split("/").pop() || `slide${s.index}.xml`;
        meta.appendChild(numSpan);
        meta.appendChild(fileSpan);

        btn.appendChild(preview);
        btn.appendChild(meta);
        btn.addEventListener("click", () => goToSlide(idx));
        thumbs.appendChild(btn);
      });

      layout.appendChild(thumbs);

      // Right Stage + Collapsible Notes Drawer
      const stageWrap = document.createElement("div");
      stageWrap.className = "pptx-stage-wrap";

      const stage = document.createElement("div");
      stage.className = "pptx-stage";
      stage.setAttribute("aria-label", m.stageAria);
      stage.appendChild(buildSlideCanvas(slide, parsedDoc, token));
      stageWrap.appendChild(stage);

      if (showNotes) {
        const notesDrawer = document.createElement("div");
        notesDrawer.className = "pptx-notes-drawer";
        notesDrawer.setAttribute("role", "region");
        notesDrawer.setAttribute("aria-label", m.notesLabel);

        const tag = document.createElement("span");
        tag.className = "pptx-notes-tag";
        tag.innerHTML = PPTX_ICONS.notes;
        const tagText = document.createElement("span");
        tagText.textContent = m.notesLabel;
        tag.appendChild(tagText);

        const text = document.createElement("span");
        text.className = slide.notes ? "pptx-notes-text" : "pptx-notes-text is-empty";
        text.textContent = slide.notes || m.notesEmpty;

        notesDrawer.appendChild(tag);
        notesDrawer.appendChild(text);
        stageWrap.appendChild(notesDrawer);
      }

      layout.appendChild(stageWrap);
      root.appendChild(layout);

      if (opts?.scrollActiveThumb && activeThumbBtn) {
        (activeThumbBtn as HTMLButtonElement).scrollIntoView({
          block: "nearest",
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!doc || doc.slides.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        goToSlide(activeSlideIndex - 1);
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        goToSlide(activeSlideIndex + 1);
      } else if (e.key === "Home") {
        e.preventDefault();
        goToSlide(0);
      } else if (e.key === "End") {
        e.preventDefault();
        goToSlide(doc.slides.length - 1);
      }
    };

    root.addEventListener("keydown", onKeyDown);

    // Initial loading paint
    render();

    void loadPptxDocument(ctx, () => unmounted).then((res) => {
      if (unmounted) return;
      isLoading = false;
      if (res.ok) {
        doc = res.doc;
        activeSlideIndex = Math.max(
          0,
          Math.min(res.doc.slides.length - 1, activeSlideIndex)
        );
      } else if (res.kind !== "cancelled") {
        loadError = res;
      }
      render({ scrollActiveThumb: true });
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
      root.removeEventListener("keydown", onKeyDown);
      revokeAllBlobUrls();
      removeThemeListener();
      if (removeLocaleListener) removeLocaleListener();
      root.remove();
    };
  },
};

export default plugin;
