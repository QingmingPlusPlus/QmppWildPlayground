import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { getPptxMessages } from "../../_pptx-shared/i18n";
import { PPTX_ICONS } from "../../_pptx-shared/icons";
import {
  loadPptxDocument,
  type LoadPptxResult,
  type ParsedPptxDocument,
  type ParsedSlide,
} from "../../_pptx-shared/pptx";
import {
  copyToClipboard,
  renderErrorState,
  renderLoadingState,
} from "../../_pptx-shared/utils";

function appendHighlightedText(parent: HTMLElement, text: string, lowerQuery: string): void {
  if (!lowerQuery) {
    parent.textContent = text;
    return;
  }
  const lowerText = text.toLowerCase();
  const qLen = lowerQuery.length;
  let pos = 0;
  let hit = lowerText.indexOf(lowerQuery, pos);
  if (hit < 0) {
    parent.textContent = text;
    return;
  }

  while (hit >= 0) {
    if (hit > pos) {
      parent.appendChild(document.createTextNode(text.slice(pos, hit)));
    }
    const mark = document.createElement("mark");
    mark.className = "outline-match";
    mark.textContent = text.slice(hit, hit + qLen);
    parent.appendChild(mark);
    pos = hit + qLen;
    hit = lowerText.indexOf(lowerQuery, pos);
  }
  if (pos < text.length) {
    parent.appendChild(document.createTextNode(text.slice(pos)));
  }
}

function buildOutlineMarkdown(fileName: string, slides: ParsedSlide[]): string {
  const lines: string[] = [`# ${fileName}`, ""];
  for (const s of slides) {
    lines.push(`## ${String(s.index).padStart(2, "0")}. ${s.title}`);
    if (s.subtitle) {
      lines.push(`- ${s.subtitle}`);
    }
    for (const p of s.paragraphs) {
      const indent = "  ".repeat(Math.max(0, Math.min(4, p.level)));
      lines.push(`${indent}- ${p.text}`);
    }
    for (const tbl of s.tables) {
      if (tbl.length === 0) continue;
      lines.push("");
      const colCount = Math.max(...tbl.map((r) => r.length));
      tbl.forEach((row, rIdx) => {
        const padded = Array.from({ length: colCount }, (_, i) =>
          (row[i] ?? "").replace(/\|/g, "\\|")
        );
        lines.push(`| ${padded.join(" | ")} |`);
        if (rIdx === 0) {
          lines.push(`| ${padded.map(() => "---").join(" | ")} |`);
        }
      });
      lines.push("");
    }
    if (s.notes) {
      for (const noteLine of s.notes.split("\n")) {
        const trimmed = noteLine.trim();
        if (trimmed) lines.push(`> ${trimmed}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

function slideMatchesQuery(slide: ParsedSlide, lowerQuery: string): boolean {
  if (!lowerQuery) return true;
  if (slide.title.toLowerCase().includes(lowerQuery)) return true;
  if (slide.subtitle && slide.subtitle.toLowerCase().includes(lowerQuery)) return true;
  for (const p of slide.paragraphs) {
    if (p.text.toLowerCase().includes(lowerQuery)) return true;
  }
  for (const tbl of slide.tables) {
    for (const row of tbl) {
      for (const cell of row) {
        if (cell.toLowerCase().includes(lowerQuery)) return true;
      }
    }
  }
  if (slide.notes && slide.notes.toLowerCase().includes(lowerQuery)) return true;
  return false;
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let doc: ParsedPptxDocument | null = null;
    let loadError: Extract<LoadPptxResult, { ok: false }> | null = null;
    let isLoading = true;
    let query = "";

    const root = document.createElement("div");
    root.className = "pptx-outline-root";
    root.dataset.theme = ctx.theme.mode;
    container.appendChild(root);

    let searchInputEl: HTMLInputElement | null = null;
    let clearBtnEl: HTMLButtonElement | null = null;
    let countBadgeEl: HTMLSpanElement | null = null;
    let listWrapEl: HTMLDivElement | null = null;

    function renderCards() {
      if (!doc || !listWrapEl || !countBadgeEl || !clearBtnEl) return;
      const m = getPptxMessages(currentLocale);
      const q = query.trim().toLowerCase();
      clearBtnEl.hidden = query.length === 0;

      listWrapEl.innerHTML = "";
      const slides = doc.slides;
      let shown = 0;

      const frag = document.createDocumentFragment();
      slides.forEach((s, idx) => {
        if (!slideMatchesQuery(s, q)) return;
        shown++;

        const card = document.createElement("article");
        card.className = "pptx-outline-card";

        const head = document.createElement("div");
        head.className = "pptx-outline-card-head";

        const titleWrap = document.createElement("div");
        titleWrap.className = "pptx-outline-title-wrap";

        const numBadge = document.createElement("span");
        numBadge.className = "badge badge-mono";
        numBadge.textContent = `#${String(s.index).padStart(2, "0")}`;

        const titleEl = document.createElement("span");
        titleEl.className = "pptx-outline-title";
        appendHighlightedText(titleEl, s.title, q);

        titleWrap.appendChild(numBadge);
        titleWrap.appendChild(titleEl);

        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "btn btn-outline";
        openBtn.textContent = m.openSlide;
        openBtn.addEventListener("click", () => {
          ctx.actions.openViewer("pptx-slides", { slideIndex: idx });
        });

        head.appendChild(titleWrap);
        head.appendChild(openBtn);
        card.appendChild(head);

        // Subtitle + Paragraphs
        const hasPoints = Boolean(s.subtitle) || s.paragraphs.length > 0;
        if (hasPoints) {
          const ul = document.createElement("ul");
          ul.className = "pptx-outline-points";

          if (s.subtitle) {
            const subLi = document.createElement("li");
            subLi.className = "pptx-outline-point is-subtitle";
            appendHighlightedText(subLi, s.subtitle, q);
            ul.appendChild(subLi);
          }

          for (const p of s.paragraphs) {
            const li = document.createElement("li");
            li.className = `pptx-outline-point lvl-${Math.min(3, p.level)}`;
            appendHighlightedText(li, p.text, q);
            ul.appendChild(li);
          }
          card.appendChild(ul);
        }

        // Compact Table Preview if slide contains tables
        for (const tbl of s.tables) {
          if (tbl.length === 0) continue;
          const tblWrap = document.createElement("div");
          tblWrap.className = "pptx-outline-table-wrap";
          const tableEl = document.createElement("table");
          tableEl.className = "pptx-outline-table";
          tbl.slice(0, 8).forEach((row, rIdx) => {
            const tr = document.createElement("tr");
            row.slice(0, 8).forEach((cell) => {
              const td = document.createElement(rIdx === 0 ? "th" : "td");
              appendHighlightedText(td, cell, q);
              tr.appendChild(td);
            });
            tableEl.appendChild(tr);
          });
          tblWrap.appendChild(tableEl);
          card.appendChild(tblWrap);
        }

        // Speaker Notes
        if (s.notes) {
          const noteEl = document.createElement("div");
          noteEl.className = "pptx-outline-note";
          const iconSpan = document.createElement("span");
          iconSpan.className = "pptx-outline-note-icon";
          iconSpan.innerHTML = PPTX_ICONS.notes;
          const textSpan = document.createElement("span");
          textSpan.className = "pptx-outline-note-text";
          appendHighlightedText(textSpan, s.notes, q);
          noteEl.appendChild(iconSpan);
          noteEl.appendChild(textSpan);
          card.appendChild(noteEl);
        }

        frag.appendChild(card);
      });

      countBadgeEl.textContent = m.outlineMatchCount(shown, slides.length);

      if (shown === 0) {
        const empty = document.createElement("div");
        empty.className = "pptx-outline-empty";
        empty.setAttribute("role", "status");
        empty.textContent = m.outlineNoMatch;
        listWrapEl.appendChild(empty);
      } else {
        listWrapEl.appendChild(frag);
      }
    }

    function renderShell() {
      const m = getPptxMessages(currentLocale);
      searchInputEl = null;
      clearBtnEl = null;
      countBadgeEl = null;
      listWrapEl = null;

      if (isLoading) {
        renderLoadingState(root, currentLocale);
        return;
      }

      if (loadError) {
        renderErrorState(root, ctx, currentLocale, loadError);
        return;
      }

      if (!doc || doc.slides.length === 0) {
        root.innerHTML = "";
        const empty = document.createElement("div");
        empty.className = "pptx-state";
        empty.setAttribute("role", "status");
        const title = document.createElement("div");
        title.className = "pptx-state-title";
        title.textContent = m.noSlides;
        empty.appendChild(title);
        root.appendChild(empty);
        return;
      }

      const parsedDoc = doc;
      root.innerHTML = "";

      // Top Search + Copy Markdown Toolbar
      const toolbar = document.createElement("div");
      toolbar.className = "pptx-toolbar";
      toolbar.setAttribute("role", "toolbar");
      toolbar.setAttribute("aria-label", m.outlineToolbarAria);

      const leftGroup = document.createElement("div");
      leftGroup.className = "pptx-toolbar-group";

      const searchWrap = document.createElement("div");
      searchWrap.className = "search-wrap";

      const searchIcon = document.createElement("span");
      searchIcon.className = "search-icon";
      searchIcon.innerHTML = PPTX_ICONS.search;

      const searchInput = document.createElement("input");
      searchInput.type = "text";
      searchInput.className = "input pptx-outline-search";
      searchInput.placeholder = m.outlineSearchPlaceholder;
      searchInput.setAttribute("aria-label", m.outlineSearchAria);
      searchInput.autocomplete = "off";
      searchInput.value = query;
      searchInputEl = searchInput;

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "search-clear-btn";
      clearBtn.innerHTML = PPTX_ICONS.xSmall;
      clearBtn.title = m.clearSearch;
      clearBtn.setAttribute("aria-label", m.clearSearch);
      clearBtn.hidden = query.length === 0;
      clearBtnEl = clearBtn;

      searchInput.addEventListener("input", () => {
        query = searchInput.value;
        renderCards();
      });

      searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && query) {
          e.preventDefault();
          e.stopPropagation();
          query = "";
          searchInput.value = "";
          renderCards();
        }
      });

      clearBtn.addEventListener("click", () => {
        query = "";
        searchInput.value = "";
        renderCards();
        searchInput.focus();
      });

      searchWrap.appendChild(searchIcon);
      searchWrap.appendChild(searchInput);
      searchWrap.appendChild(clearBtn);

      const countBadge = document.createElement("span");
      countBadge.className = "badge badge-mono badge-outline";
      countBadge.setAttribute("role", "status");
      countBadge.setAttribute("aria-live", "polite");
      countBadgeEl = countBadge;

      leftGroup.appendChild(searchWrap);
      leftGroup.appendChild(countBadge);

      const rightGroup = document.createElement("div");
      rightGroup.className = "pptx-toolbar-group";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-outline";
      copyBtn.innerHTML = PPTX_ICONS.copy;
      const copyLbl = document.createElement("span");
      copyLbl.textContent = m.copyMarkdown;
      copyBtn.appendChild(copyLbl);
      copyBtn.addEventListener("click", async () => {
        const md = buildOutlineMarkdown(ctx.file.name, parsedDoc.slides);
        const ok = await copyToClipboard(md);
        if (!unmounted) {
          const msgs = getPptxMessages(currentLocale);
          ctx.actions.showToast(ok ? msgs.markdownCopied : msgs.copyFailed);
        }
      });

      rightGroup.appendChild(copyBtn);

      toolbar.appendChild(leftGroup);
      toolbar.appendChild(rightGroup);
      root.appendChild(toolbar);

      const listWrap = document.createElement("div");
      listWrap.className = "pptx-outline-list";
      listWrapEl = listWrap;
      root.appendChild(listWrap);

      renderCards();
    }

    const onRootKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && searchInputEl) {
        e.preventDefault();
        searchInputEl.focus();
        searchInputEl.select();
      }
    };
    root.addEventListener("keydown", onRootKeyDown);

    renderShell();

    void loadPptxDocument(ctx, () => unmounted).then((res) => {
      if (unmounted) return;
      isLoading = false;
      if (res.ok) {
        doc = res.doc;
      } else if (res.kind !== "cancelled") {
        loadError = res;
      }
      renderShell();
    });

    const removeThemeListener = ctx.theme.onChange((nextTheme) => {
      if (unmounted) return;
      root.dataset.theme = nextTheme.mode;
    });

    const removeLocaleListener = ctx.locale?.onChange((nextLocale) => {
      if (unmounted) return;
      currentLocale = nextLocale;
      renderShell();
    });

    return () => {
      unmounted = true;
      root.removeEventListener("keydown", onRootKeyDown);
      removeThemeListener();
      if (removeLocaleListener) removeLocaleListener();
      root.remove();
    };
  },
};

export default plugin;
