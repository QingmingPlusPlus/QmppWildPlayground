import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes } from "../../_pptx-shared/zip";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import { renderMarkdownBlocksDom } from "../../_office-shared/markdown-view";
import { parseMarkdownBytes, type ParsedMarkdown } from "../../_office-shared/parsers";
import { escapeHtml, formatHexOffset } from "../../_office-shared/text";
import {
  copyWithToast,
  openHexRange,
  prefersReducedMotion,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

type MdError = Extract<ReturnType<typeof parseMarkdownBytes>, { ok: false }>;

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let rawBytes: Uint8Array | null = null;
    let parsed: ParsedMarkdown | null = null;
    let parseError: MdError | null = null;
    let readError: { kind: "empty" | "oversize" | "read-error"; message?: string } | null = null;
    let isLoading = true;
    let showToc = false;
    let loadToken = 0;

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
      root.innerHTML = "";

      const toolbar = document.createElement("div");
      toolbar.className = "hex-toolbar text-toolbar";

      const leftGroup = document.createElement("div");
      leftGroup.className = "hex-toolbar-group";

      if (doc.toc.length > 0) {
        const tocBtn = document.createElement("button");
        tocBtn.type = "button";
        tocBtn.className = "btn btn-outline text-toolbar-btn";
        tocBtn.setAttribute("aria-pressed", String(showToc));
        tocBtn.innerHTML = `${ICONS.sidebar}<span>${escapeHtml(m.mdTocToggle)}</span>`;
        tocBtn.addEventListener("click", () => {
          showToc = !showToc;
          render();
        });
        leftGroup.appendChild(tocBtn);
      }

      const statBadge = document.createElement("span");
      statBadge.className = "badge badge-mono badge-outline";
      statBadge.textContent = m.mdStatsBadge(doc.toc.length, doc.wordCount);
      leftGroup.appendChild(statBadge);

      const rightGroup = document.createElement("div");
      rightGroup.className = "hex-toolbar-group";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-outline text-toolbar-btn";
      copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(m.copy)}</span>`;
      copyBtn.addEventListener("click", () => {
        void copyWithToast(ctx, currentLocale, doc.text);
      });
      rightGroup.appendChild(copyBtn);

      toolbar.appendChild(leftGroup);
      toolbar.appendChild(rightGroup);
      root.appendChild(toolbar);

      const split = document.createElement("div");
      split.className = "doc-split-body";

      const scrollStage = document.createElement("div");
      scrollStage.className = "doc-reader-scroll";

      if (showToc && doc.toc.length > 0) {
        const rail = document.createElement("nav");
        rail.className = "doc-outline-rail";
        rail.setAttribute("aria-label", m.mdTocAria);
        for (const item of doc.toc) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `doc-outline-item is-lv-${item.level || 1}`;
          btn.textContent = item.text || "";
          btn.title = `${item.text || ""} (${formatHexOffset(item.startByte || 0)})`;
          btn.addEventListener("click", () => {
            const target = item.id ? scrollStage.querySelector(`#${item.id}`) : null;
            target?.scrollIntoView({
              behavior: prefersReducedMotion() ? "auto" : "smooth",
              block: "start",
            });
          });
          rail.appendChild(btn);
        }
        split.appendChild(rail);
      }

      const sheet = renderMarkdownBlocksDom(doc.blocks, {
        locale: currentLocale,
        onJumpByteRange: (start, end) => openHexRange(ctx, start, end),
        onCopyCode: (code) => {
          void copyWithToast(ctx, currentLocale, code);
        },
      });
      scrollStage.appendChild(sheet);
      split.appendChild(scrollStage);
      root.appendChild(split);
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
      const res = parseMarkdownBytes(rawBytes, currentLocale);
      if (unmounted || token !== loadToken) return;
      isLoading = false;
      if (res.ok) parsed = res;
      else parseError = res;
      render();
    }

    function reparseForLocale() {
      if (!rawBytes) {
        render();
        return;
      }
      const res = parseMarkdownBytes(rawBytes, currentLocale);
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
      reparseForLocale();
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
