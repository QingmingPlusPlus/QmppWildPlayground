import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../src/types/plugin";
import {
  concatSlices,
  formatBytes,
  formatHexBytes,
  MAX_IMAGE_BYTES,
  MAX_SLICE_BYTES,
  toBlobPart,
  type ReadSliceFn,
} from "./utils";

const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16] as const;

type ZoomMode = "fit" | "manual";
type BackdropMode = "checker" | "light" | "dark";
type ViewerStateKind =
  | "loading"
  | "ready"
  | "empty"
  | "oversize"
  | "invalid-sig"
  | "decode-error"
  | "read-error";

export interface ImageBadgeItem {
  text: string;
  primary?: boolean;
}

export interface FormatImageLabels {
  stageAria: string;
  structureBtn: string;
  structureBtnAria: string;
  invalidSignature: string;
  decodeFailed: string;
}

export interface RasterImagePluginConfig<TMeta> {
  formatName: string;
  mime: string;
  rootClass: string;
  structureViewerId: string;
  expectedSignatureText: string;
  signatureEndOffset: number;
  minSignatureBytes: number;
  hasValidSignature(head: Uint8Array): boolean;
  extractMeta(
    fileSize: number,
    readSlice: ReadSliceFn,
    isCancelled: () => boolean
  ): Promise<TMeta | null>;
  formatBadges(
    meta: TMeta | null,
    naturalWidth: number,
    naturalHeight: number,
    fileSize: number,
    locale: PreviewLocale
  ): ImageBadgeItem[];
  getFormatLabels(locale: PreviewLocale): FormatImageLabels;
}

interface CommonImageI18n {
  toolbarAria: string;
  statusbarAria: string;
  zoomGroupAria: string;
  fit: string;
  fitAria: string;
  actualAria: string;
  zoomOutAria: string;
  zoomInAria: string;
  backdropGroupAria: string;
  bgCheckerAria: string;
  bgLightAria: string;
  bgDarkAria: string;
  hexBtn: string;
  hexBtnAria: string;
  loading: string;
  oversize: (sizeLabel: string, limitLabel: string) => string;
  emptyFile: string;
  expectedHeaderLabel: string;
  actualBytesLabel: string;
  readFailed: (msg: string) => string;
}

const COMMON_I18N: Record<PreviewLocale, CommonImageI18n> = {
  en: {
    toolbarAria: "Image preview controls",
    statusbarAria: "Image metadata",
    zoomGroupAria: "Zoom mode",
    fit: "Fit",
    fitAria: "Fit image to view",
    actualAria: "Actual size (100%)",
    zoomOutAria: "Zoom out",
    zoomInAria: "Zoom in",
    backdropGroupAria: "Stage background",
    bgCheckerAria: "Checkerboard transparency background",
    bgLightAria: "Light solid background",
    bgDarkAria: "Dark solid background",
    hexBtn: "Hex",
    hexBtnAria: "Inspect in Hex",
    loading: "Loading image…",
    oversize: (sizeLabel, limitLabel) =>
      `Image exceeds ${limitLabel} preview limit (${sizeLabel})`,
    emptyFile: "Empty file (0 B)",
    expectedHeaderLabel: "Expected Header",
    actualBytesLabel: "Actual Leading Bytes",
    readFailed: (msg) => `Failed to read file: ${msg}`,
  },
  "zh-CN": {
    toolbarAria: "图像预览控制栏",
    statusbarAria: "图像元数据",
    zoomGroupAria: "缩放模式",
    fit: "适应",
    fitAria: "适应窗口大小",
    actualAria: "原始大小 (100%)",
    zoomOutAria: "缩小",
    zoomInAria: "放大",
    backdropGroupAria: "背景样式",
    bgCheckerAria: "棋盘格透明背景",
    bgLightAria: "浅色纯色背景",
    bgDarkAria: "深色纯色背景",
    hexBtn: "Hex",
    hexBtnAria: "在 Hex 中查看",
    loading: "正在加载图像…",
    oversize: (sizeLabel, limitLabel) =>
      `图像超过 ${limitLabel} 预览上限 (${sizeLabel})`,
    emptyFile: "空文件 (0 B)",
    expectedHeaderLabel: "期望文件头",
    actualBytesLabel: "实际起始字节",
    readFailed: (msg) => `读取文件失败: ${msg}`,
  },
  "zh-TW": {
    toolbarAria: "影像預覽控制列",
    statusbarAria: "影像中繼資料",
    zoomGroupAria: "縮放模式",
    fit: "適應",
    fitAria: "適應視窗大小",
    actualAria: "原始大小 (100%)",
    zoomOutAria: "縮小",
    zoomInAria: "放大",
    backdropGroupAria: "背景樣式",
    bgCheckerAria: "棋盤格透明背景",
    bgLightAria: "淺色純色背景",
    bgDarkAria: "深色純色背景",
    hexBtn: "Hex",
    hexBtnAria: "在 Hex 中檢視",
    loading: "正在載入影像…",
    oversize: (sizeLabel, limitLabel) =>
      `影像超過 ${limitLabel} 預覽上限 (${sizeLabel})`,
    emptyFile: "空檔案 (0 B)",
    expectedHeaderLabel: "預期檔案頭",
    actualBytesLabel: "實際起始位元組",
    readFailed: (msg) => `讀取檔案失敗: ${msg}`,
  },
};

const ZOOM_OUT_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" x2="19" y1="12" y2="12"/></svg>`;
const ZOOM_IN_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/></svg>`;
const LAYERS_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;
const HEX_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>`;
const ALERT_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`;
const IMAGE_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`;

function createSliceMemoryReader(slices: Uint8Array[], totalBytes: number): ReadSliceFn {
  const starts: number[] = [];
  let acc = 0;
  for (const s of slices) {
    starts.push(acc);
    acc += s.byteLength;
  }

  return async (offset: number, length: number): Promise<Uint8Array> => {
    if (offset < 0 || offset >= totalBytes || length <= 0) {
      return new Uint8Array(0);
    }
    const len = Math.min(length, totalBytes - offset);
    // Find starting slice via binary search
    let lo = 0;
    let hi = slices.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }

    const firstSlice = slices[lo];
    const localStart = offset - starts[lo];
    if (localStart + len <= firstSlice.byteLength) {
      return firstSlice.subarray(localStart, localStart + len);
    }

    const out = new Uint8Array(len);
    let written = 0;
    let idx = lo;
    let pos = localStart;
    while (written < len && idx < slices.length) {
      const s = slices[idx];
      const avail = s.byteLength - pos;
      const take = Math.min(avail, len - written);
      out.set(s.subarray(pos, pos + take), written);
      written += take;
      idx++;
      pos = 0;
    }
    return written === len ? out : out.subarray(0, written);
  };
}

export function createRasterImagePlugin<TMeta>(
  config: RasterImagePluginConfig<TMeta>
): PreviewPluginModule {
  return {
    mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
      let unmounted = false;
      let objectUrl: string | null = null;
      let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
      let zoomMode: ZoomMode = "fit";
      let manualZoom = 1;
      let effectiveZoom = 1;
      let backdropMode: BackdropMode = "checker";
      let metaInfo: TMeta | null = null;
      let naturalWidth = 0;
      let naturalHeight = 0;
      let imageReady = false;
      let currentStateKind: ViewerStateKind = "loading";
      let readErrorMessage = "";
      let foundHeadBytes: Uint8Array = new Uint8Array(0);

      const getCommon = () => COMMON_I18N[currentLocale] ?? COMMON_I18N.en;
      const getFmt = () => config.getFormatLabels(currentLocale);
      const fileSize = ctx.file.size;

      function revokeObjectUrl() {
        if (objectUrl !== null) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
      }

      function openHexHeader() {
        const end =
          fileSize > 0
            ? Math.min(config.signatureEndOffset, fileSize - 1)
            : 0;
        ctx.actions.openViewer("hex-viewer", { start: 0, end });
      }

      const root = document.createElement("div");
      root.className = `raster-image-root ${config.rootClass}`;
      root.dataset.theme = ctx.theme.mode;

      // Top compact toolbar
      const toolbar = document.createElement("div");
      toolbar.className = "image-toolbar";
      toolbar.setAttribute("role", "toolbar");
      toolbar.setAttribute("aria-label", getCommon().toolbarAria);

      const leftGroup = document.createElement("div");
      leftGroup.className = "image-toolbar-group";

      const modeSeg = document.createElement("div");
      modeSeg.className = "seg-control";
      modeSeg.setAttribute("role", "group");
      modeSeg.setAttribute("aria-label", getCommon().zoomGroupAria);

      const fitBtn = document.createElement("button");
      fitBtn.type = "button";
      fitBtn.className = "seg-btn";
      fitBtn.textContent = getCommon().fit;
      fitBtn.title = getCommon().fitAria;
      fitBtn.setAttribute("aria-label", getCommon().fitAria);
      fitBtn.setAttribute("aria-pressed", "true");
      fitBtn.disabled = true;

      const actualBtn = document.createElement("button");
      actualBtn.type = "button";
      actualBtn.className = "seg-btn";
      actualBtn.textContent = "1:1";
      actualBtn.title = getCommon().actualAria;
      actualBtn.setAttribute("aria-label", getCommon().actualAria);
      actualBtn.setAttribute("aria-pressed", "false");
      actualBtn.disabled = true;

      modeSeg.appendChild(fitBtn);
      modeSeg.appendChild(actualBtn);

      const zoomStepper = document.createElement("div");
      zoomStepper.className = "zoom-stepper";

      const zoomOutBtn = document.createElement("button");
      zoomOutBtn.type = "button";
      zoomOutBtn.className = "zoom-step-btn";
      zoomOutBtn.innerHTML = ZOOM_OUT_ICON;
      zoomOutBtn.title = getCommon().zoomOutAria;
      zoomOutBtn.setAttribute("aria-label", getCommon().zoomOutAria);
      zoomOutBtn.disabled = true;

      const zoomReadout = document.createElement("span");
      zoomReadout.className = "zoom-readout";
      zoomReadout.textContent = "—";

      const zoomInBtn = document.createElement("button");
      zoomInBtn.type = "button";
      zoomInBtn.className = "zoom-step-btn";
      zoomInBtn.innerHTML = ZOOM_IN_ICON;
      zoomInBtn.title = getCommon().zoomInAria;
      zoomInBtn.setAttribute("aria-label", getCommon().zoomInAria);
      zoomInBtn.disabled = true;

      zoomStepper.appendChild(zoomOutBtn);
      zoomStepper.appendChild(zoomReadout);
      zoomStepper.appendChild(zoomInBtn);

      leftGroup.appendChild(modeSeg);
      leftGroup.appendChild(zoomStepper);

      const rightGroup = document.createElement("div");
      rightGroup.className = "image-toolbar-group";

      const bgSeg = document.createElement("div");
      bgSeg.className = "seg-control";
      bgSeg.setAttribute("role", "group");
      bgSeg.setAttribute("aria-label", getCommon().backdropGroupAria);

      const bgModes: ReadonlyArray<{
        id: BackdropMode;
        swatchClass: string;
        getAria: () => string;
      }> = [
        { id: "checker", swatchClass: "bg-swatch-checker", getAria: () => getCommon().bgCheckerAria },
        { id: "light", swatchClass: "bg-swatch-light", getAria: () => getCommon().bgLightAria },
        { id: "dark", swatchClass: "bg-swatch-dark", getAria: () => getCommon().bgDarkAria },
      ];

      const bgClickHandlers: Array<() => void> = [];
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
        const handler = () => {
          if (backdropMode === m.id) return;
          backdropMode = m.id;
          bgButtons.forEach((b, idx) => {
            b.setAttribute("aria-pressed", String(bgModes[idx].id === backdropMode));
          });
          canvasFrame.dataset.backdrop = backdropMode;
        };
        bgClickHandlers.push(handler);
        btn.addEventListener("click", handler);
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
      stage.setAttribute("aria-label", getFmt().stageAria);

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

      // Bottom metadata bar
      const statusbar = document.createElement("div");
      statusbar.className = "image-statusbar";
      statusbar.setAttribute("aria-label", getCommon().statusbarAria);

      const metaGroup = document.createElement("div");
      metaGroup.className = "footer-group";

      const statusActions = document.createElement("div");
      statusActions.className = "status-actions";

      const openStructBtn = document.createElement("button");
      openStructBtn.type = "button";
      openStructBtn.className = "btn btn-outline";
      const structBtnLabel = document.createElement("span");
      structBtnLabel.textContent = getFmt().structureBtn;
      openStructBtn.innerHTML = LAYERS_ICON;
      openStructBtn.appendChild(structBtnLabel);
      openStructBtn.title = getFmt().structureBtnAria;
      openStructBtn.setAttribute("aria-label", getFmt().structureBtnAria);
      const onOpenStructClick = () => {
        ctx.actions.openViewer(config.structureViewerId);
      };
      openStructBtn.addEventListener("click", onOpenStructClick);

      const openHexBtn = document.createElement("button");
      openHexBtn.type = "button";
      openHexBtn.className = "btn btn-outline";
      const hexBtnLabel = document.createElement("span");
      hexBtnLabel.textContent = getCommon().hexBtn;
      openHexBtn.innerHTML = HEX_ICON;
      openHexBtn.appendChild(hexBtnLabel);
      openHexBtn.title = getCommon().hexBtnAria;
      openHexBtn.setAttribute("aria-label", getCommon().hexBtnAria);
      openHexBtn.addEventListener("click", openHexHeader);

      statusActions.appendChild(openStructBtn);
      statusActions.appendChild(openHexBtn);

      statusbar.appendChild(metaGroup);
      statusbar.appendChild(statusActions);
      root.appendChild(statusbar);

      container.appendChild(root);

      function computeFitScale(): number {
        if (naturalWidth <= 0 || naturalHeight <= 0) return 1;
        if (stage.clientWidth <= 0 || stage.clientHeight <= 0) return 1;
        const availW = Math.max(64, stage.clientWidth - 76);
        const availH = Math.max(64, stage.clientHeight - 76);
        const fitScale = Math.min(availW / naturalWidth, availH / naturalHeight);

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
          effectiveZoom >= 2 ||
          (naturalWidth <= 64 && naturalHeight <= 64 && effectiveZoom >= 1);
        imgEl.classList.toggle("is-pixelated", shouldPixelate);

        const pct = Math.max(1, Math.round(effectiveZoom * 100));
        zoomReadout.textContent = `${pct}%`;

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
        let next: number = base;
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

      function renderMetadataBar() {
        metaGroup.innerHTML = "";

        const badges = config.formatBadges(
          metaInfo,
          naturalWidth,
          naturalHeight,
          fileSize,
          currentLocale
        );

        for (let i = 0; i < badges.length; i++) {
          const item = badges[i];
          const el = document.createElement("span");
          el.className =
            item.primary || (i === 0 && item.primary !== false)
              ? "badge badge-mono"
              : "badge badge-mono badge-outline";
          el.textContent = item.text;
          metaGroup.appendChild(el);
        }

        openStructBtn.hidden =
          currentStateKind === "empty" || currentStateKind === "invalid-sig";
      }

      function renderStateView() {
        const common = getCommon();
        const fmt = getFmt();

        if (currentStateKind === "ready") {
          stateEl.hidden = true;
          stageInner.hidden = false;
          applyZoomLayout();
          renderMetadataBar();
          return;
        }

        stageInner.hidden = true;
        stateEl.hidden = false;
        stateEl.innerHTML = "";
        stateEl.classList.toggle(
          "is-error",
          currentStateKind === "empty" ||
            currentStateKind === "invalid-sig" ||
            currentStateKind === "decode-error" ||
            currentStateKind === "read-error"
        );

        if (currentStateKind === "loading") {
          stateEl.setAttribute("role", "status");
          stateEl.setAttribute("aria-live", "polite");
          const spinner = document.createElement("div");
          spinner.className = "image-spinner";
          spinner.setAttribute("aria-hidden", "true");
          const text = document.createElement("span");
          text.className = "image-state-text";
          text.textContent = common.loading;
          stateEl.appendChild(spinner);
          stateEl.appendChild(text);
          renderMetadataBar();
          return;
        }

        stateEl.setAttribute("role", "alert");
        stateEl.removeAttribute("aria-live");

        const iconWrap = document.createElement("div");
        iconWrap.className = "image-state-icon";
        iconWrap.innerHTML =
          currentStateKind === "oversize" ? IMAGE_ICON : ALERT_ICON;
        stateEl.appendChild(iconWrap);

        const text = document.createElement("div");
        text.className = "image-state-text";
        if (currentStateKind === "empty") {
          text.textContent = common.emptyFile;
        } else if (currentStateKind === "oversize") {
          text.textContent = common.oversize(
            formatBytes(fileSize),
            formatBytes(MAX_IMAGE_BYTES)
          );
        } else if (currentStateKind === "invalid-sig") {
          text.textContent = fmt.invalidSignature;
        } else if (currentStateKind === "decode-error") {
          text.textContent = fmt.decodeFailed;
        } else {
          text.textContent = common.readFailed(readErrorMessage);
        }
        stateEl.appendChild(text);

        if (currentStateKind === "invalid-sig") {
          const compare = document.createElement("div");
          compare.className = "image-state-compare";

          const expRow = document.createElement("div");
          expRow.className = "image-state-compare-row";
          const expLbl = document.createElement("span");
          expLbl.className = "image-state-compare-label";
          expLbl.textContent = common.expectedHeaderLabel;
          const expVal = document.createElement("span");
          expVal.className = "image-state-compare-val";
          expVal.textContent = config.expectedSignatureText;
          expRow.appendChild(expLbl);
          expRow.appendChild(expVal);
          compare.appendChild(expRow);

          if (foundHeadBytes.length > 0) {
            const actRow = document.createElement("div");
            actRow.className = "image-state-compare-row";
            const actLbl = document.createElement("span");
            actLbl.className = "image-state-compare-label";
            actLbl.textContent = common.actualBytesLabel;
            const actVal = document.createElement("span");
            actVal.className = "image-state-compare-val";
            actVal.textContent = formatHexBytes(foundHeadBytes, 12);
            actRow.appendChild(actLbl);
            actRow.appendChild(actVal);
            compare.appendChild(actRow);
          }

          stateEl.appendChild(compare);
        } else if (metaInfo !== null) {
          const badges = config.formatBadges(metaInfo, 0, 0, fileSize, currentLocale);
          if (badges.length > 0) {
            const metaRow = document.createElement("div");
            metaRow.className = "image-state-meta";
            for (const b of badges.slice(0, 3)) {
              const badge = document.createElement("span");
              badge.className = "badge badge-mono";
              badge.textContent = b.text;
              metaRow.appendChild(badge);
            }
            stateEl.appendChild(metaRow);
          }
        }

        const actions = document.createElement("div");
        actions.className = "image-state-actions";

        if (
          currentStateKind === "oversize" ||
          currentStateKind === "decode-error"
        ) {
          const structAction = document.createElement("button");
          structAction.type = "button";
          structAction.className = "btn btn-outline";
          structAction.innerHTML = LAYERS_ICON;
          const lbl = document.createElement("span");
          lbl.textContent = fmt.structureBtn;
          structAction.appendChild(lbl);
          structAction.addEventListener("click", onOpenStructClick);
          actions.appendChild(structAction);
        }

        const hexAction = document.createElement("button");
        hexAction.type = "button";
        hexAction.className = "btn btn-outline";
        hexAction.innerHTML = HEX_ICON;
        const hexLbl = document.createElement("span");
        hexLbl.textContent = common.hexBtnAria;
        hexAction.appendChild(hexLbl);
        hexAction.addEventListener("click", openHexHeader);
        actions.appendChild(hexAction);

        stateEl.appendChild(actions);
        renderMetadataBar();
      }

      // Control event handlers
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
        naturalWidth = imgEl.naturalWidth;
        naturalHeight = imgEl.naturalHeight;
        imageReady = true;
        currentStateKind = "ready";
        renderStateView();
      };

      const onImgError = () => {
        if (unmounted) return;
        imageReady = false;
        currentStateKind = "decode-error";
        revokeObjectUrl();
        renderStateView();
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
        const common = getCommon();
        const fmt = getFmt();
        toolbar.setAttribute("aria-label", common.toolbarAria);
        modeSeg.setAttribute("aria-label", common.zoomGroupAria);
        fitBtn.textContent = common.fit;
        fitBtn.title = common.fitAria;
        fitBtn.setAttribute("aria-label", common.fitAria);
        actualBtn.title = common.actualAria;
        actualBtn.setAttribute("aria-label", common.actualAria);
        zoomOutBtn.title = common.zoomOutAria;
        zoomOutBtn.setAttribute("aria-label", common.zoomOutAria);
        zoomInBtn.title = common.zoomInAria;
        zoomInBtn.setAttribute("aria-label", common.zoomInAria);
        bgSeg.setAttribute("aria-label", common.backdropGroupAria);
        bgButtons.forEach((b, idx) => {
          const aria = bgModes[idx].getAria();
          b.setAttribute("aria-label", aria);
          b.title = aria;
        });
        stage.setAttribute("aria-label", fmt.stageAria);
        statusbar.setAttribute("aria-label", common.statusbarAria);
        structBtnLabel.textContent = fmt.structureBtn;
        openStructBtn.title = fmt.structureBtnAria;
        openStructBtn.setAttribute("aria-label", fmt.structureBtnAria);
        hexBtnLabel.textContent = common.hexBtn;
        openHexBtn.title = common.hexBtnAria;
        openHexBtn.setAttribute("aria-label", common.hexBtnAria);
        renderStateView();
      });

      async function loadImage() {
        renderStateView();

        if (fileSize <= 0) {
          currentStateKind = "empty";
          renderStateView();
          return;
        }

        if (fileSize > MAX_IMAGE_BYTES) {
          try {
            const headLen = Math.min(Math.max(32, config.minSignatureBytes), fileSize);
            const head = await ctx.file.readSlice(0, headLen);
            if (unmounted) return;
            foundHeadBytes = head;
            if (!config.hasValidSignature(head)) {
              currentStateKind = "invalid-sig";
              renderStateView();
              return;
            }
            metaInfo = await config.extractMeta(fileSize, ctx.file.readSlice, () => unmounted);
            if (unmounted) return;
            currentStateKind = "oversize";
            renderStateView();
          } catch (err) {
            if (unmounted) return;
            readErrorMessage = err instanceof Error ? err.message : String(err);
            currentStateKind = "read-error";
            renderStateView();
          }
          return;
        }

        try {
          const slices: Uint8Array[] = [];
          const blobParts: BlobPart[] = [];
          let offset = 0;
          let signatureChecked = false;

          while (offset < fileSize) {
            const reqLen = Math.min(MAX_SLICE_BYTES, fileSize - offset);
            const slice = await ctx.file.readSlice(offset, reqLen);
            if (unmounted) return;
            if (slice.byteLength === 0) break;

            slices.push(slice);
            blobParts.push(toBlobPart(slice));
            offset += slice.byteLength;

            if (!signatureChecked && offset >= config.minSignatureBytes) {
              const head = concatSlices(slices, Math.max(16, config.minSignatureBytes));
              foundHeadBytes = head;
              if (!config.hasValidSignature(head)) {
                currentStateKind = "invalid-sig";
                renderStateView();
                return;
              }
              signatureChecked = true;
            }
          }

          if (unmounted) return;

          if (offset === 0) {
            currentStateKind = "empty";
            renderStateView();
            return;
          }

          if (!signatureChecked) {
            foundHeadBytes = concatSlices(slices, 16);
            currentStateKind = "invalid-sig";
            renderStateView();
            return;
          }

          // Extract format metadata from in-memory slices (zero extra IPC reads)
          const memReader = createSliceMemoryReader(slices, offset);
          metaInfo = await config.extractMeta(offset, memReader, () => unmounted);
          if (unmounted) return;
          renderMetadataBar();

          const blob = new Blob(blobParts, { type: config.mime });
          const url = URL.createObjectURL(blob);
          if (unmounted) {
            URL.revokeObjectURL(url);
            return;
          }

          revokeObjectUrl();
          objectUrl = url;
          imgEl.src = url;
        } catch (err) {
          if (unmounted) return;
          readErrorMessage = err instanceof Error ? err.message : String(err);
          currentStateKind = "read-error";
          renderStateView();
        }
      }

      void loadImage();

      return () => {
        unmounted = true;
        removeThemeListener();
        if (removeLocaleListener) removeLocaleListener();
        resizeObserver.disconnect();
        fitBtn.removeEventListener("click", onFitClick);
        actualBtn.removeEventListener("click", onActualClick);
        zoomOutBtn.removeEventListener("click", onZoomOutClick);
        zoomInBtn.removeEventListener("click", onZoomInClick);
        bgButtons.forEach((btn, idx) => btn.removeEventListener("click", bgClickHandlers[idx]));
        openStructBtn.removeEventListener("click", onOpenStructClick);
        openHexBtn.removeEventListener("click", openHexHeader);
        imgEl.removeEventListener("dblclick", onImgDblClick);
        imgEl.removeEventListener("load", onImgLoad);
        imgEl.removeEventListener("error", onImgError);
        stage.removeEventListener("wheel", onStageWheel);
        stage.removeEventListener("keydown", onStageKeyDown);
        imgEl.removeAttribute("src");
        revokeObjectUrl();
        root.remove();
      };
    },
  };
}
