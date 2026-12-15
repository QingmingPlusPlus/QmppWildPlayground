import React, { useEffect, useMemo, useRef } from "react";
import { useI18n } from "../i18n";
import type { IconTheme } from "../settings/settings";
import type { FsEntry, SortColumn, SortDirection } from "../types/fs";
import {
  buildBreadcrumbs,
  compareEntries,
  formatBytes,
  getFileTypeLabel,
  getParentPath,
  isSamePath,
} from "../utils/format";
import {
  BackIcon,
  ChevronRightIcon,
  EntryIcon,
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
  iconTheme: IconTheme;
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
  onOpenDirectory: () => void;
}

export function ExplorerPane({
  widthPct,
  iconTheme,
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
  onOpenDirectory,
}: ExplorerPaneProps) {
  const { t } = useI18n();
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const breadcrumbRef = useRef<HTMLElement | null>(null);

  const breadcrumbs = useMemo(() => {
    if (!currentPath) return [];
    return buildBreadcrumbs(currentPath);
  }, [currentPath]);

  const canGoUp = useMemo(() => {
    if (!currentPath) return false;
    return getParentPath(currentPath) !== null;
  }, [currentPath]);

  useEffect(() => {
    const el = breadcrumbRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [currentPath]);

  const currentEntries = useMemo(() => {
    if (!currentPath) return [];
    return dirCache[currentPath] ?? [];
  }, [currentPath, dirCache]);

  const visibleRows = useMemo<VisibleTreeRow[]>(() => {
    if (!currentPath) return [];
    const rows: VisibleTreeRow[] = [];
    const getType = (entry: FsEntry) => getFileTypeLabel(entry, t);

    function collect(entries: FsEntry[], depth: number, parentPath: string | null) {
      const sorted = [...entries].sort((a, b) =>
        compareEntries(a, b, sortBy, sortDir, getType)
      );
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
  }, [currentPath, currentEntries, dirCache, expandedPaths, sortBy, sortDir, t]);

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

  const itemCountLabel =
    currentEntries.length === 1
      ? t("status.itemOne")
      : t("status.items", { count: currentEntries.length });

  return (
    <section
      className="pane pane-explorer"
      style={{ flex: `0 0 ${widthPct}%` }}
      aria-label={t("explorer.ariaLabel")}
    >
      <div className="explorer-nav">
        <div className="nav-history-group" role="group" aria-label={t("nav.historyGroup")}>
          <button
            type="button"
            className="btn btn-icon"
            disabled={!canGoBack}
            onClick={onBack}
            aria-label={t("nav.backAria")}
            title={t("nav.back")}
          >
            <BackIcon />
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={!canGoForward}
            onClick={onForward}
            aria-label={t("nav.forwardAria")}
            title={t("nav.forward")}
          >
            <ForwardIcon />
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={!canGoUp}
            onClick={onUp}
            aria-label={t("nav.upAria")}
            title={t("nav.up")}
          >
            <UpIcon />
          </button>
        </div>

        <nav ref={breadcrumbRef} className="breadcrumb-bar" aria-label={t("nav.breadcrumb")}>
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
          aria-label={t("nav.refresh")}
          title={t("nav.refresh")}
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
        <table className="tree-table" role="treegrid" aria-label={t("tree.ariaLabel")}>
          <thead>
            <tr>
              <th
                className="col-name"
                title={t("tree.sortByName")}
                onClick={() => onSortChange("name")}
              >
                <span className="th-inner">
                  <span>{t("tree.colName")}</span>
                  {renderSortIcon("name")}
                </span>
              </th>
              <th
                className="col-size"
                title={t("tree.sortBySize")}
                onClick={() => onSortChange("size")}
              >
                <span className="th-inner">
                  <span>{t("tree.colSize")}</span>
                  {renderSortIcon("size")}
                </span>
              </th>
              <th
                className="col-type"
                title={t("tree.sortByType")}
                onClick={() => onSortChange("type")}
              >
                <span className="th-inner">
                  <span>{t("tree.colType")}</span>
                  {renderSortIcon("type")}
                </span>
              </th>
            </tr>
          </thead>

          <tbody>
            {!currentPath ? (
              <tr>
                <td colSpan={3} className="tree-empty-cell">
                  <button type="button" className="btn btn-outline" onClick={onOpenDirectory}>
                    {t("header.rootDirAria")}
                  </button>
                </td>
              </tr>
            ) : isLoadingCurrent && visibleRows.length === 0 ? (
              <tr>
                <td colSpan={3} className="tree-empty-cell">
                  {t("tree.loadingDir")}
                </td>
              </tr>
            ) : visibleRows.length === 0 ? (
              <tr>
                <td colSpan={3} className="tree-empty-cell">
                  {t("tree.emptyFolder")}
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
                            aria-label={
                              isExpanded ? t("tree.collapseFolder") : t("tree.expandFolder")
                            }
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
                          <EntryIcon
                            kind={entry.kind}
                            ext={entry.ext}
                            isExpanded={isExpanded}
                            iconTheme={iconTheme}
                          />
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
                    <td className="col-type">{getFileTypeLabel(entry, t)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <footer className="pane-footer" role="status" aria-live="polite">
        <div className="footer-group">
          <span>{itemCountLabel}</span>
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
