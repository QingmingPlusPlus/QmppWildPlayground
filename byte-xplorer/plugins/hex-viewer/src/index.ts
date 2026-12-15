import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";

const ROW_HEIGHT = 22;
const OVERSCAN_ROWS = 8;
const PAGE_SIZE = 65536;
const MAX_CACHED_PAGES = 32;
const MAX_SCROLL_HEIGHT = 10_000_000;

interface JumpPayload {
  start?: number;
  end?: number;
}

const HEX_I18N: Record<
  PreviewLocale,
  {
    jumpAria: string;
    jump: string;
    bytesPerRowAria: string;
    inspectorAria: string;
    endianAria: string;
    leTitle: string;
    beTitle: string;
    emptyFile: string;
    emptyFileZero: string;
    emptyFileJump: string;
    offsetRangeError: (max: string) => string;
    readFailed: (msg: string) => string;
  }
> = {
  en: {
    jumpAria: "Jump to hex or decimal offset",
    jump: "Jump",
    bytesPerRowAria: "Bytes per row",
    inspectorAria: "Byte Inspector",
    endianAria: "Endianness",
    leTitle: "Little-Endian",
    beTitle: "Big-Endian",
    emptyFile: "Empty file",
    emptyFileZero: "Empty file (0 bytes)",
    emptyFileJump: "Cannot jump in an empty file",
    offsetRangeError: (max) => `Offset out of range (0x0000 – ${max})`,
    readFailed: (msg) => `Failed to read bytes: ${msg}`,
  },
  "zh-CN": {
    jumpAria: "跳转到十六进制或十进制偏移",
    jump: "跳转",
    bytesPerRowAria: "每行字节数",
    inspectorAria: "字节解析条",
    endianAria: "字节序（大小端）",
    leTitle: "小端序 (Little-Endian)",
    beTitle: "大端序 (Big-Endian)",
    emptyFile: "空文件",
    emptyFileZero: "空文件 (0 bytes)",
    emptyFileJump: "空文件无法跳转",
    offsetRangeError: (max) => `偏移超出范围 (0x0000 – ${max})`,
    readFailed: (msg) => `读取字节失败: ${msg}`,
  },
  "zh-TW": {
    jumpAria: "跳轉至十六進位或十進位偏移量",
    jump: "跳轉",
    bytesPerRowAria: "每列位元組數",
    inspectorAria: "位元組解析列",
    endianAria: "位元組序（大小端）",
    leTitle: "小端序 (Little-Endian)",
    beTitle: "大端序 (Big-Endian)",
    emptyFile: "空檔案",
    emptyFileZero: "空檔案 (0 bytes)",
    emptyFileJump: "空檔案無法跳轉",
    offsetRangeError: (max) => `偏移量超出範圍 (0x0000 – ${max})`,
    readFailed: (msg) => `讀取位元組失敗: ${msg}`,
  },
};

const CROSSHAIR_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>`;

function formatHexOffset(offset: number, width = 4): string {
  return "0x" + offset.toString(16).padStart(width, "0").toUpperCase();
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

class PagedByteReader {
  private pages = new Map<number, Uint8Array>();
  private inflight = new Map<number, Promise<Uint8Array>>();
  private readonly fileSize: number;
  private readonly readSliceFn: (offset: number, length: number) => Promise<Uint8Array>;

  constructor(
    fileSize: number,
    readSliceFn: (offset: number, length: number) => Promise<Uint8Array>
  ) {
    this.fileSize = fileSize;
    this.readSliceFn = readSliceFn;
  }

  getCachedByte(offset: number): number | null {
    if (offset < 0 || offset >= this.fileSize) return null;
    const pageIndex = Math.floor(offset / PAGE_SIZE);
    const page = this.pages.get(pageIndex);
    if (!page) return null;
    // Refresh LRU order
    this.pages.delete(pageIndex);
    this.pages.set(pageIndex, page);
    const localIdx = offset - pageIndex * PAGE_SIZE;
    return localIdx < page.length ? page[localIdx] : null;
  }

  async ensureRange(start: number, endInclusive: number): Promise<void> {
    if (this.fileSize === 0) return;
    const clampedStart = Math.max(0, start);
    const clampedEnd = Math.min(this.fileSize - 1, endInclusive);
    if (clampedEnd < clampedStart) return;

    const firstPage = Math.floor(clampedStart / PAGE_SIZE);
    const lastPage = Math.floor(clampedEnd / PAGE_SIZE);
    const tasks: Promise<Uint8Array>[] = [];

    for (let p = firstPage; p <= lastPage; p++) {
      if (!this.pages.has(p)) {
        tasks.push(this.loadPage(p));
      }
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  readCachedSlice(start: number, length: number): Uint8Array | null {
    if (start < 0 || start >= this.fileSize || length <= 0) {
      return new Uint8Array(0);
    }
    const available = Math.min(length, this.fileSize - start);
    const out = new Uint8Array(available);
    for (let i = 0; i < available; i++) {
      const b = this.getCachedByte(start + i);
      if (b === null) return null;
      out[i] = b;
    }
    return out;
  }

  private async loadPage(pageIndex: number): Promise<Uint8Array> {
    const cached = this.pages.get(pageIndex);
    if (cached) return cached;

    const existing = this.inflight.get(pageIndex);
    if (existing) return existing;

    const offset = pageIndex * PAGE_SIZE;
    const len = Math.min(PAGE_SIZE, this.fileSize - offset);
    const promise = this.readSliceFn(offset, len)
      .then((bytes) => {
        this.inflight.delete(pageIndex);
        this.pages.set(pageIndex, bytes);
        while (this.pages.size > MAX_CACHED_PAGES) {
          const oldest = this.pages.keys().next().value;
          if (oldest === undefined) break;
          this.pages.delete(oldest);
        }
        return bytes;
      })
      .catch((err) => {
        this.inflight.delete(pageIndex);
        throw err;
      });

    this.inflight.set(pageIndex, promise);
    return promise;
  }
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let bytesPerRow: 8 | 16 | 32 = 16;
    let endian: "LE" | "BE" = "LE";
    let selStart = 0;
    let selEnd = 0;
    let isDragging = false;
    let hoverIdx = -1;
    let flashRowStart: number | null = null;
    let flashTimer: number | null = null;
    let renderScheduled = false;
    let renderGeneration = 0;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    const getMsgs = () => HEX_I18N[currentLocale] ?? HEX_I18N.en;

    const fileSize = ctx.file.size;
    const payload = (ctx.payload ?? {}) as JumpPayload;
    if (typeof payload.start === "number" && fileSize > 0) {
      selStart = Math.max(0, Math.min(fileSize - 1, payload.start));
      selEnd =
        typeof payload.end === "number"
          ? Math.max(0, Math.min(fileSize - 1, payload.end))
          : selStart;
    }

    const reader = new PagedByteReader(fileSize, ctx.file.readSlice);
    const offsetPad = Math.max(8, Math.max(0, fileSize - 1).toString(16).length);

    const root = document.createElement("div");
    root.className = "hex-plugin-root";

    // Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group";

    const jumpInput = document.createElement("input");
    jumpInput.type = "text";
    jumpInput.className = "input offset-jump-input";
    jumpInput.placeholder = "0x0000";
    jumpInput.setAttribute("aria-label", getMsgs().jumpAria);

    const jumpBtn = document.createElement("button");
    jumpBtn.type = "button";
    jumpBtn.className = "btn btn-outline";
    const jumpBtnLabel = document.createElement("span");
    jumpBtnLabel.textContent = getMsgs().jump;
    jumpBtn.innerHTML = CROSSHAIR_ICON;
    jumpBtn.appendChild(jumpBtnLabel);

    leftGroup.appendChild(jumpInput);
    leftGroup.appendChild(jumpBtn);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    const bprSeg = document.createElement("div");
    bprSeg.className = "seg-control";
    bprSeg.setAttribute("role", "group");
    bprSeg.setAttribute("aria-label", getMsgs().bytesPerRowAria);

    const bprButtons = ([8, 16, 32] as const).map((count) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = `${count}B`;
      btn.setAttribute("aria-pressed", String(bytesPerRow === count));
      btn.addEventListener("click", () => {
        if (bytesPerRow === count) return;
        const anchorRowOffset = getFirstVisibleOffset();
        bytesPerRow = count;
        bprButtons.forEach((b, idx) => {
          b.setAttribute("aria-pressed", String(([8, 16, 32] as const)[idx] === bytesPerRow));
        });
        renderColumnHeader();
        scrollToOffset(anchorRowOffset, false);
        scheduleRenderRows();
      });
      bprSeg.appendChild(btn);
      return btn;
    });

    const totalBadge = document.createElement("span");
    totalBadge.className = "badge badge-mono badge-outline";
    totalBadge.textContent = `${fileSize.toLocaleString("en-US")} bytes`;

    rightGroup.appendChild(bprSeg);
    rightGroup.appendChild(totalBadge);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    root.appendChild(toolbar);

    // Scroller + Header + Virtualized Viewport
    const scroller = document.createElement("div");
    scroller.className = "hex-scroller";

    const headRow = document.createElement("div");
    headRow.className = "hex-header-row";
    scroller.appendChild(headRow);

    const viewport = document.createElement("div");
    viewport.className = "hex-viewport";

    const spacer = document.createElement("div");
    spacer.className = "hex-spacer";

    const rowsLayer = document.createElement("div");
    rowsLayer.className = "hex-rows-layer";

    viewport.appendChild(spacer);
    viewport.appendChild(rowsLayer);
    scroller.appendChild(viewport);
    root.appendChild(scroller);

    // Bottom Inspector Bar
    const inspector = document.createElement("div");
    inspector.className = "byte-inspector";
    inspector.setAttribute("aria-label", getMsgs().inspectorAria);

    const inspectorValues = document.createElement("div");
    inspectorValues.className = "inspector-values";
    inspector.appendChild(inspectorValues);

    const endianSeg = document.createElement("div");
    endianSeg.className = "seg-control inspector-endian";
    endianSeg.setAttribute("role", "group");
    endianSeg.setAttribute("aria-label", getMsgs().endianAria);

    const endianButtons = (
      [
        { id: "LE", label: "LE" },
        { id: "BE", label: "BE" },
      ] as const
    ).map((mode) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = mode.label;
      btn.title = mode.id === "LE" ? getMsgs().leTitle : getMsgs().beTitle;
      btn.setAttribute("aria-pressed", String(endian === mode.id));
      btn.addEventListener("click", () => {
        if (endian === mode.id) return;
        endian = mode.id;
        endianButtons.forEach((b) => {
          b.setAttribute("aria-pressed", String(b.textContent === endian));
        });
        void updateInspector();
      });
      endianSeg.appendChild(btn);
      return btn;
    });

    inspector.appendChild(endianSeg);
    root.appendChild(inspector);

    container.appendChild(root);

    function getVirtualMetrics() {
      const totalRows = fileSize === 0 ? 0 : Math.ceil(fileSize / bytesPerRow);
      const rawHeight = totalRows * ROW_HEIGHT;
      const scrollHeight = Math.min(rawHeight, MAX_SCROLL_HEIGHT);
      const headerHeight = headRow.offsetHeight || 28;
      const clientHeight = Math.max(ROW_HEIGHT, scroller.clientHeight - headerHeight);
      const maxScrollTop = Math.max(0, scrollHeight - clientHeight);
      const maxRowOffset = Math.max(0, totalRows * ROW_HEIGHT - clientHeight);
      return { totalRows, scrollHeight, clientHeight, maxScrollTop, maxRowOffset };
    }

    function getScrollRowTop(): number {
      const { scrollHeight, maxScrollTop, maxRowOffset } = getVirtualMetrics();
      if (scrollHeight < MAX_SCROLL_HEIGHT || maxScrollTop === 0) {
        return scroller.scrollTop;
      }
      return (scroller.scrollTop / maxScrollTop) * maxRowOffset;
    }

    function getFirstVisibleOffset(): number {
      if (fileSize === 0) return 0;
      const firstRow = Math.floor(getScrollRowTop() / ROW_HEIGHT);
      return Math.min(fileSize - 1, firstRow * bytesPerRow);
    }

    function renderColumnHeader() {
      headRow.innerHTML = "";

      const headOffset = document.createElement("span");
      headOffset.className = "hex-offset";
      headOffset.textContent = "OFFSET";
      headRow.appendChild(headOffset);

      const headBytes = document.createElement("span");
      headBytes.className = "hex-bytes";
      for (let c = 0; c < bytesPerRow; c++) {
        const h = document.createElement("span");
        h.className = `hex-byte${c > 0 && c % 8 === 7 && c !== bytesPerRow - 1 ? " is-mid-gap" : ""}`;
        h.textContent = c.toString(16).padStart(2, "0").toUpperCase();
        headBytes.appendChild(h);
      }
      headRow.appendChild(headBytes);

      const headAscii = document.createElement("span");
      headAscii.className = "hex-ascii";
      headAscii.textContent = "ASCII";
      headRow.appendChild(headAscii);
    }

    function scrollToOffset(offset: number, flash: boolean) {
      if (fileSize === 0) return;
      const clamped = Math.max(0, Math.min(fileSize - 1, offset));
      const targetRow = Math.floor(clamped / bytesPerRow);
      const rowStart = targetRow * bytesPerRow;
      const { scrollHeight, clientHeight, maxScrollTop, maxRowOffset } = getVirtualMetrics();

      const desiredRowTop = Math.max(0, targetRow * ROW_HEIGHT - clientHeight * 0.4);
      const clampedRowTop = Math.min(maxRowOffset, desiredRowTop);

      if (scrollHeight < MAX_SCROLL_HEIGHT || maxRowOffset === 0) {
        scroller.scrollTop = clampedRowTop;
      } else {
        scroller.scrollTop = (clampedRowTop / maxRowOffset) * maxScrollTop;
      }

      if (flash) {
        flashRowStart = rowStart;
        if (flashTimer !== null) window.clearTimeout(flashTimer);
        flashTimer = window.setTimeout(() => {
          flashRowStart = null;
          if (!unmounted) {
            rowsLayer.querySelectorAll(".is-flash").forEach((el) => el.classList.remove("is-flash"));
          }
        }, 920);
      }
    }

    function scheduleRenderRows() {
      if (renderScheduled || unmounted) return;
      renderScheduled = true;
      requestAnimationFrame(() => {
        renderScheduled = false;
        if (!unmounted) {
          void renderVisibleRows();
        }
      });
    }

    async function renderVisibleRows() {
      if (unmounted) return;
      if (fileSize === 0) {
        spacer.style.height = "0px";
        rowsLayer.style.transform = "translateY(0px)";
        rowsLayer.innerHTML = `<div class="hex-empty-file">${escapeHtml(getMsgs().emptyFileZero)}</div>`;
        return;
      }

      const { totalRows, scrollHeight, clientHeight } = getVirtualMetrics();
      spacer.style.height = `${scrollHeight}px`;

      const virtualTop = getScrollRowTop();
      const startRow = Math.max(0, Math.floor(virtualTop / ROW_HEIGHT) - OVERSCAN_ROWS);
      const visibleCount = Math.ceil(clientHeight / ROW_HEIGHT) + OVERSCAN_ROWS * 2;
      const endRow = Math.min(totalRows - 1, startRow + visibleCount);

      const rangeStart = startRow * bytesPerRow;
      const rangeEnd = Math.min(fileSize - 1, (endRow + 1) * bytesPerRow - 1);

      const gen = ++renderGeneration;
      // Render immediately with cached bytes or placeholders, then hydrate if needed
      paintRows(startRow, endRow, virtualTop);

      try {
        await reader.ensureRange(rangeStart, rangeEnd);
        if (!unmounted && gen === renderGeneration) {
          paintRows(startRow, endRow, getScrollRowTop());
        }
      } catch (err) {
        if (!unmounted) {
          const msg = err instanceof Error ? err.message : String(err);
          ctx.actions.showToast(getMsgs().readFailed(msg));
        }
      }
    }

    function paintRows(startRow: number, endRow: number, virtualTop: number) {
      const { scrollHeight } = getVirtualMetrics();
      let layerTop = startRow * ROW_HEIGHT;
      if (scrollHeight >= MAX_SCROLL_HEIGHT) {
        const offsetWithinViewport = startRow * ROW_HEIGHT - virtualTop;
        layerTop = scroller.scrollTop + offsetWithinViewport;
      }
      rowsLayer.style.transform = `translateY(${Math.max(0, Math.round(layerTop))}px)`;

      const selMin = Math.min(selStart, selEnd);
      const selMax = Math.max(selStart, selEnd);
      const frag = document.createDocumentFragment();

      for (let r = startRow; r <= endRow; r++) {
        const rowStart = r * bytesPerRow;
        const rowEl = document.createElement("div");
        rowEl.className = `hex-row${flashRowStart === rowStart ? " is-flash" : ""}`;
        rowEl.dataset.rowStart = String(rowStart);

        const offEl = document.createElement("span");
        offEl.className = "hex-offset";
        offEl.textContent = rowStart.toString(16).padStart(offsetPad, "0").toUpperCase();
        rowEl.appendChild(offEl);

        const bytesCol = document.createElement("span");
        bytesCol.className = "hex-bytes";

        const asciiCol = document.createElement("span");
        asciiCol.className = "hex-ascii";

        for (let i = 0; i < bytesPerRow; i++) {
          const idx = rowStart + i;
          const midGap = i > 0 && i % 8 === 7 && i !== bytesPerRow - 1 ? " is-mid-gap" : "";

          if (idx < fileSize) {
            const b = reader.getCachedByte(idx);
            const stateCls =
              idx === selMin
                ? " is-selected"
                : idx > selMin && idx <= selMax
                  ? " is-in-range"
                  : "";
            const hoverCls = idx === hoverIdx ? " is-hovered" : "";

            const bEl = document.createElement("span");
            bEl.dataset.idx = String(idx);
            if (b === null) {
              bEl.className = `hex-byte${midGap} is-loading${stateCls}${hoverCls}`;
              bEl.textContent = "..";
            } else {
              bEl.className = `hex-byte${midGap}${b === 0 ? " is-zero" : ""}${stateCls}${hoverCls}`;
              bEl.textContent = b.toString(16).padStart(2, "0").toUpperCase();
            }
            bytesCol.appendChild(bEl);

            const aEl = document.createElement("span");
            aEl.dataset.idx = String(idx);
            if (b === null) {
              aEl.className = `ascii-char is-nonprint${stateCls}${hoverCls}`;
              aEl.textContent = " ";
            } else {
              const printable = b >= 0x20 && b <= 0x7e;
              aEl.className = `ascii-char${printable ? "" : " is-nonprint"}${stateCls}${hoverCls}`;
              aEl.textContent = printable ? String.fromCharCode(b) : ".";
            }
            asciiCol.appendChild(aEl);
          } else {
            const padB = document.createElement("span");
            padB.className = `hex-byte${midGap}`;
            padB.textContent = "  ";
            bytesCol.appendChild(padB);

            const padA = document.createElement("span");
            padA.className = "ascii-char";
            padA.textContent = " ";
            asciiCol.appendChild(padA);
          }
        }

        rowEl.appendChild(bytesCol);
        rowEl.appendChild(asciiCol);
        frag.appendChild(rowEl);
      }

      rowsLayer.innerHTML = "";
      rowsLayer.appendChild(frag);
    }

    function updateSelectionVisualsInPlace() {
      if (fileSize === 0) return;
      const min = Math.max(0, Math.min(selStart, selEnd));
      const max = Math.min(fileSize - 1, Math.max(selStart, selEnd));

      rowsLayer.querySelectorAll(".is-selected, .is-in-range").forEach((el) => {
        el.classList.remove("is-selected", "is-in-range");
      });

      rowsLayer.querySelectorAll<HTMLElement>("[data-idx]").forEach((el) => {
        const idx = Number(el.dataset.idx);
        if (idx === min) el.classList.add("is-selected");
        else if (idx > min && idx <= max) el.classList.add("is-in-range");
      });
    }

    async function updateInspector() {
      if (unmounted) return;
      if (fileSize === 0) {
        inspectorValues.innerHTML = `<span class="inspector-key">${escapeHtml(getMsgs().emptyFile)}</span>`;
        return;
      }

      const min = Math.max(0, Math.min(selStart, selEnd));
      const max = Math.min(fileSize - 1, Math.max(selStart, selEnd));
      const selLen = max - min + 1;
      const inspectLen = Math.min(Math.max(4, Math.min(selLen, 16)), fileSize - min);

      let slice = reader.readCachedSlice(min, inspectLen);
      if (!slice) {
        try {
          await reader.ensureRange(min, min + inspectLen - 1);
        } catch {
          return;
        }
        if (unmounted) return;
        slice = reader.readCachedSlice(min, inspectLen);
      }
      if (!slice || slice.length === 0) return;

      const view = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
      const isLE = endian === "LE";
      const u8 = slice[0];
      const bin8 = u8.toString(2).padStart(8, "0");
      const u16 = slice.length >= 2 ? String(view.getUint16(0, isLE)) : "—";
      const u32 = slice.length >= 4 ? String(view.getUint32(0, isLE)) : "—";

      const utf8Slice = slice.subarray(0, Math.min(selLen, 16));
      let utf8Str = "";
      try {
        utf8Str = new TextDecoder("utf-8", { fatal: false })
          .decode(utf8Slice)
          .replace(/[\x00-\x1f\x7f]/g, "·");
      } catch {
        utf8Str = "—";
      }

      const rangeLabel =
        selLen > 1
          ? `${formatHexOffset(min)}–${formatHexOffset(max)} (${selLen} B)`
          : `${formatHexOffset(min)} (${min})`;

      inspectorValues.innerHTML = `
        <span class="inspector-item"><span class="inspector-key">Offset</span><span class="inspector-val">${rangeLabel}</span></span>
        <span class="inspector-item"><span class="inspector-key">Bin</span><span class="inspector-val">${bin8}</span></span>
        <span class="inspector-item"><span class="inspector-key">UInt8</span><span class="inspector-val">${u8}</span></span>
        <span class="inspector-item"><span class="inspector-key">UInt16</span><span class="inspector-val">${u16}</span></span>
        <span class="inspector-item"><span class="inspector-key">UInt32</span><span class="inspector-val">${u32}</span></span>
        <span class="inspector-item"><span class="inspector-key">UTF-8</span><span class="inspector-val">"${escapeHtml(utf8Str)}"</span></span>
      `;
    }

    function doJump() {
      if (fileSize === 0) {
        ctx.actions.showToast(getMsgs().emptyFileJump);
        return;
      }
      const raw = jumpInput.value.trim();
      if (!raw) return;
      const parsed = raw.toLowerCase().startsWith("0x")
        ? Number.parseInt(raw, 16)
        : Number.parseInt(raw, 10);
      if (Number.isNaN(parsed) || parsed < 0 || parsed >= fileSize) {
        ctx.actions.showToast(
          getMsgs().offsetRangeError(formatHexOffset(Math.max(0, fileSize - 1)))
        );
        return;
      }
      selStart = parsed;
      selEnd = parsed;
      scrollToOffset(parsed, true);
      scheduleRenderRows();
      void updateInspector();
    }

    jumpBtn.addEventListener("click", doJump);
    jumpInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doJump();
    });

    function setHover(idx: number) {
      if (hoverIdx === idx) return;
      if (hoverIdx >= 0) {
        rowsLayer
          .querySelectorAll(`[data-idx="${hoverIdx}"]`)
          .forEach((el) => el.classList.remove("is-hovered"));
      }
      hoverIdx = idx;
      if (idx >= 0) {
        rowsLayer
          .querySelectorAll(`[data-idx="${idx}"]`)
          .forEach((el) => el.classList.add("is-hovered"));
      }
    }

    const onMouseMove = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-idx]");
      if (!target) {
        setHover(-1);
        return;
      }
      const idx = Number(target.dataset.idx);
      setHover(idx);
      if (isDragging && idx !== selEnd) {
        selEnd = idx;
        updateSelectionVisualsInPlace();
        void updateInspector();
      }
    };

    const onMouseLeave = () => setHover(-1);

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-idx]");
      if (!target) return;
      const idx = Number(target.dataset.idx);
      isDragging = true;
      if (e.shiftKey) {
        selEnd = idx;
      } else {
        selStart = idx;
        selEnd = idx;
      }
      updateSelectionVisualsInPlace();
      void updateInspector();
    };

    const onWindowMouseUp = () => {
      isDragging = false;
    };

    const onScroll = () => {
      scheduleRenderRows();
    };

    scroller.addEventListener("mousemove", onMouseMove);
    scroller.addEventListener("mouseleave", onMouseLeave);
    scroller.addEventListener("mousedown", onMouseDown);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("mouseup", onWindowMouseUp);

    const resizeObserver = new ResizeObserver(() => {
      scheduleRenderRows();
    });
    resizeObserver.observe(scroller);

    // Initial render
    renderColumnHeader();
    if (typeof payload.start === "number" && fileSize > 0) {
      scrollToOffset(selStart, true);
    }
    scheduleRenderRows();
    void updateInspector();

    const removeLocaleListener = ctx.locale?.onChange((nextLocale) => {
      currentLocale = nextLocale;
      const msgs = getMsgs();
      jumpInput.setAttribute("aria-label", msgs.jumpAria);
      jumpBtnLabel.textContent = msgs.jump;
      bprSeg.setAttribute("aria-label", msgs.bytesPerRowAria);
      inspector.setAttribute("aria-label", msgs.inspectorAria);
      endianSeg.setAttribute("aria-label", msgs.endianAria);
      endianButtons[0].title = msgs.leTitle;
      endianButtons[1].title = msgs.beTitle;
      if (fileSize === 0) {
        scheduleRenderRows();
        void updateInspector();
      }
    });

    return () => {
      unmounted = true;
      if (removeLocaleListener) removeLocaleListener();
      if (flashTimer !== null) window.clearTimeout(flashTimer);
      window.removeEventListener("mouseup", onWindowMouseUp);
      scroller.removeEventListener("mousemove", onMouseMove);
      scroller.removeEventListener("mouseleave", onMouseLeave);
      scroller.removeEventListener("mousedown", onMouseDown);
      scroller.removeEventListener("scroll", onScroll);
      resizeObserver.disconnect();
      root.remove();
    };
  },
};

export default plugin;
