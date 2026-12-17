import { useI18n, type MessageKey } from "../i18n";
import type { IconTheme } from "../settings/settings";
import type { FileMeta, FolderSummary, FsEntry } from "../types/fs";
import type { PluginDescriptor } from "../types/plugin";
import { formatBytes, getFormatDisplayName } from "../utils/format";
import { CloseSmallIcon, EntryIcon, PluginTabIcon } from "./Icons";
import { PluginHost } from "./PluginHost";

const BUILTIN_VIEWER_LABEL_KEYS: Record<string, MessageKey> = {
  "hex-viewer": "viewer.hex",
  "text-viewer": "viewer.text",
  "png-image": "viewer.image",
  "png-chunks": "viewer.chunks",
  "jpeg-image": "viewer.image",
  "jpeg-segments": "viewer.jpegSegments",
  "gif-image": "viewer.image",
  "gif-blocks": "viewer.gifBlocks",
  "webp-image": "viewer.image",
  "webp-chunks": "viewer.webpChunks",
  "bmp-image": "viewer.image",
  "bmp-layout": "viewer.bmpLayout",
  "ico-image": "viewer.image",
  "ico-directory": "viewer.icoDirectory",
  "svg-image": "viewer.image",
  "svg-structure": "viewer.svgStructure",
  "pptx-slides": "viewer.pptxSlides",
  "pptx-outline": "viewer.pptxOutline",
  "pptx-assets": "viewer.pptxAssets",
  "pptx-package": "viewer.pptxPackage",
  "docx-doc": "viewer.docxDoc",
  "docx-assets": "viewer.pptxAssets",
  "docx-package": "viewer.pptxPackage",
  "xlsx-sheets": "viewer.xlsxSheets",
  "xlsx-package": "viewer.pptxPackage",
  "csv-table": "viewer.csvTable",
  "md-doc": "viewer.mdDoc",
  "pdf-pages": "viewer.pdfPages",
  "pdf-objects": "viewer.pdfObjects",
  "zip-files": "viewer.zipFiles",
  "zip-structure": "viewer.zipStruct",
};

interface PreviewPaneProps {
  selectedEntry: FsEntry | null;
  fileMeta: FileMeta | null;
  fileError: string | null;
  folderSummary: FolderSummary | null;
  matchedPlugins: PluginDescriptor[];
  activePluginId: string | null;
  viewerPayload: unknown;
  iconTheme: IconTheme;
  resolvedTheme: "light" | "dark";
  accent: string;
  formatOverride: string | null;
  onClearFormatOverride: () => void;
  onSelectPluginTab: (pluginId: string, payload?: unknown) => void;
  onOpenFolder: (path: string) => void;
  onShowToast: (message: string) => void;
}

export function PreviewPane({
  selectedEntry,
  fileMeta,
  fileError,
  folderSummary,
  matchedPlugins,
  activePluginId,
  viewerPayload,
  iconTheme,
  resolvedTheme,
  accent,
  formatOverride,
  onClearFormatOverride,
  onSelectPluginTab,
  onOpenFolder,
  onShowToast,
}: PreviewPaneProps) {
  const { locale, t } = useI18n();

  if (!selectedEntry) {
    return (
      <section className="pane pane-preview" aria-label={t("preview.ariaLabel")}>
        <div className="preview-header" />
        <div className="preview-body">
          <div className="preview-empty">
            <span>{t("preview.emptySelect")}</span>
          </div>
        </div>
      </section>
    );
  }

  if (selectedEntry.kind === "folder") {
    return (
      <section className="pane pane-preview" aria-label={t("preview.ariaLabel")}>
        <div className="preview-header">
          <div className="preview-file-meta">
            <span className="node-icon is-folder">
              <EntryIcon kind="folder" ext="" iconTheme={iconTheme} />
            </span>
            <span className="preview-file-name" title={selectedEntry.name}>
              {selectedEntry.name}
            </span>
            <span className="badge">{t("type.folder")}</span>
          </div>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => onOpenFolder(selectedEntry.path)}
          >
            {t("preview.openFolder")}
          </button>
        </div>

        <div className="preview-body">
          <div className="preview-empty">
            {folderSummary ? (
              <div className="preview-folder-stats">
                <div className="stat-card">
                  <div className="stat-label">{t("preview.folderFiles")}</div>
                  <div className="stat-value">{folderSummary.fileCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">{t("preview.folderSubfolders")}</div>
                  <div className="stat-value">{folderSummary.folderCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">{t("preview.folderDirectBytes")}</div>
                  <div className="stat-value">{formatBytes(folderSummary.directBytes)}</div>
                </div>
              </div>
            ) : (
              <span>{t("preview.loadingFolder")}</span>
            )}
          </div>
        </div>
      </section>
    );
  }

  const activePlugin =
    matchedPlugins.find((p) => p.id === activePluginId) ?? matchedPlugins[0] ?? null;

  return (
    <section className="pane pane-preview" aria-label={t("preview.ariaLabel")}>
      <div className="preview-header">
        <div className="preview-file-meta">
          <span className="node-icon">
            <EntryIcon kind="file" ext={selectedEntry.ext} iconTheme={iconTheme} />
          </span>
          <span className="preview-file-name" title={selectedEntry.path}>
            {selectedEntry.name}
          </span>
          <span className="badge badge-mono">
            {formatBytes(fileMeta ? fileMeta.size : selectedEntry.size)}
          </span>
          {fileMeta && (
            <span className="badge badge-mono badge-outline">{fileMeta.magicLabel}</span>
          )}
          {formatOverride && (
            <span className="override-badge">
              <span>
                {t("override.badge", {
                  format: getFormatDisplayName(formatOverride, t),
                })}
              </span>
              <button
                type="button"
                className="override-badge-clear"
                aria-label={t("override.clearAria")}
                title={t("override.clearAria")}
                onClick={onClearFormatOverride}
              >
                <CloseSmallIcon />
              </button>
            </span>
          )}
        </div>

        {matchedPlugins.length > 0 && (
          <div className="tabs-list" role="tablist" aria-label={t("preview.tabsAria")}>
            {matchedPlugins.map((plugin) => {
              const labelKey = BUILTIN_VIEWER_LABEL_KEYS[plugin.id];
              const tabLabel = labelKey ? t(labelKey) : plugin.name;
              return (
                <button
                  key={plugin.id}
                  type="button"
                  className="tab-trigger"
                  role="tab"
                  aria-selected={activePlugin?.id === plugin.id}
                  onClick={() => onSelectPluginTab(plugin.id)}
                >
                  <PluginTabIcon icon={plugin.icon} />
                  <span>{tabLabel}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="preview-body">
        {fileError ? (
          <div className="preview-empty">
            <span>{fileError}</span>
          </div>
        ) : !fileMeta ? (
          <div className="preview-empty">
            <span>{t("preview.loadingFile")}</span>
          </div>
        ) : !activePlugin ? (
          <div className="preview-empty">
            <span>{t("preview.noPlugin")}</span>
          </div>
        ) : (
          <PluginHost
            plugin={activePlugin}
            fileMeta={fileMeta}
            resolvedTheme={resolvedTheme}
            accent={accent}
            locale={locale}
            payload={viewerPayload}
            onOpenViewer={onSelectPluginTab}
            onShowToast={onShowToast}
          />
        )}
      </div>
    </section>
  );
}
