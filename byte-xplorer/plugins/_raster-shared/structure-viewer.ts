import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../src/types/plugin";
import {
  formatCompactBytes,
  formatHexBytes,
  formatHexOffset,
  prefersReducedMotion,
  toHexColor,
  type ReadSliceFn,
} from "./utils";

export interface StructureFieldView {
  label: string;
  value: string;
  wide?: boolean;
}

export interface StructureRawPartView {
  cls: "len" | "type" | "data" | "crc";
  title: string;
  hex: string;
}

export interface StructureSwatchGroupView {
  colors: Array<[number, number, number]>;
  totalCount: number;
  ariaLabel: string;
  showIndexChips?: boolean;
}

export interface StructureItemView {
  tag: string;
  isCritical: boolean;
  offset: number;
  totalSize: number;
  summary: string;
  fields: StructureFieldView[];
  swatches?: StructureSwatchGroupView;
  rawParts: StructureRawPartView[];
}

export interface StructureSignatureView {
  tag: string;
  offset: number;
  length: number;
  hex: string;
  title: string;
  ariaLabel: string;
}

export interface StructureWarningView {
  tag: string;
  summary: string;
  offset?: number;
  end?: number;
}

export interface StructureViewModel {
  barMapAria: string;
  signature?: StructureSignatureView;
  items: StructureItemView[];
  warning?: StructureWarningView;
}

export type StructureParseResult<TData> =
  | {
      ok: true;
      fileSize: number;
      data: TData;
    }
  | {
      ok: false;
      reason: "too-short" | "invalid-signature" | "corrupt";
      foundBytes?: Uint8Array;
    };

export interface StructureFormatLabels {
  loading: string;
  invalidSigTitle: string;
  tooShortTitle: string;
  corruptTitle: string;
  readFailedTitle: string;
  expectedMagicLabel: string;
  actualBytesLabel: string;
  locateInHex: string;
  inspectInHex: string;
}

export interface RasterStructurePluginConfig<TData> {
  rootClass: string;
  idPrefix: string;
  expectedSignatureText: string;
  parse(
    fileSize: number,
    readSlice: ReadSliceFn,
    isCancelled: () => boolean
  ): Promise<StructureParseResult<TData>>;
  buildView(data: TData, fileSize: number, locale: PreviewLocale): StructureViewModel;
  getLabels(locale: PreviewLocale): StructureFormatLabels;
}

const CROSSHAIR_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>`;
const CHEVRON_RIGHT_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`;
const ALERT_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`;

export function createRasterStructurePlugin<TData>(
  config: RasterStructurePluginConfig<TData>
): PreviewPluginModule {
  return {
    mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
      let unmounted = false;
      let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
      let expandedIdx = 0;
      let parseResult: StructureParseResult<TData> | null = null;
      let ioErrorMessage: string | null = null;
      let isLoading = true;

      const root = document.createElement("div");
      root.className = `chunks-root ${config.rootClass}`;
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

      function buildItemBody(item: StructureItemView, idx: number, locateLabel: string): HTMLElement {
        const body = document.createElement("div");
        body.className = "chunk-card-body";
        body.id = `${config.idPrefix}-body-${idx}`;

        if (item.fields.length > 0) {
          const fieldsGrid = document.createElement("div");
          fieldsGrid.className = "chunk-fields";

          for (const f of item.fields) {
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

          body.appendChild(fieldsGrid);
        }

        if (item.swatches && item.swatches.colors.length > 0) {
          const { colors, totalCount, ariaLabel, showIndexChips } = item.swatches;
          const swWrap = document.createElement("div");
          swWrap.className = showIndexChips ? "chunk-swatches" : "palette-grid";
          swWrap.setAttribute("role", "list");
          swWrap.setAttribute("aria-label", ariaLabel);

          colors.forEach(([r, g, b], si) => {
            const hex = toHexColor(r, g, b);
            if (showIndexChips) {
              const chip = document.createElement("span");
              chip.className = "chunk-swatch-chip";
              chip.setAttribute("role", "listitem");
              chip.title = `#${si} ${hex} · rgb(${r}, ${g}, ${b})`;
              const dot = document.createElement("span");
              dot.className = "chunk-swatch-dot";
              dot.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;
              dot.setAttribute("aria-hidden", "true");
              const lbl = document.createElement("span");
              lbl.textContent = `#${si} ${hex}`;
              chip.appendChild(dot);
              chip.appendChild(lbl);
              swWrap.appendChild(chip);
            } else {
              const sw = document.createElement("span");
              sw.className = "palette-swatch";
              sw.setAttribute("role", "listitem");
              sw.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;
              sw.title = `#${si} ${hex} · rgb(${r}, ${g}, ${b})`;
              sw.setAttribute("aria-label", `#${si} ${hex}`);
              swWrap.appendChild(sw);
            }
          });

          const remaining = totalCount - colors.length;
          if (remaining > 0) {
            const more = document.createElement("span");
            more.className = "palette-more";
            more.textContent = `+${remaining}`;
            swWrap.appendChild(more);
          }

          body.appendChild(swWrap);
        }

        if (item.rawParts.length > 0) {
          const rawStrip = document.createElement("div");
          rawStrip.className = "chunk-raw-strip";
          item.rawParts.forEach((part, pi) => {
            if (pi > 0) rawStrip.appendChild(document.createTextNode(" "));
            const span = document.createElement("span");
            span.className = `chunk-raw-part-${part.cls}`;
            span.title = part.title;
            span.textContent = part.hex;
            rawStrip.appendChild(span);
          });
          body.appendChild(rawStrip);
        }

        const endOffset = Math.max(item.offset, item.offset + item.totalSize - 1);
        const actions = document.createElement("div");
        actions.className = "chunk-card-actions";
        actions.appendChild(createHexButton(locateLabel, item.offset, endOffset));
        body.appendChild(actions);

        return body;
      }

      function render(options?: { focusIdx?: number; scrollToIdx?: number }) {
        const labels = config.getLabels(currentLocale);
        const prevScrollTop = activeScroller ? activeScroller.scrollTop : 0;
        root.innerHTML = "";
        activeScroller = null;

        if (isLoading) {
          const loading = document.createElement("div");
          loading.className = "struct-state";
          loading.setAttribute("role", "status");
          loading.textContent = labels.loading;
          root.appendChild(loading);
          return;
        }

        if (ioErrorMessage !== null) {
          const stateEl = document.createElement("div");
          stateEl.className = "struct-state";
          stateEl.setAttribute("role", "alert");

          const iconEl = document.createElement("span");
          iconEl.className = "struct-state-icon is-error";
          iconEl.innerHTML = ALERT_ICON;

          const titleEl = document.createElement("div");
          titleEl.className = "struct-state-title";
          titleEl.textContent = labels.readFailedTitle;

          const metaEl = document.createElement("div");
          metaEl.className = "struct-state-meta";
          metaEl.textContent = ioErrorMessage;

          stateEl.appendChild(iconEl);
          stateEl.appendChild(titleEl);
          stateEl.appendChild(metaEl);
          stateEl.appendChild(
            createHexButton(labels.inspectInHex, 0, Math.max(0, Math.min(ctx.file.size - 1, 15)))
          );
          root.appendChild(stateEl);
          return;
        }

        if (!parseResult || !parseResult.ok) {
          const stateEl = document.createElement("div");
          stateEl.className = "struct-state";
          stateEl.setAttribute("role", "alert");

          const iconEl = document.createElement("span");
          iconEl.className = "struct-state-icon is-error";
          iconEl.innerHTML = ALERT_ICON;

          const titleEl = document.createElement("div");
          titleEl.className = "struct-state-title";
          if (parseResult?.reason === "too-short") {
            titleEl.textContent = labels.tooShortTitle;
          } else if (parseResult?.reason === "invalid-signature") {
            titleEl.textContent = labels.invalidSigTitle;
          } else {
            titleEl.textContent = labels.corruptTitle;
          }

          stateEl.appendChild(iconEl);
          stateEl.appendChild(titleEl);

          const compare = document.createElement("div");
          compare.className = "struct-error-compare";

          const expRow = document.createElement("div");
          expRow.className = "struct-error-row";
          const expLbl = document.createElement("span");
          expLbl.className = "struct-error-label";
          expLbl.textContent = labels.expectedMagicLabel;
          const expVal = document.createElement("span");
          expVal.className = "struct-error-val";
          expVal.textContent = config.expectedSignatureText;
          expRow.appendChild(expLbl);
          expRow.appendChild(expVal);
          compare.appendChild(expRow);

          if (parseResult?.foundBytes && parseResult.foundBytes.length > 0) {
            const actRow = document.createElement("div");
            actRow.className = "struct-error-row";
            const actLbl = document.createElement("span");
            actLbl.className = "struct-error-label";
            actLbl.textContent = labels.actualBytesLabel;
            const actVal = document.createElement("span");
            actVal.className = "struct-error-val";
            actVal.textContent = formatHexBytes(parseResult.foundBytes, 16);
            actRow.appendChild(actLbl);
            actRow.appendChild(actVal);
            compare.appendChild(actRow);
          }

          stateEl.appendChild(compare);
          stateEl.appendChild(
            createHexButton(labels.inspectInHex, 0, Math.max(0, Math.min(ctx.file.size - 1, 15)))
          );
          root.appendChild(stateEl);
          return;
        }

        const viewModel = config.buildView(parseResult.data, parseResult.fileSize, currentLocale);
        const totalLen = Math.max(1, parseResult.fileSize);
        const offsetPad = Math.max(4, Math.max(0, parseResult.fileSize - 1).toString(16).length);
        const minSegWeight =
          totalLen * Math.min(0.04, 0.6 / Math.max(1, viewModel.items.length));

        const view = document.createElement("div");
        view.className = "chunks-view";
        activeScroller = view;

        // 1. Proportional Visual Byte Map Bar
        const barMap = document.createElement("div");
        barMap.className = "chunk-bar-map";
        barMap.setAttribute("role", "group");
        barMap.setAttribute("aria-label", viewModel.barMapAria);

        if (viewModel.signature) {
          const sig = viewModel.signature;
          const sigEnd = Math.max(sig.offset, sig.offset + sig.length - 1);
          const sigSeg = document.createElement("button");
          sigSeg.type = "button";
          sigSeg.className = "chunk-bar-seg is-critical";
          sigSeg.style.flexGrow = String(Math.max(sig.length, totalLen * 0.03));
          sigSeg.title = sig.title;
          sigSeg.setAttribute("aria-label", sig.ariaLabel);
          sigSeg.addEventListener("click", () => openHexRange(sig.offset, sigEnd));
          barMap.appendChild(sigSeg);
        }

        viewModel.items.forEach((item, idx) => {
          const seg = document.createElement("button");
          seg.type = "button";
          seg.className = `chunk-bar-seg${item.isCritical ? " is-critical" : ""}${expandedIdx === idx ? " is-active" : ""}`;
          seg.style.flexGrow = String(Math.max(item.totalSize, minSegWeight));
          seg.title = `${item.tag} (${item.totalSize.toLocaleString("en-US")} B)`;
          seg.setAttribute("aria-label", `${item.tag} (${formatCompactBytes(item.totalSize)})`);
          seg.setAttribute("aria-pressed", String(expandedIdx === idx));
          seg.addEventListener("click", () => {
            expandedIdx = idx;
            render({ scrollToIdx: idx });
          });
          barMap.appendChild(seg);
        });

        view.appendChild(barMap);

        // 2. Structure Card List
        const list = document.createElement("div");
        list.className = "chunk-list";

        if (viewModel.signature) {
          const sig = viewModel.signature;
          const sigEnd = Math.max(sig.offset, sig.offset + sig.length - 1);

          const sigCard = document.createElement("div");
          sigCard.className = "chunk-card";
          const sigBtn = document.createElement("button");
          sigBtn.type = "button";
          sigBtn.className = "chunk-card-header";
          sigBtn.setAttribute("aria-label", sig.ariaLabel);

          const sigLeft = document.createElement("span");
          sigLeft.className = "chunk-header-left";
          const sigTag = document.createElement("span");
          sigTag.className = "chunk-type-tag is-critical";
          sigTag.textContent = sig.tag;
          const sigText = document.createElement("span");
          sigText.className = "chunk-summary chunk-summary-mono";
          sigText.textContent = sig.hex;
          sigLeft.appendChild(sigTag);
          sigLeft.appendChild(sigText);

          const sigRight = document.createElement("span");
          sigRight.className = "chunk-header-right";
          const sigRange = document.createElement("span");
          sigRange.textContent = `${formatHexOffset(sig.offset, offsetPad)}–${formatHexOffset(sigEnd, offsetPad)}`;
          const sigSize = document.createElement("span");
          sigSize.textContent = `${sig.length} B`;
          sigRight.appendChild(sigRange);
          sigRight.appendChild(sigSize);

          sigBtn.appendChild(sigLeft);
          sigBtn.appendChild(sigRight);
          sigBtn.addEventListener("click", () => openHexRange(sig.offset, sigEnd));
          sigCard.appendChild(sigBtn);
          list.appendChild(sigCard);
        }

        const cardEls: HTMLElement[] = [];
        const headerBtnEls: HTMLButtonElement[] = [];

        viewModel.items.forEach((item, idx) => {
          const isExpanded = expandedIdx === idx;
          const endOffset = Math.max(item.offset, item.offset + item.totalSize - 1);

          const card = document.createElement("div");
          card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;
          cardEls.push(card);

          const headerBtn = document.createElement("button");
          headerBtn.type = "button";
          headerBtn.className = "chunk-card-header";
          headerBtn.setAttribute("aria-expanded", String(isExpanded));
          headerBtn.setAttribute("aria-controls", `${config.idPrefix}-body-${idx}`);
          headerBtnEls.push(headerBtn);

          const left = document.createElement("span");
          left.className = "chunk-header-left";

          const chevron = document.createElement("span");
          chevron.className = "chunk-chevron";
          chevron.innerHTML = CHEVRON_RIGHT_ICON;

          const tag = document.createElement("span");
          tag.className = `chunk-type-tag${item.isCritical ? " is-critical" : ""}`;
          tag.textContent = item.tag;

          const summaryEl = document.createElement("span");
          summaryEl.className = "chunk-summary";
          summaryEl.textContent = item.summary;

          left.appendChild(chevron);
          left.appendChild(tag);
          left.appendChild(summaryEl);

          const right = document.createElement("span");
          right.className = "chunk-header-right";

          const rangeEl = document.createElement("span");
          rangeEl.textContent = `${formatHexOffset(item.offset, offsetPad)}–${formatHexOffset(endOffset, offsetPad)}`;

          const sizeEl = document.createElement("span");
          sizeEl.textContent = formatCompactBytes(item.totalSize);
          sizeEl.title = `${item.totalSize.toLocaleString("en-US")} B`;

          right.appendChild(rangeEl);
          right.appendChild(sizeEl);

          headerBtn.appendChild(left);
          headerBtn.appendChild(right);
          headerBtn.addEventListener("click", () => {
            expandedIdx = isExpanded ? -1 : idx;
            render({ focusIdx: idx });
          });
          card.appendChild(headerBtn);

          if (isExpanded) {
            card.appendChild(buildItemBody(item, idx, labels.locateInHex));
          }

          list.appendChild(card);
        });

        if (viewModel.warning) {
          const warn = viewModel.warning;
          const warnCard = document.createElement("div");
          warnCard.className = "chunk-card is-warning";

          if (warn.offset !== undefined && warn.end !== undefined) {
            const warnStart = warn.offset;
            const warnEnd = warn.end;
            const warnBtn = document.createElement("button");
            warnBtn.type = "button";
            warnBtn.className = "chunk-card-header";
            warnBtn.setAttribute("aria-label", labels.locateInHex);

            const warnLeft = document.createElement("span");
            warnLeft.className = "chunk-header-left";
            const warnTag = document.createElement("span");
            warnTag.className = "chunk-type-tag is-warn";
            warnTag.textContent = warn.tag;
            const warnSummary = document.createElement("span");
            warnSummary.className = "chunk-summary";
            warnSummary.textContent = warn.summary;
            warnLeft.appendChild(warnTag);
            warnLeft.appendChild(warnSummary);

            const warnRight = document.createElement("span");
            warnRight.className = "chunk-header-right";
            const warnRange = document.createElement("span");
            warnRange.textContent = `${formatHexOffset(warnStart, offsetPad)}–${formatHexOffset(warnEnd, offsetPad)}`;
            warnRight.appendChild(warnRange);

            warnBtn.appendChild(warnLeft);
            warnBtn.appendChild(warnRight);
            warnBtn.addEventListener("click", () => openHexRange(warnStart, warnEnd));
            warnCard.appendChild(warnBtn);
          } else {
            const warnInner = document.createElement("div");
            warnInner.className = "chunk-card-header is-static";
            const warnLeft = document.createElement("span");
            warnLeft.className = "chunk-header-left";
            const warnTag = document.createElement("span");
            warnTag.className = "chunk-type-tag is-warn";
            warnTag.textContent = warn.tag;
            const warnSummary = document.createElement("span");
            warnSummary.className = "chunk-summary";
            warnSummary.textContent = warn.summary;
            warnLeft.appendChild(warnTag);
            warnLeft.appendChild(warnSummary);
            warnInner.appendChild(warnLeft);
            warnCard.appendChild(warnInner);
          }

          list.appendChild(warnCard);
        }

        view.appendChild(list);
        root.appendChild(view);

        if (prevScrollTop > 0 && options?.scrollToIdx === undefined) {
          view.scrollTop = prevScrollTop;
        }

        if (options?.scrollToIdx !== undefined) {
          const targetCard = cardEls[options.scrollToIdx];
          if (targetCard) {
            targetCard.scrollIntoView({
              block: "nearest",
              behavior: prefersReducedMotion() ? "auto" : "smooth",
            });
          }
        }

        if (options?.focusIdx !== undefined) {
          const targetBtn = headerBtnEls[options.focusIdx];
          if (targetBtn) {
            targetBtn.focus({ preventScroll: true });
          }
        }
      }

      render();

      void config
        .parse(ctx.file.size, ctx.file.readSlice, () => unmounted)
        .then((res) => {
          if (unmounted) return;
          parseResult = res;
          isLoading = false;
          expandedIdx = res.ok ? 0 : -1;
          render();
        })
        .catch((err) => {
          if (unmounted) return;
          ioErrorMessage = err instanceof Error ? err.message : String(err);
          isLoading = false;
          render();
        });

      const removeThemeListener = ctx.theme.onChange((nextTheme) => {
        if (!unmounted) {
          root.dataset.theme = nextTheme.mode;
        }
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
}
