import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../src/types/plugin";
import { readFullFileBytes } from "../_pptx-shared/zip";
import {
  parseArchive,
  type ArchiveEntry,
  type ParsedArchive,
} from "./archive";
import { renderArchiveInspectorBody } from "./archive-inspector";
import { ICONS } from "./icons";
import { getOfficeMessages } from "./i18n";
import {
  detectMagicLabel,
  formatBytes,
  formatHexOffset,
  formatLeadingHex,
} from "./text";
import {
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "./ui";

type PackageFilter = "all" | "primary" | "media" | "meta";

interface PackagePayload {
  entryName?: string;
}

function isPrimaryEntry(entry: ArchiveEntry): boolean {
  return entry.category === "slides" || entry.category === "notes" || entry.category === "content";
}

function matchesFilter(entry: ArchiveEntry, filter: PackageFilter): boolean {
  if (filter === "all") return true;
  if (filter === "primary") return isPrimaryEntry(entry);
  if (filter === "media") return entry.category === "media";
  return !isPrimaryEntry(entry) && entry.category !== "media";
}

function parseInitialEntryName(payload: unknown): string | null {
  if (payload && typeof payload === "object" && "entryName" in payload) {
    const raw = (payload as PackagePayload).entryName;
    if (typeof raw === "string" && raw.trim()) return raw.trim();
  }
  return null;
}

export function createOoxmlPackagePlugin(expectedFormat: "docx" | "xlsx"): PreviewPluginModule {
  return {
    mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
      let unmounted = false;
      let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
      let rawBytes: Uint8Array | null = null;
      let archive: ParsedArchive | null = null;
      let parseError: "invalid" | "read" | "empty" | "oversize" | null = null;
      let readErrorMessage: string | undefined;
      let isLoading = true;
      let activeFilter: PackageFilter = "all";
      let selectedEntryName: string | null = parseInitialEntryName(ctx.payload);
      let inspectToken = 0;
      let loadToken = 0;
      const blobUrls: string[] = [];

      function revokeBlobUrls() {
        for (const url of blobUrls) URL.revokeObjectURL(url);
        blobUrls.length = 0;
      }

      const root = document.createElement("div");
      root.className = "office-root";
      root.dataset.theme = ctx.theme.mode;
      container.appendChild(root);

      const formatLabel = expectedFormat === "docx" ? "DOCX" : "XLSX";
      const mainEntryName = expectedFormat === "docx" ? "word/document.xml" : "xl/workbook.xml";

      function render() {
        const m = getOfficeMessages(currentLocale);
        if (isLoading) {
          renderLoadingState(root, currentLocale);
          return;
        }
        if (parseError === "empty") {
          renderErrorState(root, ctx, currentLocale, {
            title: m.emptyFile,
            reason: m.invalidPackageReason(formatLabel),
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
            title: m.invalidPackageTitle,
            reason: m.invalidPackageReason(formatLabel),
            expectedMagic: `50 4B 03 04 (OOXML ${formatLabel})`,
            foundHex: `${detectMagicLabel(bytes)} · ${formatLeadingHex(bytes)}`,
          });
          return;
        }

        const arc = archive;
        const token = ++inspectToken;
        revokeBlobUrls();
        root.innerHTML = "";

        const view = document.createElement("div");
        view.className = "pptx-pkg-view";

        const topBar = document.createElement("div");
        topBar.className = "pptx-pkg-top";

        const barMap = document.createElement("div");
        barMap.className = "chunk-bar-map";
        barMap.setAttribute("role", "group");
        barMap.setAttribute("aria-label", m.pkgBarAria);
        const minWeight = arc.totalBytes * 0.02;

        for (const entry of arc.entries) {
          const seg = document.createElement("button");
          seg.type = "button";
          const primary = isPrimaryEntry(entry);
          const isMedia = entry.category === "media";
          seg.className = `chunk-bar-seg${isMedia ? " is-critical" : ""}${primary ? " is-slide-seg" : ""}${entry.name === selectedEntryName ? " is-active" : ""}`;
          seg.style.flexGrow = String(Math.max(entry.totalSize, minWeight));
          seg.title = `${entry.name} (${formatBytes(entry.compressedSize)} / ${formatBytes(entry.uncompressedSize)})`;
          seg.setAttribute("aria-label", entry.name);
          seg.addEventListener("click", () => {
            activeFilter = "all";
            selectedEntryName = entry.name;
            render();
          });
          barMap.appendChild(seg);
        }
        topBar.appendChild(barMap);

        const filterRow = document.createElement("div");
        filterRow.className = "pptx-pkg-filter-row";
        const segControl = document.createElement("div");
        segControl.className = "seg-control";
        segControl.setAttribute("role", "group");
        const primaryLabel = expectedFormat === "docx" ? m.pkgFilterPrimaryDocx : m.pkgFilterPrimaryXlsx;
        const filters: Array<{ id: PackageFilter; label: string }> = [
          { id: "all", label: m.pkgFilterAll },
          { id: "primary", label: primaryLabel },
          { id: "media", label: m.pkgFilterMedia },
          { id: "meta", label: m.pkgFilterMeta },
        ];
        for (const f of filters) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "seg-btn";
          btn.textContent = f.label;
          btn.setAttribute("aria-pressed", String(activeFilter === f.id));
          btn.addEventListener("click", () => {
            activeFilter = f.id;
            render();
          });
          segControl.appendChild(btn);
        }
        const filtered = arc.entries.filter((e) => matchesFilter(e, activeFilter));
        const primaryMatch = filtered.find((e) => matchesFilter(e, "primary"));
        void primaryMatch;
        const countBadge = document.createElement("span");
        countBadge.className = "badge badge-mono badge-outline";
        countBadge.textContent = m.pkgEntriesCount(filtered.length);
        filterRow.appendChild(segControl);
        filterRow.appendChild(countBadge);
        topBar.appendChild(filterRow);
        view.appendChild(topBar);

        if (!selectedEntryName || !filtered.some((e) => e.name === selectedEntryName)) {
          const preferred = filtered.find((e) => e.name.toLowerCase() === mainEntryName.toLowerCase());
          selectedEntryName = preferred ? preferred.name : filtered[0]?.name ?? arc.entries[0]?.name ?? null;
        }

        const split = document.createElement("div");
        split.className = "pptx-pkg-split";

        const listEl = document.createElement("div");
        listEl.className = "pptx-pkg-list";
        listEl.setAttribute("role", "listbox");
        listEl.tabIndex = 0;

        for (const entry of filtered) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "pptx-pkg-item";
          btn.setAttribute("role", "option");
          btn.setAttribute("aria-selected", String(entry.name === selectedEntryName));
          const main = document.createElement("span");
          main.className = "pptx-pkg-item-main";
          const icon = document.createElement("span");
          icon.className = "pkg-entry-icon";
          icon.innerHTML = entry.entryKind === "image" ? ICONS.fileImage : ICONS.fileCode;
          const path = document.createElement("span");
          path.className = "pptx-pkg-path";
          path.title = entry.name;
          path.textContent = entry.name;
          main.appendChild(icon);
          main.appendChild(path);
          const size = document.createElement("span");
          size.className = "pptx-pkg-size";
          size.textContent = formatBytes(entry.uncompressedSize);
          btn.appendChild(main);
          btn.appendChild(size);
          btn.addEventListener("click", () => {
            if (selectedEntryName === entry.name) return;
            selectedEntryName = entry.name;
            render();
          });
          listEl.appendChild(btn);
        }
        listEl.addEventListener("keydown", (e) => {
          if (filtered.length === 0) return;
          const curIdx = filtered.findIndex((x) => x.name === selectedEntryName);
          let nextIdx = curIdx;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            nextIdx = Math.min(filtered.length - 1, curIdx + 1);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            nextIdx = Math.max(0, curIdx - 1);
          } else {
            return;
          }
          if (nextIdx !== curIdx && nextIdx >= 0) {
            selectedEntryName = filtered[nextIdx].name;
            render();
          }
        });

        const inspectorEl = document.createElement("div");
        inspectorEl.className = "pptx-pkg-inspector";
        const selected = filtered.find((e) => e.name === selectedEntryName) ?? null;
        if (!selected) {
          const empty = document.createElement("div");
          empty.className = "preview-empty";
          const span = document.createElement("span");
          span.textContent = m.pkgSelectEntry;
          empty.appendChild(span);
          inspectorEl.appendChild(empty);
        } else {
          const head = document.createElement("div");
          head.className = "pptx-pkg-insp-head";
          const meta = document.createElement("div");
          meta.className = "pptx-pkg-insp-meta";
          const nameEl = document.createElement("span");
          nameEl.className = "pptx-pkg-insp-name";
          nameEl.title = selected.name;
          nameEl.textContent = selected.name;
          meta.appendChild(nameEl);

          const ratioBadge = document.createElement("span");
          ratioBadge.className = "badge badge-mono";
          const ratioText = selected.ratioPct > 0
            ? `${selected.methodLabel} -${selected.ratioPct}%`
            : selected.methodLabel;
          ratioBadge.textContent = ratioText;
          meta.appendChild(ratioBadge);

          const rangeBadge = document.createElement("span");
          rangeBadge.className = "badge badge-mono badge-outline";
          rangeBadge.textContent = `${formatHexOffset(selected.localHeaderOffset)}–${formatHexOffset(selected.endOffset)}`;
          meta.appendChild(rangeBadge);

          const crcBadge = document.createElement("span");
          crcBadge.className = "badge badge-mono badge-outline";
          crcBadge.textContent = `CRC ${selected.crcHex}`;
          meta.appendChild(crcBadge);

          const hexBtn = document.createElement("button");
          hexBtn.type = "button";
          hexBtn.className = "btn btn-outline";
          hexBtn.innerHTML = `${ICONS.crosshair}<span>${m.locateInHex}</span>`;
          hexBtn.addEventListener("click", () => {
            openHexRange(ctx, selected.localHeaderOffset, selected.endOffset);
          });
          head.appendChild(meta);
          head.appendChild(hexBtn);
          inspectorEl.appendChild(head);

          const bodyEl = document.createElement("div");
          bodyEl.className = "pptx-pkg-insp-body";
          inspectorEl.appendChild(bodyEl);
          void renderArchiveInspectorBody(bodyEl, arc, selected, {
            locale: currentLocale,
            trackBlobUrl: (url) => blobUrls.push(url),
            onToast: ctx.actions.showToast,
          }).then(() => {
            if (unmounted || token !== inspectToken) return;
          });
        }

        split.appendChild(listEl);
        split.appendChild(inspectorEl);
        view.appendChild(split);
        root.appendChild(view);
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
        const mainEntry = arc ? arc.entryMapLower.get(mainEntryName.toLowerCase()) : null;
        isLoading = false;
        if (!arc || !mainEntry) {
          parseError = "invalid";
          archive = null;
        } else {
          archive = arc;
          parseError = null;
        }
        render();
      }

      void load();

      const removeTheme = ctx.theme.onChange((next) => {
        if (unmounted) return;
        root.dataset.theme = next.mode;
      });
      const removeLocale = ctx.locale?.onChange((next) => {
        if (unmounted) return;
        currentLocale = next;
        render();
      });

      return () => {
        unmounted = true;
        loadToken++;
        inspectToken++;
        revokeBlobUrls();
        removeTheme();
        removeLocale?.();
        root.remove();
      };
    },
  };
}
