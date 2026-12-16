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
  type PptxMediaAsset,
} from "../../_pptx-shared/pptx";
import {
  copyToClipboard,
  formatBytes,
  openHexRange,
  renderErrorState,
  renderLoadingState,
} from "../../_pptx-shared/utils";
import { extractEntryBytes, toBlobPart } from "../../_pptx-shared/zip";

const plugin: PreviewPluginModule = {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void {
    let unmounted = false;
    let currentLocale: PreviewLocale = ctx.locale?.current ?? "en";
    let doc: ParsedPptxDocument | null = null;
    let loadError: Extract<LoadPptxResult, { ok: false }> | null = null;
    let isLoading = true;
    let renderToken = 0;

    const blobUrlMap = new Map<string, string>();
    const pendingLoads = new Map<string, Promise<string | null>>();

    function revokeAllBlobUrls() {
      for (const url of blobUrlMap.values()) {
        URL.revokeObjectURL(url);
      }
      blobUrlMap.clear();
      pendingLoads.clear();
    }

    async function getMediaThumbUrl(asset: PptxMediaAsset): Promise<string | null> {
      if (!doc || !asset.isImage || unmounted) return null;
      const existing = blobUrlMap.get(asset.path);
      if (existing) return existing;

      const inflight = pendingLoads.get(asset.path);
      if (inflight) return inflight;

      const promise = extractEntryBytes(doc.archive, asset.entry)
        .then((bytes) => {
          if (unmounted) return null;
          const url = URL.createObjectURL(new Blob([toBlobPart(bytes)], { type: asset.mime }));
          blobUrlMap.set(asset.path, url);
          return url;
        })
        .catch(() => null)
        .finally(() => {
          pendingLoads.delete(asset.path);
        });

      pendingLoads.set(asset.path, promise);
      return promise;
    }

    const root = document.createElement("div");
    root.className = "pptx-assets-root";
    root.dataset.theme = ctx.theme.mode;
    container.appendChild(root);

    function render() {
      const m = getPptxMessages(currentLocale);
      const token = ++renderToken;

      if (isLoading) {
        renderLoadingState(root, currentLocale);
        return;
      }

      if (loadError) {
        renderErrorState(root, ctx, currentLocale, loadError);
        return;
      }

      if (!doc) return;
      const parsedDoc = doc;
      const { metadata, theme, media, externalLinks, hasMacros, archive } = parsedDoc;

      root.innerHTML = "";

      const wrap = document.createElement("div");
      wrap.className = "pptx-assets-view";

      // 1. Document Metadata Card
      const propsCard = document.createElement("section");
      propsCard.className = "pptx-panel-card";

      const fieldsGrid = document.createElement("div");
      fieldsGrid.className = "meta-fields";

      const modifierVal = metadata.lastModifiedBy
        ? metadata.revision
          ? `${metadata.lastModifiedBy} (r${metadata.revision})`
          : metadata.lastModifiedBy
        : "—";
      const appVal = metadata.application
        ? metadata.appVersion
          ? `${metadata.application} ${metadata.appVersion}`
          : metadata.application
        : "—";

      const propItems = [
        { label: m.metaAuthor, value: metadata.creator || "—" },
        { label: m.metaModifier, value: modifierVal },
        { label: m.metaFormat, value: metadata.presentationFormat || metadata.aspectRatioLabel },
        {
          label: m.metaStats,
          value: `${metadata.slideCount} / ${metadata.words > 0 ? metadata.words.toLocaleString("en-US") : "—"}`,
        },
        { label: m.metaApp, value: appVal },
        { label: m.metaModifiedAt, value: metadata.modified || metadata.created || "—" },
      ];

      for (const item of propItems) {
        const field = document.createElement("div");
        field.className = "meta-field";
        const lbl = document.createElement("span");
        lbl.className = "meta-field-label";
        lbl.textContent = item.label;
        const val = document.createElement("span");
        val.className = "meta-field-val";
        val.textContent = item.value;
        field.appendChild(lbl);
        field.appendChild(val);
        fieldsGrid.appendChild(field);
      }

      propsCard.appendChild(fieldsGrid);
      wrap.appendChild(propsCard);

      // 2. Theme Colors & Typography Card
      const hasFonts = Boolean(
        theme.majorFontLatin || theme.majorFontEa || theme.minorFontLatin || theme.minorFontEa
      );
      if (theme.colors.length > 0 || hasFonts) {
        const themeCard = document.createElement("section");
        themeCard.className = "pptx-panel-card";

        const themeHead = document.createElement("div");
        themeHead.className = "pptx-panel-row";

        const themeTag = document.createElement("span");
        themeTag.className = "pptx-panel-tag";
        themeTag.innerHTML = PPTX_ICONS.palette;
        const tagText = document.createElement("span");
        tagText.textContent = theme.name
          ? `${m.themeColors} · ${theme.name}`
          : m.themeColors;
        themeTag.appendChild(tagText);
        themeHead.appendChild(themeTag);
        themeCard.appendChild(themeHead);

        if (theme.colors.length > 0) {
          const swatchRow = document.createElement("div");
          swatchRow.className = "pptx-theme-swatches";
          swatchRow.setAttribute("role", "list");
          swatchRow.setAttribute("aria-label", m.themeColors);

          for (const c of theme.colors) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "pptx-color-chip";
            btn.title = `${c.role}: ${c.hex}`;
            btn.setAttribute("aria-label", `${c.role} ${c.hex}`);

            const dot = document.createElement("span");
            dot.className = "pptx-color-dot";
            dot.style.backgroundColor = c.hex;
            dot.setAttribute("aria-hidden", "true");

            const role = document.createElement("span");
            role.className = "pptx-color-role";
            role.textContent = c.role;

            const hex = document.createElement("span");
            hex.className = "pptx-color-hex";
            hex.textContent = c.hex;

            btn.appendChild(dot);
            btn.appendChild(role);
            btn.appendChild(hex);
            btn.addEventListener("click", async () => {
              const ok = await copyToClipboard(c.hex);
              if (!unmounted) {
                const msgs = getPptxMessages(currentLocale);
                ctx.actions.showToast(ok ? msgs.colorCopied(c.hex) : msgs.copyFailed);
              }
            });
            swatchRow.appendChild(btn);
          }

          themeCard.appendChild(swatchRow);
        }

        if (hasFonts) {
          const fontRow = document.createElement("div");
          fontRow.className = "pptx-font-row";

          const fontTag = document.createElement("span");
          fontTag.className = "pptx-font-tag";
          fontTag.innerHTML = PPTX_ICONS.type;
          const fontLbl = document.createElement("span");
          fontLbl.textContent = m.themeFonts;
          fontTag.appendChild(fontLbl);
          fontRow.appendChild(fontTag);

          const fontPills = document.createElement("div");
          fontPills.className = "pptx-font-pills";

          const majorParts = [theme.majorFontLatin, theme.majorFontEa].filter(
            (v, i, arr) => Boolean(v) && arr.indexOf(v) === i
          );
          if (majorParts.length > 0) {
            const pill = document.createElement("span");
            pill.className = "badge badge-mono";
            pill.textContent = `${m.majorFontLabel}: ${majorParts.join(" / ")}`;
            fontPills.appendChild(pill);
          }

          const minorParts = [theme.minorFontLatin, theme.minorFontEa].filter(
            (v, i, arr) => Boolean(v) && arr.indexOf(v) === i
          );
          if (minorParts.length > 0) {
            const pill = document.createElement("span");
            pill.className = "badge badge-mono badge-outline";
            pill.textContent = `${m.minorFontLabel}: ${minorParts.join(" / ")}`;
            fontPills.appendChild(pill);
          }

          fontRow.appendChild(fontPills);
          themeCard.appendChild(fontRow);
        }

        wrap.appendChild(themeCard);
      }

      // 3. Embedded Media Gallery Card
      const mediaCard = document.createElement("section");
      mediaCard.className = "pptx-panel-card";

      const mediaCompressedTotal = media.reduce((sum, item) => sum + item.entry.compressedSize, 0);
      const mediaPct =
        archive.totalBytes > 0
          ? Math.round((mediaCompressedTotal / archive.totalBytes) * 100)
          : 0;

      const mediaHead = document.createElement("div");
      mediaHead.className = "pptx-panel-row";

      const mediaTag = document.createElement("span");
      mediaTag.className = "pptx-panel-tag";
      mediaTag.innerHTML = PPTX_ICONS.image;
      const mediaTagText = document.createElement("span");
      mediaTagText.textContent = m.mediaAssets;
      mediaTag.appendChild(mediaTagText);

      const mediaStats = document.createElement("span");
      mediaStats.className = "badge badge-mono badge-outline";
      mediaStats.textContent = `${media.length} · ${formatBytes(mediaCompressedTotal)} (${mediaPct}%)`;

      mediaHead.appendChild(mediaTag);
      mediaHead.appendChild(mediaStats);
      mediaCard.appendChild(mediaHead);

      if (media.length === 0) {
        const empty = document.createElement("div");
        empty.className = "pptx-muted-empty";
        empty.textContent = m.mediaEmpty;
        mediaCard.appendChild(empty);
      } else {
        const grid = document.createElement("div");
        grid.className = "pptx-media-grid";

        for (const asset of media) {
          const item = document.createElement("div");
          item.className = "pptx-media-card";

          const thumb = document.createElement("div");
          thumb.className = "pptx-media-thumb";

          if (asset.isImage) {
            const cachedUrl = blobUrlMap.get(asset.path);
            if (cachedUrl) {
              const img = document.createElement("img");
              img.src = cachedUrl;
              img.alt = asset.fileName;
              img.decoding = "async";
              thumb.appendChild(img);
            } else {
              thumb.innerHTML = PPTX_ICONS.fileImage;
              void getMediaThumbUrl(asset).then((url) => {
                if (unmounted || token !== renderToken || !url) return;
                thumb.innerHTML = "";
                const img = document.createElement("img");
                img.src = url;
                img.alt = asset.fileName;
                img.decoding = "async";
                thumb.appendChild(img);
              });
            }
          } else {
            thumb.innerHTML = PPTX_ICONS.fileBinary;
          }

          const info = document.createElement("div");
          info.className = "pptx-media-info";

          const nameEl = document.createElement("div");
          nameEl.className = "pptx-media-name";
          nameEl.title = asset.path;
          nameEl.textContent = asset.fileName;

          const subEl = document.createElement("div");
          subEl.className = "pptx-media-sub";
          subEl.textContent = `${asset.entry.methodLabel} · ${formatBytes(asset.entry.uncompressedSize)}`;

          const actions = document.createElement("div");
          actions.className = "pptx-media-actions";

          // Slide reference buttons (show up to 3 directly, +N if more)
          const refs = asset.referencedBySlides;
          for (const pageNum of refs.slice(0, 3)) {
            const slideBtn = document.createElement("button");
            slideBtn.type = "button";
            slideBtn.className = "btn btn-outline btn-xs";
            slideBtn.textContent = m.mediaRefSlide(pageNum);
            slideBtn.addEventListener("click", () => {
              ctx.actions.openViewer("pptx-slides", { slideIndex: pageNum - 1 });
            });
            actions.appendChild(slideBtn);
          }
          if (refs.length > 3) {
            const moreBadge = document.createElement("span");
            moreBadge.className = "badge badge-mono badge-outline";
            moreBadge.textContent = `+${refs.length - 3}`;
            actions.appendChild(moreBadge);
          }

          const pkgBtn = document.createElement("button");
          pkgBtn.type = "button";
          pkgBtn.className = "btn btn-outline btn-xs";
          pkgBtn.innerHTML = PPTX_ICONS.packageBox;
          const pkgLbl = document.createElement("span");
          pkgLbl.textContent = m.mediaInspectEntry;
          pkgBtn.appendChild(pkgLbl);
          pkgBtn.addEventListener("click", () => {
            ctx.actions.openViewer("pptx-package", { entryName: asset.path });
          });
          actions.appendChild(pkgBtn);

          const hexBtn = document.createElement("button");
          hexBtn.type = "button";
          hexBtn.className = "btn btn-outline btn-xs";
          hexBtn.innerHTML = PPTX_ICONS.crosshair;
          const hexLbl = document.createElement("span");
          hexLbl.textContent = "Hex";
          hexBtn.appendChild(hexLbl);
          hexBtn.addEventListener("click", () => {
            openHexRange(ctx, asset.entry.localHeaderOffset, asset.entry.endOffset);
          });
          actions.appendChild(hexBtn);

          info.appendChild(nameEl);
          info.appendChild(subEl);
          info.appendChild(actions);

          item.appendChild(thumb);
          item.appendChild(info);
          grid.appendChild(item);
        }

        mediaCard.appendChild(grid);
      }
      wrap.appendChild(mediaCard);

      // 4. Security & External Links Card
      const secCard = document.createElement("section");
      secCard.className = "pptx-panel-card";

      const secHead = document.createElement("div");
      secHead.className = "pptx-panel-row";

      const secTag = document.createElement("span");
      secTag.className = "pptx-panel-tag";
      secTag.innerHTML = hasMacros ? PPTX_ICONS.shieldAlert : PPTX_ICONS.shieldCheck;
      const secTagText = document.createElement("span");
      secTagText.textContent = m.securityLinks;
      secTag.appendChild(secTagText);

      const secBadges = document.createElement("div");
      secBadges.className = "pptx-badge-group";

      const macroBadge = document.createElement("span");
      macroBadge.className = hasMacros ? "badge badge-danger" : "badge badge-ok";
      macroBadge.textContent = hasMacros ? m.hasMacros : m.noMacros;

      const linkCountBadge = document.createElement("span");
      linkCountBadge.className = "badge badge-mono badge-outline";
      linkCountBadge.textContent = m.externalLinkCount(externalLinks.length);

      secBadges.appendChild(macroBadge);
      secBadges.appendChild(linkCountBadge);

      secHead.appendChild(secTag);
      secHead.appendChild(secBadges);
      secCard.appendChild(secHead);

      if (externalLinks.length > 0) {
        const linkList = document.createElement("div");
        linkList.className = "pptx-links-list";

        for (const lk of externalLinks) {
          const row = document.createElement("div");
          row.className = "pptx-link-row";

          const targetWrap = document.createElement("span");
          targetWrap.className = "pptx-link-target";
          targetWrap.title = lk.target;
          targetWrap.innerHTML = PPTX_ICONS.link;
          const urlSpan = document.createElement("span");
          urlSpan.className = "pptx-link-url";
          urlSpan.textContent = lk.target;
          targetWrap.appendChild(urlSpan);

          const rightPart = document.createElement("div");
          rightPart.className = "pptx-link-right";

          const srcBadge = document.createElement("span");
          srcBadge.className = "badge badge-mono badge-outline";
          srcBadge.title = lk.source;
          srcBadge.textContent = lk.source.split("/").pop() || lk.source;

          const copyBtn = document.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "btn btn-icon-xs btn-outline";
          copyBtn.innerHTML = PPTX_ICONS.copy;
          copyBtn.title = m.copyLink;
          copyBtn.setAttribute("aria-label", `${m.copyLink}: ${lk.target}`);
          copyBtn.addEventListener("click", async () => {
            const ok = await copyToClipboard(lk.target);
            if (!unmounted) {
              const msgs = getPptxMessages(currentLocale);
              ctx.actions.showToast(ok ? msgs.linkCopied : msgs.copyFailed);
            }
          });

          rightPart.appendChild(srcBadge);
          rightPart.appendChild(copyBtn);

          row.appendChild(targetWrap);
          row.appendChild(rightPart);
          linkList.appendChild(row);
        }

        secCard.appendChild(linkList);
      }

      wrap.appendChild(secCard);
      root.appendChild(wrap);
    }

    render();

    void loadPptxDocument(ctx, () => unmounted).then((res) => {
      if (unmounted) return;
      isLoading = false;
      if (res.ok) {
        doc = res.doc;
      } else if (res.kind !== "cancelled") {
        loadError = res;
      }
      render();
    });

    const removeThemeListener = ctx.theme.onChange((nextTheme) => {
      if (unmounted) return;
      root.dataset.theme = nextTheme.mode;
    });

    const removeLocaleListener = ctx.locale?.onChange((nextLocale) => {
      if (unmounted) return;
      currentLocale = nextLocale;
      render();
    });

    return () => {
      unmounted = true;
      revokeAllBlobUrls();
      removeThemeListener();
      if (removeLocaleListener) removeLocaleListener();
      root.remove();
    };
  },
};

export default plugin;
