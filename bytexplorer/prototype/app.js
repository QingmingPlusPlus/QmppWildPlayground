(function () {
  "use strict";

  const M = window.BX_MOCK;
  const STORAGE_KEY = "bytexplorer.proto.state";
  const data = M.createInitialState();

  const state = {
    dirUri: { scheme: "file", physicalPath: "D:\\assets", containerChain: [] },
    selectedUri: { scheme: "file", physicalPath: "D:\\assets\\cover.png", containerChain: [] },
    history: [],
    historyIndex: -1,
    activeViewId: null, // null -> auto highest priority
    filter: "",
    crashedPluginIds: new Set(),
    externalModifiedKeys: new Set(),
    hex: {
      bytesPerRow: 16,
      scrollOffset: 0n,
      cursorOffset: 0n,
      endian: "LE",
      showAnnotations: true,
      searchQuery: "",
      searchHits: [],
    },
    hexEditor: {
      patches: new Map(), // uriKey -> Map<offsetNumber, byteVal>
      undoStacks: new Map(),
      redoStacks: new Map(),
      cursorOffset: 0,
    },
    media: {
      playing: false,
      timerId: null,
      posSec: 18,
    },
    writeConfirmResolver: null,
  };

  const els = {
    btnBack: document.getElementById("btn-back"),
    btnForward: document.getElementById("btn-forward"),
    breadcrumb: document.getElementById("breadcrumb"),
    pathInput: document.getElementById("path-input"),
    btnEditPath: document.getElementById("btn-edit-path"),
    filterInput: document.getElementById("filter-input"),
    btnNewWindow: document.getElementById("btn-new-window"),
    btnPlugins: document.getElementById("btn-plugins"),
    pluginCountBadge: document.getElementById("plugin-count-badge"),
    favoritesBar: document.getElementById("favorites-bar"),
    btnUp: document.getElementById("btn-up"),
    btnNewFolder: document.getElementById("btn-new-folder"),
    btnNewFile: document.getElementById("btn-new-file"),
    btnRename: document.getElementById("btn-rename"),
    btnTrash: document.getElementById("btn-trash"),
    colExtHeader: document.getElementById("col-ext-header"),
    fileList: document.getElementById("file-list"),
    splitter: document.getElementById("splitter"),
    viewTabs: document.getElementById("view-tabs"),
    btnExternalRefresh: document.getElementById("btn-external-refresh"),
    metaVfs: document.getElementById("meta-vfs"),
    metaSize: document.getElementById("meta-size"),
    previewBody: document.getElementById("preview-body"),
    pluginDrawer: document.getElementById("plugin-drawer"),
    drawerClose: document.getElementById("drawer-close"),
    btnImportPlugin: document.getElementById("btn-import-plugin"),
    btnLinkDev: document.getElementById("btn-link-dev"),
    btnRescanPlugins: document.getElementById("btn-rescan-plugins"),
    pluginList: document.getElementById("plugin-list"),
    writeDialog: document.getElementById("write-confirm-dialog"),
    writeSummary: document.getElementById("write-confirm-summary"),
    simulateConflict: document.getElementById("simulate-conflict"),
    contextMenu: document.getElementById("context-menu"),
    statusLive: document.getElementById("status-live"),
  };

  let toastTimer = null;
  function showStatus(msg) {
    els.statusLive.textContent = msg;
    els.statusLive.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.statusLive.classList.remove("is-visible");
    }, 2600);
  }

  function hexByte(b) {
    return b.toString(16).toUpperCase().padStart(2, "0");
  }

  function hexOffset(off, width = 8) {
    return off.toString(16).toUpperCase().padStart(width, "0");
  }

  function asciiChar(b) {
    return b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".";
  }

  function getPlugin(id) {
    return data.plugins.find((p) => p.id === id) || null;
  }

  function isPluginEnabled(id) {
    const p = getPlugin(id);
    return Boolean(p && p.enabled);
  }

  function syncThemeFromPlugins() {
    const themePlugin = data.plugins.find((p) => p.themeId && p.enabled);
    if (themePlugin) {
      document.documentElement.setAttribute("data-plugin-theme", themePlugin.themeId);
    } else {
      document.documentElement.removeAttribute("data-plugin-theme");
    }
  }

  function saveSharedPluginState() {
    try {
      const payload = {
        plugins: data.plugins.map((p) => ({
          id: p.id,
          enabled: p.enabled,
          epoch: p.epoch,
          source: p.source,
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // Ignore storage restrictions
    }
  }

  function loadSharedPluginState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.plugins)) return;
      for (const saved of parsed.plugins) {
        let local = getPlugin(saved.id);
        if (!local && saved.id === data.importablePluginTemplate.id) {
          local = { ...data.importablePluginTemplate };
          data.plugins.push(local);
        }
        if (local) {
          local.enabled = Boolean(saved.enabled);
          local.epoch = saved.epoch || 1;
        }
      }
      const savedIds = new Set(parsed.plugins.map((p) => p.id));
      data.plugins = data.plugins.filter((p) => savedIds.has(p.id) || p.source === "builtin");
    } catch (_) {
      // Ignore malformed storage
    }
  }

  function resolveEntry(uri) {
    if (!uri) return null;
    if (uri.scheme === "file" || !uri.containerChain || uri.containerChain.length === 0) {
      return data.fsEntries[uri.physicalPath] || null;
    }
    const hostEntry = data.fsEntries[uri.physicalPath];
    if (!hostEntry || !hostEntry.vfsTree) return null;
    const inner = uri.containerChain[uri.containerChain.length - 1].innerPath;
    if (hostEntry.vfsTree[inner]) {
      return {
        uri: M.cloneUri(uri),
        name: inner.split("/").pop() || hostEntry.name,
        kind: "vfs-dir",
        size: 0n,
        mtimeMs: hostEntry.mtimeMs,
        vfsChildren: hostEntry.vfsTree[inner],
      };
    }
    const vfsFile = data.vfsEntries[inner];
    if (!vfsFile) return null;
    return {
      uri: M.cloneUri(uri),
      name: vfsFile.name,
      ext: vfsFile.ext,
      kind: "vfs-file",
      size: BigInt(vfsFile.bytes.length),
      mtimeMs: hostEntry.mtimeMs,
      bytes: vfsFile.bytes,
      pngDimensions: vfsFile.pngDimensions,
    };
  }

  function getDirectoryEntries(dirUri) {
    if (dirUri.scheme === "vfs" && dirUri.containerChain.length > 0) {
      const host = data.fsEntries[dirUri.physicalPath];
      if (!host || !host.vfsTree) return [];
      const prefix = dirUri.containerChain[dirUri.containerChain.length - 1].innerPath;
      const children = host.vfsTree[prefix] || [];
      return children.map((innerPath) => {
        const isVfsDir = Boolean(host.vfsTree[innerPath]);
        const vfsFile = data.vfsEntries[innerPath];
        return {
          uri: {
            scheme: "vfs",
            physicalPath: dirUri.physicalPath,
            containerChain: [{ providerId: "pptx-explorer", innerPath }],
          },
          name: innerPath.split("/").pop(),
          ext: vfsFile ? vfsFile.ext : "",
          kind: isVfsDir ? "vfs-dir" : "vfs-file",
          size: vfsFile ? BigInt(vfsFile.bytes.length) : 0n,
          pngDimensions: vfsFile ? vfsFile.pngDimensions : undefined,
        };
      });
    }
    const dir = data.fsEntries[dirUri.physicalPath];
    if (!dir || !dir.children) return [];
    return dir.children.map((p) => data.fsEntries[p]).filter(Boolean);
  }

  function filterEntries(entries) {
    const q = state.filter.trim().toLowerCase();
    if (!q) return entries;
    if (q.startsWith("ext:")) {
      const ext = q.slice(4).replace(/^\./, "");
      if (!ext) return entries;
      return entries.filter((e) => (e.ext || "").toLowerCase() === "." + ext);
    }
    return entries.filter((e) => e.name.toLowerCase().includes(q));
  }

  function getExtensionColumnValue(entry) {
    if (entry.kind === "dir" || entry.kind === "vfs-dir") return "";
    if (entry.ext === ".png" && isPluginEnabled("com.bytexplorer.png-inspector")) {
      return entry.pngDimensions || "PNG";
    }
    if (entry.ext === ".pptx" && isPluginEnabled("com.bytexplorer.pptx-explorer")) {
      return entry.pptxMeta ? entry.pptxMeta.slideCount + " 页" : "OOXML";
    }
    if (entry.ext === ".mp4" && isPluginEnabled("com.bytexplorer.media-inspector")) {
      return entry.durationLabel || "MP4";
    }
    return "";
  }

  function pushHistory(dirUri) {
    const cloned = M.cloneUri(dirUri);
    const key = M.uriKey(cloned);
    if (state.historyIndex >= 0 && M.uriKey(state.history[state.historyIndex]) === key) {
      return;
    }
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(cloned);
    state.historyIndex = state.history.length - 1;
  }

  function navigateToDir(dirUri, recordHistory = true) {
    stopMediaPlayback();
    state.dirUri = M.cloneUri(dirUri);
    if (recordHistory) pushHistory(state.dirUri);
    const items = filterEntries(getDirectoryEntries(state.dirUri));
    const firstFile = items.find((e) => e.kind === "file" || e.kind === "vfs-file") || items[0] || null;
    if (firstFile && (firstFile.kind === "file" || firstFile.kind === "vfs-file")) {
      selectEntry(firstFile.uri, true);
    } else {
      state.selectedUri = firstFile ? M.cloneUri(firstFile.uri) : null;
      state.activeViewId = null;
      renderAll();
    }
  }

  function selectEntry(uri, resetView = false) {
    stopMediaPlayback();
    state.selectedUri = uri ? M.cloneUri(uri) : null;
    state.hex.scrollOffset = 0n;
    state.hex.cursorOffset = 0n;
    state.hex.searchHits = [];
    state.hexEditor.cursorOffset = 0;
    if (resetView) {
      state.activeViewId = null;
    }
    renderAll();
  }

  function openEntry(entry) {
    if (!entry) return;
    if (entry.kind === "dir" || entry.kind === "vfs-dir") {
      navigateToDir(entry.uri);
      return;
    }
    if (entry.vfsProviderId === "pptx-explorer" && isPluginEnabled("com.bytexplorer.pptx-explorer")) {
      navigateToDir({
        scheme: "vfs",
        physicalPath: entry.uri.physicalPath,
        containerChain: [{ providerId: "pptx-explorer", innerPath: "" }],
      });
      showStatus("VFS 已挂载: " + entry.name);
      return;
    }
    selectEntry(entry.uri, true);
  }

  function goUp() {
    if (state.dirUri.scheme === "vfs" && state.dirUri.containerChain.length > 0) {
      const inner = state.dirUri.containerChain[0].innerPath;
      if (!inner) {
        // Exit VFS container back to physical parent directory
        const parts = state.dirUri.physicalPath.split("\\");
        parts.pop();
        const parentPath = parts.join("\\") || "D:\\";
        navigateToDir({ scheme: "file", physicalPath: parentPath, containerChain: [] });
        return;
      }
      const segs = inner.split("/");
      segs.pop();
      navigateToDir({
        scheme: "vfs",
        physicalPath: state.dirUri.physicalPath,
        containerChain: [{ providerId: "pptx-explorer", innerPath: segs.join("/") }],
      });
      return;
    }
    const parts = state.dirUri.physicalPath.split("\\").filter(Boolean);
    if (parts.length <= 1) return;
    parts.pop();
    const nextPath = parts.length === 1 ? parts[0] + "\\" : parts.join("\\");
    if (data.fsEntries[nextPath]) {
      navigateToDir({ scheme: "file", physicalPath: nextPath, containerChain: [] });
    } else {
      showStatus("已达演示根目录边界");
    }
  }

  function getMatchedPreviewers(entry) {
    const list = [{ id: "core-hex", label: "Hex", priority: 0, pluginId: null }];
    if (!entry || entry.kind === "dir" || entry.kind === "vfs-dir") return list;

    for (const p of data.plugins) {
      if (!p.enabled || !p.previewer) continue;
      const pv = p.previewer;
      if (pv.id === "png-chunks" && entry.ext === ".png") {
        list.push({ ...pv, pluginId: p.id });
      } else if (pv.id === "pptx-overview" && entry.ext === ".pptx" && entry.kind === "file") {
        list.push({ ...pv, pluginId: p.id });
      } else if (pv.id === "media-stream" && entry.ext === ".mp4") {
        list.push({ ...pv, pluginId: p.id });
      } else if (pv.id === "hex-editor") {
        list.push({ ...pv, pluginId: p.id });
      } else if (pv.id === "bin-entropy") {
        list.push({ ...pv, pluginId: p.id });
      }
    }

    list.sort((a, b) => b.priority - a.priority);
    return list;
  }

  function getActivePreviewer(matched) {
    if (state.activeViewId) {
      const found = matched.find((m) => m.id === state.activeViewId);
      if (found) return found;
    }
    return matched[0];
  }

  // Reusable Host UI Kit: mountHexSlice
  function mountHexSlice(container, opts) {
    const bytes = opts.bytes || new Uint8Array(0);
    const startOffset = opts.startOffset || 0;
    const maxBytes = Math.min(bytes.length, opts.maxBytes || 64);
    const highlights = opts.highlights || [];

    const frame = document.createElement("div");
    frame.className = "hex-slice-frame";

    const hdr = document.createElement("div");
    hdr.className = "hex-slice-header";
    const titleSpan = document.createElement("span");
    titleSpan.textContent = "host.ui.mountHexSlice · " + (opts.title || "Slice");
    const probeSpan = document.createElement("span");
    probeSpan.textContent = "0x" + hexOffset(startOffset) + " (" + bytes.length + " B)";
    hdr.append(titleSpan, probeSpan);

    const rowsEl = document.createElement("div");
    rowsEl.className = "hex-slice-rows";

    const cols = 16;
    for (let r = 0; r < maxBytes; r += cols) {
      const rowEl = document.createElement("div");
      rowEl.className = "hex-row";

      const offEl = document.createElement("span");
      offEl.className = "hex-offset";
      offEl.textContent = hexOffset(startOffset + r);

      const bytesEl = document.createElement("span");
      bytesEl.className = "hex-bytes";

      const asciiEl = document.createElement("span");
      asciiEl.className = "hex-ascii";

      const end = Math.min(r + cols, maxBytes);
      for (let i = r; i < end; i++) {
        const b = bytes[i];
        const hl = highlights.find((h) => i >= h.start && i < h.end);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hex-byte" + (hl ? " " + hl.cls : "");
        btn.textContent = hexByte(b);
        btn.title = hl ? hl.label : "0x" + hexOffset(startOffset + i);
        btn.addEventListener("click", () => {
          probeSpan.textContent =
            "0x" + hexOffset(startOffset + i) + " = 0x" + hexByte(b) + " (" + b + ")" + (hl ? " · " + hl.label : "");
        });
        bytesEl.appendChild(btn);

        const ch = document.createElement("span");
        ch.className = "hex-ascii-ch" + (hl ? " " + hl.cls : "");
        ch.textContent = asciiChar(b);
        asciiEl.appendChild(ch);
      }

      rowEl.append(offEl, bytesEl, asciiEl);
      rowsEl.appendChild(rowEl);
    }

    frame.append(hdr, rowsEl);
    container.innerHTML = "";
    container.appendChild(frame);
  }

  function getPngAnnotations(entry) {
    if (!entry || entry.ext !== ".png" || !isPluginEnabled("com.bytexplorer.png-inspector") || !entry.bytes) {
      return [];
    }
    const out = [{ start: 0, end: 8, cls: "ann-1", label: "PNG Signature (8B)" }];
    const chunks = M.parsePngChunks(entry.bytes);
    for (const c of chunks) {
      out.push({ start: c.offset, end: c.offset + 4, cls: "ann-2", label: c.type + " Length" });
      out.push({ start: c.offset + 4, end: c.offset + 8, cls: "ann-3", label: c.type + " Type" });
      if (c.length > 0) {
        out.push({ start: c.dataStart, end: c.dataEnd, cls: "ann-1", label: c.type + " Data (" + c.length + "B)" });
      }
      out.push({ start: c.dataEnd, end: c.dataEnd + 4, cls: "ann-4", label: c.type + " CRC32" });
    }
    return out;
  }

  function renderDataInspector(sliceBytes, sliceBaseOffset) {
    const rel = Number(state.hex.cursorOffset - sliceBaseOffset);
    const wrap = document.createElement("div");
    wrap.className = "data-inspector";

    const endianBtn = document.createElement("button");
    endianBtn.type = "button";
    endianBtn.className = "pill-btn";
    endianBtn.textContent = state.hex.endian;
    endianBtn.setAttribute("aria-label", "切换字节序");
    endianBtn.addEventListener("click", () => {
      state.hex.endian = state.hex.endian === "LE" ? "BE" : "LE";
      renderPreviewBody();
    });

    const fields = document.createElement("div");
    fields.className = "inspector-fields";

    const le = state.hex.endian === "LE";
    const dv =
      rel >= 0 && rel < sliceBytes.length
        ? new DataView(sliceBytes.buffer, sliceBytes.byteOffset + rel, sliceBytes.length - rel)
        : null;

    const pairs = [
      ["Offset", "0x" + hexOffset(state.hex.cursorOffset)],
      ["UInt8", dv && dv.byteLength >= 1 ? String(dv.getUint8(0)) : "—"],
      ["Int8", dv && dv.byteLength >= 1 ? String(dv.getInt8(0)) : "—"],
      ["UInt16", dv && dv.byteLength >= 2 ? String(dv.getUint16(0, le)) : "—"],
      ["UInt32", dv && dv.byteLength >= 4 ? String(dv.getUint32(0, le)) : "—"],
      ["Float32", dv && dv.byteLength >= 4 ? dv.getFloat32(0, le).toPrecision(5) : "—"],
      ["Bits", dv && dv.byteLength >= 1 ? dv.getUint8(0).toString(2).padStart(8, "0") : "—"],
      ["ASCII", dv && dv.byteLength >= 1 ? asciiChar(dv.getUint8(0)) : "—"],
    ];

    for (const [k, v] of pairs) {
      const kv = document.createElement("div");
      kv.className = "inspector-kv";
      kv.innerHTML = "<span>" + k + "</span><span>" + v + "</span>";
      fields.appendChild(kv);
    }

    wrap.append(endianBtn, fields);
    return wrap;
  }

  function runHexSearch(entry, query) {
    state.hex.searchQuery = query;
    state.hex.searchHits = [];
    const q = query.trim();
    if (!q || !entry) return;

    const scanLen = entry.size > 65536n ? 65536 : Number(entry.size);
    const bytes = M.readFileSlice(entry, 0n, scanLen);
    let pattern = null;

    if (/^[0-9a-fA-F\s]+$/.test(q) && q.replace(/\s+/g, "").length >= 2 && q.replace(/\s+/g, "").length % 2 === 0) {
      const hex = q.replace(/\s+/g, "");
      pattern = new Uint8Array(hex.length / 2);
      for (let i = 0; i < pattern.length; i++) {
        pattern[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      }
    } else {
      pattern = new TextEncoder().encode(q);
    }

    for (let i = 0; i <= bytes.length - pattern.length; i++) {
      let ok = true;
      for (let j = 0; j < pattern.length; j++) {
        if (bytes[i + j] !== pattern[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        state.hex.searchHits.push(BigInt(i));
        if (state.hex.searchHits.length >= 64) break;
      }
    }
    if (state.hex.searchHits.length > 0) {
      const hit = state.hex.searchHits[0];
      state.hex.cursorOffset = hit;
      state.hex.scrollOffset = hit - (hit % BigInt(state.hex.bytesPerRow));
      showStatus("命中 " + state.hex.searchHits.length + " 处 @ 0x" + hexOffset(hit));
    } else {
      showStatus("未命中字节序列");
    }
  }

  function renderCoreHexView(entry) {
    const root = document.createElement("div");
    root.className = "hex-workspace";

    const size = typeof entry.size === "bigint" ? entry.size : BigInt(entry.bytes ? entry.bytes.length : 0);
    const bpr = state.hex.bytesPerRow;
    const rowsVisible = 16;
    const windowSize = bpr * rowsVisible;

    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar";

    const jumpInput = document.createElement("input");
    jumpInput.type = "text";
    jumpInput.placeholder = "跳转 0x...";
    jumpInput.setAttribute("aria-label", "跳转到十六进制偏移");
    jumpInput.style.width = "108px";
    jumpInput.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const raw = jumpInput.value.trim();
      try {
        const parsed = BigInt(raw.startsWith("0x") || raw.startsWith("0X") ? raw : "0x" + raw);
        if (parsed >= 0n && parsed < size) {
          state.hex.cursorOffset = parsed;
          state.hex.scrollOffset = parsed - (parsed % BigInt(bpr));
          renderPreviewBody();
        } else {
          showStatus("偏移超出文件边界");
        }
      } catch (_) {
        showStatus("无效十六进制偏移");
      }
    });

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.placeholder = "搜索 Hex / ASCII";
    searchInput.value = state.hex.searchQuery;
    searchInput.setAttribute("aria-label", "搜索字节序列");
    searchInput.style.width = "132px";
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        runHexSearch(entry, searchInput.value);
        renderPreviewBody();
      }
    });

    const colSelect = document.createElement("select");
    colSelect.setAttribute("aria-label", "每行字节数");
    for (const c of [8, 16, 32]) {
      const opt = document.createElement("option");
      opt.value = String(c);
      opt.textContent = c + " 列";
      opt.selected = c === bpr;
      colSelect.appendChild(opt);
    }
    colSelect.addEventListener("change", () => {
      state.hex.bytesPerRow = Number(colSelect.value);
      state.hex.scrollOffset = state.hex.scrollOffset - (state.hex.scrollOffset % BigInt(state.hex.bytesPerRow));
      renderPreviewBody();
    });

    const annList = getPngAnnotations(entry);
    const annToggle = document.createElement("button");
    annToggle.type = "button";
    annToggle.className = "pill-btn";
    annToggle.setAttribute("aria-pressed", String(state.hex.showAnnotations));
    annToggle.textContent = "标注";
    annToggle.hidden = annList.length === 0;
    annToggle.addEventListener("click", () => {
      state.hex.showAnnotations = !state.hex.showAnnotations;
      renderPreviewBody();
    });

    const pageIndex = state.hex.scrollOffset / 65536n;
    const pageTag = document.createElement("span");
    pageTag.className = "mono-tag";
    pageTag.textContent = "64KB Page #" + pageIndex.toString() + " · LRU";

    const annHoverTag = document.createElement("span");
    annHoverTag.className = "mono-tag";
    annHoverTag.style.marginLeft = "auto";
    annHoverTag.textContent = "只读";

    toolbar.append(jumpInput, searchInput, colSelect, annToggle, pageTag, annHoverTag);

    // Hex rows + Virtual scrollbar
    const scrollWrap = document.createElement("div");
    scrollWrap.className = "hex-scroll-wrap";

    const grid = document.createElement("div");
    grid.className = "hex-grid-scroll";

    const sliceBytes = M.readFileSlice(entry, state.hex.scrollOffset, windowSize);
    const hitSet = new Set(state.hex.searchHits.map((h) => h.toString()));

    for (let r = 0; r < sliceBytes.length; r += bpr) {
      const rowOffset = state.hex.scrollOffset + BigInt(r);
      const rowEl = document.createElement("div");
      rowEl.className = "hex-row";

      const offEl = document.createElement("span");
      offEl.className = "hex-offset";
      offEl.textContent = hexOffset(rowOffset, size > 0xffffffffn ? 10 : 8);

      const bytesEl = document.createElement("span");
      bytesEl.className = "hex-bytes";
      const asciiEl = document.createElement("span");
      asciiEl.className = "hex-ascii";

      const rowEnd = Math.min(r + bpr, sliceBytes.length);
      let groupEl = null;
      for (let i = r; i < rowEnd; i++) {
        if ((i - r) % 8 === 0) {
          groupEl = document.createElement("span");
          groupEl.className = "hex-byte-group";
          bytesEl.appendChild(groupEl);
        }
        const absOff = rowOffset + BigInt(i - r);
        const absNum = Number(absOff);
        const b = sliceBytes[i];
        const ann =
          state.hex.showAnnotations && absOff < 0x100000n
            ? annList.find((a) => absNum >= a.start && absNum < a.end)
            : null;
        const isCursor = absOff === state.hex.cursorOffset;
        const isMatch = hitSet.has(absOff.toString());

        const byteBtn = document.createElement("button");
        byteBtn.type = "button";
        byteBtn.className =
          "hex-byte" +
          (ann ? " " + ann.cls : "") +
          (isCursor ? " is-cursor" : "") +
          (isMatch ? " is-match" : "");
        byteBtn.textContent = hexByte(b);
        byteBtn.title = ann ? ann.label : "0x" + hexOffset(absOff);
        byteBtn.addEventListener("mouseenter", () => {
          if (ann) annHoverTag.textContent = ann.label;
        });
        byteBtn.addEventListener("click", () => {
          state.hex.cursorOffset = absOff;
          renderPreviewBody();
        });
        groupEl.appendChild(byteBtn);

        const ch = document.createElement("span");
        ch.className =
          "hex-ascii-ch" +
          (ann ? " " + ann.cls : "") +
          (isCursor ? " is-cursor" : "");
        ch.textContent = asciiChar(b);
        asciiEl.appendChild(ch);
      }

      rowEl.append(offEl, bytesEl, asciiEl);
      grid.appendChild(rowEl);
    }

    // Virtual 64-bit scrollbar rail
    const rail = document.createElement("div");
    rail.className = "hex-vscroll-rail";
    const maxRow = size > BigInt(windowSize) ? (size - BigInt(windowSize)) / BigInt(bpr) : 0n;
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "1000";
    slider.value = maxRow > 0n ? String((state.hex.scrollOffset / BigInt(bpr) * 1000n) / maxRow) : "0";
    slider.disabled = maxRow === 0n;
    slider.setAttribute("aria-label", "大文件虚拟滚动条");
    slider.addEventListener("input", () => {
      const ratio = BigInt(slider.value);
      const targetRow = (maxRow * ratio) / 1000n;
      state.hex.scrollOffset = targetRow * BigInt(bpr);
      state.hex.cursorOffset = state.hex.scrollOffset;
      renderPreviewBody();
    });

    const pct = document.createElement("span");
    pct.className = "mono-tag";
    pct.textContent = maxRow > 0n ? Math.round((Number(slider.value) / 10)) + "%" : "100%";
    rail.append(slider, pct);

    scrollWrap.append(grid, rail);
    root.append(toolbar, scrollWrap, renderDataInspector(sliceBytes, state.hex.scrollOffset));
    return root;
  }

  function renderPngPluginView(entry) {
    const root = document.createElement("div");
    root.className = "plugin-view";

    const chunks = M.parsePngChunks(entry.bytes);
    let width = 0;
    let height = 0;
    let bitDepth = 8;
    let colorType = 6;
    const ihdr = chunks.find((c) => c.type === "IHDR");
    if (ihdr && ihdr.data.length >= 13) {
      width = M.readU32BE(ihdr.data, 0);
      height = M.readU32BE(ihdr.data, 4);
      bitDepth = ihdr.data[8];
      colorType = ihdr.data[9];
    }

    const headerCard = document.createElement("div");
    headerCard.className = "wireframe-box png-header-grid";

    const thumb = document.createElement("div");
    thumb.className = "wireframe-canvas";
    thumb.innerHTML =
      '<span class="wireframe-tag">PNG Preview</span><span>' +
      width +
      " × " +
      height +
      "</span>";

    const metaCol = document.createElement("div");
    metaCol.style.display = "grid";
    metaCol.style.gap = "8px";

    const pills = document.createElement("div");
    pills.className = "spec-pills";
    const colorMap = { 0: "Grayscale", 2: "RGB", 3: "Indexed", 4: "Gray+Alpha", 6: "RGBA" };
    for (const txt of [
      width + "×" + height,
      bitDepth + "-bit",
      colorMap[colorType] || "Type " + colorType,
      chunks.length + " Chunks",
    ]) {
      const s = document.createElement("span");
      s.className = "spec-pill";
      s.textContent = txt;
      pills.appendChild(s);
    }

    const actionRow = document.createElement("div");
    actionRow.className = "inline-edit-row";
    const stripBtn = document.createElement("button");
    stripBtn.type = "button";
    stripBtn.className = "pill-btn";
    stripBtn.textContent = "清除非关键辅助块";
    stripBtn.disabled = entry.kind === "vfs-file" || !chunks.some((c) => c.type === "tEXt");
    stripBtn.addEventListener("click", () => stripPngAuxChunks(entry));
    actionRow.appendChild(stripBtn);

    if (entry.kind === "vfs-file") {
      const vfsNote = document.createElement("span");
      vfsNote.className = "mono-tag";
      vfsNote.textContent = "VFS 容器内只读流";
      actionRow.appendChild(vfsNote);
    }

    metaCol.append(pills, actionRow);
    headerCard.append(thumb, metaCol);

    const accordion = document.createElement("div");
    accordion.className = "chunk-accordion";

    chunks.forEach((chunk, idx) => {
      const details = document.createElement("details");
      details.className = "chunk-item";
      if (idx === 0) details.open = true;

      const summary = document.createElement("summary");
      const crcBadge = document.createElement("span");
      crcBadge.className = "spec-pill " + (chunk.crcOk ? "crc-ok" : "crc-bad");
      crcBadge.textContent = chunk.crcOk ? "CRC: OK" : "CRC: BAD";
      summary.innerHTML =
        "<strong>" +
        chunk.type +
        "</strong><span>0x" +
        hexOffset(chunk.offset) +
        "</span><span>" +
        chunk.length +
        " B</span>";
      summary.appendChild(crcBadge);

      const body = document.createElement("div");
      body.className = "chunk-body";

      if (chunk.type === "IHDR") {
        const info = document.createElement("div");
        info.className = "spec-pills";
        info.innerHTML =
          '<span class="spec-pill">Width: ' +
          width +
          '</span><span class="spec-pill">Height: ' +
          height +
          '</span><span class="spec-pill">' +
          (colorMap[colorType] || colorType) +
          "</span>";
        body.appendChild(info);
      }

      if (chunk.type === "tEXt" && entry.kind === "file") {
        const decoded = new TextDecoder().decode(chunk.data);
        const nullIdx = decoded.indexOf("\0");
        const key = nullIdx >= 0 ? decoded.slice(0, nullIdx) : "Comment";
        const val = nullIdx >= 0 ? decoded.slice(nullIdx + 1) : decoded;

        const editRow = document.createElement("div");
        editRow.className = "inline-edit-row";
        const valInput = document.createElement("input");
        valInput.type = "text";
        valInput.value = val;
        valInput.setAttribute("aria-label", "修改 tEXt 文本");
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "pill-btn";
        saveBtn.textContent = "更新 tEXt 并重算 CRC32";
        saveBtn.addEventListener("click", () => updatePngTextChunk(entry, key, valInput.value));
        editRow.append(valInput, saveBtn);
        body.appendChild(editRow);
      }

      const sliceHost = document.createElement("div");
      const rawChunk = entry.bytes.subarray(chunk.offset, chunk.offset + chunk.totalLength);
      mountHexSlice(sliceHost, {
        title: chunk.type + " Chunk",
        bytes: rawChunk,
        startOffset: chunk.offset,
        maxBytes: 48,
        highlights: [
          { start: 0, end: 4, cls: "ann-2", label: "Length" },
          { start: 4, end: 8, cls: "ann-3", label: "ChunkType" },
          { start: 8, end: 8 + chunk.length, cls: "ann-1", label: "Data" },
          { start: 8 + chunk.length, end: 12 + chunk.length, cls: "ann-4", label: "CRC32" },
        ],
      });

      body.appendChild(sliceHost);
      details.append(summary, body);
      accordion.appendChild(details);
    });

    root.append(headerCard, accordion);
    return root;
  }

  async function requestWriteConfirm(opts) {
    els.writeSummary.innerHTML = "";
    const rows = [
      ["写入插件", opts.pluginName],
      ["目标文件", opts.targetPath],
      ["写入原语", opts.primitive],
      ["改动摘要", opts.summary],
      ["expected_mtime", String(opts.expectedMtimeMs)],
    ];
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      els.writeSummary.append(dt, dd);
    }
    els.simulateConflict.checked = false;
    els.writeDialog.returnValue = "";
    els.writeDialog.showModal();

    return new Promise((resolve) => {
      state.writeConfirmResolver = resolve;
    });
  }

  els.writeDialog.addEventListener("close", () => {
    const val = els.writeDialog.returnValue;
    els.writeDialog.returnValue = "";
    const resolver = state.writeConfirmResolver;
    state.writeConfirmResolver = null;
    if (resolver) {
      resolver({
        confirmed: val === "confirm",
        simulateConflict: els.simulateConflict.checked,
      });
    }
  });

  async function stripPngAuxChunks(entry) {
    const chunks = M.parsePngChunks(entry.bytes);
    const sig = entry.bytes.subarray(0, 8);
    const kept = chunks
      .filter((c) => c.type !== "tEXt")
      .map((c) => entry.bytes.subarray(c.offset, c.offset + c.totalLength));
    let total = sig.length;
    for (const k of kept) total += k.length;
    const nextBytes = new Uint8Array(total);
    nextBytes.set(sig, 0);
    let pos = sig.length;
    for (const k of kept) {
      nextBytes.set(k, pos);
      pos += k.length;
    }

    const res = await requestWriteConfirm({
      pluginName: "PNG Chunk Inspector",
      targetPath: entry.uri.physicalPath,
      primitive: "bin_atomic_begin -> bin_atomic_commit",
      summary: "移除辅助 tEXt Chunk (" + entry.bytes.length + "B -> " + nextBytes.length + "B)",
      expectedMtimeMs: entry.mtimeMs,
    });
    if (!res.confirmed) return;
    if (res.simulateConflict) {
      state.externalModifiedKeys.add(M.uriKey(entry.uri));
      showStatus("ERR_CONFLICT_EXTERNAL_MODIFIED · 写入已中止");
      renderPreviewMeta(entry);
      return;
    }
    entry.bytes = nextBytes;
    entry.size = BigInt(nextBytes.length);
    entry.mtimeMs = Date.now();
    showStatus("原子写入完成 · 已清除 tEXt");
    renderAll();
  }

  async function updatePngTextChunk(entry, key, newVal) {
    const chunks = M.parsePngChunks(entry.bytes);
    const sig = entry.bytes.subarray(0, 8);
    const rebuilt = [];
    for (const c of chunks) {
      if (c.type === "tEXt") {
        const textBytes = new TextEncoder().encode(key + "\0" + newVal);
        rebuilt.push(M.makePngChunk("tEXt", textBytes));
      } else {
        rebuilt.push(entry.bytes.subarray(c.offset, c.offset + c.totalLength));
      }
    }
    let total = sig.length;
    for (const part of rebuilt) total += part.length;
    const nextBytes = new Uint8Array(total);
    nextBytes.set(sig, 0);
    let pos = sig.length;
    for (const part of rebuilt) {
      nextBytes.set(part, pos);
      pos += part.length;
    }

    const res = await requestWriteConfirm({
      pluginName: "PNG Chunk Inspector",
      targetPath: entry.uri.physicalPath,
      primitive: "bin_atomic_begin -> bin_atomic_commit",
      summary: "更新 tEXt[" + key + "] 并重算 CRC32",
      expectedMtimeMs: entry.mtimeMs,
    });
    if (!res.confirmed) return;
    if (res.simulateConflict) {
      state.externalModifiedKeys.add(M.uriKey(entry.uri));
      showStatus("ERR_CONFLICT_EXTERNAL_MODIFIED · 写入已中止");
      renderPreviewMeta(entry);
      return;
    }
    entry.bytes = nextBytes;
    entry.size = BigInt(nextBytes.length);
    entry.mtimeMs = Date.now();
    showStatus("tEXt 写回完成 · CRC32 已验证");
    renderAll();
  }

  function renderPptxPluginView(entry) {
    const root = document.createElement("div");
    root.className = "plugin-view";

    const meta = entry.pptxMeta;
    const slidesBox = document.createElement("div");
    slidesBox.className = "wireframe-box";
    slidesBox.style.display = "grid";
    slidesBox.style.gap = "8px";

    const topRow = document.createElement("div");
    topRow.style.display = "flex";
    topRow.style.justifyContent = "space-between";
    topRow.style.alignItems = "center";
    topRow.innerHTML =
      '<span class="wireframe-tag">pptx-explorer · ' +
      meta.slideCount +
      ' Slides</span><span class="mono-tag">ZIP 504B0304</span>';

    const grid = document.createElement("div");
    grid.className = "slide-grid";
    for (const s of meta.slides) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "slide-card";
      card.innerHTML =
        '<div class="slide-thumb">Slide #' +
        s.index +
        '</div><span>' +
        s.title +
        "</span>";
      card.addEventListener("click", () => drillIntoVfs(entry, s.path));
      grid.appendChild(card);
    }
    slidesBox.append(topRow, grid);

    const resBox = document.createElement("div");
    resBox.className = "wireframe-box";
    const table = document.createElement("table");
    table.className = "res-table";
    table.innerHTML = "<thead><tr><th>容器内路径</th><th>类型</th><th>大小</th><th>操作</th></tr></thead>";
    const tbody = document.createElement("tbody");

    for (const r of meta.resources) {
      const tr = document.createElement("tr");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill-btn";
      btn.textContent = "VFS 预览";
      btn.addEventListener("click", () => drillIntoVfs(entry, r.innerPath));

      tr.innerHTML =
        '<td class="mono">' +
        r.innerPath +
        "</td><td>" +
        r.type +
        '</td><td class="mono">' +
        M.formatBytes(r.size) +
        "</td>";
      const tdAct = document.createElement("td");
      tdAct.appendChild(btn);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    resBox.appendChild(table);
    root.append(slidesBox, resBox);
    return root;
  }

  function drillIntoVfs(hostEntry, innerPath) {
    const segs = innerPath.split("/");
    segs.pop();
    const folderPath = segs.join("/");
    state.dirUri = {
      scheme: "vfs",
      physicalPath: hostEntry.uri.physicalPath,
      containerChain: [{ providerId: "pptx-explorer", innerPath: folderPath }],
    };
    pushHistory(state.dirUri);
    selectEntry(
      {
        scheme: "vfs",
        physicalPath: hostEntry.uri.physicalPath,
        containerChain: [{ providerId: "pptx-explorer", innerPath }],
      },
      true
    );
    showStatus("VFS 内钻: " + innerPath);
  }

  function stopMediaPlayback() {
    state.media.playing = false;
    if (state.media.timerId) {
      clearInterval(state.media.timerId);
      state.media.timerId = null;
    }
  }

  function renderMediaPluginView(entry) {
    const root = document.createElement("div");
    root.className = "plugin-view";

    const duration = entry.durationSec || 252;
    const totalSize = entry.size;
    const rangeStart = (totalSize * BigInt(state.media.posSec)) / BigInt(duration);
    const rangeEnd = rangeStart + 524287n < totalSize ? rangeStart + 524287n : totalSize - 1n;

    const playerBox = document.createElement("div");
    playerBox.className = "wireframe-box media-player-wireframe";

    const canvas = document.createElement("div");
    canvas.className = "wireframe-canvas";
    canvas.innerHTML =
      '<span class="wireframe-tag">bx-media://localhost/tok_' +
      entry.name +
      "</span><span>" +
      (entry.resolution || "Video Stream") +
      "</span>";

    const rangeBadge = document.createElement("div");
    rangeBadge.className = "mono-tag";
    rangeBadge.textContent =
      "HTTP 206 Partial Content · Range: bytes=" +
      rangeStart.toString() +
      "-" +
      rangeEnd.toString() +
      " / " +
      totalSize.toString();

    const controls = document.createElement("div");
    controls.className = "media-controls";

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "pill-btn";
    playBtn.textContent = state.media.playing ? "暂停" : "播放";
    playBtn.addEventListener("click", () => {
      if (state.media.playing) {
        stopMediaPlayback();
      } else {
        state.media.playing = true;
        state.media.timerId = setInterval(() => {
          state.media.posSec = (state.media.posSec + 1) % duration;
          renderPreviewBody();
        }, 1000);
      }
      renderPreviewBody();
    });

    const scrub = document.createElement("input");
    scrub.type = "range";
    scrub.min = "0";
    scrub.max = String(duration);
    scrub.value = String(state.media.posSec);
    scrub.setAttribute("aria-label", "媒体播放进度");
    scrub.addEventListener("input", () => {
      state.media.posSec = Number(scrub.value);
      renderPreviewBody();
    });

    const timeTag = document.createElement("span");
    timeTag.className = "mono-tag";
    const fmt = (sec) =>
      String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
    timeTag.textContent = fmt(state.media.posSec) + " / " + fmt(duration);

    controls.append(playBtn, scrub, timeTag);
    playerBox.append(canvas, controls, rangeBadge);

    // MP4 Box Tree with mountHexSlice
    const hdr = entry.headerBytes || M.readFileSlice(entry, 0n, 128);
    const boxDefs = [
      { type: "ftyp", offset: 0, len: 32, desc: "ISO Base Media (isom / avc1)", open: true },
      { type: "moov > mvhd", offset: 40, len: 32, desc: "Timescale 1000 · Duration " + duration + "s", open: false },
      { type: "moov > trak > avcC", offset: 80, len: 24, desc: "H.264 High@L4.0 SPS/PPS", open: false },
      {
        type: "mdat",
        offset: 104,
        len: 16,
        desc: M.formatBytes(totalSize - 104n) + " · 跳读跳过载荷",
        open: false,
      },
    ];

    const acc = document.createElement("div");
    acc.className = "chunk-accordion";
    for (const b of boxDefs) {
      const det = document.createElement("details");
      det.className = "chunk-item";
      if (b.open) det.open = true;

      const sum = document.createElement("summary");
      sum.innerHTML =
        "<strong>" +
        b.type +
        "</strong><span>0x" +
        hexOffset(b.offset) +
        "</span><span class='mono-tag'>" +
        b.desc +
        "</span>";

      const body = document.createElement("div");
      body.className = "chunk-body";
      const sliceHost = document.createElement("div");
      mountHexSlice(sliceHost, {
        title: b.type + " Box",
        bytes: hdr.subarray(b.offset, Math.min(hdr.length, b.offset + b.len)),
        startOffset: b.offset,
        maxBytes: 32,
        highlights: [
          { start: 0, end: 4, cls: "ann-2", label: "Box Size" },
          { start: 4, end: 8, cls: "ann-3", label: "Box Type" },
        ],
      });
      body.appendChild(sliceHost);
      det.append(sum, body);
      acc.appendChild(det);
    }

    root.append(playerBox, acc);
    return root;
  }

  function getPatchMap(uri) {
    const key = M.uriKey(uri);
    if (!state.hexEditor.patches.has(key)) {
      state.hexEditor.patches.set(key, new Map());
      state.hexEditor.undoStacks.set(key, []);
      state.hexEditor.redoStacks.set(key, []);
    }
    return {
      key,
      patches: state.hexEditor.patches.get(key),
      undo: state.hexEditor.undoStacks.get(key),
      redo: state.hexEditor.redoStacks.get(key),
    };
  }

  function renderHexEditorView(entry) {
    const root = document.createElement("div");
    root.className = "hex-workspace";

    const isVfs = entry.kind === "vfs-file";
    const { key, patches, undo, redo } = getPatchMap(entry.uri);
    const slice = M.readFileSlice(entry, 0n, 256);

    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar";

    if (isVfs) {
      const guard = document.createElement("span");
      guard.className = "warn-pill";
      guard.textContent = "VFS 容器内部字节只读 · 禁止直接写回";
      toolbar.appendChild(guard);
    } else {
      const editInput = document.createElement("input");
      editInput.type = "text";
      editInput.maxLength = 2;
      editInput.style.width = "48px";
      const curOff = state.hexEditor.cursorOffset;
      const curVal = patches.has(curOff) ? patches.get(curOff) : slice[curOff] || 0;
      editInput.value = hexByte(curVal);
      editInput.setAttribute("aria-label", "修改当前字节十六进制值");

      const applyBtn = document.createElement("button");
      applyBtn.type = "button";
      applyBtn.className = "pill-btn";
      applyBtn.textContent = "覆写字节";
      applyBtn.addEventListener("click", () => {
        const parsed = parseInt(editInput.value.trim(), 16);
        if (Number.isNaN(parsed) || parsed < 0 || parsed > 255) {
          showStatus("请输入 00-FF 十六进制字节");
          return;
        }
        const prev = patches.has(curOff) ? patches.get(curOff) : slice[curOff];
        undo.push({ offset: curOff, prev, hadPatch: patches.has(curOff) });
        redo.length = 0;
        patches.set(curOff, parsed);
        renderPreviewBody();
      });

      const undoBtn = document.createElement("button");
      undoBtn.type = "button";
      undoBtn.className = "pill-btn";
      undoBtn.textContent = "撤销";
      undoBtn.disabled = undo.length === 0;
      undoBtn.addEventListener("click", () => {
        const op = undo.pop();
        if (!op) return;
        const curr = patches.has(op.offset) ? patches.get(op.offset) : slice[op.offset];
        redo.push({ offset: op.offset, next: curr });
        if (op.hadPatch) patches.set(op.offset, op.prev);
        else patches.delete(op.offset);
        renderPreviewBody();
      });

      const redoBtn = document.createElement("button");
      redoBtn.type = "button";
      redoBtn.className = "pill-btn";
      redoBtn.textContent = "重做";
      redoBtn.disabled = redo.length === 0;
      redoBtn.addEventListener("click", () => {
        const op = redo.pop();
        if (!op) return;
        const prev = patches.has(op.offset) ? patches.get(op.offset) : slice[op.offset];
        undo.push({ offset: op.offset, prev, hadPatch: patches.has(op.offset) });
        patches.set(op.offset, op.next);
        renderPreviewBody();
      });

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn-primary";
      saveBtn.textContent = "保存写回 (" + patches.size + ")";
      saveBtn.disabled = patches.size === 0;
      saveBtn.addEventListener("click", async () => {
        const res = await requestWriteConfirm({
          pluginName: "Hex Editor",
          targetPath: entry.uri.physicalPath,
          primitive: "bin_write_range (fs:write)",
          summary: "就地覆写 " + patches.size + " 个字节 (Piece Table Patch)",
          expectedMtimeMs: entry.mtimeMs,
        });
        if (!res.confirmed) return;
        if (res.simulateConflict) {
          state.externalModifiedKeys.add(key);
          showStatus("ERR_CONFLICT_EXTERNAL_MODIFIED · 请先刷新文件");
          renderPreviewMeta(entry);
          return;
        }
        if (entry.bytes) {
          for (const [off, val] of patches.entries()) {
            if (off < entry.bytes.length) entry.bytes[off] = val;
          }
        }
        patches.clear();
        undo.length = 0;
        redo.length = 0;
        entry.mtimeMs = Date.now();
        showStatus("bin_write_range 写入成功");
        renderAll();
      });

      toolbar.append(editInput, applyBtn, undoBtn, redoBtn, saveBtn);
    }

    const gridWrap = document.createElement("div");
    gridWrap.className = "hex-grid-scroll";

    for (let r = 0; r < slice.length; r += 16) {
      const rowEl = document.createElement("div");
      rowEl.className = "hex-row";
      const offEl = document.createElement("span");
      offEl.className = "hex-offset";
      offEl.textContent = hexOffset(r);

      const bytesEl = document.createElement("span");
      bytesEl.className = "hex-bytes";
      const asciiEl = document.createElement("span");
      asciiEl.className = "hex-ascii";

      const end = Math.min(r + 16, slice.length);
      for (let i = r; i < end; i++) {
        const isDirty = patches.has(i);
        const val = isDirty ? patches.get(i) : slice[i];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className =
          "hex-byte" +
          (i === state.hexEditor.cursorOffset ? " is-cursor" : "") +
          (isDirty ? " is-dirty" : "");
        btn.textContent = hexByte(val);
        btn.addEventListener("click", () => {
          state.hexEditor.cursorOffset = i;
          renderPreviewBody();
        });
        bytesEl.appendChild(btn);

        const ch = document.createElement("span");
        ch.className = "hex-ascii-ch" + (i === state.hexEditor.cursorOffset ? " is-cursor" : "");
        ch.textContent = asciiChar(val);
        asciiEl.appendChild(ch);
      }

      rowEl.append(offEl, bytesEl, asciiEl);
      gridWrap.appendChild(rowEl);
    }

    const footer = document.createElement("div");
    footer.className = "data-inspector";
    footer.innerHTML =
      '<span class="mono-tag">Patch Overlay</span><span class="mono-tag">光标 0x' +
      hexOffset(state.hexEditor.cursorOffset) +
      " · 未提交修改 " +
      patches.size +
      " B</span>";

    root.append(toolbar, gridWrap, footer);
    return root;
  }

  function renderEntropyPluginView(entry) {
    const root = document.createElement("div");
    root.className = "plugin-view";

    const slice = M.readFileSlice(entry, 0n, 4096);
    const buckets = 24;
    const step = Math.max(1, Math.floor(slice.length / buckets));
    const bars = [];
    for (let b = 0; b < buckets; b++) {
      const start = b * step;
      const end = Math.min(slice.length, start + step);
      const seen = new Set();
      for (let i = start; i < end; i++) seen.add(slice[i]);
      const ratio = end > start ? Math.min(1, seen.size / Math.min(64, end - start)) : 0;
      bars.push(Math.round(ratio * 100));
    }

    const box = document.createElement("div");
    box.className = "wireframe-box";
    box.style.display = "grid";
    box.style.gap = "8px";
    box.innerHTML = '<span class="wireframe-tag">bin-entropy · 本地导入插件 (?v=1)</span>';

    const svgBars = bars
      .map(
        (h, i) =>
          '<rect x="' +
          (i * 18 + 2) +
          '" y="' +
          (100 - h) +
          '" width="13" height="' +
          Math.max(4, h) +
          '" fill="currentColor" opacity="0.65" rx="1"/>'
      )
      .join("");

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 434 104");
    svg.style.width = "100%";
    svg.style.height = "120px";
    svg.innerHTML = svgBars;

    box.appendChild(svg);
    root.appendChild(box);
    return root;
  }

  function renderErrorBoundary(pluginId) {
    const plugin = getPlugin(pluginId);
    const card = document.createElement("div");
    card.className = "error-boundary-card";
    card.innerHTML =
      '<span class="wireframe-tag">PluginErrorBoundary</span>' +
      "<div><strong>" +
      (plugin ? plugin.name : pluginId) +
      "</strong> 渲染异常，已隔离崩溃。</div>";

    const actions = document.createElement("div");
    actions.className = "error-boundary-actions";

    const backHex = document.createElement("button");
    backHex.type = "button";
    backHex.className = "btn-primary";
    backHex.textContent = "切换回 Hex";
    backHex.addEventListener("click", () => {
      state.activeViewId = "core-hex";
      renderPreviewPane();
    });

    const disableBtn = document.createElement("button");
    disableBtn.type = "button";
    disableBtn.className = "pill-btn";
    disableBtn.textContent = "禁用此插件";
    disableBtn.addEventListener("click", () => {
      if (plugin) plugin.enabled = false;
      state.crashedPluginIds.delete(pluginId);
      state.activeViewId = "core-hex";
      saveSharedPluginState();
      renderAll();
      showStatus("已禁用异常插件");
    });

    actions.append(backHex, disableBtn);
    card.appendChild(actions);
    return card;
  }

  function renderBreadcrumb() {
    els.breadcrumb.innerHTML = "";
    const parts = state.dirUri.physicalPath.split("\\").filter(Boolean);
    let acc = "";
    parts.forEach((part, idx) => {
      acc = idx === 0 ? part + "\\" : acc.replace(/\\$/, "") + "\\" + part;
      const targetPath = acc;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "crumb-btn";
      btn.textContent = idx === 0 ? part + "\\" : part;
      btn.addEventListener("click", () => {
        if (data.fsEntries[targetPath]) {
          navigateToDir({ scheme: "file", physicalPath: targetPath, containerChain: [] });
        } else {
          showStatus("仅模拟工作区路径: " + targetPath);
        }
      });
      els.breadcrumb.appendChild(btn);

      if (idx < parts.length - 1 || state.dirUri.containerChain.length > 0) {
        const sep = document.createElement("span");
        sep.className = "crumb-sep";
        sep.textContent = "›";
        els.breadcrumb.appendChild(sep);
      }
    });

    if (state.dirUri.scheme === "vfs" && state.dirUri.containerChain.length > 0) {
      const inner = state.dirUri.containerChain[0].innerPath;
      const segs = inner ? inner.split("/") : [];
      const rootBtn = document.createElement("button");
      rootBtn.type = "button";
      rootBtn.className = "crumb-btn is-vfs";
      rootBtn.textContent = "VFS";
      rootBtn.addEventListener("click", () => {
        navigateToDir({
          scheme: "vfs",
          physicalPath: state.dirUri.physicalPath,
          containerChain: [{ providerId: "pptx-explorer", innerPath: "" }],
        });
      });
      els.breadcrumb.appendChild(rootBtn);

      let vfsAcc = "";
      segs.forEach((seg) => {
        const sep = document.createElement("span");
        sep.className = "crumb-sep";
        sep.textContent = "›";
        els.breadcrumb.appendChild(sep);

        vfsAcc = vfsAcc ? vfsAcc + "/" + seg : seg;
        const targetInner = vfsAcc;
        const vBtn = document.createElement("button");
        vBtn.type = "button";
        vBtn.className = "crumb-btn is-vfs";
        vBtn.textContent = seg;
        vBtn.addEventListener("click", () => {
          navigateToDir({
            scheme: "vfs",
            physicalPath: state.dirUri.physicalPath,
            containerChain: [{ providerId: "pptx-explorer", innerPath: targetInner }],
          });
        });
        els.breadcrumb.appendChild(vBtn);
      });
    }
  }

  function renderFavorites() {
    els.favoritesBar.innerHTML = "";
    for (const fav of data.favorites) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fav-btn";
      const active =
        state.dirUri.scheme === "file" && state.dirUri.physicalPath === fav.path;
      btn.setAttribute("aria-pressed", String(active));
      btn.textContent = fav.label;
      btn.addEventListener("click", () => {
        navigateToDir({ scheme: "file", physicalPath: fav.path, containerChain: [] });
      });
      els.favoritesBar.appendChild(btn);
    }
  }

  function renderFileList() {
    const entries = filterEntries(getDirectoryEntries(state.dirUri));
    const selectedKey = M.uriKey(state.selectedUri);
    els.fileList.innerHTML = "";

    const activeExtLabels = data.plugins
      .filter((p) => p.enabled && p.explorerColumn)
      .map((p) => p.explorerColumn.label);
    els.colExtHeader.textContent = activeExtLabels.length > 0 ? activeExtLabels[0] : "—";

    for (const entry of entries) {
      const tr = document.createElement("tr");
      const key = M.uriKey(entry.uri);
      tr.setAttribute("aria-selected", String(key === selectedKey));
      tr.tabIndex = 0;

      const tdName = document.createElement("td");
      const cell = document.createElement("div");
      cell.className = "entry-name-cell";

      const isDir = entry.kind === "dir" || entry.kind === "vfs-dir";
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 16 16");
      icon.setAttribute("aria-hidden", "true");
      icon.setAttribute("class", "entry-icon");
      icon.innerHTML = isDir
        ? '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12V4.5z" fill="none" stroke="currentColor" stroke-width="1.3"/>'
        : '<path d="M3.5 2.5h6L12.5 5.5v8a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/>';

      const label = document.createElement("span");
      label.className = "entry-label";
      label.textContent = entry.name;
      cell.append(icon, label);

      if (entry.vfsProviderId === "pptx-explorer" && isPluginEnabled("com.bytexplorer.pptx-explorer")) {
        const tag = document.createElement("span");
        tag.className = "vfs-tag";
        tag.textContent = "VFS";
        cell.appendChild(tag);
      }

      tdName.appendChild(cell);

      const tdSize = document.createElement("td");
      tdSize.className = "col-size";
      tdSize.textContent = isDir ? "—" : M.formatBytes(entry.size);

      const tdExt = document.createElement("td");
      tdExt.className = "col-ext";
      tdExt.textContent = getExtensionColumnValue(entry);

      tr.append(tdName, tdSize, tdExt);

      tr.addEventListener("click", () => selectEntry(entry.uri, true));
      tr.addEventListener("dblclick", () => openEntry(entry));
      tr.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        selectEntry(entry.uri, true);
        openContextMenu(entry, e.clientX, e.clientY);
      });

      els.fileList.appendChild(tr);
    }

    const selEntry = resolveEntry(state.selectedUri);
    const canModifyPhysical = Boolean(selEntry && selEntry.uri.scheme === "file");
    els.btnRename.disabled = !canModifyPhysical;
    els.btnTrash.disabled = !canModifyPhysical;
    els.btnBack.disabled = state.historyIndex <= 0;
    els.btnForward.disabled = state.historyIndex >= state.history.length - 1;
  }

  function renderPreviewMeta(entry) {
    if (!entry || entry.kind === "dir" || entry.kind === "vfs-dir") {
      els.metaSize.textContent = "—";
      els.metaVfs.hidden = true;
      els.btnExternalRefresh.hidden = true;
      return;
    }
    els.metaSize.textContent = entry.logicalSizeLabel || M.formatBytes(entry.size);
    els.metaVfs.hidden = entry.kind !== "vfs-file";
    els.btnExternalRefresh.hidden = !state.externalModifiedKeys.has(M.uriKey(entry.uri));
  }

  function renderPreviewPane() {
    const entry = resolveEntry(state.selectedUri);
    const matched = getMatchedPreviewers(entry);
    const active = getActivePreviewer(matched);

    els.viewTabs.innerHTML = "";
    for (const view of matched) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "view-capsule";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(view.id === active.id));
      btn.textContent = view.label;
      btn.addEventListener("click", () => {
        stopMediaPlayback();
        state.activeViewId = view.id;
        renderPreviewPane();
      });
      els.viewTabs.appendChild(btn);
    }

    renderPreviewMeta(entry);
    renderPreviewBody();
  }

  function renderPreviewBody() {
    const entry = resolveEntry(state.selectedUri);
    els.previewBody.innerHTML = "";

    if (!entry || entry.kind === "dir" || entry.kind === "vfs-dir") {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.innerHTML =
        '<span class="wireframe-tag">ByteXplorer</span><span>选择左侧文件查看只读 Hex 或格式结构</span>';
      els.previewBody.appendChild(empty);
      return;
    }

    const matched = getMatchedPreviewers(entry);
    const active = getActivePreviewer(matched);

    if (active.pluginId && state.crashedPluginIds.has(active.pluginId)) {
      els.previewBody.appendChild(renderErrorBoundary(active.pluginId));
      return;
    }

    if (active.id === "png-chunks") {
      els.previewBody.appendChild(renderPngPluginView(entry));
    } else if (active.id === "pptx-overview") {
      els.previewBody.appendChild(renderPptxPluginView(entry));
    } else if (active.id === "media-stream") {
      els.previewBody.appendChild(renderMediaPluginView(entry));
    } else if (active.id === "hex-editor") {
      els.previewBody.appendChild(renderHexEditorView(entry));
    } else if (active.id === "bin-entropy") {
      els.previewBody.appendChild(renderEntropyPluginView(entry));
    } else {
      els.previewBody.appendChild(renderCoreHexView(entry));
    }
  }

  function renderPluginDrawer() {
    els.pluginCountBadge.textContent = String(data.plugins.filter((p) => p.enabled).length);
    els.pluginList.innerHTML = "";

    for (const p of data.plugins) {
      const card = document.createElement("div");
      card.className = "plugin-card";

      const top = document.createElement("div");
      top.className = "plugin-card-top";

      const title = document.createElement("div");
      title.className = "plugin-title";
      title.innerHTML =
        "<span>" +
        p.name +
        '</span><span class="mono-tag">v' +
        p.version +
        " · ?v=" +
        p.epoch +
        "</span>";

      const controls = document.createElement("div");
      controls.style.display = "flex";
      controls.style.alignItems = "center";
      controls.style.gap = "4px";

      if (p.source === "dev") {
        const reloadBtn = document.createElement("button");
        reloadBtn.type = "button";
        reloadBtn.className = "icon-btn icon-btn-sm";
        reloadBtn.title = "热重载 (?v=epoch++)";
        reloadBtn.setAttribute("aria-label", "热重载 " + p.name);
        reloadBtn.innerHTML =
          '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.4-3.5M13 2.5v2.5h-2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
        reloadBtn.addEventListener("click", () => {
          p.epoch += 1;
          saveSharedPluginState();
          renderPluginDrawer();
          showStatus("热重载 " + p.name + " (?v=" + p.epoch + ")");
        });
        controls.appendChild(reloadBtn);
      }

      if (p.previewer) {
        const crashBtn = document.createElement("button");
        crashBtn.type = "button";
        crashBtn.className = "icon-btn icon-btn-sm";
        crashBtn.title = state.crashedPluginIds.has(p.id) ? "恢复插件状态" : "模拟插件异常 (ErrorBoundary)";
        crashBtn.setAttribute("aria-label", "切换异常模拟 " + p.name);
        crashBtn.innerHTML =
          '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5l6 11H2l6-11z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 6.5v3M8 11.5v.3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
        crashBtn.addEventListener("click", () => {
          if (state.crashedPluginIds.has(p.id)) state.crashedPluginIds.delete(p.id);
          else state.crashedPluginIds.add(p.id);
          renderPreviewPane();
          showStatus(state.crashedPluginIds.has(p.id) ? "已触发插件异常隔离" : "已恢复插件");
        });
        controls.appendChild(crashBtn);
      }

      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = p.enabled;
      toggle.setAttribute("aria-label", "启用 " + p.name);
      toggle.addEventListener("change", () => {
        p.enabled = toggle.checked;
        if (!p.enabled && state.dirUri.scheme === "vfs" && p.id === "com.bytexplorer.pptx-explorer") {
          const parts = state.dirUri.physicalPath.split("\\");
          parts.pop();
          state.dirUri = { scheme: "file", physicalPath: parts.join("\\") || "D:\\", containerChain: [] };
        }
        syncThemeFromPlugins();
        saveSharedPluginState();
        renderAll();
        showStatus((p.enabled ? "已启用 " : "已禁用 ") + p.name);
      });

      const uninstBtn = document.createElement("button");
      uninstBtn.type = "button";
      uninstBtn.className = "icon-btn icon-btn-sm";
      uninstBtn.title = "卸载";
      uninstBtn.setAttribute("aria-label", "卸载 " + p.name);
      uninstBtn.innerHTML =
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
      uninstBtn.addEventListener("click", () => {
        data.plugins = data.plugins.filter((item) => item.id !== p.id);
        if (state.dirUri.scheme === "vfs" && p.id === "com.bytexplorer.pptx-explorer") {
          const parts = state.dirUri.physicalPath.split("\\");
          parts.pop();
          state.dirUri = { scheme: "file", physicalPath: parts.join("\\") || "D:\\", containerChain: [] };
        }
        syncThemeFromPlugins();
        saveSharedPluginState();
        renderAll();
        showStatus("已卸载 " + p.name + " · Disposable 已清理");
      });

      controls.append(toggle, uninstBtn);
      top.append(title, controls);

      const meta = document.createElement("div");
      meta.className = "plugin-card-meta";
      const srcLabel = { builtin: "内置", local: "本地安装", dev: "开发链接" }[p.source] || p.source;
      const srcBadge = document.createElement("span");
      srcBadge.className = "perm-chip";
      srcBadge.textContent = srcLabel;

      const perms = document.createElement("div");
      perms.className = "perm-row";
      for (const perm of p.permissions) {
        const chip = document.createElement("span");
        chip.className = "perm-chip";
        chip.textContent = perm;
        perms.appendChild(chip);
      }

      meta.append(srcBadge, perms);
      card.append(top, meta);
      els.pluginList.appendChild(card);
    }
  }

  function renderAll() {
    syncThemeFromPlugins();
    renderBreadcrumb();
    renderFavorites();
    renderFileList();
    renderPreviewPane();
    renderPluginDrawer();
  }

  function createEntryInCurrentDir(isDir) {
    if (state.dirUri.scheme === "vfs") {
      showStatus("VFS 容器目录不支持直接新建");
      return;
    }
    const parent = data.fsEntries[state.dirUri.physicalPath];
    if (!parent || !parent.children) return;

    const base = isDir ? "new-folder" : "untitled.bin";
    let name = base;
    let idx = 1;
    while (data.fsEntries[parent.uri.physicalPath + "\\" + name]) {
      idx += 1;
      name = isDir ? "new-folder-" + idx : "untitled-" + idx + ".bin";
    }
    const fullPath = parent.uri.physicalPath + "\\" + name;
    data.fsEntries[fullPath] = {
      uri: { scheme: "file", physicalPath: fullPath, containerChain: [] },
      name,
      ext: isDir ? "" : ".bin",
      kind: isDir ? "dir" : "file",
      size: isDir ? 0n : 64n,
      mtimeMs: Date.now(),
      children: isDir ? [] : undefined,
      bytes: isDir ? undefined : new Uint8Array(64).map((_, i) => i),
    };
    parent.children.push(fullPath);
    if (!isDir) selectEntry(data.fsEntries[fullPath].uri, true);
    else renderAll();
    showStatus((isDir ? "已新建目录 " : "已新建文件 ") + name);
  }

  function renameEntry(entry) {
    if (!entry || entry.uri.scheme !== "file") return;
    const next = window.prompt("重命名", entry.name);
    if (!next || next.trim() === "" || next === entry.name) return;
    const clean = next.trim();
    const parts = entry.uri.physicalPath.split("\\");
    parts.pop();
    const parentPath = parts.join("\\");
    const newPath = parentPath + "\\" + clean;
    if (data.fsEntries[newPath]) {
      showStatus("目标名称已存在");
      return;
    }
    const oldPath = entry.uri.physicalPath;
    delete data.fsEntries[oldPath];
    entry.name = clean;
    const dotIdx = clean.lastIndexOf(".");
    entry.ext = dotIdx >= 0 ? clean.slice(dotIdx).toLowerCase() : "";
    entry.uri.physicalPath = newPath;
    data.fsEntries[newPath] = entry;

    const parent = data.fsEntries[parentPath];
    if (parent && parent.children) {
      parent.children = parent.children.map((p) => (p === oldPath ? newPath : p));
    }
    selectEntry(entry.uri, true);
    showStatus("已重命名为 " + clean);
  }

  function trashEntry(entry) {
    if (!entry || entry.uri.scheme !== "file") return;
    const oldPath = entry.uri.physicalPath;
    const parts = oldPath.split("\\");
    parts.pop();
    const parentPath = parts.join("\\");
    const parent = data.fsEntries[parentPath];
    if (parent && parent.children) {
      parent.children = parent.children.filter((p) => p !== oldPath);
    }
    delete data.fsEntries[oldPath];
    state.selectedUri = null;
    renderAll();
    showStatus("已移入回收站: " + entry.name);
  }

  function openContextMenu(entry, clientX, clientY) {
    els.contextMenu.innerHTML = "";
    const addAction = (label, fn) => {
      const li = document.createElement("li");
      li.setAttribute("role", "none");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "menuitem");
      btn.textContent = label;
      btn.addEventListener("click", () => {
        if (els.contextMenu.hidePopover) els.contextMenu.hidePopover();
        fn();
      });
      li.appendChild(btn);
      els.contextMenu.appendChild(li);
    };

    addAction("在新窗口打开", () => openInNewWindow(entry.uri));
    addAction("在系统管理器中定位", () => showStatus("Reveal in OS: " + entry.uri.physicalPath));

    if (entry.ext === ".png" && entry.kind === "file" && isPluginEnabled("com.bytexplorer.png-inspector")) {
      const sep = document.createElement("li");
      sep.className = "context-sep";
      sep.setAttribute("role", "separator");
      els.contextMenu.appendChild(sep);
      addAction("清除非关键 PNG 辅助块", () => stripPngAuxChunks(entry));
    }

    if (entry.uri.scheme === "file") {
      const sep = document.createElement("li");
      sep.className = "context-sep";
      sep.setAttribute("role", "separator");
      els.contextMenu.appendChild(sep);
      addAction("重命名 (F2)", () => renameEntry(entry));
      addAction("移入回收站 (Delete)", () => trashEntry(entry));
    }

    if (els.contextMenu.showPopover) {
      els.contextMenu.showPopover();
      const rect = els.contextMenu.getBoundingClientRect();
      const left = Math.min(clientX, window.innerWidth - rect.width - 8);
      const top = Math.min(clientY, window.innerHeight - rect.height - 8);
      els.contextMenu.style.position = "fixed";
      els.contextMenu.style.left = Math.max(8, left) + "px";
      els.contextMenu.style.top = Math.max(8, top) + "px";
    }
  }

  function openInNewWindow(targetUri) {
    const dir = encodeURIComponent(state.dirUri.physicalPath);
    const file = targetUri ? encodeURIComponent(targetUri.physicalPath) : "";
    const url = "index.html?path=" + dir + (file ? "&file=" + file : "");
    window.open(url, "_blank", "noopener");
  }

  // Event Wiring
  els.btnBack.addEventListener("click", () => {
    if (state.historyIndex > 0) {
      state.historyIndex -= 1;
      navigateToDir(state.history[state.historyIndex], false);
    }
  });

  els.btnForward.addEventListener("click", () => {
    if (state.historyIndex < state.history.length - 1) {
      state.historyIndex += 1;
      navigateToDir(state.history[state.historyIndex], false);
    }
  });

  els.btnEditPath.addEventListener("click", () => {
    els.breadcrumb.hidden = true;
    els.pathInput.hidden = false;
    els.pathInput.value = state.dirUri.physicalPath;
    els.pathInput.focus();
    els.pathInput.select();
  });

  els.pathInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const target = els.pathInput.value.trim();
      els.pathInput.hidden = true;
      els.breadcrumb.hidden = false;
      if (data.fsEntries[target] && data.fsEntries[target].kind === "dir") {
        navigateToDir({ scheme: "file", physicalPath: target, containerChain: [] });
      } else {
        showStatus("路径不存在或非演示目录: " + target);
      }
    } else if (e.key === "Escape") {
      els.pathInput.hidden = true;
      els.breadcrumb.hidden = false;
    }
  });

  els.pathInput.addEventListener("blur", () => {
    els.pathInput.hidden = true;
    els.breadcrumb.hidden = false;
  });

  els.filterInput.addEventListener("input", () => {
    state.filter = els.filterInput.value;
    renderFileList();
  });

  els.btnNewWindow.addEventListener("click", () => openInNewWindow(state.selectedUri));
  els.btnUp.addEventListener("click", goUp);
  els.btnNewFolder.addEventListener("click", () => createEntryInCurrentDir(true));
  els.btnNewFile.addEventListener("click", () => createEntryInCurrentDir(false));
  els.btnRename.addEventListener("click", () => renameEntry(resolveEntry(state.selectedUri)));
  els.btnTrash.addEventListener("click", () => trashEntry(resolveEntry(state.selectedUri)));

  els.btnExternalRefresh.addEventListener("click", () => {
    const entry = resolveEntry(state.selectedUri);
    if (!entry) return;
    state.externalModifiedKeys.delete(M.uriKey(entry.uri));
    entry.mtimeMs = Date.now();
    renderAll();
    showStatus("已刷新最新文件元数据");
  });

  // Plugin Drawer modal lifecycle & closedby="any" fallback
  els.btnPlugins.addEventListener("click", () => {
    els.pluginDrawer.showModal();
    els.btnPlugins.setAttribute("aria-expanded", "true");
  });
  els.drawerClose.addEventListener("click", () => els.pluginDrawer.close());
  els.pluginDrawer.addEventListener("close", () => {
    els.btnPlugins.setAttribute("aria-expanded", "false");
  });

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    els.pluginDrawer.addEventListener("pointerdown", (e) => {
      pressedOutside = outside(e, els.pluginDrawer);
    });
    els.pluginDrawer.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e, els.pluginDrawer)) els.pluginDrawer.close();
    });
  }

  els.btnImportPlugin.addEventListener("click", () => {
    if (getPlugin(data.importablePluginTemplate.id)) {
      showStatus("bin-entropy.bxplugin 已存在");
      return;
    }
    data.plugins.push({ ...data.importablePluginTemplate });
    saveSharedPluginState();
    renderAll();
    showStatus("已导入 bin-entropy.bxplugin (?v=1)");
  });

  els.btnLinkDev.addEventListener("click", () => {
    let theme = getPlugin("com.bytexplorer.mono-blueprint");
    if (!theme) {
      theme = {
        id: "com.bytexplorer.mono-blueprint",
        name: "Mono Blueprint Theme",
        version: "0.9.0",
        source: "dev",
        enabled: true,
        epoch: 1,
        permissions: ["ui:theme"],
        themeId: "mono-blueprint",
      };
      data.plugins.push(theme);
    } else {
      theme.enabled = true;
      theme.epoch += 1;
    }
    saveSharedPluginState();
    renderAll();
    showStatus("已挂载开发主题目录 (?v=" + theme.epoch + ")");
  });

  els.btnRescanPlugins.addEventListener("click", () => {
    renderPluginDrawer();
    showStatus("重新扫描完成 · " + data.plugins.length + " 个插件");
  });

  // Splitter Drag & Keyboard
  let dragging = false;
  els.splitter.addEventListener("pointerdown", (e) => {
    dragging = true;
    els.splitter.setPointerCapture(e.pointerId);
  });
  els.splitter.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const w = Math.max(220, Math.min(600, e.clientX));
    document.documentElement.style.setProperty("--left-width", w + "px");
    els.splitter.setAttribute("aria-valuenow", String(Math.round(w)));
  });
  els.splitter.addEventListener("pointerup", () => {
    dragging = false;
  });
  els.splitter.addEventListener("keydown", (e) => {
    const cur = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--left-width"), 10) || 340;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = Math.max(220, Math.min(600, cur + (e.key === "ArrowRight" ? 20 : -20)));
      document.documentElement.style.setProperty("--left-width", next + "px");
      els.splitter.setAttribute("aria-valuenow", String(next));
    }
  });

  // Explorer Keyboard Navigation
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      els.btnEditPath.click();
      return;
    }
    const activeTag = document.activeElement ? document.activeElement.tagName : "";
    if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") return;
    if (els.pluginDrawer.open || els.writeDialog.open) return;

    const entries = filterEntries(getDirectoryEntries(state.dirUri));
    if (entries.length === 0) return;
    const curIdx = entries.findIndex((item) => M.uriKey(item.uri) === M.uriKey(state.selectedUri));

    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = entries[Math.min(entries.length - 1, curIdx + 1)];
      selectEntry(next.uri, true);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = entries[Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)];
      selectEntry(prev.uri, true);
    } else if (e.key === "Enter" && curIdx >= 0 && document.activeElement.closest("#explorer-pane")) {
      e.preventDefault();
      openEntry(entries[curIdx]);
    } else if (e.key === "Backspace" && document.activeElement.closest("#explorer-pane")) {
      e.preventDefault();
      goUp();
    } else if (e.key === "F2" && curIdx >= 0) {
      e.preventDefault();
      renameEntry(entries[curIdx]);
    } else if (e.key === "Delete" && curIdx >= 0 && document.activeElement.closest("#explorer-pane")) {
      e.preventDefault();
      trashEntry(entries[curIdx]);
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      loadSharedPluginState();
      renderAll();
      showStatus("已同步跨窗口插件状态");
    }
  });

  // Initialize from URL query parameters
  loadSharedPluginState();
  const params = new URLSearchParams(window.location.search);
  const initPath = params.get("path");
  const initFile = params.get("file");
  if (initPath && data.fsEntries[initPath]) {
    state.dirUri = { scheme: "file", physicalPath: initPath, containerChain: [] };
  }
  pushHistory(state.dirUri);
  if (initFile && data.fsEntries[initFile]) {
    state.selectedUri = { scheme: "file", physicalPath: initFile, containerChain: [] };
  }
  renderAll();
})();
