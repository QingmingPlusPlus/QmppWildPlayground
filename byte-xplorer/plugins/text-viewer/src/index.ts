import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import {
  appendHighlightedLine,
  computeJsonFoldRegions,
  tokenizeCodeLine,
  type JsonFoldRegion,
  type MatchRenderState,
  type SyntaxToken,
} from "./highlight";
import { getMessages } from "./i18n";
import {
  detectCodeLanguage,
  detectTextInfo,
  formatBytesShort,
  formatHexOffset,
  splitStringIntoLines,
  splitTextLinesWithByteRanges,
  type DetectedLanguage,
  type TextInfo,
  type TextLine,
} from "./textUtils";

const MAX_PREVIEW_BYTES = 2 * 1024 * 1024; // 2 MB preview cap
const READ_CHUNK_BYTES = 512 * 1024; // 512 KB slice reads
const MAX_HIGHLIGHT_CHARS = 512 * 1024; // Disable token highlighting above 512 KB for smooth rendering
const INITIAL_RENDER_LINES = 8000;
const LOAD_MORE_STEP = 8000;

type JsonFormatMode = "raw" | "pretty" | "compact";

const ICONS = {
  search: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
  chevronUp: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`,
  chevronDown: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
  foldAll: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 4 5 5 5-5"/><path d="m7 20 5-5 5 5"/><line x1="4" x2="20" y1="12" y2="12"/></svg>`,
  unfoldAll: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 9 5-5 5 5"/><path d="m7 15 5 5 5-5"/></svg>`,
  wrapText: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="6" y2="6"/><path d="M3 12h15a3 3 0 1 1 0 6h-4"/><polyline points="16 16 14 18 16 20"/><line x1="3" x2="10" y1="18" y2="18"/></svg>`,
  copy: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
  crosshair: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>`,
};

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function readPreviewBytes(
  ctx: PreviewPluginContext,
  isCancelled: () => boolean
): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  const totalSize = ctx.file.size;
  if (totalSize === 0) {
    return { bytes: new Uint8Array(0), truncated: false };
  }

  const targetBytes = Math.min(totalSize, MAX_PREVIEW_BYTES);
  const truncated = totalSize > MAX_PREVIEW_BYTES;
  const chunks: Uint8Array[] = [];
  let offset = 0;

  while (offset < targetBytes) {
    if (isCancelled()) return { bytes: new Uint8Array(0), truncated };
    const len = Math.min(READ_CHUNK_BYTES, targetBytes - offset);
    const slice = await ctx.file.readSlice(offset, len);
    if (isCancelled()) return { bytes: new Uint8Array(0), truncated };
    if (slice.length === 0) break;
    chunks.push(slice);
    offset += slice.length;
  }

  if (chunks.length === 0) {
    return { bytes: new Uint8Array(0), truncated };
  }
  if (chunks.length === 1) {
    return { bytes: chunks[0], truncated };
  }

  const combined = new Uint8Array(offset);
  let cursor = 0;
  for (const c of chunks) {
    combined.set(c, cursor);
    cursor += c.length;
  }
  return { bytes: combined, truncated };
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    const getMsgs = () => getMessages(currentLocale);

    // State
    let loadedBytes: Uint8Array = new Uint8Array(0);
    let isTruncated = false;
    let loadError: string | null = null;
    let isLoading = true;

    let textInfo: TextInfo = {
      encoding: "UTF-8",
      hasBom: false,
      bomLength: 0,
      lineEnding: "—",
    };
    let lang: DetectedLanguage = {
      id: "plaintext",
      label: "Plain Text",
      isCode: false,
      isJson: false,
    };

    let rawText = "";
    let rawLines: TextLine[] = [];
    let parsedJson: unknown = null;
    let isValidJson = false;

    let jsonFormat: JsonFormatMode = "raw";
    let displayText = "";
    let lines: TextLine[] = [];
    let isReformatted = false;
    let foldRegions = new Map<number, JsonFoldRegion>();
    let lineTokens: SyntaxToken[][] = [];
    const foldedLines = new Set<number>();

    let wordWrap = false;
    let findQuery = "";
    let findIndex = 0;
    let matchCount = 0;
    let activeLine = 0;
    let renderLineLimit = INITIAL_RENDER_LINES;

    // Root
    const root = document.createElement("div");
    root.className = "text-plugin-root";
    root.dataset.theme = ctx.theme.mode;

    // Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "text-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "text-toolbar-group text-find-group";

    const findWrap = document.createElement("div");
    findWrap.className = "text-find-wrap";
    findWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;

    const findInput = document.createElement("input");
    findInput.type = "text";
    findInput.className = "input text-find-input";
    findInput.autocomplete = "off";
    findWrap.appendChild(findInput);

    const matchBadge = document.createElement("span");
    matchBadge.className = "text-find-count";
    matchBadge.setAttribute("role", "status");
    matchBadge.setAttribute("aria-live", "polite");

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-icon-sm btn-outline";
    prevBtn.innerHTML = ICONS.chevronUp;
    prevBtn.disabled = true;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-icon-sm btn-outline";
    nextBtn.innerHTML = ICONS.chevronDown;
    nextBtn.disabled = true;

    leftGroup.appendChild(findWrap);
    leftGroup.appendChild(matchBadge);
    leftGroup.appendChild(prevBtn);
    leftGroup.appendChild(nextBtn);

    const rightGroup = document.createElement("div");
    rightGroup.className = "text-toolbar-group";

    // JSON Fold Group (dynamically shown when hasFolds)
    const foldGroup = document.createElement("div");
    foldGroup.className = "json-fold-actions";
    foldGroup.setAttribute("role", "group");
    foldGroup.hidden = true;

    const collapseAllBtn = document.createElement("button");
    collapseAllBtn.type = "button";
    collapseAllBtn.className = "btn btn-outline text-toolbar-btn";
    collapseAllBtn.innerHTML = ICONS.foldAll;
    const collapseAllLabel = document.createElement("span");
    collapseAllBtn.appendChild(collapseAllLabel);

    const expandAllBtn = document.createElement("button");
    expandAllBtn.type = "button";
    expandAllBtn.className = "btn btn-outline text-toolbar-btn";
    expandAllBtn.innerHTML = ICONS.unfoldAll;
    const expandAllLabel = document.createElement("span");
    expandAllBtn.appendChild(expandAllLabel);

    foldGroup.appendChild(collapseAllBtn);
    foldGroup.appendChild(expandAllBtn);

    // JSON Format Segmented Control (Raw | Pretty | Compact, dynamically shown when isValidJson)
    const jsonFormatSeg = document.createElement("div");
    jsonFormatSeg.className = "seg-control";
    jsonFormatSeg.setAttribute("role", "group");
    jsonFormatSeg.hidden = true;

    const jsonFormatButtons: Record<JsonFormatMode, HTMLButtonElement> = {
      raw: document.createElement("button"),
      pretty: document.createElement("button"),
      compact: document.createElement("button"),
    };

    (["raw", "pretty", "compact"] as const).forEach((mode) => {
      const btn = jsonFormatButtons[mode];
      btn.type = "button";
      btn.className = "seg-btn";
      btn.setAttribute("aria-pressed", String(jsonFormat === mode));
      btn.addEventListener("click", () => {
        if (!isValidJson || jsonFormat === mode) return;
        jsonFormat = mode;
        foldedLines.clear();
        activeLine = 0;
        renderLineLimit = INITIAL_RENDER_LINES;
        rebuildDisplayState();
        syncJsonFormatButtons();
        renderLines(false);
      });
      jsonFormatSeg.appendChild(btn);
    });

    const wrapBtn = document.createElement("button");
    wrapBtn.type = "button";
    wrapBtn.className = "btn btn-outline text-toolbar-btn";
    wrapBtn.setAttribute("aria-pressed", String(wordWrap));
    wrapBtn.innerHTML = ICONS.wrapText;
    const wrapLabel = document.createElement("span");
    wrapBtn.appendChild(wrapLabel);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-outline text-toolbar-btn";
    copyBtn.innerHTML = ICONS.copy;
    const copyLabel = document.createElement("span");
    copyBtn.appendChild(copyLabel);
    copyBtn.disabled = true;

    rightGroup.appendChild(foldGroup);
    rightGroup.appendChild(jsonFormatSeg);
    rightGroup.appendChild(wrapBtn);
    rightGroup.appendChild(copyBtn);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    root.appendChild(toolbar);

    // Scroller
    const scroller = document.createElement("div");
    scroller.className = "text-scroller";
    root.appendChild(scroller);

    // Status Bar
    const statusBar = document.createElement("div");
    statusBar.className = "text-statusbar";

    const statusValues = document.createElement("div");
    statusValues.className = "statusbar-values";
    statusBar.appendChild(statusValues);

    const locateBtn = document.createElement("button");
    locateBtn.type = "button";
    locateBtn.className = "btn btn-outline text-toolbar-btn";
    locateBtn.innerHTML = ICONS.crosshair;
    const locateLabel = document.createElement("span");
    locateBtn.appendChild(locateLabel);
    locateBtn.disabled = true;
    statusBar.appendChild(locateBtn);

    root.appendChild(statusBar);
    container.appendChild(root);

    function applyLocaleStaticStrings() {
      const m = getMsgs();
      findInput.placeholder = m.findPlaceholder;
      findInput.setAttribute("aria-label", m.findAria);
      prevBtn.setAttribute("aria-label", m.prevMatch);
      prevBtn.title = m.prevMatch;
      nextBtn.setAttribute("aria-label", m.nextMatch);
      nextBtn.title = m.nextMatch;

      foldGroup.setAttribute("aria-label", m.jsonFoldGroupAria);
      collapseAllBtn.title = m.collapseAll;
      collapseAllLabel.textContent = m.collapseAll;
      expandAllBtn.title = m.expandAll;
      expandAllLabel.textContent = m.expandAll;

      jsonFormatSeg.setAttribute("aria-label", m.jsonFormatGroupAria);
      jsonFormatButtons.raw.textContent = m.jsonRaw;
      jsonFormatButtons.raw.title = m.jsonRawTitle;
      jsonFormatButtons.pretty.textContent = m.jsonPretty;
      jsonFormatButtons.pretty.title = m.jsonPrettyTitle;
      jsonFormatButtons.compact.textContent = m.jsonCompact;
      jsonFormatButtons.compact.title = m.jsonCompactTitle;

      wrapBtn.title = m.wrap;
      wrapLabel.textContent = m.wrap;
      copyBtn.title = m.copy;
      copyLabel.textContent = m.copy;
      statusBar.setAttribute("aria-label", m.statusAria);
      locateLabel.textContent = m.locateInHex;
    }

    function syncJsonFormatButtons() {
      jsonFormatSeg.hidden = !isValidJson;
      (["raw", "pretty", "compact"] as const).forEach((mode) => {
        jsonFormatButtons[mode].setAttribute("aria-pressed", String(jsonFormat === mode));
      });
    }

    function syncFoldButtons() {
      const hasFolds = foldRegions.size > 0;
      foldGroup.hidden = !hasFolds;
      scroller.classList.toggle("has-fold-gutter", hasFolds);
      if (!hasFolds) return;
      const allKeys = Array.from(foldRegions.keys());
      const allFolded = allKeys.length > 0 && allKeys.every((k) => foldedLines.has(k));
      const anyFolded = foldedLines.size > 0;
      collapseAllBtn.disabled = allFolded;
      expandAllBtn.disabled = !anyFolded;
    }

    function rebuildDisplayState() {
      const normalizedRaw = rawText.replace(/\r\n/g, "\n").replace(/\n$/, "");
      if (isValidJson && jsonFormat === "pretty") {
        displayText = JSON.stringify(parsedJson, null, 2);
        lines = splitStringIntoLines(displayText);
        isReformatted = displayText !== normalizedRaw;
        if (!isReformatted && rawLines.length === lines.length) {
          lines = rawLines;
        }
      } else if (isValidJson && jsonFormat === "compact") {
        displayText = JSON.stringify(parsedJson);
        lines = splitStringIntoLines(displayText);
        isReformatted = displayText !== normalizedRaw;
        if (!isReformatted && rawLines.length === lines.length) {
          lines = rawLines;
        }
      } else {
        displayText = rawText;
        lines = rawLines;
        isReformatted = false;
      }

      scroller.style.setProperty(
        "--line-num-width",
        `${Math.max(48, String(Math.max(1, lines.length)).length * 8 + 20)}px`
      );

      foldRegions = lang.isJson ? computeJsonFoldRegions(lines) : new Map();

      // Pre-tokenize all lines once so multiline comments stay accurate even when folding
      const skipHighlight = displayText.length > MAX_HIGHLIGHT_CHARS;
      const mlState = { inBlockComment: false };
      lineTokens = lines.map((line) =>
        skipHighlight
          ? [{ cls: "", text: line.content }]
          : tokenizeCodeLine(line.content, lang.id, mlState)
      );

      activeLine = Math.max(0, Math.min(activeLine, Math.max(0, lines.length - 1)));
      copyBtn.disabled = displayText.length === 0;
      locateBtn.disabled = loadedBytes.length === 0;
    }

    function jumpToHex(start: number, end: number) {
      if (ctx.file.size === 0) return;
      const clampedStart = Math.max(0, Math.min(ctx.file.size - 1, start));
      const clampedEnd = Math.max(clampedStart, Math.min(ctx.file.size - 1, end));
      ctx.actions.openViewer("hex-viewer", { start: clampedStart, end: clampedEnd });
    }

    function toggleFoldAt(lineIdx: number) {
      const region = foldRegions.get(lineIdx);
      if (!region) return;
      if (foldedLines.has(lineIdx)) {
        foldedLines.delete(lineIdx);
      } else {
        foldedLines.add(lineIdx);
        if (activeLine > lineIdx && activeLine <= region.endLine) {
          activeLine = lineIdx;
        }
      }
      renderLines(false);
    }

    function unfoldAncestorsOfLine(targetLineIdx: number) {
      if (foldRegions.size === 0 || foldedLines.size === 0) return;
      for (const [startLine, region] of foldRegions.entries()) {
        if (
          foldedLines.has(startLine) &&
          targetLineIdx > startLine &&
          targetLineIdx <= region.endLine
        ) {
          foldedLines.delete(startLine);
        }
      }
    }

    function updateStatusBar() {
      const m = getMsgs();
      if (isLoading) {
        statusValues.innerHTML = `<span class="statusbar-item"><span class="statusbar-key">${escapeHtml(m.loading)}</span></span>`;
        return;
      }
      if (loadError) {
        statusValues.innerHTML = `<span class="statusbar-item"><span class="statusbar-key">${escapeHtml(loadError)}</span></span>`;
        return;
      }

      const active = lines[activeLine];
      const offsetText =
        active && !isReformatted
          ? `${formatHexOffset(active.startByte)}–${formatHexOffset(active.endByte)}`
          : "—";
      const linePos = active ? `Ln ${active.number}` : "Ln 0";
      const langLabel = lang.id === "plaintext" && lang.label === "Plain Text" ? m.langPlain : lang.label;

      const capLabel = formatBytesShort(MAX_PREVIEW_BYTES);
      const totalLabel = formatBytesShort(ctx.file.size);
      const truncatedHtml = isTruncated
        ? `<span class="statusbar-item"><span class="badge badge-mono badge-warn" title="${escapeHtml(m.truncatedTitle(capLabel, totalLabel))}">${escapeHtml(m.truncatedBadge(capLabel))}</span></span>`
        : "";

      statusValues.innerHTML = `
        <span class="statusbar-item"><span class="badge badge-mono">${escapeHtml(langLabel)}</span></span>
        ${truncatedHtml}
        <span class="statusbar-item"><span class="statusbar-val">${escapeHtml(textInfo.encoding || "UTF-8")}</span></span>
        <span class="statusbar-item"><span class="statusbar-val">${escapeHtml(textInfo.lineEnding)}</span></span>
        <span class="statusbar-item"><span class="statusbar-val">${escapeHtml(m.linesCount(lines.length))}</span></span>
        <span class="statusbar-item"><span class="statusbar-val">${escapeHtml(m.charsCount(displayText.length))}</span></span>
        <span class="statusbar-item"><span class="statusbar-key">${linePos}</span><span class="statusbar-val">${offsetText}</span></span>
      `;
    }

    function renderLines(scrollToMatch: boolean) {
      const m = getMsgs();
      scroller.innerHTML = "";
      syncFoldButtons();
      syncJsonFormatButtons();

      if (isLoading) {
        scroller.innerHTML = `<div class="text-empty-state"><span>${escapeHtml(m.loading)}</span></div>`;
        updateStatusBar();
        return;
      }

      if (loadError) {
        scroller.innerHTML = `<div class="text-empty-state"><span>${escapeHtml(loadError)}</span></div>`;
        updateStatusBar();
        return;
      }

      if (lines.length === 0) {
        scroller.innerHTML = `<div class="text-empty-state"><span>${escapeHtml(m.emptyFile)}</span></div>`;
        matchCount = 0;
        matchBadge.textContent = "";
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        updateStatusBar();
        return;
      }

      const lowerQuery = findQuery.toLowerCase();
      const matchLines: number[] = [];
      if (lowerQuery) {
        for (let li = 0; li < lines.length; li++) {
          const hay = lines[li].content.toLowerCase();
          let pos = 0;
          while ((pos = hay.indexOf(lowerQuery, pos)) !== -1) {
            matchLines.push(li);
            pos += lowerQuery.length;
          }
        }
      }

      matchCount = matchLines.length;
      if (matchCount > 0) {
        findIndex = ((findIndex % matchCount) + matchCount) % matchCount;
        matchBadge.textContent = `${findIndex + 1} / ${matchCount}`;
        prevBtn.disabled = false;
        nextBtn.disabled = false;
        const targetLine = matchLines[findIndex];
        if (scrollToMatch) {
          unfoldAncestorsOfLine(targetLine);
          syncFoldButtons();
          if (targetLine >= renderLineLimit) {
            renderLineLimit = targetLine + 500;
          }
        }
      } else {
        findIndex = 0;
        matchBadge.textContent = findQuery ? "0 / 0" : "";
        prevBtn.disabled = true;
        nextBtn.disabled = true;
      }

      const hasFolds = foldRegions.size > 0;
      const frag = document.createDocumentFragment();
      const matchState: MatchRenderState = {
        running: 0,
        target: findIndex,
        currentEl: null,
      };

      const maxLineIdx = Math.min(lines.length, renderLineLimit);

      for (let idx = 0; idx < maxLineIdx; idx++) {
        const lineIdx = idx;
        const line = lines[lineIdx];
        const region = foldRegions.get(lineIdx) ?? null;
        const isFolded = Boolean(region && foldedLines.has(lineIdx));

        const row = document.createElement("div");
        row.className = `text-line${lineIdx === activeLine ? " is-active" : ""}${isFolded ? " is-folded" : ""}`;
        row.dataset.lineIdx = String(lineIdx);

        const numBtn = document.createElement("button");
        numBtn.type = "button";
        numBtn.className = "text-line-num";
        numBtn.textContent = String(line.number);
        numBtn.dataset.action = "hex";
        numBtn.title = m.locateLineHex(line.number);
        numBtn.setAttribute("aria-label", m.locateLineHex(line.number));
        numBtn.disabled = isReformatted;
        row.appendChild(numBtn);

        if (hasFolds) {
          if (region) {
            const foldBtn = document.createElement("button");
            foldBtn.type = "button";
            foldBtn.className = `text-fold-btn${isFolded ? " is-collapsed" : ""}`;
            foldBtn.dataset.action = "fold";
            foldBtn.setAttribute("aria-expanded", String(!isFolded));
            foldBtn.setAttribute("aria-label", isFolded ? m.unfoldBlock : m.foldBlock);
            foldBtn.title = isFolded ? m.unfoldBlock : m.foldBlock;
            foldBtn.innerHTML = ICONS.chevronDown;
            row.appendChild(foldBtn);
          } else {
            const spacer = document.createElement("span");
            spacer.className = "text-fold-spacer";
            row.appendChild(spacer);
          }
        }

        const codeEl = document.createElement("span");
        codeEl.className = "text-line-code";
        appendHighlightedLine(codeEl, lineTokens[lineIdx], line.content, lowerQuery, matchState);

        if (isFolded && region) {
          const summaryLabel =
            region.openChar === "{"
              ? m.jsonKeys(region.itemCount)
              : m.jsonItems(region.itemCount);
          const endLineText = lines[region.endLine]?.content.trim() ?? "";
          const trailingComma = endLineText.endsWith(",") ? "," : "";
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = "json-fold-pill";
          pill.dataset.action = "fold";
          pill.title = m.unfoldBlock;
          pill.setAttribute("aria-label", m.unfoldBlock);
          pill.textContent = `… ${summaryLabel} ${region.closeChar}${trailingComma}`;
          codeEl.appendChild(pill);
        }

        row.appendChild(codeEl);
        frag.appendChild(row);

        // Skip folded interior lines (and advance running match count for hidden lines)
        if (isFolded && region) {
          if (lowerQuery) {
            for (let skipped = lineIdx + 1; skipped <= region.endLine; skipped++) {
              const hay = lines[skipped].content.toLowerCase();
              let pos = 0;
              while ((pos = hay.indexOf(lowerQuery, pos)) !== -1) {
                matchState.running++;
                pos += lowerQuery.length;
              }
            }
          }
          idx = region.endLine;
        }
      }

      if (maxLineIdx < lines.length) {
        const remaining = lines.length - maxLineIdx;
        const moreBar = document.createElement("div");
        moreBar.className = "text-more-bar";
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "btn btn-outline text-toolbar-btn";
        moreBtn.dataset.action = "show-more";
        moreBtn.textContent = m.showMoreLines(remaining);
        moreBar.appendChild(moreBtn);
        frag.appendChild(moreBar);
      }

      scroller.appendChild(frag);
      updateStatusBar();

      if (scrollToMatch && matchState.currentEl) {
        matchState.currentEl.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }

    // Event listeners
    const onFindInput = () => {
      findQuery = findInput.value;
      findIndex = 0;
      renderLines(true);
    };

    const onFindKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && matchCount > 0) {
        e.preventDefault();
        findIndex += e.shiftKey ? -1 : 1;
        renderLines(true);
      } else if (e.key === "Escape" && findQuery) {
        e.preventDefault();
        e.stopPropagation();
        findQuery = "";
        findIndex = 0;
        findInput.value = "";
        renderLines(false);
      }
    };

    const onPrevClick = () => {
      if (matchCount <= 0) return;
      findIndex--;
      renderLines(true);
    };

    const onNextClick = () => {
      if (matchCount <= 0) return;
      findIndex++;
      renderLines(true);
    };

    const onCollapseAllClick = () => {
      const allKeys = Array.from(foldRegions.keys());
      if (allKeys.length === 0) return;
      const nonRootKeys = allKeys.filter((k) => k > 0);
      const allNonRootFolded =
        nonRootKeys.length > 0 && nonRootKeys.every((k) => foldedLines.has(k));
      const targets = nonRootKeys.length > 0 && !allNonRootFolded ? nonRootKeys : allKeys;
      for (const k of targets) foldedLines.add(k);

      for (const [startLine, region] of foldRegions.entries()) {
        if (
          foldedLines.has(startLine) &&
          activeLine > startLine &&
          activeLine <= region.endLine
        ) {
          activeLine = startLine;
        }
      }
      renderLines(false);
    };

    const onExpandAllClick = () => {
      if (foldedLines.size === 0) return;
      foldedLines.clear();
      renderLines(false);
    };

    const onWrapClick = () => {
      wordWrap = !wordWrap;
      wrapBtn.setAttribute("aria-pressed", String(wordWrap));
      scroller.classList.toggle("is-wrapped", wordWrap);
    };

    const onCopyClick = async () => {
      if (!displayText) return;
      const ok = await copyToClipboard(displayText);
      if (!unmounted) {
        ctx.actions.showToast(ok ? getMsgs().copied : getMsgs().copyFailed);
      }
    };

    const onLocateClick = () => {
      if (loadedBytes.length === 0) return;
      const active = !isReformatted ? lines[activeLine] : null;
      if (active) {
        jumpToHex(active.startByte, active.endByte);
      } else {
        jumpToHex(0, Math.max(0, loadedBytes.length - 1));
      }
    };

    const onScrollerClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const moreBtn = target.closest<HTMLElement>('[data-action="show-more"]');
      if (moreBtn) {
        renderLineLimit += LOAD_MORE_STEP;
        renderLines(false);
        return;
      }

      const row = target.closest<HTMLElement>(".text-line");
      if (!row || row.dataset.lineIdx === undefined) return;
      const lineIdx = Number(row.dataset.lineIdx);

      const actionEl = target.closest<HTMLElement>("[data-action]");
      if (actionEl) {
        const action = actionEl.dataset.action;
        if (action === "fold") {
          e.stopPropagation();
          toggleFoldAt(lineIdx);
          return;
        }
        if (action === "hex") {
          e.stopPropagation();
          if (!isReformatted && lines[lineIdx]) {
            const prevActive = scroller.querySelector(".text-line.is-active");
            if (prevActive) prevActive.classList.remove("is-active");
            activeLine = lineIdx;
            row.classList.add("is-active");
            updateStatusBar();
            jumpToHex(lines[lineIdx].startByte, lines[lineIdx].endByte);
          }
          return;
        }
      }

      if (activeLine !== lineIdx) {
        const prevActive = scroller.querySelector(".text-line.is-active");
        if (prevActive) prevActive.classList.remove("is-active");
        activeLine = lineIdx;
        row.classList.add("is-active");
        updateStatusBar();
      }
    };

    const onScrollerDblClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("button")) return;
      const row = target.closest<HTMLElement>(".text-line");
      if (!row || row.dataset.lineIdx === undefined) return;
      const lineIdx = Number(row.dataset.lineIdx);
      if (foldRegions.has(lineIdx)) {
        toggleFoldAt(lineIdx);
      }
    };

    const onRootKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        findInput.focus();
        findInput.select();
      }
    };

    findInput.addEventListener("input", onFindInput);
    findInput.addEventListener("keydown", onFindKeyDown);
    prevBtn.addEventListener("click", onPrevClick);
    nextBtn.addEventListener("click", onNextClick);
    collapseAllBtn.addEventListener("click", onCollapseAllClick);
    expandAllBtn.addEventListener("click", onExpandAllClick);
    wrapBtn.addEventListener("click", onWrapClick);
    copyBtn.addEventListener("click", onCopyClick);
    locateBtn.addEventListener("click", onLocateClick);
    scroller.addEventListener("click", onScrollerClick);
    scroller.addEventListener("dblclick", onScrollerDblClick);
    root.addEventListener("keydown", onRootKeyDown);

    const removeThemeListener = ctx.theme.onChange((nextTheme) => {
      if (!unmounted) {
        root.dataset.theme = nextTheme.mode;
      }
    });

    const removeLocaleListener = ctx.locale?.onChange((nextLocale) => {
      if (unmounted) return;
      currentLocale = nextLocale;
      applyLocaleStaticStrings();
      renderLines(false);
    });

    // Initial UI setup & async load
    applyLocaleStaticStrings();
    renderLines(false);

    void (async () => {
      try {
        const result = await readPreviewBytes(ctx, () => unmounted);
        if (unmounted) return;

        loadedBytes = result.bytes;
        isTruncated = result.truncated;
        textInfo = detectTextInfo(loadedBytes, isTruncated);
        const rawSplit = splitTextLinesWithByteRanges(loadedBytes, textInfo, isTruncated);
        rawText = rawSplit.text;
        rawLines = rawSplit.lines;
        lang = detectCodeLanguage(ctx.file.name, ctx.file.ext, rawText);

        // Parse full valid JSON (skip if file was truncated)
        parsedJson = null;
        isValidJson = false;
        if (lang.isJson && !isTruncated && rawText.trim().length > 0) {
          try {
            parsedJson = JSON.parse(rawText);
            isValidJson = true;
          } catch {
            isValidJson = false;
          }
        }

        isLoading = false;
        rebuildDisplayState();
        renderLines(false);
      } catch (err) {
        if (unmounted) return;
        const msg = err instanceof Error ? err.message : String(err);
        loadError = getMsgs().readFailed(msg);
        isLoading = false;
        renderLines(false);
      }
    })();

    return () => {
      unmounted = true;
      removeThemeListener();
      if (removeLocaleListener) removeLocaleListener();
      findInput.removeEventListener("input", onFindInput);
      findInput.removeEventListener("keydown", onFindKeyDown);
      prevBtn.removeEventListener("click", onPrevClick);
      nextBtn.removeEventListener("click", onNextClick);
      collapseAllBtn.removeEventListener("click", onCollapseAllClick);
      expandAllBtn.removeEventListener("click", onExpandAllClick);
      wrapBtn.removeEventListener("click", onWrapClick);
      copyBtn.removeEventListener("click", onCopyClick);
      locateBtn.removeEventListener("click", onLocateClick);
      scroller.removeEventListener("click", onScrollerClick);
      scroller.removeEventListener("dblclick", onScrollerDblClick);
      root.removeEventListener("keydown", onRootKeyDown);
      root.remove();
    };
  },
};

export default plugin;
