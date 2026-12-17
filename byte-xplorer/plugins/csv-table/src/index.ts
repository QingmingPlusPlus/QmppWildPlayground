import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes } from "../../_pptx-shared/zip";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import { parseCsvBytes, type CsvRecord, type ParsedCsv } from "../../_office-shared/parsers";
import { escapeHtml, formatHexOffset } from "../../_office-shared/text";
import {
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

type CsvError = Extract<ReturnType<typeof parseCsvBytes>, { ok: false }>;
type DelimiterMode = "auto" | "comma" | "tab" | "semicolon";

const DELIM_MAP: Record<DelimiterMode, string> = {
  auto: "auto",
  comma: ",",
  tab: "\t",
  semicolon: ";",
};

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let rawBytes: Uint8Array | null = null;
    let parsed: ParsedCsv | null = null;
    let parseError: CsvError | null = null;
    let readError: { kind: "empty" | "oversize" | "read-error"; message?: string } | null = null;
    let isLoading = true;
    let loadToken = 0;

    let delimiterMode: DelimiterMode = "auto";
    let hasHeader = true;
    let filterQuery = "";
    let sortCol = -1;
    let sortDir: "asc" | "desc" = "asc";
    let activeRow = 0;

    const root = document.createElement("div");
    root.className = "office-root doc-viewer-root";
    root.dataset.theme = ctx.theme.mode;
    container.appendChild(root);

    function render() {
      const m = getOfficeMessages(currentLocale);
      if (isLoading) {
        renderLoadingState(root, currentLocale);
        return;
      }
      if (readError) {
        renderErrorState(root, ctx, currentLocale, {
          title: readError.kind === "empty" ? m.emptyFile : m.readFailedTitle,
          reason:
            readError.kind === "oversize"
              ? m.oversize(`${(ctx.file.size / (1024 * 1024)).toFixed(2)} MB`, "64.00 MB")
              : readError.message || "",
          foundHex: readError.kind === "empty" ? "—" : undefined,
        });
        return;
      }
      if (parseError) {
        renderErrorState(root, ctx, currentLocale, {
          title: parseError.invalidTitle,
          reason: parseError.reason,
          expectedMagic: parseError.expectedMagic,
          foundHex: parseError.foundHex,
        });
        return;
      }
      if (!parsed) return;
      const doc = parsed;
      const delimLabel = doc.delimiter === "\t" ? "Tab" : doc.delimiter;

      root.innerHTML = "";

      const toolbar = document.createElement("div");
      toolbar.className = "hex-toolbar text-toolbar";

      const leftGroup = document.createElement("div");
      leftGroup.className = "hex-toolbar-group";

      const filterWrap = document.createElement("div");
      filterWrap.className = "text-find-wrap";
      filterWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;
      const filterInput = document.createElement("input");
      filterInput.type = "text";
      filterInput.className = "input text-find-input";
      filterInput.placeholder = m.csvFilterPlaceholder;
      filterInput.value = filterQuery;
      filterInput.setAttribute("aria-label", m.csvFilterAria);
      filterInput.autocomplete = "off";
      filterWrap.appendChild(filterInput);
      leftGroup.appendChild(filterWrap);

      const rightGroup = document.createElement("div");
      rightGroup.className = "hex-toolbar-group";

      const delimSeg = document.createElement("div");
      delimSeg.className = "seg-control";
      delimSeg.setAttribute("role", "group");
      delimSeg.setAttribute("aria-label", m.csvDelimAria);
      const delimOptions: Array<{ id: DelimiterMode; label: string }> = [
        { id: "auto", label: m.csvDelimAuto(delimLabel) },
        { id: "comma", label: "," },
        { id: "tab", label: "Tab" },
        { id: "semicolon", label: ";" },
      ];
      for (const opt of delimOptions) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "seg-btn";
        b.textContent = opt.label;
        b.setAttribute("aria-pressed", String(delimiterMode === opt.id));
        b.addEventListener("click", () => {
          delimiterMode = opt.id;
          sortCol = -1;
          activeRow = 0;
          void reparseForLocale();
        });
        delimSeg.appendChild(b);
      }

      const headerBtn = document.createElement("button");
      headerBtn.type = "button";
      headerBtn.className = "btn btn-outline text-toolbar-btn";
      headerBtn.setAttribute("aria-pressed", String(hasHeader));
      headerBtn.textContent = m.csvHeaderToggle;
      headerBtn.addEventListener("click", () => {
        hasHeader = !hasHeader;
        activeRow = 0;
        void reparseForLocale();
      });

      rightGroup.appendChild(delimSeg);
      rightGroup.appendChild(headerBtn);
      toolbar.appendChild(leftGroup);
      toolbar.appendChild(rightGroup);
      root.appendChild(toolbar);

      const gridWrap = document.createElement("div");
      gridWrap.className = "data-grid-wrap";
      gridWrap.setAttribute("role", "grid");
      root.appendChild(gridWrap);

      const statusBar = document.createElement("div");
      statusBar.className = "byte-inspector text-statusbar";
      const statusValues = document.createElement("div");
      statusValues.className = "inspector-values";
      statusBar.appendChild(statusValues);

      const locateBtn = document.createElement("button");
      locateBtn.type = "button";
      locateBtn.className = "btn btn-outline text-toolbar-btn";
      locateBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.locateInHex)}</span>`;
      statusBar.appendChild(locateBtn);
      root.appendChild(statusBar);

      let currentRows: CsvRecord[] = [];

      function updateCsvStatus() {
        const active = currentRows[activeRow] || doc.rows[0] || doc.headerRecord || null;
        const rangeStr = active
          ? `${formatHexOffset(active.startByte)}–${formatHexOffset(active.endByte)}`
          : "—";
        const rowLabel = active ? m.csvRowStatus(active.lineNumber) : "—";
        statusValues.innerHTML = `
          <span class="inspector-item"><span class="badge badge-mono">${escapeHtml(m.csvStatsBadge(doc.rows.length, doc.colCount))}</span></span>
          ${
            doc.textInfo.hasBom
              ? `<button type="button" class="badge badge-mono csv-bom-btn" title="${escapeHtml(m.csvBomJumpTitle)}">${escapeHtml(doc.textInfo.encoding)} (0x0000)</button>`
              : `<span class="inspector-item"><span class="inspector-val">${escapeHtml(doc.textInfo.encoding || "UTF-8")}</span></span>`
          }
          <span class="inspector-item"><span class="inspector-val">${escapeHtml(doc.textInfo.lineEnding)}</span></span>
          <span class="inspector-item"><span class="inspector-key">${escapeHtml(rowLabel)}</span><span class="inspector-val">${rangeStr}</span></span>
        `;
        const bomBtn = statusValues.querySelector(".csv-bom-btn");
        if (bomBtn) {
          bomBtn.addEventListener("click", () => {
            openHexRange(ctx, 0, Math.max(0, doc.textInfo.bomLength - 1));
          });
        }
        locateBtn.onclick = () => {
          if (active) openHexRange(ctx, active.startByte, active.endByte);
        };
      }

      function renderTable() {
        gridWrap.innerHTML = "";
        const q = filterQuery.trim().toLowerCase();
        let rows = doc.rows.filter((r) => !q || r.cells.some((c) => c.toLowerCase().includes(q)));

        if (sortCol >= 0 && sortCol < doc.colCount) {
          const col = sortCol;
          const dir = sortDir === "asc" ? 1 : -1;
          const isNum = doc.colTypes[col] === "number";
          rows = [...rows].sort((a, b) => {
            const va = a.cells[col] || "";
            const vb = b.cells[col] || "";
            if (isNum) return (Number(va) - Number(vb)) * dir;
            return va.localeCompare(vb, undefined, { numeric: true }) * dir;
          });
        }

        currentRows = rows;
        activeRow = Math.max(0, Math.min(activeRow, Math.max(0, rows.length - 1)));

        if (rows.length === 0) {
          gridWrap.innerHTML = `<div class="preview-empty"><span>${escapeHtml(m.csvNoMatch)}</span></div>`;
          updateCsvStatus();
          return;
        }

        const tbl = document.createElement("table");
        tbl.className = "data-grid-table";

        const thead = document.createElement("thead");
        const htr = document.createElement("tr");
        const numTh = document.createElement("th");
        numTh.className = "grid-row-num";
        numTh.textContent = "#";
        htr.appendChild(numTh);

        doc.headers.forEach((h, cIdx) => {
          const th = document.createElement("th");
          th.className = "csv-sortable-th";
          const isSorted = sortCol === cIdx;
          const sortSvg = isSorted ? (sortDir === "asc" ? ICONS.sortAsc : ICONS.sortDesc) : "";
          const typeTag = doc.colTypes[cIdx] === "number" ? "#" : "Aa";
          th.innerHTML = `
            <span class="csv-th-inner">
              <span>${escapeHtml(h)}</span>
              <span class="csv-th-meta"><span class="csv-col-type">${typeTag}</span>${sortSvg}</span>
            </span>
          `;
          th.addEventListener("click", () => {
            if (sortCol === cIdx) {
              sortDir = sortDir === "asc" ? "desc" : "asc";
            } else {
              sortCol = cIdx;
              sortDir = "asc";
            }
            renderTable();
          });
          htr.appendChild(th);
        });
        thead.appendChild(htr);
        tbl.appendChild(thead);

        const tbody = document.createElement("tbody");
        rows.forEach((rec, visIdx) => {
          const tr = document.createElement("tr");
          tr.className = visIdx === activeRow ? "is-active-row" : "";

          const numTd = document.createElement("td");
          numTd.className = "grid-row-num is-clickable";
          numTd.title = `${m.csvRowStatus(rec.lineNumber)} (${formatHexOffset(rec.startByte)})`;
          numTd.textContent = String(visIdx + 1);
          numTd.addEventListener("click", (e) => {
            e.stopPropagation();
            openHexRange(ctx, rec.startByte, rec.endByte);
          });
          tr.appendChild(numTd);

          rec.cells.forEach((cellVal, cIdx) => {
            const td = document.createElement("td");
            if (doc.colTypes[cIdx] === "number") td.className = "is-num";
            td.textContent = cellVal;
            tr.appendChild(td);
          });

          tr.addEventListener("click", () => {
            activeRow = visIdx;
            tbody.querySelectorAll(".is-active-row").forEach((el) => el.classList.remove("is-active-row"));
            tr.classList.add("is-active-row");
            updateCsvStatus();
          });

          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        gridWrap.appendChild(tbl);
        updateCsvStatus();
      }

      filterInput.addEventListener("input", () => {
        filterQuery = filterInput.value;
        activeRow = 0;
        renderTable();
      });

      renderTable();
    }

    async function load() {
      const token = ++loadToken;
      isLoading = true;
      parseError = null;
      readError = null;
      parsed = null;
      render();
      const read = await readFullFileBytes(ctx.file, () => unmounted || token !== loadToken);
      if (unmounted || token !== loadToken) return;
      if (!read.ok) {
        isLoading = false;
        if (read.kind === "cancelled") return;
        readError = {
          kind: read.kind === "empty" ? "empty" : read.kind === "oversize" ? "oversize" : "read-error",
          message: read.message,
        };
        render();
        return;
      }
      rawBytes = read.bytes;
      const res = parseCsvBytes(rawBytes, {
        delimiter: DELIM_MAP[delimiterMode],
        hasHeader,
        locale: currentLocale,
      });
      if (unmounted || token !== loadToken) return;
      isLoading = false;
      if (res.ok) parsed = res;
      else parseError = res;
      render();
    }

    async function reparseForLocale() {
      if (!rawBytes) {
        render();
        return;
      }
      const res = parseCsvBytes(rawBytes, {
        delimiter: DELIM_MAP[delimiterMode],
        hasHeader,
        locale: currentLocale,
      });
      if (unmounted) return;
      if (res.ok) {
        parsed = res;
        parseError = null;
      } else {
        parseError = res;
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
      void reparseForLocale();
    });

    return () => {
      unmounted = true;
      loadToken++;
      removeThemeListener();
      removeLocaleListener?.();
      root.remove();
    };
  },
};

export default plugin;
