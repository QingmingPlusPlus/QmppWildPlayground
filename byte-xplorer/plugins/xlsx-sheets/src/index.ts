import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes } from "../../_pptx-shared/zip";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import { parseXlsx, type ParsedXlsx } from "../../_office-shared/parsers";
import { escapeHtml } from "../../_office-shared/text";
import {
  copyWithToast,
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

type XlsxError = Extract<Awaited<ReturnType<typeof parseXlsx>>, { ok: false }>;

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let rawBytes: Uint8Array | null = null;
    let parsed: ParsedXlsx | null = null;
    let parseError: XlsxError | null = null;
    let readError: { kind: "empty" | "oversize" | "read-error"; message?: string } | null = null;
    let isLoading = true;
    let loadToken = 0;

    let sheetIdx = 0;
    let activeRow = 0;
    let activeCol = 0;
    let filterQuery = "";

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
      if (doc.sheets.length === 0) return;
      sheetIdx = Math.max(0, Math.min(sheetIdx, doc.sheets.length - 1));
      const sheet = doc.sheets[sheetIdx];
      activeRow = Math.max(0, Math.min(activeRow, sheet.rowCount - 1));
      activeCol = Math.max(0, Math.min(activeCol, sheet.colCount - 1));

      root.innerHTML = "";

      const formulaBar = document.createElement("div");
      formulaBar.className = "xlsx-formula-bar";

      const cellInfoWrap = document.createElement("div");
      cellInfoWrap.className = "xlsx-cell-readout";

      const rightControls = document.createElement("div");
      rightControls.className = "hex-toolbar-group";

      const filterWrap = document.createElement("div");
      filterWrap.className = "text-find-wrap";
      filterWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;
      const filterInput = document.createElement("input");
      filterInput.type = "text";
      filterInput.className = "input xlsx-filter-input";
      filterInput.placeholder = m.xlsxFilterPlaceholder;
      filterInput.value = filterQuery;
      filterInput.setAttribute("aria-label", m.xlsxFilterAria);
      filterInput.autocomplete = "off";
      filterWrap.appendChild(filterInput);

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-outline text-toolbar-btn";
      copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(m.xlsxCopyTsv)}</span>`;
      copyBtn.addEventListener("click", () => {
        const tsv = sheet.rows.map((r) => r.map((c) => c.displayValue).join("\t")).join("\n");
        void copyWithToast(ctx, currentLocale, tsv, m.xlsxCopiedTsv);
      });

      rightControls.appendChild(filterWrap);
      rightControls.appendChild(copyBtn);
      formulaBar.appendChild(cellInfoWrap);
      formulaBar.appendChild(rightControls);
      root.appendChild(formulaBar);

      const gridWrap = document.createElement("div");
      gridWrap.className = "data-grid-wrap";
      gridWrap.tabIndex = 0;
      gridWrap.setAttribute("role", "grid");
      gridWrap.setAttribute("aria-label", m.xlsxGridAria);
      root.appendChild(gridWrap);

      function updateFormulaBar() {
        const activeCell = (sheet.rows[activeRow] && sheet.rows[activeRow][activeCol]) || null;
        if (!activeCell) return;
        let metaTagHtml = "";
        if (activeCell.formula) {
          metaTagHtml = `<span class="badge badge-mono">fx</span>`;
        } else if (activeCell.kind === "sharedString" && activeCell.sstIndex !== null) {
          metaTagHtml = `<span class="badge badge-mono badge-outline">${escapeHtml(m.xlsxSstBadge(activeCell.sstIndex))}</span>`;
        } else if (activeCell.kind !== "empty") {
          metaTagHtml = `<span class="badge badge-mono badge-outline">${escapeHtml(activeCell.kind)}</span>`;
        }
        const exprHtml = activeCell.formula
          ? `<span class="xlsx-fx-expr">=${escapeHtml(activeCell.formula)}</span><span class="xlsx-fx-cached">${escapeHtml(m.xlsxFormulaCached)}: ${escapeHtml(activeCell.displayValue)}</span>`
          : `<span class="xlsx-fx-val">${escapeHtml(activeCell.displayValue || "—")}</span>`;
        cellInfoWrap.innerHTML = `
          <span class="badge badge-mono xlsx-coord-badge">${escapeHtml(activeCell.coord)}</span>
          ${metaTagHtml}
          <div class="xlsx-fx-box">${exprHtml}</div>
        `;
      }

      function selectCell(r: number, c: number) {
        activeRow = Math.max(0, Math.min(r, sheet.rowCount - 1));
        activeCol = Math.max(0, Math.min(c, sheet.colCount - 1));
        gridWrap.querySelectorAll(".is-selected").forEach((el) => el.classList.remove("is-selected"));
        gridWrap.querySelectorAll(".is-active-axis").forEach((el) => el.classList.remove("is-active-axis"));
        const cellEl = gridWrap.querySelector(
          `.xlsx-cell[data-r="${activeRow}"][data-c="${activeCol}"]`
        ) as HTMLElement | null;
        if (cellEl) {
          cellEl.classList.add("is-selected");
          cellEl.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
        const colEl = gridWrap.querySelector(`.xlsx-col-th[data-col="${activeCol}"]`);
        if (colEl) colEl.classList.add("is-active-axis");
        const rowEl = gridWrap.querySelector(`.grid-row-num[data-row="${activeRow}"]`);
        if (rowEl) rowEl.classList.add("is-active-axis");
        updateFormulaBar();
      }

      function renderGrid() {
        gridWrap.innerHTML = "";
        const q = filterQuery.trim().toLowerCase();
        const visibleRows: Array<{ rCells: typeof sheet.rows[number]; rIdx: number }> = [];
        sheet.rows.forEach((rCells, rIdx) => {
          if (q && rIdx > 0) {
            const hay = rCells.map((c) => `${c.displayValue} ${c.formula}`).join(" ").toLowerCase();
            if (!hay.includes(q)) return;
          }
          visibleRows.push({ rCells, rIdx });
        });

        if (q && visibleRows.length <= 1 && sheet.rowCount > 1) {
          const firstMatches = sheet.rows[0]
            .map((c) => c.displayValue)
            .join(" ")
            .toLowerCase()
            .includes(q);
          if (!firstMatches) {
            gridWrap.innerHTML = `<div class="preview-empty"><span>${escapeHtml(m.xlsxNoMatch)}</span></div>`;
            updateFormulaBar();
            return;
          }
        }

        const tbl = document.createElement("table");
        tbl.className = "data-grid-table is-spreadsheet";

        const thead = document.createElement("thead");
        const headTr = document.createElement("tr");
        const cornerTh = document.createElement("th");
        cornerTh.className = "grid-row-num is-corner";
        headTr.appendChild(cornerTh);
        sheet.colHeaders.forEach((colLabel, cIdx) => {
          const th = document.createElement("th");
          th.className = `xlsx-col-th${cIdx === activeCol ? " is-active-axis" : ""}`;
          th.dataset.col = String(cIdx);
          th.textContent = colLabel;
          headTr.appendChild(th);
        });
        thead.appendChild(headTr);
        tbl.appendChild(thead);

        const tbody = document.createElement("tbody");
        for (const { rCells, rIdx } of visibleRows) {
          const tr = document.createElement("tr");
          if (rIdx === 0) tr.className = "is-sheet-row1";
          const rowTh = document.createElement("td");
          rowTh.className = `grid-row-num${rIdx === activeRow ? " is-active-axis" : ""}`;
          rowTh.dataset.row = String(rIdx);
          rowTh.textContent = String(rIdx + 1);
          tr.appendChild(rowTh);
          rCells.forEach((cell, cIdx) => {
            const td = document.createElement("td");
            const isSel = rIdx === activeRow && cIdx === activeCol;
            const isNum = cell.kind === "number";
            const isBool = cell.kind === "boolean";
            td.className = `xlsx-cell${isSel ? " is-selected" : ""}${isNum ? " is-num" : ""}${isBool ? " is-bool" : ""}${cell.formula ? " has-formula" : ""}`;
            td.dataset.r = String(rIdx);
            td.dataset.c = String(cIdx);
            td.textContent = cell.displayValue;
            if (cell.formula) td.title = `=${cell.formula} → ${cell.displayValue}`;
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        }
        tbl.appendChild(tbody);
        gridWrap.appendChild(tbl);
        updateFormulaBar();
      }

      gridWrap.addEventListener("click", (e) => {
        const td = (e.target as HTMLElement | null)?.closest<HTMLElement>(".xlsx-cell");
        if (!td) return;
        selectCell(Number(td.dataset.r), Number(td.dataset.c));
      });

      gridWrap.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          selectCell(activeRow + 1, activeCol);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          selectCell(activeRow - 1, activeCol);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          selectCell(activeRow, activeCol + 1);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          selectCell(activeRow, activeCol - 1);
        }
      });

      filterInput.addEventListener("input", () => {
        filterQuery = filterInput.value;
        renderGrid();
      });

      renderGrid();

      const bottomBar = document.createElement("div");
      bottomBar.className = "pptx-controls xlsx-sheet-bar";

      const tabsWrap = document.createElement("div");
      tabsWrap.className = "xlsx-sheet-tabs";
      tabsWrap.setAttribute("role", "tablist");
      tabsWrap.setAttribute("aria-label", m.xlsxSheetTabsAria);
      doc.sheets.forEach((s, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "xlsx-sheet-tab";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(idx === sheetIdx));
        btn.textContent = s.name;
        btn.addEventListener("click", () => {
          sheetIdx = idx;
          activeRow = 0;
          activeCol = 0;
          render();
        });
        tabsWrap.appendChild(btn);
      });

      const actionsWrap = document.createElement("div");
      actionsWrap.className = "hex-toolbar-group";
      const statBadge = document.createElement("span");
      statBadge.className = "badge badge-mono badge-outline";
      statBadge.textContent = m.xlsxCellsStat(sheet.rowCount, sheet.colCount, sheet.formulaCount);
      const xmlBtn = document.createElement("button");
      xmlBtn.type = "button";
      xmlBtn.className = "btn btn-outline text-toolbar-btn";
      xmlBtn.innerHTML = `${ICONS.packageBox}<span>${escapeHtml(m.inspectXml)}</span>`;
      xmlBtn.addEventListener("click", () => {
        ctx.actions.openViewer("xlsx-package", { entryName: sheet.entry.name });
      });
      const hexBtn = document.createElement("button");
      hexBtn.type = "button";
      hexBtn.className = "btn btn-outline text-toolbar-btn";
      hexBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.locateZipBytes)}</span>`;
      hexBtn.addEventListener("click", () => {
        openHexRange(ctx, sheet.entry.localHeaderOffset, sheet.entry.endOffset);
      });
      actionsWrap.appendChild(statBadge);
      actionsWrap.appendChild(xmlBtn);
      actionsWrap.appendChild(hexBtn);

      bottomBar.appendChild(tabsWrap);
      bottomBar.appendChild(actionsWrap);
      root.appendChild(bottomBar);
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
      const res = await parseXlsx(rawBytes, currentLocale);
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
      const res = await parseXlsx(rawBytes, currentLocale);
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
