import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes } from "../../_pptx-shared/zip";
import {
  extractArchiveEntryBytes,
  parseArchive,
  type ArchiveEntry,
  type ParsedArchive,
} from "../../_office-shared/archive";
import { renderArchiveInspectorBody } from "../../_office-shared/archive-inspector";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import {
  decodeTextBytes,
  detectMagicLabel,
  detectTextInfo,
  escapeHtml,
  formatBytes,
  formatHexOffset,
  formatLeadingHex,
  type TextInfo,
} from "../../_office-shared/text";
import {
  copyWithToast,
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

type ZipKindFilter = "all" | "text" | "image" | "binary";

interface ZipTreeNode {
  name: string;
  path: string;
  dirs: Map<string, ZipTreeNode>;
  files: ArchiveEntry[];
}

type FlatZipItem =
  | { kind: "dir"; name: string; path: string; depth: number; isCollapsed: boolean }
  | { kind: "file"; entry: ArchiveEntry; baseName: string; depth: number };

function buildZipTreeNodes(entries: ArchiveEntry[]): ZipTreeNode {
  const root: ZipTreeNode = { name: "", path: "", dirs: new Map(), files: [] };
  for (const entry of entries) {
    const parts = entry.name.split("/").filter(Boolean);
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      const dirPath = cur.path ? `${cur.path}/${seg}` : seg;
      if (!cur.dirs.has(seg)) {
        cur.dirs.set(seg, { name: seg, path: dirPath, dirs: new Map(), files: [] });
      }
      cur = cur.dirs.get(seg)!;
    }
    cur.files.push(entry);
  }
  return root;
}

function flattenZipTree(
  dirNode: ZipTreeNode,
  depth: number,
  collapsedSet: Set<string>,
  forceExpand: boolean,
  out: FlatZipItem[] = []
): FlatZipItem[] {
  const subDirs = [...dirNode.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const d of subDirs) {
    const isCollapsed = !forceExpand && collapsedSet.has(d.path);
    out.push({ kind: "dir", name: d.name, path: d.path, depth, isCollapsed });
    if (!isCollapsed) {
      flattenZipTree(d, depth + 1, collapsedSet, forceExpand, out);
    }
  }
  const subFiles = [...dirNode.files].sort((a, b) => {
    const ba = a.name.split("/").pop() || a.name;
    const bb = b.name.split("/").pop() || b.name;
    return ba.localeCompare(bb);
  });
  for (const f of subFiles) {
    out.push({ kind: "file", entry: f, baseName: f.name.split("/").pop() || f.name, depth });
  }
  return out;
}

function getZipEntryIcon(entry: ArchiveEntry): string {
  if (entry.entryKind === "image") return ICONS.fileImage;
  if (entry.entryKind === "markdown") return ICONS.fileMarkdown;
  if (entry.entryKind === "csv") return ICONS.fileSheet;
  if (entry.entryKind === "code") return ICONS.fileCode;
  if (entry.entryKind === "text") return ICONS.fileText;
  return ICONS.fileBinary;
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let rawBytes: Uint8Array | null = null;
    let archive: ParsedArchive | null = null;
    let parseError: "invalid" | "read" | "empty" | "oversize" | null = null;
    let readErrorMessage: string | undefined;
    let isLoading = true;
    let loadToken = 0;
    let inspectToken = 0;
    const blobUrls: string[] = [];

    let filterQuery = "";
    let kindFilter: ZipKindFilter = "all";
    let entrySubView: "preview" | "source" = "preview";
    let selectedEntryName = "";
    const collapsedDirs = new Set<string>();

    if (ctx.payload && typeof ctx.payload === "object" && "entryName" in ctx.payload) {
      const raw = (ctx.payload as { entryName?: unknown }).entryName;
      if (typeof raw === "string") selectedEntryName = raw;
    }

    function revokeBlobUrls() {
      for (const url of blobUrls) URL.revokeObjectURL(url);
      blobUrls.length = 0;
    }

    const root = document.createElement("div");
    root.className = "office-root";
    root.dataset.theme = ctx.theme.mode;
    container.appendChild(root);

    function render() {
      const m = getOfficeMessages(currentLocale);
      if (isLoading) {
        renderLoadingState(root, currentLocale);
        return;
      }
      if (parseError === "empty") {
        renderErrorState(root, ctx, currentLocale, {
          title: m.emptyFile,
          reason: m.invalidZipReason,
          foundHex: "—",
        });
        return;
      }
      if (parseError === "oversize") {
        renderErrorState(root, ctx, currentLocale, {
          title: m.readFailedTitle,
          reason: m.oversize(`${(ctx.file.size / (1024 * 1024)).toFixed(2)} MB`, "64.00 MB"),
        });
        return;
      }
      if (parseError === "read") {
        renderErrorState(root, ctx, currentLocale, {
          title: m.readFailedTitle,
          reason: readErrorMessage || "",
        });
        return;
      }
      if (parseError === "invalid" || !archive) {
        const bytes = rawBytes ?? new Uint8Array(0);
        renderErrorState(root, ctx, currentLocale, {
          title: m.invalidZipTitle,
          reason: m.invalidZipReason,
          expectedMagic: "50 4B 03 04 (PK\\x03\\x04)",
          foundHex: `${detectMagicLabel(bytes)} · ${formatLeadingHex(bytes)}`,
        });
        return;
      }

      const arc = archive;
      revokeBlobUrls();
      inspectToken++;
      root.innerHTML = "";

      const wrap = document.createElement("div");
      wrap.className = "pptx-pkg-view";

      const topBar = document.createElement("div");
      topBar.className = "pptx-pkg-top";

      const barMap = document.createElement("div");
      barMap.className = "chunk-bar-map";

      let searchInput: HTMLInputElement | null = null;
      let filterButtons: HTMLButtonElement[] = [];
      const syncFilterButtons = () => {
        filterButtons.forEach((b, i) => {
          const ids: ZipKindFilter[] = ["all", "text", "image", "binary"];
          b.setAttribute("aria-pressed", String(ids[i] === kindFilter));
        });
      };

      for (const rec of arc.records) {
        const seg = document.createElement("button");
        seg.type = "button";
        const isActiveEntry = rec.kind === "lfh" && rec.name === selectedEntryName;
        seg.className = `chunk-bar-seg${rec.kind === "eocd" ? " is-critical" : rec.kind === "cd" ? " is-slide-seg" : ""}${isActiveEntry ? " is-active" : ""}`;
        seg.style.flexGrow = String(Math.max(rec.totalSize, arc.totalBytes * 0.025));
        seg.title = `${rec.tag}: ${rec.summary}`;
        seg.addEventListener("click", () => {
          if (rec.kind === "lfh") {
            kindFilter = "all";
            filterQuery = "";
            if (searchInput) searchInput.value = "";
            syncFilterButtons();
            selectedEntryName = rec.name;
            renderZipMasterDetail();
            renderBarActiveState(barMap, arc, selectedEntryName);
          } else {
            openHexRange(ctx, rec.offset, Math.max(rec.offset, rec.offset + rec.totalSize - 1));
          }
        });
        barMap.appendChild(seg);
      }
      topBar.appendChild(barMap);

      const filterRow = document.createElement("div");
      filterRow.className = "pptx-pkg-filter-row zip-toolbar-row";
      const leftControls = document.createElement("div");
      leftControls.className = "hex-toolbar-group";

      const searchWrap = document.createElement("div");
      searchWrap.className = "text-find-wrap";
      searchWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;
      searchInput = document.createElement("input");
      searchInput.type = "text";
      searchInput.className = "input zip-search-input";
      searchInput.placeholder = m.zipSearchPlaceholder;
      searchInput.value = filterQuery;
      searchInput.setAttribute("aria-label", m.zipSearchAria);
      searchInput.autocomplete = "off";
      searchWrap.appendChild(searchInput);
      leftControls.appendChild(searchWrap);

      const segGroup = document.createElement("div");
      segGroup.className = "seg-control";
      segGroup.setAttribute("role", "group");
      const filters: Array<{ id: ZipKindFilter; label: string }> = [
        { id: "all", label: m.zipFilterAll },
        { id: "text", label: m.zipFilterText },
        { id: "image", label: m.zipFilterImage },
        { id: "binary", label: m.zipFilterBinary },
      ];
      filterButtons = filters.map((f) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "seg-btn";
        btn.textContent = f.label;
        btn.setAttribute("aria-pressed", String(kindFilter === f.id));
        btn.addEventListener("click", () => {
          kindFilter = f.id;
          syncFilterButtons();
          renderZipMasterDetail();
        });
        segGroup.appendChild(btn);
        return btn;
      });
      leftControls.appendChild(segGroup);

      const savedTotalPct =
        arc.totalUncompressed > 0 && arc.totalCompressed < arc.totalUncompressed
          ? Math.round((1 - arc.totalCompressed / arc.totalUncompressed) * 100)
          : 0;
      const summaryBadge = document.createElement("span");
      summaryBadge.className = "badge badge-mono badge-outline";
      summaryBadge.textContent = m.zipSummaryBadge(
        arc.entries.length,
        savedTotalPct > 0 ? m.zipSavedPct(savedTotalPct) : m.zipStoredLabel
      );
      filterRow.appendChild(leftControls);
      filterRow.appendChild(summaryBadge);
      topBar.appendChild(filterRow);
      wrap.appendChild(topBar);

      const split = document.createElement("div");
      split.className = "pptx-pkg-split";
      const listEl = document.createElement("div");
      listEl.className = "pptx-pkg-list zip-tree-list";
      listEl.setAttribute("role", "tree");
      const inspectorEl = document.createElement("div");
      inspectorEl.className = "pptx-pkg-inspector";
      split.appendChild(listEl);
      split.appendChild(inspectorEl);
      wrap.appendChild(split);
      root.appendChild(wrap);

      function matchesZipEntry(entry: ArchiveEntry): boolean {
        const q = filterQuery.trim().toLowerCase();
        if (q && !entry.name.toLowerCase().includes(q)) return false;
        if (kindFilter === "all") return true;
        if (kindFilter === "image") return entry.entryKind === "image";
        if (kindFilter === "binary") return entry.entryKind === "binary";
        return ["text", "code", "markdown", "csv"].includes(entry.entryKind);
      }

      function renderInspector(selected: ArchiveEntry | null) {
        const token = ++inspectToken;
        revokeBlobUrls();
        inspectorEl.innerHTML = "";
        if (!selected) {
          const empty = document.createElement("div");
          empty.className = "preview-empty";
          const span = document.createElement("span");
          span.textContent = m.pkgSelectEntry;
          empty.appendChild(span);
          inspectorEl.appendChild(empty);
          return;
        }

        const inspHead = document.createElement("div");
        inspHead.className = "pptx-pkg-insp-head";
        const ratioBadgeText =
          selected.ratioPct > 0
            ? `${selected.methodLabel} -${selected.ratioPct}%`
            : selected.methodLabel;
        const supportsRich = selected.entryKind === "markdown" || selected.entryKind === "csv";

        const metaSide = document.createElement("div");
        metaSide.className = "pptx-pkg-insp-meta";
        const nameEl = document.createElement("span");
        nameEl.className = "pptx-pkg-insp-name";
        nameEl.title = selected.name;
        nameEl.textContent = selected.name;
        metaSide.appendChild(nameEl);
        const ratioBadge = document.createElement("span");
        ratioBadge.className = "badge badge-mono";
        ratioBadge.textContent = ratioBadgeText;
        metaSide.appendChild(ratioBadge);
        const sizeBadge = document.createElement("span");
        sizeBadge.className = "badge badge-mono badge-outline";
        sizeBadge.textContent = `${formatBytes(selected.compressedSize)} → ${formatBytes(selected.uncompressedSize)}`;
        metaSide.appendChild(sizeBadge);
        const rangeBadge = document.createElement("span");
        rangeBadge.className = "badge badge-mono badge-outline";
        rangeBadge.textContent = `${formatHexOffset(selected.localHeaderOffset)}–${formatHexOffset(selected.endOffset)}`;
        metaSide.appendChild(rangeBadge);

        const actionSide = document.createElement("div");
        actionSide.className = "hex-toolbar-group";

        if (supportsRich) {
          const subSeg = document.createElement("div");
          subSeg.className = "seg-control";
          for (const mode of [
            { id: "preview" as const, label: m.zipSubPreview },
            { id: "source" as const, label: m.zipSubSource },
          ]) {
            const sb = document.createElement("button");
            sb.type = "button";
            sb.className = "seg-btn";
            sb.textContent = mode.label;
            sb.setAttribute("aria-pressed", String(entrySubView === mode.id));
            sb.addEventListener("click", () => {
              entrySubView = mode.id;
              renderInspector(selected);
            });
            subSeg.appendChild(sb);
          }
          actionSide.appendChild(subSeg);
        }

        if (selected.entryKind !== "image" && selected.entryKind !== "binary") {
          const cpBtn = document.createElement("button");
          cpBtn.type = "button";
          cpBtn.className = "btn btn-icon-sm btn-outline";
          cpBtn.title = m.copy;
          cpBtn.setAttribute("aria-label", m.copy);
          cpBtn.innerHTML = ICONS.copy;
          cpBtn.addEventListener("click", async () => {
            try {
              const bytes = await extractArchiveEntryBytes(arc, selected);
              const info: TextInfo = detectTextInfo(bytes);
              await copyWithToast(ctx, currentLocale, decodeTextBytes(bytes, info));
            } catch {
              ctx.actions.showToast(m.copyFailed);
            }
          });
          actionSide.appendChild(cpBtn);
        }

        const hexBtn = document.createElement("button");
        hexBtn.type = "button";
        hexBtn.className = "btn btn-outline text-toolbar-btn";
        hexBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.locateInHex)}</span>`;
        hexBtn.addEventListener("click", () => {
          openHexRange(ctx, selected.localHeaderOffset, selected.endOffset);
        });
        actionSide.appendChild(hexBtn);

        inspHead.appendChild(metaSide);
        inspHead.appendChild(actionSide);
        inspectorEl.appendChild(inspHead);

        const inspBody = document.createElement("div");
        inspBody.className = "pptx-pkg-insp-body";
        inspectorEl.appendChild(inspBody);

        void renderArchiveInspectorBody(inspBody, arc, selected, {
          locale: currentLocale,
          viewMode: entrySubView,
          trackBlobUrl: (url) => blobUrls.push(url),
          onToast: ctx.actions.showToast,
        }).then(() => {
          if (unmounted || token !== inspectToken) return;
        });
      }

      function renderZipMasterDetail() {
        listEl.innerHTML = "";
        const filtered = arc.entries.filter(matchesZipEntry);
        if (filtered.length === 0) {
          const empty = document.createElement("div");
          empty.className = "qa-empty";
          empty.style.padding = "16px 8px";
          empty.style.textAlign = "center";
          empty.textContent = m.zipNoMatch;
          listEl.appendChild(empty);
          renderInspector(null);
          return;
        }

        if (!filtered.some((e) => e.name === selectedEntryName)) {
          selectedEntryName = filtered[0].name;
        }

        const treeRoot = buildZipTreeNodes(filtered);
        const forceExpand = Boolean(filterQuery.trim()) || kindFilter !== "all";
        const flatItems = flattenZipTree(treeRoot, 0, collapsedDirs, forceExpand);

        for (const item of flatItems) {
          if (item.kind === "dir") {
            const dirBtn = document.createElement("button");
            dirBtn.type = "button";
            dirBtn.className = "pptx-pkg-item zip-dir-item";
            dirBtn.setAttribute("role", "treeitem");
            dirBtn.setAttribute("aria-expanded", String(!item.isCollapsed));
            dirBtn.style.paddingLeft = `${6 + item.depth * 12}px`;
            const main = document.createElement("span");
            main.className = "pptx-pkg-item-main";
            const chev = document.createElement("span");
            chev.className = `zip-dir-chev${item.isCollapsed ? "" : " is-open"}`;
            chev.innerHTML = ICONS.chevronRightSm;
            const icon = document.createElement("span");
            icon.className = "node-icon is-folder";
            icon.innerHTML = item.isCollapsed ? ICONS.folder : ICONS.folderOpen;
            const path = document.createElement("span");
            path.className = "pptx-pkg-path";
            path.textContent = item.name;
            main.appendChild(chev);
            main.appendChild(icon);
            main.appendChild(path);
            dirBtn.appendChild(main);
            dirBtn.addEventListener("click", () => {
              if (collapsedDirs.has(item.path)) collapsedDirs.delete(item.path);
              else collapsedDirs.add(item.path);
              renderZipMasterDetail();
            });
            listEl.appendChild(dirBtn);
          } else {
            const entry = item.entry;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "pptx-pkg-item";
            btn.setAttribute("role", "treeitem");
            btn.setAttribute("aria-selected", String(entry.name === selectedEntryName));
            btn.style.paddingLeft = `${10 + item.depth * 12}px`;
            const main = document.createElement("span");
            main.className = "pptx-pkg-item-main";
            const icon = document.createElement("span");
            icon.className = "pkg-entry-icon";
            icon.innerHTML = getZipEntryIcon(entry);
            const path = document.createElement("span");
            path.className = "pptx-pkg-path";
            path.title = entry.name;
            path.textContent = item.baseName;
            main.appendChild(icon);
            main.appendChild(path);
            const size = document.createElement("span");
            size.className = "pptx-pkg-size";
            size.textContent = formatBytes(entry.uncompressedSize);
            btn.appendChild(main);
            btn.appendChild(size);
            btn.addEventListener("click", () => {
              selectedEntryName = entry.name;
              renderZipMasterDetail();
              renderBarActiveState(barMap, arc, selectedEntryName);
            });
            listEl.appendChild(btn);
          }
        }

        const selected = arc.entries.find((e) => e.name === selectedEntryName) || filtered[0];
        renderInspector(selected);
      }

      searchInput.addEventListener("input", () => {
        filterQuery = searchInput!.value;
        renderZipMasterDetail();
      });

      renderZipMasterDetail();
    }

    function renderBarActiveState(
      barMap: HTMLElement,
      arc: ParsedArchive,
      selectedName: string
    ) {
      const segs = Array.from(barMap.querySelectorAll<HTMLElement>(".chunk-bar-seg"));
      arc.records.forEach((rec, idx) => {
        const seg = segs[idx];
        if (!seg) return;
        seg.classList.toggle("is-active", rec.kind === "lfh" && rec.name === selectedName);
      });
    }

    async function load() {
      const token = ++loadToken;
      isLoading = true;
      parseError = null;
      archive = null;
      render();
      const read = await readFullFileBytes(ctx.file, () => unmounted || token !== loadToken);
      if (unmounted || token !== loadToken) return;
      if (!read.ok) {
        isLoading = false;
        if (read.kind === "cancelled") return;
        if (read.kind === "empty") parseError = "empty";
        else if (read.kind === "oversize") parseError = "oversize";
        else {
          parseError = "read";
          readErrorMessage = read.message;
        }
        render();
        return;
      }
      rawBytes = read.bytes;
      const arc = parseArchive(rawBytes);
      isLoading = false;
      if (!arc) {
        parseError = "invalid";
        archive = null;
      } else {
        archive = arc;
        parseError = null;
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
      render();
    });

    return () => {
      unmounted = true;
      loadToken++;
      inspectToken++;
      revokeBlobUrls();
      removeThemeListener();
      removeLocaleListener?.();
      root.remove();
    };
  },
};

export default plugin;
