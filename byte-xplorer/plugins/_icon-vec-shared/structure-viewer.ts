import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../src/types/plugin";
import {
  formatBytes,
  formatHexOffset,
  getCommonMessages,
  ICONS,
  openHexRange,
  prefersReducedMotion,
} from "./common";

export interface StructureField {
  label: string;
  value: string;
  wide?: boolean;
}

export interface StructureSwatch {
  color: string;
  label: string;
  title?: string;
}

export interface StructureRawPart {
  cls: "len" | "type" | "data" | "crc";
  title: string;
  hex: string;
}

export interface StructureAction {
  label: string;
  icon: "image" | "text" | "layers" | "hex";
  onClick: () => void;
}

export interface StructureItem {
  tag: string;
  isCritical: boolean;
  offset: number;
  totalSize: number;
  end?: number;
  summary: string;
  summaryMono?: boolean;
  thumbnailUrl?: string;
  thumbnailAlt?: string;
  fields: StructureField[];
  swatches?: StructureSwatch[];
  rawParts?: StructureRawPart[];
  extraActions?: StructureAction[];
  hexRange?: { start: number; end: number };
  hideHexButton?: boolean;
}

export interface StructureSignature {
  tag: string;
  hex: string;
  offset: number;
  length: number;
  title: string;
  ariaLabel: string;
}

export interface StructureNotice {
  tag: string;
  summary: string;
  offset?: number;
  end?: number;
}

export interface StructureModel {
  fileSize: number;
  signature?: StructureSignature | null;
  items: StructureItem[];
  notice?: StructureNotice | null;
}

export type StructureLoadResult =
  | {
      kind: "ok";
      getModel: (locale: PreviewLocale) => StructureModel;
      cleanup?: () => void;
    }
  | {
      kind: "mismatch";
      expectedHeader: string;
      actualBytesHex: string;
      getReason: (locale: PreviewLocale) => string;
      showTextBtn?: boolean;
    }
  | {
      kind: "read-error";
      message: string;
    };

export interface StructureViewerPluginConfig {
  rootClass: string;
  formatLabel: string;
  getBarMapAria: (locale: PreviewLocale) => string;
  getLoadingText: (locale: PreviewLocale) => string;
  load: (
    ctx: PreviewPluginContext,
    isCancelled: () => boolean
  ) => Promise<StructureLoadResult>;
}

function getActionIcon(icon: StructureAction["icon"]): string {
  switch (icon) {
    case "image":
      return ICONS.image;
    case "text":
      return ICONS.text;
    case "layers":
      return ICONS.layers;
    case "hex":
      return ICONS.hex;
  }
}

export function createStructureViewerPlugin(
  config: StructureViewerPluginConfig
): PreviewPluginModule {
  return {
    mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
      let unmounted = false;
      let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
      let expandedIdx = 0;
      let loadResult: StructureLoadResult | null = null;
      let sessionCleanup: (() => void) | undefined;
      let activeScroller: HTMLElement | null = null;

      const root = document.createElement("div");
      root.className = `struct-root ${config.rootClass}`;
      root.dataset.theme = ctx.theme.mode;
      container.appendChild(root);

      function createHexButton(label: string, start: number, end: number): HTMLButtonElement {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-outline";
        btn.innerHTML = ICONS.crosshair;
        const span = document.createElement("span");
        span.textContent = label;
        btn.appendChild(span);
        btn.addEventListener("click", () => openHexRange(ctx, start, end));
        return btn;
      }

      function buildItemBody(item: StructureItem, idx: number): HTMLElement {
        const common = getCommonMessages(currentLocale);
        const body = document.createElement("div");
        body.className = "chunk-card-body";
        body.id = `struct-body-${idx}`;

        if (item.thumbnailUrl || item.fields.length > 0) {
          const topRow = document.createElement("div");
          topRow.className = item.thumbnailUrl ? "struct-body-with-thumb" : "struct-body-fields-only";

          if (item.thumbnailUrl) {
            const thumbBox = document.createElement("div");
            thumbBox.className = "struct-thumb-preview";
            const img = document.createElement("img");
            img.src = item.thumbnailUrl;
            img.alt = item.thumbnailAlt ?? item.tag;
            img.decoding = "async";
            thumbBox.appendChild(img);
            topRow.appendChild(thumbBox);
          }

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
            topRow.appendChild(fieldsGrid);
          }

          body.appendChild(topRow);
        }

        if (item.swatches && item.swatches.length > 0) {
          const swWrap = document.createElement("div");
          swWrap.className = "chunk-swatches";
          swWrap.setAttribute("role", "list");
          for (const sw of item.swatches) {
            const chip = document.createElement("span");
            chip.className = "chunk-swatch-chip";
            chip.setAttribute("role", "listitem");
            if (sw.title) chip.title = sw.title;

            const dot = document.createElement("span");
            dot.className = "chunk-swatch-dot";
            dot.style.backgroundColor = sw.color;
            dot.setAttribute("aria-hidden", "true");

            const lbl = document.createElement("span");
            lbl.textContent = sw.label;

            chip.appendChild(dot);
            chip.appendChild(lbl);
            swWrap.appendChild(chip);
          }
          body.appendChild(swWrap);
        }

        if (item.rawParts && item.rawParts.length > 0) {
          const rawStrip = document.createElement("div");
          rawStrip.className = "chunk-raw-strip";
          item.rawParts.forEach((p, pi) => {
            if (pi > 0) rawStrip.appendChild(document.createTextNode(" "));
            const partEl = document.createElement("span");
            partEl.className = `chunk-raw-part-${p.cls}`;
            partEl.title = p.title;
            partEl.textContent = p.hex;
            rawStrip.appendChild(partEl);
          });
          body.appendChild(rawStrip);
        }

        const actions = document.createElement("div");
        actions.className = "chunk-card-actions";

        if (item.extraActions) {
          for (const act of item.extraActions) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "btn btn-outline";
            btn.innerHTML = getActionIcon(act.icon);
            const span = document.createElement("span");
            span.textContent = act.label;
            btn.appendChild(span);
            btn.addEventListener("click", act.onClick);
            actions.appendChild(btn);
          }
        }

        if (!item.hideHexButton) {
          const endOffset = item.end ?? Math.max(item.offset, item.offset + item.totalSize - 1);
          const hexStart = item.hexRange ? item.hexRange.start : item.offset;
          const hexEnd = item.hexRange ? item.hexRange.end : endOffset;
          actions.appendChild(createHexButton(common.locateInHex, hexStart, hexEnd));
        }

        if (actions.childElementCount > 0) {
          body.appendChild(actions);
        }

        return body;
      }

      function render(options?: { focusIdx?: number; scrollToIdx?: number }) {
        const common = getCommonMessages(currentLocale);
        const prevScrollTop = activeScroller ? activeScroller.scrollTop : 0;
        root.innerHTML = "";
        activeScroller = null;

        if (loadResult === null) {
          const loading = document.createElement("div");
          loading.className = "struct-state";
          loading.setAttribute("role", "status");
          loading.textContent = config.getLoadingText(currentLocale);
          root.appendChild(loading);
          return;
        }

        if (loadResult.kind === "read-error") {
          const stateEl = document.createElement("div");
          stateEl.className = "struct-state";
          stateEl.setAttribute("role", "alert");

          const iconEl = document.createElement("span");
          iconEl.className = "struct-state-icon is-error";
          iconEl.innerHTML = ICONS.alert;

          const titleEl = document.createElement("div");
          titleEl.className = "struct-state-title";
          titleEl.textContent = common.readFailed(loadResult.message);

          stateEl.appendChild(iconEl);
          stateEl.appendChild(titleEl);
          stateEl.appendChild(
            createHexButton(common.inspectInHex, 0, Math.max(0, Math.min(ctx.file.size - 1, 15)))
          );
          root.appendChild(stateEl);
          return;
        }

        if (loadResult.kind === "mismatch") {
          const stateEl = document.createElement("div");
          stateEl.className = "struct-state";
          stateEl.setAttribute("role", "alert");

          const iconEl = document.createElement("span");
          iconEl.className = "struct-state-icon is-error";
          iconEl.innerHTML = ICONS.alert;
          stateEl.appendChild(iconEl);

          const titleEl = document.createElement("div");
          titleEl.className = "struct-state-title";
          titleEl.textContent = common.formatMismatchTitle(config.formatLabel);
          stateEl.appendChild(titleEl);

          const reasonEl = document.createElement("div");
          reasonEl.className = "struct-state-reason";
          reasonEl.textContent = loadResult.getReason(currentLocale);
          stateEl.appendChild(reasonEl);

          const compare = document.createElement("div");
          compare.className = "format-compare";

          const expRow = document.createElement("div");
          expRow.className = "format-compare-row";
          const expLabel = document.createElement("span");
          expLabel.className = "format-compare-label";
          expLabel.textContent = common.expectedHeader;
          const expVal = document.createElement("span");
          expVal.className = "format-compare-val";
          expVal.textContent = loadResult.expectedHeader;
          expRow.appendChild(expLabel);
          expRow.appendChild(expVal);
          compare.appendChild(expRow);

          const actRow = document.createElement("div");
          actRow.className = "format-compare-row";
          const actLabel = document.createElement("span");
          actLabel.className = "format-compare-label";
          actLabel.textContent = common.actualBytes;
          const actVal = document.createElement("span");
          actVal.className = "format-compare-val";
          actVal.textContent = loadResult.actualBytesHex || "(empty)";
          actRow.appendChild(actLabel);
          actRow.appendChild(actVal);
          compare.appendChild(actRow);
          stateEl.appendChild(compare);

          const actions = document.createElement("div");
          actions.className = "struct-state-actions";
          if (loadResult.showTextBtn) {
            const textBtn = document.createElement("button");
            textBtn.type = "button";
            textBtn.className = "btn btn-outline";
            textBtn.innerHTML = ICONS.text;
            const tl = document.createElement("span");
            tl.textContent = common.textBtn;
            textBtn.appendChild(tl);
            textBtn.addEventListener("click", () => ctx.actions.openViewer("text-viewer"));
            actions.appendChild(textBtn);
          }
          actions.appendChild(
            createHexButton(common.inspectInHex, 0, Math.max(0, Math.min(ctx.file.size - 1, 15)))
          );
          stateEl.appendChild(actions);

          root.appendChild(stateEl);
          return;
        }

        const model = loadResult.getModel(currentLocale);
        const totalLen = Math.max(1, model.fileSize);
        const offsetPad = Math.max(4, Math.max(0, model.fileSize - 1).toString(16).length);
        const minSegWeight = totalLen * Math.min(0.04, 0.6 / Math.max(1, model.items.length));

        const view = document.createElement("div");
        view.className = "chunks-view";
        activeScroller = view;

        // Proportional byte map bar
        const barMap = document.createElement("div");
        barMap.className = "chunk-bar-map";
        barMap.setAttribute("role", "group");
        barMap.setAttribute("aria-label", config.getBarMapAria(currentLocale));

        if (model.signature) {
          const sig = model.signature;
          const sigSeg = document.createElement("button");
          sigSeg.type = "button";
          sigSeg.className = "chunk-bar-seg is-critical";
          sigSeg.style.flexGrow = String(Math.max(sig.length, totalLen * 0.03));
          sigSeg.title = sig.title;
          sigSeg.setAttribute("aria-label", sig.ariaLabel);
          sigSeg.addEventListener("click", () =>
            openHexRange(ctx, sig.offset, sig.offset + sig.length - 1)
          );
          barMap.appendChild(sigSeg);
        }

        model.items.forEach((item, idx) => {
          const seg = document.createElement("button");
          seg.type = "button";
          seg.className = `chunk-bar-seg${item.isCritical ? " is-critical" : ""}${expandedIdx === idx ? " is-active" : ""}`;
          seg.style.flexGrow = String(Math.max(item.totalSize, minSegWeight));
          const label = `${item.tag} (${formatBytes(item.totalSize)})`;
          seg.title = `${item.tag} (${item.totalSize.toLocaleString("en-US")} B)`;
          seg.setAttribute("aria-label", label);
          seg.setAttribute("aria-pressed", String(expandedIdx === idx));
          seg.addEventListener("click", () => {
            expandedIdx = idx;
            render({ scrollToIdx: idx });
          });
          barMap.appendChild(seg);
        });

        view.appendChild(barMap);

        // Card list
        const list = document.createElement("div");
        list.className = "chunk-list";

        if (model.signature) {
          const sig = model.signature;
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
          sigBtn.addEventListener("click", () => openHexRange(ctx, sig.offset, sigEnd));
          sigCard.appendChild(sigBtn);
          list.appendChild(sigCard);
        }

        const cardEls: HTMLElement[] = [];
        const headerBtnEls: HTMLButtonElement[] = [];

        model.items.forEach((item, idx) => {
          const isExpanded = expandedIdx === idx;
          const endOffset = item.end ?? Math.max(item.offset, item.offset + item.totalSize - 1);

          const card = document.createElement("div");
          card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;
          cardEls.push(card);

          const headerBtn = document.createElement("button");
          headerBtn.type = "button";
          headerBtn.className = "chunk-card-header";
          headerBtn.setAttribute("aria-expanded", String(isExpanded));
          headerBtn.setAttribute("aria-controls", `struct-body-${idx}`);
          headerBtnEls.push(headerBtn);

          const left = document.createElement("span");
          left.className = "chunk-header-left";

          const chevron = document.createElement("span");
          chevron.className = "chunk-chevron";
          chevron.innerHTML = ICONS.chevronRight;
          left.appendChild(chevron);

          if (item.thumbnailUrl) {
            const miniThumb = document.createElement("span");
            miniThumb.className = "struct-mini-thumb";
            miniThumb.setAttribute("aria-hidden", "true");
            const img = document.createElement("img");
            img.src = item.thumbnailUrl;
            img.alt = "";
            img.decoding = "async";
            miniThumb.appendChild(img);
            left.appendChild(miniThumb);
          }

          const tag = document.createElement("span");
          tag.className = `chunk-type-tag${item.isCritical ? " is-critical" : ""}`;
          tag.textContent = item.tag;

          const summaryEl = document.createElement("span");
          summaryEl.className = item.summaryMono ? "chunk-summary chunk-summary-mono" : "chunk-summary";
          summaryEl.textContent = item.summary;

          left.appendChild(tag);
          left.appendChild(summaryEl);

          const right = document.createElement("span");
          right.className = "chunk-header-right";

          const rangeEl = document.createElement("span");
          rangeEl.textContent = `${formatHexOffset(item.offset, offsetPad)}–${formatHexOffset(endOffset, offsetPad)}`;

          const sizeEl = document.createElement("span");
          sizeEl.textContent = formatBytes(item.totalSize);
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
            card.appendChild(buildItemBody(item, idx));
          }

          list.appendChild(card);
        });

        if (model.notice) {
          const notice = model.notice;
          const noticeCard = document.createElement("div");
          noticeCard.className = "chunk-card is-warning";

          if (notice.offset !== undefined && notice.end !== undefined) {
            const nBtn = document.createElement("button");
            nBtn.type = "button";
            nBtn.className = "chunk-card-header";
            nBtn.setAttribute("aria-label", common.locateInHex);

            const nLeft = document.createElement("span");
            nLeft.className = "chunk-header-left";
            const nTag = document.createElement("span");
            nTag.className = "chunk-type-tag is-warn";
            nTag.textContent = notice.tag;
            const nSum = document.createElement("span");
            nSum.className = "chunk-summary";
            nSum.textContent = notice.summary;
            nLeft.appendChild(nTag);
            nLeft.appendChild(nSum);

            const nRight = document.createElement("span");
            nRight.className = "chunk-header-right";
            const nRange = document.createElement("span");
            nRange.textContent = `${formatHexOffset(notice.offset, offsetPad)}–${formatHexOffset(notice.end, offsetPad)}`;
            nRight.appendChild(nRange);

            nBtn.appendChild(nLeft);
            nBtn.appendChild(nRight);
            const nStart = notice.offset;
            const nEnd = notice.end;
            nBtn.addEventListener("click", () => openHexRange(ctx, nStart, nEnd));
            noticeCard.appendChild(nBtn);
          } else {
            const nInner = document.createElement("div");
            nInner.className = "chunk-card-header is-static";
            const nLeft = document.createElement("span");
            nLeft.className = "chunk-header-left";
            const nTag = document.createElement("span");
            nTag.className = "chunk-type-tag is-warn";
            nTag.textContent = notice.tag;
            const nSum = document.createElement("span");
            nSum.className = "chunk-summary";
            nSum.textContent = notice.summary;
            nLeft.appendChild(nTag);
            nLeft.appendChild(nSum);
            nInner.appendChild(nLeft);
            noticeCard.appendChild(nInner);
          }

          list.appendChild(noticeCard);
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
        .load(ctx, () => unmounted)
        .then((res) => {
          if (unmounted) {
            if (res.kind === "ok" && res.cleanup) res.cleanup();
            return;
          }
          loadResult = res;
          if (res.kind === "ok") {
            sessionCleanup = res.cleanup;
            const model = res.getModel(currentLocale);
            expandedIdx = model.items.length > 0 ? 0 : -1;
          }
          render();
        })
        .catch((err) => {
          if (unmounted) return;
          loadResult = {
            kind: "read-error",
            message: err instanceof Error ? err.message : String(err),
          };
          render();
        });

      const removeThemeListener = ctx.theme.onChange(({ mode }) => {
        if (!unmounted) {
          root.dataset.theme = mode;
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
        if (sessionCleanup) {
          sessionCleanup();
          sessionCleanup = undefined;
        }
        root.remove();
      };
    },
  };
}
