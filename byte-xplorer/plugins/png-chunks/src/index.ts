import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { getPngMessages } from "./i18n";
import {
  describeChunk,
  formatCompactBytes,
  formatHexBytes,
  formatHexOffset,
  parsePngStream,
  type ParsedPngChunk,
  type ParsePngResult,
} from "./parser";

const CROSSHAIR_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>`;

const CHEVRON_RIGHT_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`;

const ALERT_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`;

function toHexColor(r: number, g: number, b: number): string {
  return (
    "#" +
    r.toString(16).padStart(2, "0") +
    g.toString(16).padStart(2, "0") +
    b.toString(16).padStart(2, "0")
  ).toUpperCase();
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let expandedChunkIdx = 0;
    let parseResult: ParsePngResult | null = null;
    let ioErrorMessage: string | null = null;
    let isLoading = true;

    const root = document.createElement("div");
    root.className = "chunks-root";
    root.dataset.theme = ctx.theme.mode;
    container.appendChild(root);

    let activeScroller: HTMLElement | null = null;

    function openHexRange(start: number, end: number) {
      if (ctx.file.size <= 0) {
        ctx.actions.openViewer("hex-viewer", { start: 0, end: 0 });
        return;
      }
      const clampedStart = Math.max(0, Math.min(ctx.file.size - 1, start));
      const clampedEnd = Math.max(clampedStart, Math.min(ctx.file.size - 1, end));
      ctx.actions.openViewer("hex-viewer", { start: clampedStart, end: clampedEnd });
    }

    function createHexButton(label: string, start: number, end: number): HTMLButtonElement {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-outline";
      btn.innerHTML = CROSSHAIR_ICON;
      const span = document.createElement("span");
      span.textContent = label;
      btn.appendChild(span);
      btn.addEventListener("click", () => openHexRange(start, end));
      return btn;
    }

    function buildChunkBody(chunk: ParsedPngChunk, idx: number): HTMLElement {
      const m = getPngMessages(currentLocale);
      const { fields } = describeChunk(chunk, currentLocale);

      const body = document.createElement("div");
      body.className = "chunk-card-body";
      body.id = `png-chunk-body-${idx}`;

      // Structured fields grid
      const fieldsGrid = document.createElement("div");
      fieldsGrid.className = "chunk-fields";

      for (const f of fields) {
        const fEl = document.createElement("div");
        fEl.className = f.wide ? "chunk-field is-wide" : "chunk-field";

        const labelEl = document.createElement("span");
        labelEl.className = "chunk-field-label";
        labelEl.textContent = f.label;

        const valEl = document.createElement("span");
        valEl.className = "chunk-field-val";
        valEl.textContent = f.value;

        fEl.appendChild(labelEl);
        fEl.appendChild(valEl);
        fieldsGrid.appendChild(fEl);
      }

      // Chunk Class (Critical / Ancillary)
      const classField = document.createElement("div");
      classField.className = "chunk-field";
      const classLabel = document.createElement("span");
      classLabel.className = "chunk-field-label";
      classLabel.textContent = m.chunkTypeLabel;
      const classVal = document.createElement("span");
      classVal.className = "chunk-field-val";
      classVal.textContent = chunk.isCritical ? m.critical : m.ancillary;
      classField.appendChild(classLabel);
      classField.appendChild(classVal);
      fieldsGrid.appendChild(classField);

      // CRC-32 with optional validation pill
      const crcField = document.createElement("div");
      crcField.className = "chunk-field";
      const crcLabel = document.createElement("span");
      crcLabel.className = "chunk-field-label";
      crcLabel.textContent = "CRC-32";
      const crcVal = document.createElement("span");
      crcVal.className = "chunk-field-val";
      const crcCode = document.createElement("span");
      crcCode.textContent = chunk.crcHex;
      crcVal.appendChild(crcCode);

      if (chunk.crcValid !== null) {
        const status = document.createElement("span");
        status.className = chunk.crcValid
          ? "crc-status is-valid"
          : "crc-status is-invalid";
        status.textContent = chunk.crcValid ? m.crcValid : m.crcInvalid;
        crcVal.appendChild(status);
      }

      crcField.appendChild(crcLabel);
      crcField.appendChild(crcVal);
      fieldsGrid.appendChild(crcField);

      body.appendChild(fieldsGrid);

      // PLTE color swatch strip
      if (chunk.decoded.kind === "PLTE" && chunk.decoded.swatches.length > 0) {
        const paletteGrid = document.createElement("div");
        paletteGrid.className = "png-palette-grid";
        paletteGrid.setAttribute("role", "list");
        paletteGrid.setAttribute("aria-label", m.paletteAria);

        for (const [r, g, b] of chunk.decoded.swatches) {
          const hex = toHexColor(r, g, b);
          const swatch = document.createElement("span");
          swatch.className = "png-palette-swatch";
          swatch.setAttribute("role", "listitem");
          swatch.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;
          swatch.title = `${hex} · rgb(${r}, ${g}, ${b})`;
          swatch.setAttribute("aria-label", hex);
          paletteGrid.appendChild(swatch);
        }

        const remaining = chunk.decoded.entryCount - chunk.decoded.swatches.length;
        if (remaining > 0) {
          const more = document.createElement("span");
          more.className = "png-palette-more";
          more.textContent = `+${remaining}`;
          paletteGrid.appendChild(more);
        }

        body.appendChild(paletteGrid);
      }

      // Raw chunk byte preview strip: Length | Type | Data (capped) | CRC
      const rawStrip = document.createElement("div");
      rawStrip.className = "chunk-raw-strip";

      const lenPart = document.createElement("span");
      lenPart.className = "chunk-raw-part-len";
      lenPart.title = m.rawLenTitle;
      lenPart.textContent = formatHexBytes(chunk.lenBytes);
      rawStrip.appendChild(lenPart);

      rawStrip.appendChild(document.createTextNode(" "));

      const typePart = document.createElement("span");
      typePart.className = "chunk-raw-part-type";
      typePart.title = m.rawTypeTitle;
      typePart.textContent = formatHexBytes(chunk.typeBytes);
      rawStrip.appendChild(typePart);

      if (chunk.length > 0) {
        rawStrip.appendChild(document.createTextNode(" "));
        const dataPart = document.createElement("span");
        dataPart.className = "chunk-raw-part-data";
        dataPart.title = m.rawDataTitle(chunk.length);
        const dataHex = formatHexBytes(chunk.dataPreview);
        const remainingData = chunk.length - chunk.dataPreview.length;
        dataPart.textContent =
          remainingData > 0
            ? `${dataHex} … (+${remainingData.toLocaleString("en-US")} B)`
            : dataHex;
        rawStrip.appendChild(dataPart);
      }

      rawStrip.appendChild(document.createTextNode(" "));

      const crcPart = document.createElement("span");
      crcPart.className = "chunk-raw-part-crc";
      crcPart.title = m.rawCrcTitle;
      crcPart.textContent = formatHexBytes(chunk.crcBytes);
      rawStrip.appendChild(crcPart);

      body.appendChild(rawStrip);

      // Actions
      const actions = document.createElement("div");
      actions.className = "chunk-card-actions";
      actions.appendChild(createHexButton(m.locateInHex, chunk.offset, chunk.end));
      body.appendChild(actions);

      return body;
    }

    function render(options?: { focusChunkIdx?: number; scrollToChunkIdx?: number }) {
      const m = getPngMessages(currentLocale);
      const prevScrollTop = activeScroller ? activeScroller.scrollTop : 0;
      root.innerHTML = "";
      activeScroller = null;

      if (isLoading) {
        const loading = document.createElement("div");
        loading.className = "png-state";
        loading.setAttribute("role", "status");
        loading.textContent = m.loading;
        root.appendChild(loading);
        return;
      }

      if (ioErrorMessage !== null) {
        const stateEl = document.createElement("div");
        stateEl.className = "png-state";
        stateEl.setAttribute("role", "alert");

        const iconEl = document.createElement("span");
        iconEl.className = "png-state-icon is-error";
        iconEl.innerHTML = ALERT_ICON;

        const titleEl = document.createElement("div");
        titleEl.className = "png-state-title";
        titleEl.textContent = m.readFailedTitle;

        const metaEl = document.createElement("div");
        metaEl.className = "png-state-meta";
        metaEl.textContent = ioErrorMessage;

        stateEl.appendChild(iconEl);
        stateEl.appendChild(titleEl);
        stateEl.appendChild(metaEl);
        stateEl.appendChild(
          createHexButton(m.inspectInHex, 0, Math.max(0, Math.min(ctx.file.size - 1, 15)))
        );
        root.appendChild(stateEl);
        return;
      }

      if (!parseResult || !parseResult.ok) {
        const stateEl = document.createElement("div");
        stateEl.className = "png-state";
        stateEl.setAttribute("role", "alert");

        const iconEl = document.createElement("span");
        iconEl.className = "png-state-icon is-error";
        iconEl.innerHTML = ALERT_ICON;

        const titleEl = document.createElement("div");
        titleEl.className = "png-state-title";
        if (parseResult?.reason === "too-short") {
          titleEl.textContent = m.tooShortTitle;
        } else if (parseResult?.reason === "invalid-signature") {
          titleEl.textContent = m.invalidSigTitle;
        } else {
          titleEl.textContent = m.corruptTitle;
        }

        stateEl.appendChild(iconEl);
        stateEl.appendChild(titleEl);

        if (parseResult?.foundBytes && parseResult.foundBytes.length > 0) {
          const metaEl = document.createElement("div");
          metaEl.className = "png-state-meta";
          metaEl.textContent = formatHexBytes(parseResult.foundBytes);
          stateEl.appendChild(metaEl);
        }

        stateEl.appendChild(
          createHexButton(m.inspectInHex, 0, Math.max(0, Math.min(ctx.file.size - 1, 15)))
        );
        root.appendChild(stateEl);
        return;
      }

      const parsed = parseResult;
      const totalLen = Math.max(1, parsed.fileSize);
      const offsetPad = Math.max(4, Math.max(0, parsed.fileSize - 1).toString(16).length);
      const minSegWeight = totalLen * Math.min(0.04, 0.6 / Math.max(1, parsed.chunks.length));

      const view = document.createElement("div");
      view.className = "chunks-view";
      activeScroller = view;

      // 1. Proportional Visual Byte Map Bar
      const barMap = document.createElement("div");
      barMap.className = "chunk-bar-map png-bar-map";
      barMap.setAttribute("role", "group");
      barMap.setAttribute("aria-label", m.barMapAria);

      const sigSeg = document.createElement("button");
      sigSeg.type = "button";
      sigSeg.className = "chunk-bar-seg is-critical";
      sigSeg.style.flexGrow = String(Math.max(8, totalLen * 0.03));
      sigSeg.title = m.sigTitle;
      sigSeg.setAttribute("aria-label", m.sigButtonAria);
      sigSeg.addEventListener("click", () => openHexRange(0, 7));
      barMap.appendChild(sigSeg);

      parsed.chunks.forEach((ch, idx) => {
        const seg = document.createElement("button");
        seg.type = "button";
        seg.className = `chunk-bar-seg${ch.isCritical ? " is-critical" : ""}${expandedChunkIdx === idx ? " is-active" : ""}`;
        seg.style.flexGrow = String(Math.max(ch.totalSize, minSegWeight));
        const label = `${ch.type} (${formatCompactBytes(ch.totalSize)})`;
        seg.title = `${ch.type} (${ch.totalSize.toLocaleString("en-US")} B)`;
        seg.setAttribute("aria-label", label);
        seg.setAttribute("aria-pressed", String(expandedChunkIdx === idx));
        seg.addEventListener("click", () => {
          expandedChunkIdx = idx;
          render({ scrollToChunkIdx: idx });
        });
        barMap.appendChild(seg);
      });

      view.appendChild(barMap);

      // 2. Chunk List
      const list = document.createElement("div");
      list.className = "chunk-list";

      // Signature Card
      const sigCard = document.createElement("div");
      sigCard.className = "chunk-card";
      const sigBtn = document.createElement("button");
      sigBtn.type = "button";
      sigBtn.className = "chunk-card-header";
      sigBtn.setAttribute("aria-label", m.sigButtonAria);

      const sigLeft = document.createElement("span");
      sigLeft.className = "chunk-header-left";
      const sigTag = document.createElement("span");
      sigTag.className = "chunk-type-tag is-critical";
      sigTag.textContent = "SIG";
      const sigText = document.createElement("span");
      sigText.className = "chunk-summary chunk-summary-mono";
      sigText.textContent = formatHexBytes(parsed.signature);
      sigLeft.appendChild(sigTag);
      sigLeft.appendChild(sigText);

      const sigRight = document.createElement("span");
      sigRight.className = "chunk-header-right";
      const sigRange = document.createElement("span");
      sigRange.textContent = `${formatHexOffset(0, offsetPad)}–${formatHexOffset(7, offsetPad)}`;
      const sigSize = document.createElement("span");
      sigSize.textContent = "8 B";
      sigRight.appendChild(sigRange);
      sigRight.appendChild(sigSize);

      sigBtn.appendChild(sigLeft);
      sigBtn.appendChild(sigRight);
      sigBtn.addEventListener("click", () => openHexRange(0, 7));
      sigCard.appendChild(sigBtn);
      list.appendChild(sigCard);

      // Individual Chunk Cards
      const cardEls: HTMLElement[] = [];
      const headerBtnEls: HTMLButtonElement[] = [];

      parsed.chunks.forEach((ch, idx) => {
        const isExpanded = expandedChunkIdx === idx;
        const { summary } = describeChunk(ch, currentLocale);

        const card = document.createElement("div");
        card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;
        cardEls.push(card);

        const headerBtn = document.createElement("button");
        headerBtn.type = "button";
        headerBtn.className = "chunk-card-header";
        headerBtn.setAttribute("aria-expanded", String(isExpanded));
        headerBtn.setAttribute("aria-controls", `png-chunk-body-${idx}`);
        headerBtnEls.push(headerBtn);

        const left = document.createElement("span");
        left.className = "chunk-header-left";

        const chevron = document.createElement("span");
        chevron.className = "chunk-chevron";
        chevron.innerHTML = CHEVRON_RIGHT_ICON;

        const tag = document.createElement("span");
        tag.className = `chunk-type-tag${ch.isCritical ? " is-critical" : ""}`;
        tag.textContent = ch.type;

        const summaryEl = document.createElement("span");
        summaryEl.className = "chunk-summary";
        summaryEl.textContent = summary;

        left.appendChild(chevron);
        left.appendChild(tag);
        left.appendChild(summaryEl);

        const right = document.createElement("span");
        right.className = "chunk-header-right";

        if (ch.crcValid === false) {
          const dot = document.createElement("span");
          dot.className = "chunk-crc-dot";
          dot.title = `CRC-32 ${m.crcInvalid}`;
          dot.setAttribute("aria-label", `CRC-32 ${m.crcInvalid}`);
          right.appendChild(dot);
        }

        const rangeEl = document.createElement("span");
        rangeEl.textContent = `${formatHexOffset(ch.offset, offsetPad)}–${formatHexOffset(ch.end, offsetPad)}`;

        const sizeEl = document.createElement("span");
        sizeEl.textContent = formatCompactBytes(ch.totalSize);
        sizeEl.title = `${ch.totalSize.toLocaleString("en-US")} B`;

        right.appendChild(rangeEl);
        right.appendChild(sizeEl);

        headerBtn.appendChild(left);
        headerBtn.appendChild(right);
        headerBtn.addEventListener("click", () => {
          expandedChunkIdx = isExpanded ? -1 : idx;
          render({ focusChunkIdx: idx });
        });
        card.appendChild(headerBtn);

        if (isExpanded) {
          card.appendChild(buildChunkBody(ch, idx));
        }

        list.appendChild(card);
      });

      // Trailing truncated bytes or chunk-limit notice
      if (parsed.truncatedAt !== null && parsed.truncatedBytes > 0) {
        const warnCard = document.createElement("div");
        warnCard.className = "chunk-card is-warning";

        const warnBtn = document.createElement("button");
        warnBtn.type = "button";
        warnBtn.className = "chunk-card-header";
        warnBtn.setAttribute("aria-label", m.locateInHex);

        const warnLeft = document.createElement("span");
        warnLeft.className = "chunk-header-left";
        const warnTag = document.createElement("span");
        warnTag.className = "chunk-type-tag is-warn";
        warnTag.textContent = "EOF";
        const warnSummary = document.createElement("span");
        warnSummary.className = "chunk-summary";
        warnSummary.textContent = m.truncatedTrailing(parsed.truncatedBytes);
        warnLeft.appendChild(warnTag);
        warnLeft.appendChild(warnSummary);

        const warnRight = document.createElement("span");
        warnRight.className = "chunk-header-right";
        const warnRange = document.createElement("span");
        warnRange.textContent = `${formatHexOffset(parsed.truncatedAt, offsetPad)}–${formatHexOffset(parsed.fileSize - 1, offsetPad)}`;
        warnRight.appendChild(warnRange);

        warnBtn.appendChild(warnLeft);
        warnBtn.appendChild(warnRight);
        const truncStart = parsed.truncatedAt;
        warnBtn.addEventListener("click", () => openHexRange(truncStart, parsed.fileSize - 1));
        warnCard.appendChild(warnBtn);
        list.appendChild(warnCard);
      } else if (parsed.hitChunkLimit) {
        const limitCard = document.createElement("div");
        limitCard.className = "chunk-card is-warning";
        const limitInner = document.createElement("div");
        limitInner.className = "chunk-card-header";
        limitInner.style.cursor = "default";
        const limitSummary = document.createElement("span");
        limitSummary.className = "chunk-summary";
        limitSummary.textContent = m.chunkLimitReached(parsed.chunks.length);
        limitInner.appendChild(limitSummary);
        limitCard.appendChild(limitInner);
        list.appendChild(limitCard);
      }

      view.appendChild(list);
      root.appendChild(view);

      // Restore scroll position cleanly
      if (prevScrollTop > 0 && options?.scrollToChunkIdx === undefined) {
        view.scrollTop = prevScrollTop;
      }

      if (options?.scrollToChunkIdx !== undefined) {
        const targetCard = cardEls[options.scrollToChunkIdx];
        if (targetCard) {
          targetCard.scrollIntoView({
            block: "nearest",
            behavior: prefersReducedMotion() ? "auto" : "smooth",
          });
        }
      }

      if (options?.focusChunkIdx !== undefined) {
        const targetBtn = headerBtnEls[options.focusChunkIdx];
        if (targetBtn) {
          targetBtn.focus({ preventScroll: true });
        }
      }
    }

    // Initial loading paint
    render();

    // Stream & parse PNG chunks asynchronously
    void parsePngStream(ctx.file.size, ctx.file.readSlice, () => unmounted)
      .then((res) => {
        if (unmounted) return;
        parseResult = res;
        isLoading = false;
        expandedChunkIdx = res.ok && res.chunks.length > 0 ? 0 : -1;
        render();
      })
      .catch((err) => {
        if (unmounted) return;
        ioErrorMessage = err instanceof Error ? err.message : String(err);
        isLoading = false;
        render();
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
      removeThemeListener();
      if (removeLocaleListener) removeLocaleListener();
      root.remove();
    };
  },
};

export default plugin;
