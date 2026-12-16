import type { PreviewLocale, PreviewPluginContext } from "../../src/types/plugin";
import { getPptxMessages } from "./i18n";
import { PPTX_ICONS } from "./icons";
import { MAX_PPTX_BYTES } from "./zip";
import type { LoadPptxResult } from "./pptx";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatHexOffset(offset: number, pad = 4): string {
  return "0x" + Math.max(0, offset).toString(16).padStart(pad, "0").toUpperCase();
}

export function openHexRange(ctx: PreviewPluginContext, start: number, end: number): void {
  if (ctx.file.size <= 0) {
    ctx.actions.openViewer("hex-viewer", { start: 0, end: 0 });
    return;
  }
  const clampedStart = Math.max(0, Math.min(ctx.file.size - 1, start));
  const clampedEnd = Math.max(clampedStart, Math.min(ctx.file.size - 1, end));
  ctx.actions.openViewer("hex-viewer", { start: clampedStart, end: clampedEnd });
}

export async function copyToClipboard(text: string): Promise<boolean> {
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

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function renderLoadingState(root: HTMLElement, locale: PreviewLocale): void {
  const m = getPptxMessages(locale);
  root.innerHTML = "";
  const state = document.createElement("div");
  state.className = "pptx-state";
  state.setAttribute("role", "status");
  state.setAttribute("aria-live", "polite");

  const spinner = document.createElement("div");
  spinner.className = "pptx-spinner";
  spinner.setAttribute("aria-hidden", "true");

  const text = document.createElement("span");
  text.className = "pptx-state-reason";
  text.textContent = m.loading;

  state.appendChild(spinner);
  state.appendChild(text);
  root.appendChild(state);
}

export function renderErrorState(
  root: HTMLElement,
  ctx: PreviewPluginContext,
  locale: PreviewLocale,
  err: Extract<LoadPptxResult, { ok: false }>
): void {
  const m = getPptxMessages(locale);
  root.innerHTML = "";

  const state = document.createElement("div");
  state.className = "pptx-state";
  state.setAttribute("role", "alert");

  const icon = document.createElement("div");
  icon.className = "pptx-state-icon is-error";
  icon.innerHTML = PPTX_ICONS.alertCircle;
  state.appendChild(icon);

  const title = document.createElement("div");
  title.className = "pptx-state-title";
  const reason = document.createElement("div");
  reason.className = "pptx-state-reason";

  if (err.kind === "empty") {
    title.textContent = m.emptyFile;
    reason.textContent = m.invalidReason;
  } else if (err.kind === "oversize") {
    title.textContent = m.invalidTitle;
    reason.textContent = m.oversize(formatBytes(ctx.file.size), formatBytes(MAX_PPTX_BYTES));
  } else if (err.kind === "read-error") {
    title.textContent = m.readFailedTitle;
    reason.textContent = err.message || "";
  } else {
    title.textContent = m.invalidTitle;
    reason.textContent = m.invalidReason;
  }

  state.appendChild(title);
  if (reason.textContent) {
    state.appendChild(reason);
  }

  if (err.kind === "invalid-pptx") {
    const compare = document.createElement("div");
    compare.className = "pptx-error-compare";

    const row1 = document.createElement("div");
    row1.className = "pptx-error-row";
    const lbl1 = document.createElement("span");
    lbl1.className = "pptx-error-label";
    lbl1.textContent = m.expectedMagicLabel;
    const val1 = document.createElement("span");
    val1.className = "pptx-error-val";
    val1.textContent = "50 4B 03 04 (ZIP / OOXML PPTX)";
    row1.appendChild(lbl1);
    row1.appendChild(val1);
    compare.appendChild(row1);

    if (err.leadingHex) {
      const row2 = document.createElement("div");
      row2.className = "pptx-error-row";
      const lbl2 = document.createElement("span");
      lbl2.className = "pptx-error-label";
      lbl2.textContent = m.actualBytesLabel;
      const val2 = document.createElement("span");
      val2.className = "pptx-error-val";
      val2.textContent = err.leadingHex;
      row2.appendChild(lbl2);
      row2.appendChild(val2);
      compare.appendChild(row2);
    }

    state.appendChild(compare);
  }

  const actions = document.createElement("div");
  actions.className = "pptx-state-actions";

  const hexBtn = document.createElement("button");
  hexBtn.type = "button";
  hexBtn.className = "btn btn-outline";
  hexBtn.innerHTML = PPTX_ICONS.crosshair;
  const lbl = document.createElement("span");
  lbl.textContent = m.inspectInHex;
  hexBtn.appendChild(lbl);
  hexBtn.addEventListener("click", () => {
    openHexRange(ctx, 0, Math.max(0, Math.min(ctx.file.size - 1, 15)));
  });
  actions.appendChild(hexBtn);

  state.appendChild(actions);
  root.appendChild(state);
}
