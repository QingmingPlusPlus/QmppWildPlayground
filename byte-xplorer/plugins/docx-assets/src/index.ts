import type {
  PreviewLocale,
  PreviewPluginContext,
  PreviewPluginModule,
} from "../../../src/types/plugin";
import { readFullFileBytes, toBlobPart } from "../../_pptx-shared/zip";
import {
  extractArchiveEntryBytes,
  type ArchiveEntry,
} from "../../_office-shared/archive";
import { ICONS } from "../../_office-shared/icons";
import { getOfficeMessages } from "../../_office-shared/i18n";
import { parseDocx, type ParsedDocx } from "../../_office-shared/parsers";
import { escapeHtml, formatBytes, inferImageMime } from "../../_office-shared/text";
import {
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "../../_office-shared/ui";

type DocxError = Extract<Awaited<ReturnType<typeof parseDocx>>, { ok: false }>;

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let rawBytes: Uint8Array | null = null;
    let parsed: ParsedDocx | null = null;
    let parseError: DocxError | null = null;
    let readError: { kind: "empty" | "oversize" | "read-error"; message?: string } | null = null;
    let isLoading = true;
    let loadToken = 0;

    const blobUrls = new Map<string, string>();
    const pendingBlobs = new Map<string, Promise<string | null>>();

    function revokeAllBlobs() {
      for (const url of blobUrls.values()) URL.revokeObjectURL(url);
      blobUrls.clear();
      pendingBlobs.clear();
    }

    async function getMediaUrl(entry: ArchiveEntry): Promise<string | null> {
      if (!parsed || unmounted) return null;
      const mime = inferImageMime(entry.name);
      if (!mime) return null;
      const key = entry.name;
      const existing = blobUrls.get(key);
      if (existing) return existing;
      const inflight = pendingBlobs.get(key);
      if (inflight) return inflight;
      const promise = extractArchiveEntryBytes(parsed.archive, entry)
        .then((bytes) => {
          if (unmounted) return null;
          const url = URL.createObjectURL(new Blob([toBlobPart(bytes)], { type: mime }));
          blobUrls.set(key, url);
          return url;
        })
        .catch(() => null)
        .finally(() => {
          pendingBlobs.delete(key);
        });
      pendingBlobs.set(key, promise);
      return promise;
    }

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
      const meta = doc.meta;
      root.innerHTML = "";

      const wrap = document.createElement("div");
      wrap.className = "pptx-assets-view";

      const propsCard = document.createElement("div");
      propsCard.className = "pptx-panel-card";
      const propItems = [
        { label: m.metaAuthor, value: meta.creator || "—" },
        {
          label: m.metaModifier,
          value: meta.lastModifiedBy
            ? `${meta.lastModifiedBy} (r${meta.revision || 1})`
            : "—",
        },
        { label: m.metaPagesWords, value: `${doc.stats.pages} / ${doc.stats.words}` },
        { label: m.metaBlocks, value: `${doc.stats.paragraphs} / ${doc.stats.tables}` },
        { label: m.metaApp, value: meta.application || "—" },
        { label: m.metaModifiedAt, value: meta.modified || "—" },
      ];
      const fields = document.createElement("div");
      fields.className = "chunk-fields";
      for (const item of propItems) {
        const field = document.createElement("div");
        field.className = "chunk-field";
        const lbl = document.createElement("span");
        lbl.className = "chunk-field-label";
        lbl.textContent = item.label;
        const val = document.createElement("span");
        val.className = "chunk-field-val";
        val.textContent = item.value;
        field.appendChild(lbl);
        field.appendChild(val);
        fields.appendChild(field);
      }
      propsCard.appendChild(fields);
      wrap.appendChild(propsCard);

      const mediaCard = document.createElement("div");
      mediaCard.className = "pptx-panel-card";
      const mediaBytesTotal = meta.mediaEntries.reduce((sum, e) => sum + e.compressedSize, 0);
      const mediaPct =
        doc.archive.totalBytes > 0
          ? Math.round((mediaBytesTotal / doc.archive.totalBytes) * 100)
          : 0;
      const panelRow = document.createElement("div");
      panelRow.className = "pptx-panel-row";
      const panelTag = document.createElement("span");
      panelTag.className = "pptx-panel-tag";
      panelTag.innerHTML = `${ICONS.image}<span>${escapeHtml(m.mediaAssets)}</span>`;
      const mediaBadge = document.createElement("span");
      mediaBadge.className = "badge badge-mono badge-outline";
      mediaBadge.textContent = `${meta.mediaEntries.length} · ${formatBytes(mediaBytesTotal)} (${mediaPct}%)`;
      panelRow.appendChild(panelTag);
      panelRow.appendChild(mediaBadge);
      mediaCard.appendChild(panelRow);

      if (meta.mediaEntries.length === 0) {
        const empty = document.createElement("div");
        empty.className = "qa-empty";
        empty.textContent = m.mediaEmpty;
        mediaCard.appendChild(empty);
      } else {
        const grid = document.createElement("div");
        grid.className = "pptx-media-grid";
        for (const entry of meta.mediaEntries) {
          const mime = inferImageMime(entry.name);
          const shortName = entry.name.split("/").pop() || entry.name;
          const card = document.createElement("div");
          card.className = "pptx-media-card";

          const thumb = document.createElement("div");
          thumb.className = "pptx-media-thumb";
          thumb.innerHTML = ICONS.fileImage;
          if (mime) {
            void getMediaUrl(entry).then((url) => {
              if (unmounted || !url) return;
              const img = document.createElement("img");
              img.src = url;
              img.alt = shortName;
              thumb.innerHTML = "";
              thumb.appendChild(img);
            });
          }

          const info = document.createElement("div");
          info.className = "pptx-media-info";
          const nameEl = document.createElement("div");
          nameEl.className = "pptx-media-name";
          nameEl.title = entry.name;
          nameEl.textContent = shortName;
          const subEl = document.createElement("div");
          subEl.className = "pptx-media-sub";
          subEl.textContent = `${entry.methodLabel} · ${formatBytes(entry.uncompressedSize)}`;
          const actions = document.createElement("div");
          actions.className = "pptx-media-actions";
          const hexBtn = document.createElement("button");
          hexBtn.type = "button";
          hexBtn.className = "btn btn-outline text-toolbar-btn";
          hexBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(m.hexShort)}</span>`;
          hexBtn.addEventListener("click", () => {
            openHexRange(ctx, entry.localHeaderOffset, entry.endOffset);
          });
          actions.appendChild(hexBtn);
          info.appendChild(nameEl);
          info.appendChild(subEl);
          info.appendChild(actions);

          card.appendChild(thumb);
          card.appendChild(info);
          grid.appendChild(card);
        }
        mediaCard.appendChild(grid);
      }
      wrap.appendChild(mediaCard);

      const secCard = document.createElement("div");
      secCard.className = "pptx-panel-card";
      const secRow = document.createElement("div");
      secRow.className = "pptx-panel-row";
      const secTag = document.createElement("span");
      secTag.className = "pptx-panel-tag";
      secTag.innerHTML = `${ICONS.shieldCheck}<span>${escapeHtml(m.securityLinks)}</span>`;
      const secBadges = document.createElement("span");
      secBadges.className = "footer-group";
      const macroBadge = document.createElement("span");
      macroBadge.className = `badge ${meta.hasMacros ? "badge-solid" : "badge-outline"}`;
      macroBadge.textContent = meta.hasMacros ? m.hasMacros : m.noMacros;
      const linkBadge = document.createElement("span");
      linkBadge.className = "badge badge-mono badge-outline";
      linkBadge.textContent = m.externalLinkCount(meta.externalLinks.length);
      secBadges.appendChild(macroBadge);
      secBadges.appendChild(linkBadge);
      secRow.appendChild(secTag);
      secRow.appendChild(secBadges);
      secCard.appendChild(secRow);

      if (meta.externalLinks.length > 0) {
        const list = document.createElement("div");
        list.className = "pptx-links-list";
        for (const lk of meta.externalLinks) {
          const row = document.createElement("div");
          row.className = "pptx-link-row";
          const target = document.createElement("span");
          target.className = "pptx-link-target";
          target.innerHTML = `${ICONS.link}<span></span>`;
          const targetLabel = target.querySelector("span");
          if (targetLabel) targetLabel.textContent = lk.target;
          const source = document.createElement("span");
          source.className = "badge badge-mono badge-outline";
          source.textContent = lk.source.split("/").pop() || lk.source;
          row.appendChild(target);
          row.appendChild(source);
          list.appendChild(row);
        }
        secCard.appendChild(list);
      }
      wrap.appendChild(secCard);
      root.appendChild(wrap);
    }

    async function readAndParse() {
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
      const res = await parseDocx(rawBytes, currentLocale);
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
      const res = await parseDocx(rawBytes, currentLocale);
      if (unmounted) return;
      if (res.ok) {
        parsed = res;
        parseError = null;
      } else {
        parseError = res;
      }
      render();
    }

    void readAndParse();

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
      revokeAllBlobs();
      removeThemeListener();
      removeLocaleListener?.();
      root.remove();
    };
  },
};

export default plugin;
