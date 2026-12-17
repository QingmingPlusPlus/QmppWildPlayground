import type { PreviewLocale } from "../../src/types/plugin";
import { ICONS } from "./icons";
import { getOfficeMessages } from "./i18n";
import type { MdBlock } from "./parsers";
import {
  appendHighlightedLine,
  detectCodeLanguage,
  formatHexOffset,
  tokenizeCodeLine,
} from "./text";

export interface MarkdownRenderOptions {
  locale: PreviewLocale;
  onJumpByteRange?: (start: number, end: number) => void;
  onCopyCode?: (code: string) => void;
}

function appendInlineMarkdown(parent: HTMLElement, text: string): void {
  if (!text) return;
  const tokenRe = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(~~[^~]+~~)|(\[([^\]]+)\]\(([^)]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > last) {
      parent.appendChild(document.createTextNode(text.slice(last, m.index)));
    }
    if (m[1]) {
      const code = document.createElement("code");
      code.className = "doc-inline-code";
      code.textContent = m[1].slice(1, -1);
      parent.appendChild(code);
    } else if (m[2]) {
      const strong = document.createElement("strong");
      strong.textContent = m[2].slice(2, -2);
      parent.appendChild(strong);
    } else if (m[3]) {
      const em = document.createElement("em");
      em.textContent = m[3].slice(1, -1);
      parent.appendChild(em);
    } else if (m[4]) {
      const del = document.createElement("del");
      del.textContent = m[4].slice(2, -2);
      parent.appendChild(del);
    } else if (m[5]) {
      const span = document.createElement("span");
      span.className = "doc-inline-link";
      span.title = m[7];
      span.innerHTML = `${ICONS.link}<span></span>`;
      const lbl = span.querySelector("span");
      if (lbl) lbl.textContent = m[6];
      parent.appendChild(span);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    parent.appendChild(document.createTextNode(text.slice(last)));
  }
}

export function renderMarkdownBlocksDom(
  blocks: MdBlock[],
  opts: MarkdownRenderOptions
): HTMLElement {
  const m = getOfficeMessages(opts.locale);
  const article = document.createElement("article");
  article.className = "doc-reader-sheet";

  const attachByteJump = (blockEl: HTMLElement, block: MdBlock) => {
    if (!opts.onJumpByteRange || typeof block.startByte !== "number") return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "doc-block-hex-btn";
    const endByte = typeof block.endByte === "number" ? block.endByte : block.startByte;
    btn.title = `${m.mdLocateBlockHex} (${formatHexOffset(block.startByte)})`;
    btn.setAttribute("aria-label", `${m.mdLocateBlockHex} ${formatHexOffset(block.startByte)}`);
    btn.innerHTML = `${ICONS.crosshair}<span>${formatHexOffset(block.startByte)}</span>`;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      opts.onJumpByteRange!(block.startByte!, endByte);
    });
    blockEl.appendChild(btn);
  };

  for (const b of blocks) {
    if (b.type === "heading") {
      const h = document.createElement("div");
      const lvl = Math.min(4, Math.max(1, b.level ?? 1));
      h.className = `doc-block doc-heading doc-h${lvl}`;
      if (b.id) h.id = b.id;
      h.setAttribute("role", "heading");
      h.setAttribute("aria-level", String(lvl));
      const txt = document.createElement("span");
      appendInlineMarkdown(txt, b.text || "");
      h.appendChild(txt);
      attachByteJump(h, b);
      article.appendChild(h);
    } else if (b.type === "paragraph") {
      const p = document.createElement("p");
      p.className = "doc-block doc-paragraph";
      appendInlineMarkdown(p, b.text || "");
      attachByteJump(p, b);
      article.appendChild(p);
    } else if (b.type === "blockquote") {
      const q = document.createElement("blockquote");
      q.className = "doc-block doc-blockquote";
      const inner = document.createElement("span");
      appendInlineMarkdown(inner, b.text || "");
      q.appendChild(inner);
      attachByteJump(q, b);
      article.appendChild(q);
    } else if (b.type === "hr") {
      const hr = document.createElement("hr");
      hr.className = "doc-hr";
      article.appendChild(hr);
    } else if (b.type === "list") {
      const items = b.items ?? [];
      const listEl = document.createElement(b.ordered ? "ol" : "ul");
      listEl.className = `doc-block doc-list${items.some((it) => it.task) ? " is-task-list" : ""}`;
      for (const it of items) {
        const li = document.createElement("li");
        li.className = `doc-list-item${it.task ? " is-task" : ""}`;
        if (it.task) {
          const box = document.createElement("span");
          box.className = `doc-task-box${it.checked ? " is-checked" : ""}`;
          box.setAttribute("role", "checkbox");
          box.setAttribute("aria-checked", String(it.checked));
          box.innerHTML = it.checked ? ICONS.check : "";
          li.appendChild(box);
        }
        const body = document.createElement("span");
        appendInlineMarkdown(body, it.text);
        li.appendChild(body);
        listEl.appendChild(li);
      }
      attachByteJump(listEl, b);
      article.appendChild(listEl);
    } else if (b.type === "table") {
      const wrap = document.createElement("div");
      wrap.className = "doc-block doc-table-wrap";
      const tbl = document.createElement("table");
      tbl.className = "doc-table";
      const thead = document.createElement("thead");
      const htr = document.createElement("tr");
      (b.headers ?? []).forEach((cell, ci) => {
        const th = document.createElement("th");
        th.style.textAlign = b.aligns?.[ci] || "left";
        appendInlineMarkdown(th, cell);
        htr.appendChild(th);
      });
      thead.appendChild(htr);
      tbl.appendChild(thead);
      const tbody = document.createElement("tbody");
      for (const row of b.rows ?? []) {
        const tr = document.createElement("tr");
        (b.headers ?? []).forEach((_, ci) => {
          const td = document.createElement("td");
          td.style.textAlign = b.aligns?.[ci] || "left";
          appendInlineMarkdown(td, row[ci] || "");
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }
      tbl.appendChild(tbody);
      wrap.appendChild(tbl);
      attachByteJump(wrap, b);
      article.appendChild(wrap);
    } else if (b.type === "code") {
      const codeCard = document.createElement("div");
      codeCard.className = "doc-block doc-code-card";
      const langInfo = detectCodeLanguage(`snippet.${b.lang || "txt"}`, b.lang || "", b.code || "");
      const head = document.createElement("div");
      head.className = "doc-code-head";
      const langBadge = document.createElement("span");
      langBadge.className = "badge badge-mono badge-outline";
      langBadge.textContent = b.lang || "text";
      head.appendChild(langBadge);

      const headActions = document.createElement("div");
      headActions.className = "footer-group";
      const cpBtn = document.createElement("button");
      cpBtn.type = "button";
      cpBtn.className = "btn btn-icon-sm";
      cpBtn.title = m.copy;
      cpBtn.setAttribute("aria-label", m.copy);
      cpBtn.innerHTML = ICONS.copy;
      cpBtn.addEventListener("click", () => {
        if (opts.onCopyCode) opts.onCopyCode(b.code || "");
      });
      headActions.appendChild(cpBtn);

      if (opts.onJumpByteRange && typeof b.startByte === "number") {
        const hxBtn = document.createElement("button");
        hxBtn.type = "button";
        hxBtn.className = "btn btn-outline text-toolbar-btn";
        hxBtn.style.height = "20px";
        hxBtn.innerHTML = `${ICONS.crosshair}<span>${formatHexOffset(b.startByte)}</span>`;
        hxBtn.addEventListener("click", () =>
          opts.onJumpByteRange!(b.startByte!, b.endByte ?? b.startByte!)
        );
        headActions.appendChild(hxBtn);
      }
      head.appendChild(headActions);
      codeCard.appendChild(head);

      const pre = document.createElement("div");
      pre.className = "doc-code-lines";
      const mlState = { inBlockComment: false };
      (b.codeLines ?? []).forEach((ln, idx) => {
        const row = document.createElement("div");
        row.className = "text-line";
        const num = document.createElement("span");
        num.className = "text-line-num";
        num.textContent = String(idx + 1);
        const codeEl = document.createElement("span");
        codeEl.className = "text-line-code";
        const tokens = tokenizeCodeLine(ln, langInfo.id, mlState);
        appendHighlightedLine(codeEl, tokens, ln, "", { running: 0, target: -1, currentEl: null });
        row.appendChild(num);
        row.appendChild(codeEl);
        pre.appendChild(row);
      });
      codeCard.appendChild(pre);
      article.appendChild(codeCard);
    }
  }
  return article;
}
