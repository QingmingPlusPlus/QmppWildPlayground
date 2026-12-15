import type { FileMeta, FolderSummary, FsEntry } from "../types/fs";
import type { PluginDescriptor } from "../types/plugin";
import { formatBytes } from "../utils/format";
import { FileIconByExt, FolderIcon, PluginTabIcon } from "./Icons";
import { PluginHost } from "./PluginHost";

interface PreviewPaneProps {
  selectedEntry: FsEntry | null;
  fileMeta: FileMeta | null;
  fileError: string | null;
  folderSummary: FolderSummary | null;
  matchedPlugins: PluginDescriptor[];
  activePluginId: string | null;
  viewerPayload: unknown;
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
  onSelectPluginTab,
  onOpenFolder,
  onShowToast,
}: PreviewPaneProps) {
  if (!selectedEntry) {
    return (
      <section className="pane pane-preview" aria-label="文件预览区">
        <div className="preview-header" />
        <div className="preview-body">
          <div className="preview-empty">
            <span>选择左侧文件以预览</span>
          </div>
        </div>
      </section>
    );
  }

  if (selectedEntry.kind === "folder") {
    return (
      <section className="pane pane-preview" aria-label="文件预览区">
        <div className="preview-header">
          <div className="preview-file-meta">
            <span className="node-icon is-folder">
              <FolderIcon />
            </span>
            <span className="preview-file-name" title={selectedEntry.name}>
              {selectedEntry.name}
            </span>
            <span className="badge">文件夹</span>
          </div>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => onOpenFolder(selectedEntry.path)}
          >
            打开文件夹
          </button>
        </div>

        <div className="preview-body">
          <div className="preview-empty">
            {folderSummary ? (
              <div className="preview-folder-stats">
                <div className="stat-card">
                  <div className="stat-label">文件数</div>
                  <div className="stat-value">{folderSummary.fileCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">子文件夹</div>
                  <div className="stat-value">{folderSummary.folderCount}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">直接子文件大小</div>
                  <div className="stat-value">{formatBytes(folderSummary.directBytes)}</div>
                </div>
              </div>
            ) : (
              <span>正在统计文件夹…</span>
            )}
          </div>
        </div>
      </section>
    );
  }

  const activePlugin =
    matchedPlugins.find((p) => p.id === activePluginId) ?? matchedPlugins[0] ?? null;

  return (
    <section className="pane pane-preview" aria-label="文件预览区">
      <div className="preview-header">
        <div className="preview-file-meta">
          <span className="node-icon">
            <FileIconByExt ext={selectedEntry.ext} />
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
        </div>

        {matchedPlugins.length > 0 && (
          <div className="tabs-list" role="tablist" aria-label="预览视图">
            {matchedPlugins.map((plugin) => (
              <button
                key={plugin.id}
                type="button"
                className="tab-trigger"
                role="tab"
                aria-selected={activePlugin?.id === plugin.id}
                onClick={() => onSelectPluginTab(plugin.id)}
              >
                <PluginTabIcon icon={plugin.icon} />
                <span>{plugin.name}</span>
              </button>
            ))}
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
            <span>正在加载文件信息…</span>
          </div>
        ) : !activePlugin ? (
          <div className="preview-empty">
            <span>未找到可用的预览插件</span>
          </div>
        ) : (
          <PluginHost
            plugin={activePlugin}
            fileMeta={fileMeta}
            payload={viewerPayload}
            onOpenViewer={onSelectPluginTab}
            onShowToast={onShowToast}
          />
        )}
      </div>
    </section>
  );
}
