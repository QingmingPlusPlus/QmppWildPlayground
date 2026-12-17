import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes } from "../../_pptx-shared/zip";
import {
  parseArchive,
  type ParsedArchive,
} from "../../_office-shared/archive";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import {
  detectMagicLabel,
  escapeHtml,
  formatHexOffset,
  formatLeadingHex,
} from "../../_office-shared/text";
import {
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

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
    let expandedIdx = 0;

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
      root.innerHTML = "";
      const totalLen = Math.max(1, arc.totalBytes);
      const containerEl = document.createElement("div");
      containerEl.className = "chunks-view";

      const barMap = document.createElement("div");
      barMap.className = "chunk-bar-map";
      arc.records.forEach((rec, idx) => {
        const seg = document.createElement("button");
        seg.type = "button";
        seg.className = `chunk-bar-seg${rec.isCritical ? " is-critical" : " is-slide-seg"}${expandedIdx === idx ? " is-active" : ""}`;
        seg.style.flexGrow = String(Math.max(rec.totalSize, totalLen * 0.03));
        seg.title = `${rec.tag}: ${rec.summary}`;
        seg.addEventListener("click", () => {
          expandedIdx = idx;
          render();
        });
        barMap.appendChild(seg);
      });
      containerEl.appendChild(barMap);

      const list = document.createElement("div");
      list.className = "chunk-list";

      arc.records.forEach((rec, idx) => {
        const isExpanded = expandedIdx === idx;
        const endOffset = Math.max(rec.offset, rec.offset + rec.totalSize - 1);
        const card = document.createElement("div");
        card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;

        const headerBtn = document.createElement("button");
        headerBtn.type = "button";
        headerBtn.className = "chunk-card-header";
        headerBtn.setAttribute("aria-expanded", String(isExpanded));
        headerBtn.innerHTML = `
          <span class="chunk-header-left">
            <span class="chunk-type-tag${rec.isCritical ? " is-critical" : ""}">${escapeHtml(rec.tag)}</span>
            <span class="chunk-summary">${escapeHtml(rec.summary)}</span>
          </span>
          <span class="chunk-header-right">
            <span>${formatHexOffset(rec.offset)}–${formatHexOffset(endOffset)}</span>
            <span>${rec.totalSize} B</span>
          </span>
        `;
        headerBtn.addEventListener("click", () => {
          expandedIdx = isExpanded ? -1 : idx;
          render();
        });
        card.appendChild(headerBtn);

        if (isExpanded) {
          const body = document.createElement("div");
          body.className = "chunk-card-body";

          const fg = document.createElement("div");
          fg.className = "chunk-fields";
          for (const f of rec.fields) {
            const d = document.createElement("div");
            d.className = "chunk-field";
            const lbl = document.createElement("span");
            lbl.className = "chunk-field-label";
            lbl.textContent = f.label;
            const val = document.createElement("span");
            val.className = "chunk-field-val";
            val.textContent = f.value;
            d.appendChild(lbl);
            d.appendChild(val);
            fg.appendChild(d);
          }
          body.appendChild(fg);

          if (rec.rawParts && rec.rawParts.length > 0) {
            const rawStrip = document.createElement("div");
            rawStrip.className = "chunk-raw-strip";
            rec.rawParts.forEach((p, pi) => {
              if (pi > 0) rawStrip.appendChild(document.createTextNode(" "));
              const span = document.createElement("span");
              span.className = `chunk-raw-part-${p.cls}`;
              span.title = p.title;
              span.textContent = p.hex;
              rawStrip.appendChild(span);
            });
            body.appendChild(rawStrip);
          }

          const actions = document.createElement("div");
          actions.className = "chunk-card-actions";
          if (rec.kind === "lfh" && !rec.name.endsWith("/")) {
            const openEntryBtn = document.createElement("button");
            openEntryBtn.type = "button";
            openEntryBtn.className = "btn btn-outline";
            openEntryBtn.innerHTML = `${ICONS.eye}<span>${escapeHtml(m.zipOpenInFiles)}</span>`;
            openEntryBtn.addEventListener("click", () => {
              ctx.actions.openViewer("zip-files", { entryName: rec.name });
            });
            actions.appendChild(openEntryBtn);
          }
          const jumpBtn = document.createElement("button");
          jumpBtn.type = "button";
          jumpBtn.className = "btn btn-outline";
          jumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.locateInHex)}</span>`;
          jumpBtn.addEventListener("click", () => {
            openHexRange(ctx, rec.offset, endOffset);
          });
          actions.appendChild(jumpBtn);
          body.appendChild(actions);
          card.appendChild(body);
        }
        list.appendChild(card);
      });

      containerEl.appendChild(list);
      root.appendChild(containerEl);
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
      removeThemeListener();
      removeLocaleListener?.();
      root.remove();
    };
  },
};

export default plugin;
