import React, { useMemo, useRef } from "react";
import type { DirRootInfo, FsEntry, SortColumn, SortDirection } from "../types/fs";
import {
  buildBreadcrumbs,
  compareEntries,
  formatBytes,
  getFileTypeLabel,
  getParentWithinRoot,
  isSamePath,
} from "../utils/format";
import {
  BackIcon,
  ChevronRightIcon,
  FileIconByExt,
  FolderIcon,
  FolderOpenIcon,
  ForwardIcon,
  RefreshIcon,
  SortAscIcon,
  SortDescIcon,
  UpIcon,
} from "./Icons";

interface VisibleTreeRow {
  entry: FsEntry;
  depth: number;
  isExpanded: boolean;
  parentPath: string | null;
}

interface ExplorerPaneProps {
  widthPct: number;
  rootDir: DirRootInfo | null;
  currentPath: string | null;
  canGoBack: boolean;
  canGoForward: boolean;
  dirCache: Record<string, FsEntry[]>;
  expandedPaths: Set<string>;
  loadingPaths: Set<string>;
  selectedEntry: FsEntry | null;
  sortBy: SortColumn;
  sortDir: SortDirection;
  onBack: () => void;
  onForward: () => void;
  onUp: () => void;
  onNavigateFolder: (path: string) => void;
  onRefresh: () => void;
  onToggleExpand: (folderPath: string) => void;
  onSelectEntry: (entry: FsEntry) => void;
  onSortChange: (col: SortColumn) => void;
  onPickRootDir: () => void;
}

export function ExplorerPane({
  widthPct,
  rootDir,
  currentPath,
  canGoBack,
  canGoForward,
  dirCache,
  expandedPaths,
  loadingPaths,
  selectedEntry,
  sortBy,
  sortDir,
  onBack,
  onForward,
  onUp,
  onNavigateFolder,
  onRefresh,
  onToggleExpand,
  onSelectEntry,
  onSortChange,
  onPickRootDir,
}: ExplorerPaneProps) {
  const tableWrapRef = useRef<HTMLDivElement | null>(null);

  const breadcrumbs = useMemo(() => {
    if (!rootDir || !currentPath) return [];
    return buildBreadcrumbs(rootDir, currentPath);
  }, [rootDir, currentPath]);

  const canGoUp = useMemo(() => {
    if (!rootDir || !currentPath) return false;
    return getParentWithinRoot(rootDir.path, currentPath) !== null;
  }, [rootDir, currentPath]);

  const currentEntries = useMemo(() => {
    if (!currentPath) return [];
    return dirCache[currentPath] ?? [];
  }, [currentPath, dirCache]);

  const visibleRows = useMemo<VisibleTreeRow[]>(() => {
    if (!currentPath) return [];
    const rows: VisibleTreeRow[] = [];

    function collect(entries: FsEntry[], depth: number, parentPath: string | null) {
      const sorted = [...entries].sort((a, b) => compareEntries(a, b, sortBy, sortDir));
      for (const entry of sorted) {
        const isExpanded = entry.kind === "folder" && expandedPaths.has(entry.path);
        rows.push({ entry, depth, isExpanded, parentPath });
        if (isExpanded) {
          const children = dirCache[entry.path];
          if (children && children.length > 0) {
            collect(children, depth + 1, entry.path);
          }
        }
      }
    }

    collect(currentEntries, 0, null);
    return rows;
  }, [currentPath, currentEntries, dirCache, expandedPaths, sortBy, sortDir]);

  const entryByPath = useMemo(() => {
    const map = new Map<string, FsEntry>();
    for (const row of visibleRows) {
      map.set(row.entry.path, row.entry);
    }
    return map;
  }, [visibleRows]);

  const isLoadingCurrent = currentPath ? loadingPaths.has(currentPath) : false;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = selectedEntry
      ? visibleRows.findIndex((r) => isSamePath(r.entry.path, selectedEntry.path))
      : -1;
    const curRow = idx >= 0 ? visibleRows[idx] : null;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = visibleRows[Math.min(visibleRows.length - 1, idx + 1)];
      if (next) onSelectEntry(next.entry);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = visibleRows[Math.max(0, idx - 1)];
      if (prev) onSelectEntry(prev.entry);
    } else if (e.key === "ArrowRight" && curRow && curRow.entry.kind === "folder") {
      e.preventDefault();
      if (!curRow.isExpanded) {
        onToggleExpand(curRow.entry.path);
      }
    } else if (e.key === "ArrowLeft" && curRow) {
      e.preventDefault();
      if (curRow.entry.kind === "folder" && curRow.isExpanded) {
        onToggleExpand(curRow.entry.path);
      } else if (curRow.parentPath) {
        const parentEntry = entryByPath.get(curRow.parentPath);
        if (parentEntry) onSelectEntry(parentEntry);
      }
    } else if (e.key === "Enter" && curRow && curRow.entry.kind === "folder") {
      e.preventDefault();
      onNavigateFolder(curRow.entry.path);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      onUp();
    }
  };

  const renderSortIcon = (col: SortColumn) => {
    if (sortBy !== col) return null;
    return sortDir === "asc" ? <SortAscIcon /> : <SortDescIcon />;
  };

  return (
    <section
      className="pane pane-explorer"
      style={{ flex: `0 0 ${widthPct}%` }}
      aria-label="文件浏览器"
    >
      <div className="explorer-nav">
        <div className="nav-history-group" role="group" aria-label="目录导航">
          <button
            type="button"
            className="btn btn-icon"
            disabled={!canGoBack}
            onClick={onBack}
            aria-label="后退 (Alt+Left)"
            title="后退"
          >
            <BackIcon />
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={!canGoForward}
            onClick={onForward}
            aria-label="前进 (Alt+Right)"
            title="前进"
          >
            <ForwardIcon />
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={!canGoUp}
            onClick={onUp}
            aria-label="向上一级 (Backspace)"
            title="向上一级"
          >
            <UpIcon />
          </button>
        </div>

        <nav className="breadcrumb-bar" aria-label="当前路径">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={crumb.path}>
              {idx > 0 && (
                <span className="crumb-sep" aria-hidden="true">
                  <ChevronRightIcon />
                </span>
              )}
              <button
                type="button"
                className="crumb-btn"
                aria-current={idx === breadcrumbs.length - 1 ? "location" : undefined}
                onClick={() => onNavigateFolder(crumb.path)}
              >
                {crumb.name}
              </button>
            </React.Fragment>
          ))}
        </nav>

        <button
          type="button"
          className="btn btn-icon"
          disabled={!currentPath}
          onClick={onRefresh}
          aria-label="刷新当前目录"
          title="刷新当前目录"
        >
          <RefreshIcon />
        </button>
      </div>

      <div
        ref={tableWrapRef}
        className="tree-table-wrap"
        tabIndex={0}
        onKeyDown={handleKeyDown}
      >
        <table className="tree-table" role="treegrid" aria-label="文件与文件夹树形列表">
          <thead>
            <tr>
              <th
                className="col-name"
                title="点击按名称排序"
                onClick={() => onSortChange("name")}
              >
                <span className="th-inner">
                  <span>名称</span>
                  {renderSortIcon("name")}
                </span>
              </th>
              <th
                className="col-size"
                title="点击按大小排序"
                onClick={() => onSortChange("size")}
              >
                <span className="th-inner">
                  <span>大小</span>
                  {renderSortIcon("size")}
                </span>
              </th>
              <th
                className="col-type"
                title="点击按类型排序"
                onClick={() => onSortChange("type")}
              >
                <span className="th-inner">
                  <span>类型</span>
                  {renderSortIcon("type")}
                </span>
              </th>
            </tr>
          </thead>

          <tbody>
            {!rootDir ? (
              <tr>
                <td colSpan={3} className="tree-empty-cell">
                  <button type="button" className="btn btn-outline" onClick={onPickRootDir}>
                    设置根工作目录
                  </button>
                </td>
              </tr>
            ) : isLoadingCurrent && visibleRows.length === 0 ? (
              <tr>
                <td colSpan={3} className="tree-empty-cell">
                  正在读取目录…
                </td>
              </tr>
            ) : visibleRows.length === 0 ? (
              <tr>
                <td colSpan={3} className="tree-empty-cell">
                  空文件夹
                </td>
              </tr>
            ) : (
              visibleRows.map(({ entry, depth, isExpanded }) => {
                const isSelected =
                  selectedEntry !== null && isSamePath(selectedEntry.path, entry.path);
                const isFolder = entry.kind === "folder";
                const isLoadingChild = loadingPaths.has(entry.path);

                return (
                  <tr
                    key={entry.path}
                    role="row"
                    aria-level={depth + 1}
                    aria-selected={isSelected}
                    aria-expanded={isFolder ? isExpanded : undefined}
                    onClick={() => onSelectEntry(entry)}
                    onDoubleClick={() => {
                      if (isFolder) onNavigateFolder(entry.path);
                    }}
                  >
                    <td>
                      <div className="cell-name">
                        {depth > 0 && (
                          <span className="tree-indent" aria-hidden="true">
                            {Array.from({ length: depth }).map((_, i) => (
                              <span key={i} className="tree-guide" />
                            ))}
                          </span>
                        )}

                        {isFolder ? (
                          <button
                            type="button"
                            className={`tree-chevron${isExpanded ? " is-expanded" : ""}`}
                            aria-label={isExpanded ? "折叠文件夹" : "展开文件夹"}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleExpand(entry.path);
                            }}
                          >
                            <ChevronRightIcon />
                          </button>
                        ) : (
                          <span className="tree-chevron-spacer" aria-hidden="true" />
                        )}

                        <span className={`node-icon${isFolder ? " is-folder" : ""}`}>
                          {isFolder ? (
                            isExpanded ? (
                              <FolderOpenIcon />
                            ) : (
                              <FolderIcon />
                            )
                          ) : (
                            <FileIconByExt ext={entry.ext} />
                          )}
                        </span>

                        <span className="node-name" title={entry.name}>
                          {entry.name}
                          {isLoadingChild ? " …" : ""}
                        </span>
                      </div>
                    </td>
                    <td className="col-size">
                      {isFolder ? "—" : formatBytes(entry.size)}
                    </td>
                    <td className="col-type">{getFileTypeLabel(entry)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <footer className="pane-footer" role="status" aria-live="polite">
        <div className="footer-group">
          <span>{currentEntries.length} 个项目</span>
        </div>
        <div className="footer-group">
          {selectedEntry ? (
            <span>
              {selectedEntry.kind === "file"
                ? `${selectedEntry.name} · ${formatBytes(selectedEntry.size)}`
                : selectedEntry.name}
            </span>
          ) : null}
        </div>
      </footer>
    </section>
  );
}
