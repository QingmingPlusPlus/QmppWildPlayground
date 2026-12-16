import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../src/types/plugin";
import {
  formatBytes,
  getCommonMessages,
  ICONS,
  MAX_IMAGE_BYTES,
  openHexRange,
  ZOOM_STEPS,
} from "./common";

type ZoomMode = "fit" | "manual";
type BackdropMode = "checker" | "light" | "dark";

export interface ImageBadge {
  text: string;
  primary?: boolean;
}

export interface ImageSwitcherSpec {
  ariaLabel: string;
  activeIndex: number;
  options: ReadonlyArray<{ label: string; title?: string }>;
  onSelect: (index: number) => void;
}

export interface ImageViewSnapshot {
  blob: Blob;
  blobKey: string;
  fallbackWidth?: number;
  fallbackHeight?: number;
  badges: ImageBadge[];
  hexRange: { start: number; end: number };
  switcher?: ImageSwitcherSpec;
}

export type ImageLoadResult =
  | {
      kind: "ready";
      getSnapshot: (locale: PreviewLocale) => ImageViewSnapshot;
      cleanup?: () => void;
    }
  | { kind: "empty" }
  | {
      kind: "oversize";
      getMetaBadges?: (locale: PreviewLocale) => string[];
      showStructureBtn?: boolean;
      hexRange?: { start: number; end: number };
    }
  | {
      kind: "mismatch";
      expectedHeader: string;
      actualBytesHex: string;
      getReason: (locale: PreviewLocale) => string;
      showStructureBtn?: boolean;
    }
  | { kind: "read-error"; message: string };

export interface ImageViewerPluginConfig {
  rootClass: string;
  formatLabel: string;
  allowPixelation: boolean;
  svgFitMode?: boolean;
  structureViewerId: string;
  getStageAria: (locale: PreviewLocale) => string;
  getStructureBtnLabel: (locale: PreviewLocale) => string;
  getStructureBtnAria: (locale: PreviewLocale) => string;
  showTextButton?: boolean;
  load: (
    ctx: PreviewPluginContext,
    isCancelled: () => boolean,
    notifyUpdate: () => void
  ) => Promise<ImageLoadResult>;
}

export function createImageViewerPlugin(config: ImageViewerPluginConfig): PreviewPluginModule {
  return {
    mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
      let unmounted = false;
      let objectUrl: string | null = null;
      let activeBlobKey: string | null = null;
      let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
      let zoomMode: ZoomMode = "fit";
      let manualZoom = 1;
      let effectiveZoom = 1;
      let backdropMode: BackdropMode = "checker";
      let naturalWidth = 0;
      let naturalHeight = 0;
      let imageReady = false;
      let loadResult: ImageLoadResult | null = null;
      let decodeFailed = false;
      let sessionCleanup: (() => void) | undefined;

      const fileSize = ctx.file.size;
      const getMsgs = () => getCommonMessages(currentLocale);

      function revokeObjectUrl() {
        if (objectUrl !== null) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
        activeBlobKey = null;
      }

      const root = document.createElement("div");
      root.className = `img-viewer-root ${config.rootClass}`;
      root.dataset.theme = ctx.theme.mode;

      // Top toolbar
      const toolbar = document.createElement("div");
      toolbar.className = "image-toolbar";
      toolbar.setAttribute("role", "toolbar");
      toolbar.setAttribute("aria-label", getMsgs().toolbarAria);

      const leftGroup = document.createElement("div");
      leftGroup.className = "image-toolbar-group";

      const modeSeg = document.createElement("div");
      modeSeg.className = "seg-control";
      modeSeg.setAttribute("role", "group");
      modeSeg.setAttribute("aria-label", getMsgs().zoomGroupAria);

      const fitBtn = document.createElement("button");
      fitBtn.type = "button";
      fitBtn.className = "seg-btn";
      fitBtn.textContent = getMsgs().fit;
      fitBtn.title = getMsgs().fitAria;
      fitBtn.setAttribute("aria-label", getMsgs().fitAria);
      fitBtn.setAttribute("aria-pressed", "true");
      fitBtn.disabled = true;

      const actualBtn = document.createElement("button");
      actualBtn.type = "button";
      actualBtn.className = "seg-btn";
      actualBtn.textContent = "1:1";
      actualBtn.title = getMsgs().actualAria;
      actualBtn.setAttribute("aria-label", getMsgs().actualAria);
      actualBtn.setAttribute("aria-pressed", "false");
      actualBtn.disabled = true;

      modeSeg.appendChild(fitBtn);
      modeSeg.appendChild(actualBtn);

      const zoomStepper = document.createElement("div");
      zoomStepper.className = "zoom-stepper";

      const zoomOutBtn = document.createElement("button");
      zoomOutBtn.type = "button";
      zoomOutBtn.className = "zoom-step-btn";
      zoomOutBtn.innerHTML = ICONS.zoomOut;
      zoomOutBtn.title = getMsgs().zoomOutAria;
      zoomOutBtn.setAttribute("aria-label", getMsgs().zoomOutAria);
      zoomOutBtn.disabled = true;

      const zoomReadout = document.createElement("span");
      zoomReadout.className = "zoom-readout";
      zoomReadout.textContent = "—";

      const zoomInBtn = document.createElement("button");
      zoomInBtn.type = "button";
      zoomInBtn.className = "zoom-step-btn";
      zoomInBtn.innerHTML = ICONS.zoomIn;
      zoomInBtn.title = getMsgs().zoomInAria;
      zoomInBtn.setAttribute("aria-label", getMsgs().zoomInAria);
      zoomInBtn.disabled = true;

      zoomStepper.appendChild(zoomOutBtn);
      zoomStepper.appendChild(zoomInBtn);
      zoomStepper.insertBefore(zoomReadout, zoomInBtn);

      const switcherSlot = document.createElement("div");
      switcherSlot.className = "image-switcher-slot";
      switcherSlot.hidden = true;

      leftGroup.appendChild(modeSeg);
      leftGroup.appendChild(zoomStepper);
      leftGroup.appendChild(switcherSlot);

      const rightGroup = document.createElement("div");
      rightGroup.className = "image-toolbar-group";

      const bgSeg = document.createElement("div");
      bgSeg.className = "seg-control";
      bgSeg.setAttribute("role", "group");
      bgSeg.setAttribute("aria-label", getMsgs().backdropGroupAria);

      const bgModes: ReadonlyArray<{
        id: BackdropMode;
        swatchClass: string;
        getAria: () => string;
      }> = [
        { id: "checker", swatchClass: "bg-swatch-checker", getAria: () => getMsgs().bgCheckerAria },
        { id: "light", swatchClass: "bg-swatch-light", getAria: () => getMsgs().bgLightAria },
        { id: "dark", swatchClass: "bg-swatch-dark", getAria: () => getMsgs().bgDarkAria },
      ];

      const bgButtons = bgModes.map((m) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "seg-btn bg-swatch-btn";
        btn.setAttribute("aria-label", m.getAria());
        btn.title = m.getAria();
        btn.setAttribute("aria-pressed", String(backdropMode === m.id));
        const swatch = document.createElement("span");
        swatch.className = `bg-swatch ${m.swatchClass}`;
        swatch.setAttribute("aria-hidden", "true");
        btn.appendChild(swatch);
        btn.addEventListener("click", () => {
          if (backdropMode === m.id) return;
          backdropMode = m.id;
          bgButtons.forEach((b, idx) => {
            b.setAttribute("aria-pressed", String(bgModes[idx].id === backdropMode));
          });
          canvasFrame.dataset.backdrop = backdropMode;
        });
        bgSeg.appendChild(btn);
        return btn;
      });

      rightGroup.appendChild(bgSeg);
      toolbar.appendChild(leftGroup);
      toolbar.appendChild(rightGroup);
      root.appendChild(toolbar);

      // Main stage
      const stage = document.createElement("div");
      stage.className = "image-preview-wrap";
      stage.tabIndex = 0;
      stage.setAttribute("aria-label", config.getStageAria(currentLocale));

      const stageInner = document.createElement("div");
      stageInner.className = "image-stage-inner";
      stageInner.hidden = true;

      const canvasFrame = document.createElement("div");
      canvasFrame.className = "image-canvas-frame";
      canvasFrame.dataset.backdrop = backdropMode;

      const imgEl = document.createElement("img");
      imgEl.alt = ctx.file.name;
      imgEl.decoding = "async";

      canvasFrame.appendChild(imgEl);
      stageInner.appendChild(canvasFrame);

      const stateEl = document.createElement("div");
      stateEl.className = "image-state";

      stage.appendChild(stateEl);
      stage.appendChild(stageInner);
      root.appendChild(stage);

      // Bottom statusbar
      const statusbar = document.createElement("div");
      statusbar.className = "image-statusbar";
      statusbar.setAttribute("aria-label", getMsgs().statusbarAria);

      const metaGroup = document.createElement("div");
      metaGroup.className = "footer-group";

      const statusActions = document.createElement("div");
      statusActions.className = "status-actions";

      const openStructBtn = document.createElement("button");
      openStructBtn.type = "button";
      openStructBtn.className = "btn btn-outline";
      const structBtnLabel = document.createElement("span");
      structBtnLabel.textContent = config.getStructureBtnLabel(currentLocale);
      openStructBtn.innerHTML = ICONS.layers;
      openStructBtn.appendChild(structBtnLabel);
      openStructBtn.title = config.getStructureBtnAria(currentLocale);
      openStructBtn.setAttribute("aria-label", config.getStructureBtnAria(currentLocale));
      openStructBtn.addEventListener("click", () => {
        ctx.actions.openViewer(config.structureViewerId);
      });
      statusActions.appendChild(openStructBtn);

      let openTextBtn: HTMLButtonElement | null = null;
      let textBtnLabel: HTMLSpanElement | null = null;
      if (config.showTextButton) {
        openTextBtn = document.createElement("button");
        openTextBtn.type = "button";
        openTextBtn.className = "btn btn-outline";
        textBtnLabel = document.createElement("span");
        textBtnLabel.textContent = getMsgs().textBtn;
        openTextBtn.innerHTML = ICONS.text;
        openTextBtn.appendChild(textBtnLabel);
        openTextBtn.title = getMsgs().textBtnAria;
        openTextBtn.setAttribute("aria-label", getMsgs().textBtnAria);
        openTextBtn.addEventListener("click", () => {
          ctx.actions.openViewer("text-viewer");
        });
        statusActions.appendChild(openTextBtn);
      }

      const openHexBtn = document.createElement("button");
      openHexBtn.type = "button";
      openHexBtn.className = "btn btn-outline";
      const hexBtnLabel = document.createElement("span");
      hexBtnLabel.textContent = getMsgs().hexBtn;
      openHexBtn.innerHTML = ICONS.hex;
      openHexBtn.appendChild(hexBtnLabel);
      openHexBtn.title = getMsgs().hexBtnAria;
      openHexBtn.setAttribute("aria-label", getMsgs().hexBtnAria);
      openHexBtn.addEventListener("click", () => {
        const snap = getActiveSnapshot();
        if (snap) {
          openHexRange(ctx, snap.hexRange.start, snap.hexRange.end);
        } else {
          const end = fileSize > 0 ? Math.min(15, fileSize - 1) : 0;
          openHexRange(ctx, 0, end);
        }
      });
      statusActions.appendChild(openHexBtn);

      statusbar.appendChild(metaGroup);
      statusbar.appendChild(statusActions);
      root.appendChild(statusbar);
      container.appendChild(root);

      function getActiveSnapshot(): ImageViewSnapshot | null {
        if (loadResult && loadResult.kind === "ready") {
          return loadResult.getSnapshot(currentLocale);
        }
        return null;
      }

      function computeFitScale(): number {
        if (naturalWidth <= 0 || naturalHeight <= 0) return 1;
        if (stage.clientWidth <= 0 || stage.clientHeight <= 0) return 1;
        const availW = Math.max(64, stage.clientWidth - 76);
        const availH = Math.max(64, stage.clientHeight - 76);
        const fitScale = Math.min(availW / naturalWidth, availH / naturalHeight);

        if (config.svgFitMode) {
          return Math.min(1.5, fitScale);
        }

        const maxDim = Math.max(naturalWidth, naturalHeight);
        if (maxDim < 128) {
          const targetCap = Math.min(256, availW, availH);
          const intScale = Math.floor(targetCap / maxDim);
          return Math.max(1, Math.min(intScale, 12, fitScale));
        }

        return Math.min(1, fitScale);
      }

      function applyZoomLayout() {
        if (!imageReady || naturalWidth <= 0 || naturalHeight <= 0) {
          fitBtn.disabled = true;
          actualBtn.disabled = true;
          zoomOutBtn.disabled = true;
          zoomInBtn.disabled = true;
          zoomReadout.textContent = "—";
          return;
        }

        fitBtn.disabled = false;
        actualBtn.disabled = false;
        effectiveZoom = zoomMode === "fit" ? computeFitScale() : manualZoom;

        const displayW = Math.max(1, Math.round(naturalWidth * effectiveZoom));
        const displayH = Math.max(1, Math.round(naturalHeight * effectiveZoom));
        imgEl.style.width = `${displayW}px`;
        imgEl.style.height = `${displayH}px`;

        const shouldPixelate =
          config.allowPixelation &&
          (effectiveZoom >= 2 || (naturalWidth <= 64 && naturalHeight <= 64 && effectiveZoom >= 1));
        imgEl.classList.toggle("is-pixelated", shouldPixelate);

        zoomReadout.textContent = `${Math.max(1, Math.round(effectiveZoom * 100))}%`;
        fitBtn.setAttribute("aria-pressed", String(zoomMode === "fit"));
        actualBtn.setAttribute(
          "aria-pressed",
          String(zoomMode === "manual" && Math.abs(manualZoom - 1) < 0.001)
        );
        zoomOutBtn.disabled = effectiveZoom <= ZOOM_STEPS[0] + 0.001;
        zoomInBtn.disabled = effectiveZoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1] - 0.001;
      }

      function stepZoom(direction: -1 | 1) {
        if (!imageReady) return;
        const base = effectiveZoom;
        let next = base;
        if (direction > 0) {
          next = ZOOM_STEPS.find((s) => s > base + 0.01) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
        } else {
          for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
            if (ZOOM_STEPS[i] < base - 0.01) {
              next = ZOOM_STEPS[i];
              break;
            }
          }
          if (next === base) next = ZOOM_STEPS[0];
        }
        zoomMode = "manual";
        manualZoom = next;
        applyZoomLayout();
      }

      function renderSwitcher(snap: ImageViewSnapshot | null) {
        switcherSlot.innerHTML = "";
        if (!snap || !snap.switcher || snap.switcher.options.length <= 1) {
          switcherSlot.hidden = true;
          return;
        }
        const sw = snap.switcher;
        switcherSlot.hidden = false;
        const seg = document.createElement("div");
        seg.className = "seg-control";
        seg.setAttribute("role", "group");
        seg.setAttribute("aria-label", sw.ariaLabel);

        sw.options.forEach((opt, idx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "seg-btn";
          btn.textContent = opt.label;
          if (opt.title) btn.title = opt.title;
          btn.setAttribute("aria-pressed", String(sw.activeIndex === idx));
          btn.addEventListener("click", () => {
            if (sw.activeIndex === idx) return;
            sw.onSelect(idx);
          });
          seg.appendChild(btn);
        });
        switcherSlot.appendChild(seg);
      }

      function renderMetadataBar(snap: ImageViewSnapshot | null) {
        metaGroup.innerHTML = "";
        if (snap) {
          snap.badges.forEach((b, idx) => {
            const badge = document.createElement("span");
            const isPrimary = b.primary ?? idx === 0;
            badge.className = isPrimary ? "badge badge-mono" : "badge badge-mono badge-outline";
            badge.textContent = b.text;
            metaGroup.appendChild(badge);
          });
        } else {
          const sizeBadge = document.createElement("span");
          sizeBadge.className = "badge badge-mono badge-outline";
          sizeBadge.textContent = formatBytes(fileSize);
          metaGroup.appendChild(sizeBadge);
        }

        const hideStruct =
          loadResult !== null &&
          (loadResult.kind === "empty" ||
            (loadResult.kind === "mismatch" && !loadResult.showStructureBtn));
        openStructBtn.hidden = hideStruct;
      }

      function renderErrorOrLoadingView() {
        const msgs = getMsgs();
        stageInner.hidden = true;
        stateEl.hidden = false;
        stateEl.innerHTML = "";

        if (loadResult === null) {
          stateEl.classList.remove("is-error");
          stateEl.setAttribute("role", "status");
          stateEl.setAttribute("aria-live", "polite");
          const spinner = document.createElement("div");
          spinner.className = "image-spinner";
          spinner.setAttribute("aria-hidden", "true");
          const text = document.createElement("span");
          text.className = "image-state-text";
          text.textContent = msgs.loadingImage;
          stateEl.appendChild(spinner);
          stateEl.appendChild(text);
          renderSwitcher(null);
          renderMetadataBar(null);
          return;
        }

        if (decodeFailed) {
          stateEl.classList.add("is-error");
          stateEl.setAttribute("role", "alert");
          stateEl.removeAttribute("aria-live");

          const iconWrap = document.createElement("div");
          iconWrap.className = "image-state-icon";
          iconWrap.innerHTML = ICONS.alert;
          stateEl.appendChild(iconWrap);

          const text = document.createElement("div");
          text.className = "image-state-text";
          text.textContent = msgs.decodeFailed(config.formatLabel);
          stateEl.appendChild(text);

          const actions = document.createElement("div");
          actions.className = "image-state-actions";

          const structBtn = document.createElement("button");
          structBtn.type = "button";
          structBtn.className = "btn btn-outline";
          structBtn.innerHTML = ICONS.layers;
          const sl = document.createElement("span");
          sl.textContent = config.getStructureBtnLabel(currentLocale);
          structBtn.appendChild(sl);
          structBtn.addEventListener("click", () => {
            ctx.actions.openViewer(config.structureViewerId);
          });
          actions.appendChild(structBtn);

          const hexBtn = document.createElement("button");
          hexBtn.type = "button";
          hexBtn.className = "btn btn-outline";
          hexBtn.innerHTML = ICONS.hex;
          const hl = document.createElement("span");
          hl.textContent = msgs.inspectInHex;
          hexBtn.appendChild(hl);
          hexBtn.addEventListener("click", () => {
            openHexRange(ctx, 0, Math.min(15, Math.max(0, fileSize - 1)));
          });
          actions.appendChild(hexBtn);

          stateEl.appendChild(actions);
          const snap = getActiveSnapshot();
          renderSwitcher(snap);
          renderMetadataBar(snap);
          return;
        }

        stateEl.setAttribute("role", "alert");
        stateEl.removeAttribute("aria-live");
        stateEl.classList.toggle("is-error", loadResult.kind !== "oversize");

        const iconWrap = document.createElement("div");
        iconWrap.className = "image-state-icon";
        iconWrap.innerHTML = loadResult.kind === "oversize" ? ICONS.imageLg : ICONS.alert;
        stateEl.appendChild(iconWrap);

        if (loadResult.kind === "mismatch") {
          const title = document.createElement("div");
          title.className = "image-state-title";
          title.textContent = msgs.formatMismatchTitle(config.formatLabel);
          stateEl.appendChild(title);

          const reason = document.createElement("div");
          reason.className = "image-state-reason";
          reason.textContent = loadResult.getReason(currentLocale);
          stateEl.appendChild(reason);

          const compare = document.createElement("div");
          compare.className = "format-compare";

          const expRow = document.createElement("div");
          expRow.className = "format-compare-row";
          const expLabel = document.createElement("span");
          expLabel.className = "format-compare-label";
          expLabel.textContent = msgs.expectedHeader;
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
          actLabel.textContent = msgs.actualBytes;
          const actVal = document.createElement("span");
          actVal.className = "format-compare-val";
          actVal.textContent = loadResult.actualBytesHex || "(empty)";
          actRow.appendChild(actLabel);
          actRow.appendChild(actVal);
          compare.appendChild(actRow);

          stateEl.appendChild(compare);
        } else {
          const text = document.createElement("div");
          text.className = "image-state-text";
          if (loadResult.kind === "empty") {
            text.textContent = msgs.emptyFile;
          } else if (loadResult.kind === "oversize") {
            text.textContent = msgs.oversize(formatBytes(fileSize), formatBytes(MAX_IMAGE_BYTES));
          } else if (loadResult.kind === "read-error") {
            text.textContent = msgs.readFailed(loadResult.message);
          }
          stateEl.appendChild(text);

          if (loadResult.kind === "oversize" && loadResult.getMetaBadges) {
            const badges = loadResult.getMetaBadges(currentLocale);
            if (badges.length > 0) {
              const metaRow = document.createElement("div");
              metaRow.className = "image-state-meta";
              for (const b of badges) {
                const badge = document.createElement("span");
                badge.className = "badge badge-mono";
                badge.textContent = b;
                metaRow.appendChild(badge);
              }
              stateEl.appendChild(metaRow);
            }
          }
        }

        const actions = document.createElement("div");
        actions.className = "image-state-actions";

        if (
          (loadResult.kind === "oversize" && loadResult.showStructureBtn !== false) ||
          (loadResult.kind === "mismatch" && loadResult.showStructureBtn)
        ) {
          const structBtn = document.createElement("button");
          structBtn.type = "button";
          structBtn.className = "btn btn-outline";
          structBtn.innerHTML = ICONS.layers;
          const sl = document.createElement("span");
          sl.textContent = config.getStructureBtnLabel(currentLocale);
          structBtn.appendChild(sl);
          structBtn.addEventListener("click", () => {
            ctx.actions.openViewer(config.structureViewerId);
          });
          actions.appendChild(structBtn);
        }

        if (config.showTextButton && loadResult.kind === "mismatch") {
          const textBtn = document.createElement("button");
          textBtn.type = "button";
          textBtn.className = "btn btn-outline";
          textBtn.innerHTML = ICONS.text;
          const tl = document.createElement("span");
          tl.textContent = msgs.textBtn;
          textBtn.appendChild(tl);
          textBtn.addEventListener("click", () => {
            ctx.actions.openViewer("text-viewer");
          });
          actions.appendChild(textBtn);
        }

        const hexBtn = document.createElement("button");
        hexBtn.type = "button";
        hexBtn.className = "btn btn-outline";
        hexBtn.innerHTML = ICONS.hex;
        const hl = document.createElement("span");
        hl.textContent = msgs.inspectInHex;
        hexBtn.appendChild(hl);
        hexBtn.addEventListener("click", () => {
          const range =
            loadResult && loadResult.kind === "oversize" && loadResult.hexRange
              ? loadResult.hexRange
              : { start: 0, end: Math.min(15, Math.max(0, fileSize - 1)) };
          openHexRange(ctx, range.start, range.end);
        });
        actions.appendChild(hexBtn);

        stateEl.appendChild(actions);
        renderSwitcher(null);
        renderMetadataBar(null);
      }

      function syncView() {
        if (unmounted) return;
        if (!loadResult || loadResult.kind !== "ready" || decodeFailed) {
          applyZoomLayout();
          renderErrorOrLoadingView();
          return;
        }

        const snap = loadResult.getSnapshot(currentLocale);
        renderSwitcher(snap);
        renderMetadataBar(snap);

        if (snap.blobKey !== activeBlobKey) {
          imageReady = false;
          decodeFailed = false;
          naturalWidth = snap.fallbackWidth ?? 0;
          naturalHeight = snap.fallbackHeight ?? 0;

          const url = URL.createObjectURL(snap.blob);
          if (unmounted) {
            URL.revokeObjectURL(url);
            return;
          }
          revokeObjectUrl();
          objectUrl = url;
          activeBlobKey = snap.blobKey;

          stateEl.hidden = true;
          stageInner.hidden = false;
          imgEl.src = url;

          if (naturalWidth > 0 && naturalHeight > 0) {
            imageReady = true;
            applyZoomLayout();
          }
        } else if (imageReady) {
          stateEl.hidden = true;
          stageInner.hidden = false;
          applyZoomLayout();
        }
      }

      // Event handlers
      const onFitClick = () => {
        if (!imageReady) return;
        zoomMode = "fit";
        applyZoomLayout();
      };

      const onActualClick = () => {
        if (!imageReady) return;
        zoomMode = "manual";
        manualZoom = 1;
        applyZoomLayout();
      };

      const onZoomOutClick = () => stepZoom(-1);
      const onZoomInClick = () => stepZoom(1);

      const onImgDblClick = () => {
        if (!imageReady) return;
        if (zoomMode === "fit") {
          zoomMode = "manual";
          manualZoom = 1;
        } else {
          zoomMode = "fit";
        }
        applyZoomLayout();
      };

      const onStageWheel = (e: WheelEvent) => {
        if (!imageReady || !(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        stepZoom(e.deltaY < 0 ? 1 : -1);
      };

      const onStageKeyDown = (e: KeyboardEvent) => {
        if (!imageReady) return;
        if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          stepZoom(1);
        } else if (e.key === "-") {
          e.preventDefault();
          stepZoom(-1);
        } else if (e.key === "0") {
          e.preventDefault();
          zoomMode = "fit";
          applyZoomLayout();
        } else if (e.key === "1") {
          e.preventDefault();
          zoomMode = "manual";
          manualZoom = 1;
          applyZoomLayout();
        }
      };

      const onImgLoad = () => {
        if (unmounted) return;
        const snap = getActiveSnapshot();
        naturalWidth = imgEl.naturalWidth || snap?.fallbackWidth || 160;
        naturalHeight = imgEl.naturalHeight || snap?.fallbackHeight || 160;
        imageReady = true;
        decodeFailed = false;
        stateEl.hidden = true;
        stageInner.hidden = false;
        applyZoomLayout();
      };

      const onImgError = () => {
        if (unmounted) return;
        imageReady = false;
        decodeFailed = true;
        revokeObjectUrl();
        renderErrorOrLoadingView();
      };

      fitBtn.addEventListener("click", onFitClick);
      actualBtn.addEventListener("click", onActualClick);
      zoomOutBtn.addEventListener("click", onZoomOutClick);
      zoomInBtn.addEventListener("click", onZoomInClick);
      imgEl.addEventListener("dblclick", onImgDblClick);
      imgEl.addEventListener("load", onImgLoad);
      imgEl.addEventListener("error", onImgError);
      stage.addEventListener("wheel", onStageWheel, { passive: false });
      stage.addEventListener("keydown", onStageKeyDown);

      const resizeObserver = new ResizeObserver(() => {
        if (!unmounted && imageReady && zoomMode === "fit") {
          applyZoomLayout();
        }
      });
      resizeObserver.observe(stage);

      const removeThemeListener = ctx.theme.onChange(({ mode }) => {
        if (!unmounted) {
          root.dataset.theme = mode;
        }
      });

      const removeLocaleListener = ctx.locale?.onChange((nextLocale) => {
        if (unmounted) return;
        currentLocale = nextLocale;
        const msgs = getMsgs();
        toolbar.setAttribute("aria-label", msgs.toolbarAria);
        modeSeg.setAttribute("aria-label", msgs.zoomGroupAria);
        fitBtn.textContent = msgs.fit;
        fitBtn.title = msgs.fitAria;
        fitBtn.setAttribute("aria-label", msgs.fitAria);
        actualBtn.title = msgs.actualAria;
        actualBtn.setAttribute("aria-label", msgs.actualAria);
        zoomOutBtn.title = msgs.zoomOutAria;
        zoomOutBtn.setAttribute("aria-label", msgs.zoomOutAria);
        zoomInBtn.title = msgs.zoomInAria;
        zoomInBtn.setAttribute("aria-label", msgs.zoomInAria);
        bgSeg.setAttribute("aria-label", msgs.backdropGroupAria);
        bgButtons.forEach((b, idx) => {
          const aria = bgModes[idx].getAria();
          b.setAttribute("aria-label", aria);
          b.title = aria;
        });
        stage.setAttribute("aria-label", config.getStageAria(currentLocale));
        statusbar.setAttribute("aria-label", msgs.statusbarAria);
        structBtnLabel.textContent = config.getStructureBtnLabel(currentLocale);
        openStructBtn.title = config.getStructureBtnAria(currentLocale);
        openStructBtn.setAttribute("aria-label", config.getStructureBtnAria(currentLocale));
        if (openTextBtn && textBtnLabel) {
          textBtnLabel.textContent = msgs.textBtn;
          openTextBtn.title = msgs.textBtnAria;
          openTextBtn.setAttribute("aria-label", msgs.textBtnAria);
        }
        hexBtnLabel.textContent = msgs.hexBtn;
        openHexBtn.title = msgs.hexBtnAria;
        openHexBtn.setAttribute("aria-label", msgs.hexBtnAria);
        syncView();
      });

      // Initial loading paint
      renderErrorOrLoadingView();

      void config
        .load(
          ctx,
          () => unmounted,
          () => {
            decodeFailed = false;
            syncView();
          }
        )
        .then((res) => {
          if (unmounted) {
            if (res.kind === "ready" && res.cleanup) res.cleanup();
            return;
          }
          loadResult = res;
          if (res.kind === "ready") {
            sessionCleanup = res.cleanup;
          }
          syncView();
        })
        .catch((err) => {
          if (unmounted) return;
          loadResult = {
            kind: "read-error",
            message: err instanceof Error ? err.message : String(err),
          };
          syncView();
        });

      return () => {
        unmounted = true;
        removeThemeListener();
        if (removeLocaleListener) removeLocaleListener();
        resizeObserver.disconnect();
        fitBtn.removeEventListener("click", onFitClick);
        actualBtn.removeEventListener("click", onActualClick);
        zoomOutBtn.removeEventListener("click", onZoomOutClick);
        zoomInBtn.removeEventListener("click", onZoomInClick);
        imgEl.removeEventListener("dblclick", onImgDblClick);
        imgEl.removeEventListener("load", onImgLoad);
        imgEl.removeEventListener("error", onImgError);
        stage.removeEventListener("wheel", onStageWheel);
        stage.removeEventListener("keydown", onStageKeyDown);
        imgEl.removeAttribute("src");
        revokeObjectUrl();
        if (sessionCleanup) {
          sessionCleanup();
          sessionCleanup = undefined;
        }
        root.remove();
      };
    },
  };
}
