import type { PreviewLocale, PreviewPluginContext } from "../../src/types/plugin";
import { getOfficeMessages } from "./i18n";
import { ICONS } from "./icons";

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
    // fallback below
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

export async function copyWithToast(
  ctx: PreviewPluginContext,
  locale: PreviewLocale,
  text: string,
  successMessage?: string
): Promise<void> {
  const m = getOfficeMessages(locale);
  const ok = await copyToClipboard(text);
  ctx.actions.showToast(ok ? successMessage ?? m.copied : m.copyFailed);
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function renderLoadingState(root: HTMLElement, locale: PreviewLocale): void {
  const m = getOfficeMessages(locale);
  root.innerHTML = "";
  const state = document.createElement("div");
  state.className = "office-state";
  state.setAttribute("role", "status");
  state.setAttribute("aria-live", "polite");

  const spinner = document.createElement("div");
  spinner.className = "office-spinner";
  spinner.setAttribute("aria-hidden", "true");

  const text = document.createElement("span");
  text.className = "office-state-reason";
  text.textContent = m.loading;

  state.appendChild(spinner);
  state.appendChild(text);
  root.appendChild(state);
}

export interface ErrorStateOptions {
  title: string;
  reason: string;
  expectedMagic?: string;
  foundHex?: string;
}

export function renderErrorState(
  root: HTMLElement,
  ctx: PreviewPluginContext,
  locale: PreviewLocale,
  opts: ErrorStateOptions
): void {
  const m = getOfficeMessages(locale);
  root.innerHTML = "";

  const state = document.createElement("div");
  state.className = "office-state";
  state.setAttribute("role", "alert");

  const icon = document.createElement("div");
  icon.className = "office-state-icon is-error";
  icon.innerHTML = ICONS.alertCircle;
  state.appendChild(icon);

  const title = document.createElement("div");
  title.className = "office-state-title";
  title.textContent = opts.title;
  state.appendChild(title);

  if (opts.reason) {
    const reason = document.createElement("div");
    reason.className = "office-state-reason";
    reason.textContent = opts.reason;
    state.appendChild(reason);
  }

  if (opts.expectedMagic || opts.foundHex) {
    const compare = document.createElement("div");
    compare.className = "office-error-compare";
    if (opts.expectedMagic) {
      const row1 = document.createElement("div");
      row1.className = "office-error-row";
      const lbl1 = document.createElement("span");
      lbl1.className = "office-error-label";
      lbl1.textContent = m.expectedMagicLabel;
      const val1 = document.createElement("span");
      val1.className = "office-error-val";
      val1.textContent = opts.expectedMagic;
      row1.appendChild(lbl1);
      row1.appendChild(val1);
      compare.appendChild(row1);
    }
    if (opts.foundHex) {
      const row2 = document.createElement("div");
      row2.className = "office-error-row";
      const lbl2 = document.createElement("span");
      lbl2.className = "office-error-label";
      lbl2.textContent = m.actualBytesLabel;
      const val2 = document.createElement("span");
      val2.className = "office-error-val";
      val2.textContent = opts.foundHex;
      row2.appendChild(lbl2);
      row2.appendChild(val2);
      compare.appendChild(row2);
    }
    state.appendChild(compare);
  }

  const actions = document.createElement("div");
  actions.className = "office-state-actions";
  const hexBtn = document.createElement("button");
  hexBtn.type = "button";
  hexBtn.className = "btn btn-outline";
  hexBtn.innerHTML = `${ICONS.crosshair}<span>${m.inspectInHex}</span>`;
  hexBtn.addEventListener("click", () => {
    openHexRange(ctx, 0, Math.max(0, Math.min(ctx.file.size - 1, 15)));
  });
  actions.appendChild(hexBtn);
  state.appendChild(actions);
  root.appendChild(state);
}

export function renderReadErrorState(
  root: HTMLElement,
  ctx: PreviewPluginContext,
  locale: PreviewLocale,
  kind: "empty" | "oversize" | "read-error",
  message?: string
): void {
  const m = getOfficeMessages(locale);
  if (kind === "empty") {
    renderErrorState(root, ctx, locale, {
      title: m.emptyFile,
      reason: m.invalidDocxReason,
      foundHex: "—",
    });
  } else if (kind === "oversize") {
    renderErrorState(root, ctx, locale, {
      title: m.readFailedTitle,
      reason: m.oversize(
        `${(ctx.file.size / (1024 * 1024)).toFixed(2)} MB`,
        "64.00 MB"
      ),
    });
  } else {
    renderErrorState(root, ctx, locale, {
      title: m.readFailedTitle,
      reason: message || "",
    });
  }
}
