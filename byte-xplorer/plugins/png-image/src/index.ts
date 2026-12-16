import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";

const MAX_SLICE_BYTES = 4 * 1024 * 1024; // 4 MB host slice ceiling
const MAX_IMAGE_BYTES = 64 * 1024 * 1024; // 64 MB safe image preview ceiling
const MAX_CHUNK_WALK = 100_000;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16] as const;

type ZoomMode = "fit" | "manual";
type BackdropMode = "checker" | "light" | "dark";

interface PngIhdrInfo {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  interlace: number;
}

interface ImageI18n {
  toolbarAria: string;
  stageAria: string;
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
  chunksBtn: string;
  chunksBtnAria: string;
  hexBtn: string;
  hexBtnAria: string;
  chunksCount: (n: number) => string;
  loading: string;
  oversize: (sizeLabel: string, limitLabel: string) => string;
  emptyFile: string;
  invalidSignature: string;
  decodeFailed: string;
  readFailed: (msg: string) => string;
}

const IMAGE_I18N: Record<PreviewLocale, ImageI18n> = {
  en: {
    toolbarAria: "Image preview controls",
    stageAria: "PNG image preview",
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
    chunksBtn: "Chunks",
    chunksBtnAria: "Inspect PNG chunks",
    hexBtn: "Hex",
    hexBtnAria: "Inspect in Hex",
    chunksCount: (n) => (n === 1 ? "1 Chunk" : `${n} Chunks`),
    loading: "Loading image…",
    oversize: (sizeLabel, limitLabel) =>
      `Image exceeds ${limitLabel} preview limit (${sizeLabel})`,
    emptyFile: "Empty file (0 B)",
    invalidSignature: "Not a valid PNG signature",
    decodeFailed: "Failed to decode PNG image",
    readFailed: (msg) => `Failed to read file: ${msg}`,
  },
  "zh-CN": {
    toolbarAria: "图像预览控制栏",
    stageAria: "PNG 图像预览",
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
    chunksBtn: "区块",
    chunksBtnAria: "查看 PNG 区块结构",
    hexBtn: "Hex",
    hexBtnAria: "在 Hex 中查看",
    chunksCount: (n) => `${n} 个区块`,
    loading: "正在加载图像…",
    oversize: (sizeLabel, limitLabel) =>
      `图像超过 ${limitLabel} 预览上限 (${sizeLabel})`,
    emptyFile: "空文件 (0 B)",
    invalidSignature: "无效的 PNG 文件签名",
    decodeFailed: "PNG 图像解码失败",
    readFailed: (msg) => `读取文件失败: ${msg}`,
  },
  "zh-TW": {
    toolbarAria: "影像預覽控制列",
    stageAria: "PNG 影像預覽",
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
    chunksBtn: "區塊",
    chunksBtnAria: "檢視 PNG 區塊結構",
    hexBtn: "Hex",
    hexBtnAria: "在 Hex 中檢視",
    chunksCount: (n) => `${n} 個區塊`,
    loading: "正在載入影像…",
    oversize: (sizeLabel, limitLabel) =>
      `影像超過 ${limitLabel} 預覽上限 (${sizeLabel})`,
    emptyFile: "空檔案 (0 B)",
    invalidSignature: "無效的 PNG 檔案簽章",
    decodeFailed: "PNG 影像解碼失敗",
    readFailed: (msg) => `讀取檔案失敗: ${msg}`,
  },
};

const COLOR_TYPE_NAMES: Record<number, string> = {
  0: "Grayscale",
  2: "Truecolor (RGB)",
  3: "Indexed",
  4: "Grayscale+Alpha",
  6: "Truecolor+Alpha (RGBA)",
};

const ZOOM_OUT_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" x2="19" y1="12" y2="12"/></svg>`;
const ZOOM_IN_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/></svg>`;
const LAYERS_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;
const HEX_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>`;
const ALERT_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`;
const IMAGE_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function hasValidPngSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function parseIhdr(header: Uint8Array): PngIhdrInfo | null {
  if (header.byteLength < 33 || !hasValidPngSignature(header)) return null;
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const length = view.getUint32(8, false);
  const isIhdr =
    header[12] === 0x49 &&
    header[13] === 0x48 &&
    header[14] === 0x44 &&
    header[15] === 0x52;
  if (!isIhdr || length < 13) return null;

  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
    bitDepth: header[24],
    colorType: header[25],
    interlace: header[28],
  };
}

function formatIhdrSummary(
  ihdr: PngIhdrInfo | null,
  naturalWidth: number,
  naturalHeight: number
): string {
  const w = naturalWidth || ihdr?.width || 0;
  const h = naturalHeight || ihdr?.height || 0;
  if (ihdr) {
    const colorName = COLOR_TYPE_NAMES[ihdr.colorType] ?? String(ihdr.colorType);
    return `${w} × ${h} · ${ihdr.bitDepth}-bit ${colorName}`;
  }
  return w > 0 && h > 0 ? `${w} × ${h}` : "";
}

function countPngChunksAcrossSlices(slices: Uint8Array[], totalBytes: number): number {
  if (totalBytes < 20 || slices.length === 0) return 0;

  const offsets: number[] = [];
  let acc = 0;
  for (const s of slices) {
    offsets.push(acc);
    acc += s.byteLength;
  }

  let sliceIdx = 0;
  const readByteAt = (pos: number): number | null => {
    if (pos < 0 || pos >= totalBytes) return null;
    while (sliceIdx > 0 && pos < offsets[sliceIdx]) sliceIdx--;
    while (
      sliceIdx + 1 < slices.length &&
      pos >= offsets[sliceIdx] + slices[sliceIdx].byteLength
    ) {
      sliceIdx++;
    }
    const local = pos - offsets[sliceIdx];
    const s = slices[sliceIdx];
    return local >= 0 && local < s.byteLength ? s[local] : null;
  };

  let offset = 8;
  let count = 0;
  while (offset + 12 <= totalBytes && count < MAX_CHUNK_WALK) {
    const b0 = readByteAt(offset);
    const b1 = readByteAt(offset + 1);
    const b2 = readByteAt(offset + 2);
    const b3 = readByteAt(offset + 3);
    if (b0 === null || b1 === null || b2 === null || b3 === null) break;

    const length = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
    const totalChunkSize = 12 + length;
    if (offset + totalChunkSize > totalBytes) break;
    count++;
    offset += totalChunkSize;
  }

  return count;
}

function collectHeadBytes(slices: Uint8Array[], maxBytes: number): Uint8Array {
  let total = 0;
  for (const s of slices) {
    total += s.byteLength;
    if (total >= maxBytes) break;
  }
  const len = Math.min(total, maxBytes);
  const out = new Uint8Array(len);
  let written = 0;
  for (const s of slices) {
    const take = Math.min(s.byteLength, len - written);
    out.set(s.subarray(0, take), written);
    written += take;
    if (written >= len) break;
  }
  return out;
}

function toBlobPart(slice: Uint8Array): BlobPart {
  if (
    slice.buffer instanceof ArrayBuffer &&
    slice.byteOffset === 0 &&
    slice.byteLength === slice.buffer.byteLength
  ) {
    return slice.buffer;
  }
  const copy = new Uint8Array(slice.byteLength);
  copy.set(slice);
  return copy.buffer;
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let objectUrl: string | null = null;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let zoomMode: ZoomMode = "fit";
    let manualZoom = 1;
    let effectiveZoom = 1;
    let backdropMode: BackdropMode = "checker";
    let ihdrInfo: PngIhdrInfo | null = null;
    let chunkCount: number | null = null;
    let naturalWidth = 0;
    let naturalHeight = 0;
    let imageReady = false;
    let currentStateKind:
      | "loading"
      | "ready"
      | "empty"
      | "oversize"
      | "invalid-sig"
      | "decode-error"
      | "read-error" = "loading";
    let readErrorMessage = "";

    const getMsgs = () => IMAGE_I18N[currentLocale] ?? IMAGE_I18N.en;
    const fileSize = ctx.file.size;

    function revokeObjectUrl() {
      if (objectUrl !== null) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    }

    const root = document.createElement("div");
    root.className = "png-image-root";
    root.dataset.theme = ctx.theme.mode;

    // Top compact toolbar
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
    zoomOutBtn.innerHTML = ZOOM_OUT_ICON;
    zoomOutBtn.title = getMsgs().zoomOutAria;
    zoomOutBtn.setAttribute("aria-label", getMsgs().zoomOutAria);
    zoomOutBtn.disabled = true;

    const zoomReadout = document.createElement("span");
    zoomReadout.className = "zoom-readout";
    zoomReadout.textContent = "—";

    const zoomInBtn = document.createElement("button");
    zoomInBtn.type = "button";
    zoomInBtn.className = "zoom-step-btn";
    zoomInBtn.innerHTML = ZOOM_IN_ICON;
    zoomInBtn.title = getMsgs().zoomInAria;
    zoomInBtn.setAttribute("aria-label", getMsgs().zoomInAria);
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
    stage.setAttribute("aria-label", getMsgs().stageAria);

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
    statusbar.setAttribute("aria-label", getMsgs().statusbarAria);

    const metaGroup = document.createElement("div");
    metaGroup.className = "footer-group";

    const statusActions = document.createElement("div");
    statusActions.className = "status-actions";

    const openChunksBtn = document.createElement("button");
    openChunksBtn.type = "button";
    openChunksBtn.className = "btn btn-outline";
    const chunksBtnLabel = document.createElement("span");
    chunksBtnLabel.textContent = getMsgs().chunksBtn;
    openChunksBtn.innerHTML = LAYERS_ICON;
    openChunksBtn.appendChild(chunksBtnLabel);
    openChunksBtn.title = getMsgs().chunksBtnAria;
    openChunksBtn.setAttribute("aria-label", getMsgs().chunksBtnAria);
    openChunksBtn.addEventListener("click", () => {
      ctx.actions.openViewer("png-chunks");
    });

    const openHexBtn = document.createElement("button");
    openHexBtn.type = "button";
    openHexBtn.className = "btn btn-outline";
    const hexBtnLabel = document.createElement("span");
    hexBtnLabel.textContent = getMsgs().hexBtn;
    openHexBtn.innerHTML = HEX_ICON;
    openHexBtn.appendChild(hexBtnLabel);
    openHexBtn.title = getMsgs().hexBtnAria;
    openHexBtn.setAttribute("aria-label", getMsgs().hexBtnAria);
    openHexBtn.addEventListener("click", () => {
      const end = fileSize > 0 ? Math.min(7, fileSize - 1) : 0;
      ctx.actions.openViewer("hex-viewer", { start: 0, end });
    });

    statusActions.appendChild(openChunksBtn);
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

      // Upscale tiny icons (<= 128px) cleanly by integer factor like prototype, preserving aspect ratio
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

      if (zoomMode === "fit") {
        effectiveZoom = computeFitScale();
      } else {
        effectiveZoom = manualZoom;
      }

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
      const msgs = getMsgs();
      metaGroup.innerHTML = "";

      const summary = formatIhdrSummary(ihdrInfo, naturalWidth, naturalHeight);
      if (summary) {
        const ihdrBadge = document.createElement("span");
        ihdrBadge.className = "badge badge-mono";
        ihdrBadge.textContent = summary;
        metaGroup.appendChild(ihdrBadge);
      }

      if (ihdrInfo && ihdrInfo.interlace === 1) {
        const interlaceBadge = document.createElement("span");
        interlaceBadge.className = "badge badge-mono badge-outline";
        interlaceBadge.textContent = "Adam7";
        metaGroup.appendChild(interlaceBadge);
      }

      const sizeBadge = document.createElement("span");
      sizeBadge.className = "badge badge-mono badge-outline";
      sizeBadge.textContent = formatBytes(fileSize);
      metaGroup.appendChild(sizeBadge);

      if (chunkCount !== null && chunkCount > 0) {
        const chunkBadge = document.createElement("span");
        chunkBadge.className = "badge badge-mono badge-outline";
        chunkBadge.textContent = msgs.chunksCount(chunkCount);
        metaGroup.appendChild(chunkBadge);
      }

      openChunksBtn.hidden =
        currentStateKind === "empty" || currentStateKind === "invalid-sig";
    }

    function renderStateView() {
      const msgs = getMsgs();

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
        text.textContent = msgs.loading;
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
        text.textContent = msgs.emptyFile;
      } else if (currentStateKind === "oversize") {
        text.textContent = msgs.oversize(
          formatBytes(fileSize),
          formatBytes(MAX_IMAGE_BYTES)
        );
      } else if (currentStateKind === "invalid-sig") {
        text.textContent = msgs.invalidSignature;
      } else if (currentStateKind === "decode-error") {
        text.textContent = msgs.decodeFailed;
      } else {
        text.textContent = msgs.readFailed(readErrorMessage);
      }
      stateEl.appendChild(text);

      const ihdrSummary = formatIhdrSummary(ihdrInfo, 0, 0);
      if (ihdrSummary) {
        const metaRow = document.createElement("div");
        metaRow.className = "image-state-meta";
        const badge = document.createElement("span");
        badge.className = "badge badge-mono";
        badge.textContent = ihdrSummary;
        metaRow.appendChild(badge);
        stateEl.appendChild(metaRow);
      }

      const actions = document.createElement("div");
      actions.className = "image-state-actions";

      if (
        currentStateKind === "oversize" ||
        currentStateKind === "decode-error"
      ) {
        const chunksAction = document.createElement("button");
        chunksAction.type = "button";
        chunksAction.className = "btn btn-outline";
        chunksAction.innerHTML = LAYERS_ICON;
        const lbl = document.createElement("span");
        lbl.textContent = msgs.chunksBtn;
        chunksAction.appendChild(lbl);
        chunksAction.addEventListener("click", () => {
          ctx.actions.openViewer("png-chunks");
        });
        actions.appendChild(chunksAction);
      }

      const hexAction = document.createElement("button");
      hexAction.type = "button";
      hexAction.className = "btn btn-outline";
      hexAction.innerHTML = HEX_ICON;
      const hexLbl = document.createElement("span");
      hexLbl.textContent = msgs.hexBtnAria;
      hexAction.appendChild(hexLbl);
      hexAction.addEventListener("click", () => {
        const end = fileSize > 0 ? Math.min(7, fileSize - 1) : 0;
        ctx.actions.openViewer("hex-viewer", { start: 0, end });
      });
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
      stage.setAttribute("aria-label", msgs.stageAria);
      statusbar.setAttribute("aria-label", msgs.statusbarAria);
      chunksBtnLabel.textContent = msgs.chunksBtn;
      openChunksBtn.title = msgs.chunksBtnAria;
      openChunksBtn.setAttribute("aria-label", msgs.chunksBtnAria);
      hexBtnLabel.textContent = msgs.hexBtn;
      openHexBtn.title = msgs.hexBtnAria;
      openHexBtn.setAttribute("aria-label", msgs.hexBtnAria);
      renderStateView();
    });

    async function loadPngImage() {
      renderStateView();

      if (fileSize <= 0) {
        currentStateKind = "empty";
        renderStateView();
        return;
      }

      if (fileSize > MAX_IMAGE_BYTES) {
        try {
          const head = await ctx.file.readSlice(0, Math.min(33, fileSize));
          if (unmounted) return;
          if (!hasValidPngSignature(head)) {
            currentStateKind = "invalid-sig";
            renderStateView();
            return;
          }
          ihdrInfo = parseIhdr(head);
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

          if (!signatureChecked && offset >= PNG_SIGNATURE.length) {
            const head = collectHeadBytes(slices, 33);
            if (!hasValidPngSignature(head)) {
              currentStateKind = "invalid-sig";
              renderStateView();
              return;
            }
            signatureChecked = true;
            if (head.byteLength >= 33) {
              ihdrInfo = parseIhdr(head);
              renderMetadataBar();
            }
          } else if (signatureChecked && ihdrInfo === null && offset >= 33) {
            ihdrInfo = parseIhdr(collectHeadBytes(slices, 33));
            renderMetadataBar();
          }
        }

        if (unmounted) return;

        if (offset === 0) {
          currentStateKind = "empty";
          renderStateView();
          return;
        }

        if (!signatureChecked) {
          currentStateKind = "invalid-sig";
          renderStateView();
          return;
        }

        chunkCount = countPngChunksAcrossSlices(slices, offset);
        renderMetadataBar();

        const blob = new Blob(blobParts, { type: "image/png" });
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

    void loadPngImage();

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
      root.remove();
    };
  },
};

export default plugin;
