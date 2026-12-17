import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { getFolderDisplayName, type FavoriteFolder } from "../settings/favorites";
import type { IconTheme } from "../settings/settings";
import type { DriveInfo, FsEntry, SortColumn, SortDirection } from "../types/fs";
import {
  buildBreadcrumbs,
  compareEntries,
  formatBytes,
  formatModified,
  getFileTypeLabel,
  getFormatDisplayName,
  getParentPath,
  IMAGE_FORMATS,
  isSamePath,
  OFFICE_FORMATS,
} from "../utils/format";
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from "./ContextMenu";
import {
  BackIcon,
  ChevronRightIcon,
  CloseSmallIcon,
  ColumnsIcon,
  EditIcon,
  EntryIcon,
  EyeIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  FolderSwitchIcon,
  ForwardIcon,
  HomeIcon,
  LayersIcon,
  RefreshIcon,
  SearchIcon,
  SettingsIcon,
  SortAscIcon,
  SortDescIcon,
  StarFilledIcon,
  StarOutlineIcon,
  TrashIcon,
  UpIcon,
} from "./Icons";

interface VisibleTreeRow {
  entry: FsEntry;
  depth: number;
  isExpanded: boolean;
  parentPath: string | null;
}

interface ColumnVisibility {
  size: boolean;
  type: boolean;
  modified: boolean;
  magic: boolean;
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
  favorites: FavoriteFolder[];
  drives: DriveInfo[];
  formatOverrides: Record<string, string>;
  isSettingsOpen: boolean;
  onBack: () => void;
  onForward: () => void;
  onUp: () => void;
  onHome: () => void;
  homePath: string | null;
  onNavigateFolder: (path: string) => void;
  onRefresh: () => void;
  onToggleExpand: (folderPath: string) => void;
  onSelectEntry: (entry: FsEntry) => void;
  onSortChange: (col: SortColumn) => void;
  onOpenDirectory: () => void;
  onOpenSettings: () => void;
  settingsButtonRef?: React.RefObject<HTMLButtonElement | null>;
  onToggleFavorite: (path: string) => void;
  onRemoveFavorite: (path: string) => void;
  onUpdateFavoriteAlias: (path: string, alias: string) => void;
  onNavigateFavorite: (path: string) => void;
  onSelectDrive: (path: string) => void;
  onCreateFolder: (parentPath: string) => Promise<FsEntry | null>;
  onRenameEntry: (entry: FsEntry, newName: string) => Promise<void>;
  onDeleteEntry: (entry: FsEntry) => Promise<void> | void;
  onSetFormatOverride: (entry: FsEntry, format: string | null) => void;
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
  favorites,
  drives,
  formatOverrides,
  isSettingsOpen,
  onBack,
  onForward,
  onUp,
  onHome,
  homePath,
  onNavigateFolder,
  onRefresh,
  onToggleExpand,
  onSelectEntry,
  onSortChange,
  onOpenDirectory,
  onOpenSettings,
  settingsButtonRef,
  onToggleFavorite,
  onRemoveFavorite,
  onUpdateFavoriteAlias,
  onNavigateFavorite,
  onSelectDrive,
  onCreateFolder,
  onRenameEntry,
  onDeleteEntry,
  onSetFormatOverride,
}: ExplorerPaneProps) {
  const { t } = useI18n();
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const breadcrumbRef = useRef<HTMLElement | null>(null);
  const aliasInputRef = useRef<HTMLInputElement | null>(null);
  const aliasEditEndedRef = useRef(false);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const renameEditEndedRef = useRef(false);
  const lastRowClickPathRef = useRef<string | null>(null);

  const [editingAliasPath, setEditingAliasPath] = useState<string | null>(null);
  const [aliasDraft, setAliasDraft] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [columns, setColumns] = useState<ColumnVisibility>({
    size: true,
    type: true,
    modified: false,
    magic: false,
  });
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [filterQuery, setFilterQuery] = useState("");

  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  useEffect(() => {
    if (
      editingAliasPath !== null &&
      !favorites.some((f) => isSamePath(f.path, editingAliasPath))
    ) {
      setEditingAliasPath(null);
    }
  }, [editingAliasPath, favorites]);

  useEffect(() => {
    if (!editingAliasPath) return;
    const frameId = requestAnimationFrame(() => {
      const input = aliasInputRef.current;
      if (!input) return;
      input.scrollIntoView({ block: "nearest", inline: "nearest" });
      input.focus();
      input.select();
    });
    return () => cancelAnimationFrame(frameId);
  }, [editingAliasPath]);

  useEffect(() => {
    if (isSettingsOpen) {
      setContextMenu(null);
    }
  }, [isSettingsOpen]);

  const isFavoritePath = useCallback(
    (path: string) => favorites.some((f) => isSamePath(f.path, path)),
    [favorites]
  );

  const isCurrentFavorite =
    currentPath !== null && isFavoritePath(currentPath);

  const startEditAlias = useCallback(
    (path: string) => {
      const fav = favorites.find((f) => isSamePath(f.path, path));
      if (!fav) return;
      aliasEditEndedRef.current = false;
      setEditingAliasPath(fav.path);
      setAliasDraft(fav.alias || getFolderDisplayName(fav.path));
    },
    [favorites]
  );

  const commitEditAlias = useCallback(
    (path: string, value: string) => {
      if (aliasEditEndedRef.current) return;
      aliasEditEndedRef.current = true;
      setEditingAliasPath(null);
      onUpdateFavoriteAlias(path, value);
    },
    [onUpdateFavoriteAlias]
  );

  const cancelEditAlias = useCallback(() => {
    aliasEditEndedRef.current = true;
    setEditingAliasPath(null);
  }, []);

  useEffect(() => {
    if (!renamingPath) return;
    const frameId = requestAnimationFrame(() => {
      const input = renameInputRef.current;
      if (!input) return;
      input.scrollIntoView({ block: "nearest", inline: "nearest" });
      input.focus();
      const value = input.value;
      const dot = value.lastIndexOf(".");
      if (dot > 0) {
        input.setSelectionRange(0, dot);
      } else {
        input.select();
      }
    });
    return () => cancelAnimationFrame(frameId);
  }, [renamingPath]);

  const startRename = useCallback((entry: FsEntry) => {
    renameEditEndedRef.current = false;
    setRenamingPath(entry.path);
    setRenameDraft(entry.name);
  }, []);

  const commitRename = useCallback(
    (entry: FsEntry, value: string) => {
      if (renameEditEndedRef.current) return;
      renameEditEndedRef.current = true;
      setRenamingPath(null);
      const trimmed = value.trim();
      if (!trimmed || trimmed === entry.name) return;
      void onRenameEntry(entry, trimmed);
    },
    [onRenameEntry]
  );

  const cancelRename = useCallback(() => {
    renameEditEndedRef.current = true;
    setRenamingPath(null);
  }, []);

  const handleCreateSubfolder = useCallback(
    async (parentPath: string) => {
      const created = await onCreateFolder(parentPath);
      if (!created) return;
      renameEditEndedRef.current = false;
      setRenamingPath(created.path);
      setRenameDraft(created.name);
    },
    [onCreateFolder]
  );

  const requestDelete = useCallback(
    (entry: FsEntry) => {
      if (renamingPath && isSamePath(renamingPath, entry.path)) {
        renameEditEndedRef.current = true;
        setRenamingPath(null);
      }
      void onDeleteEntry(entry);
    },
    [onDeleteEntry, renamingPath]
  );

  const breadcrumbs = useMemo(() => {
    if (!currentPath) return [];
    return buildBreadcrumbs(currentPath);
  }, [currentPath]);

  const rootCrumb = breadcrumbs[0] ?? null;

  const driveOptions = useMemo(() => {
    const options = drives.map((d) => ({ path: d.path, name: d.name }));
    if (rootCrumb && !options.some((o) => isSamePath(o.path, rootCrumb.path))) {
      options.unshift({ path: rootCrumb.path, name: rootCrumb.name });
    }
    return options;
  }, [drives, rootCrumb]);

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
    const filter = filterQuery.trim().toLowerCase();

    function hasMatchingDescendant(entry: FsEntry): boolean {
      if (entry.kind !== "folder") return false;
      const children = dirCache[entry.path] ?? [];
      return children.some(
        (child) =>
          child.name.toLowerCase().includes(filter) || hasMatchingDescendant(child)
      );
    }

    function collect(entries: FsEntry[], depth: number, parentPath: string | null) {
      const sorted = [...entries].sort((a, b) =>
        compareEntries(a, b, sortBy, sortDir, getType)
      );
      for (const entry of sorted) {
        if (filter) {
          const selfMatches = entry.name.toLowerCase().includes(filter);
          const descendantMatches =
            entry.kind === "folder" && hasMatchingDescendant(entry);
          if (!selfMatches && !descendantMatches) continue;
        }
        const isExpanded =
          entry.kind === "folder" &&
          (filter ? true : expandedPaths.has(entry.path));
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
  }, [currentPath, currentEntries, dirCache, expandedPaths, filterQuery, sortBy, sortDir, t]);

  const entryByPath = useMemo(() => {
    const map = new Map<string, FsEntry>();
    for (const row of visibleRows) {
      map.set(row.entry.path, row.entry);
    }
    return map;
  }, [visibleRows]);

  const isLoadingCurrent = currentPath ? loadingPaths.has(currentPath) : false;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (renamingPath) return;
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
    } else if (e.key === "F2" && curRow) {
      e.preventDefault();
      startRename(curRow.entry);
    } else if (e.key === "Delete" && curRow) {
      e.preventDefault();
      requestDelete(curRow.entry);
    }
  };

  const renderSortIcon = (col: SortColumn) => {
    if (sortBy !== col) return null;
    return sortDir === "asc" ? <SortAscIcon /> : <SortDescIcon />;
  };

  const buildColumnMenuItems = (
    cols: ColumnVisibility,
    x: number,
    y: number
  ): ContextMenuEntry[] => {
    const defs: Array<{ key: keyof ColumnVisibility; label: string }> = [
      { key: "size", label: t("tree.colSize") },
      { key: "type", label: t("tree.colType") },
      { key: "modified", label: t("tree.colModified") },
      { key: "magic", label: t("tree.colMagicLong") },
    ];
    const items: ContextMenuEntry[] = [
      { id: "columns-label", type: "label", label: t("tree.showColumnsLabel") },
    ];
    for (const col of defs) {
      items.push({
        id: `col-${col.key}`,
        label: col.label,
        checked: cols[col.key],
        keepOpen: true,
        onSelect: () => {
          const next = { ...cols, [col.key]: !cols[col.key] };
          setColumns(next);
          setContextMenu({ x, y, items: buildColumnMenuItems(next, x, y) });
        },
      });
    }
    return items;
  };

  const openColumnConfigMenu = (x: number, y: number) => {
    setContextMenu({ x, y, items: buildColumnMenuItems(columns, x, y) });
  };

  const openRowContextMenu = (
    entry: FsEntry,
    isExpanded: boolean,
    x: number,
    y: number
  ) => {
    if (!selectedEntry || !isSamePath(selectedEntry.path, entry.path)) {
      onSelectEntry(entry);
    }

    if (entry.kind === "folder") {
      const fav = isFavoritePath(entry.path);
      const items: ContextMenuEntry[] = [
        {
          id: "open",
          label: t("menu.openFolder"),
          icon: <FolderOpenIcon />,
          shortcut: "Enter",
          onSelect: () => onNavigateFolder(entry.path),
        },
        {
          id: "toggle-expand",
          label: isExpanded
            ? t("menu.collapseChildren")
            : t("menu.expandChildren"),
          icon: <ChevronRightIcon />,
          onSelect: () => onToggleExpand(entry.path),
        },
        { id: "sep-1", type: "sep" },
        {
          id: "toggle-fav",
          label: fav ? t("menu.unpin") : t("menu.pin"),
          icon: fav ? <StarFilledIcon /> : <StarOutlineIcon />,
          onSelect: () => onToggleFavorite(entry.path),
        },
      ];
      if (fav) {
        items.push({
          id: "edit-alias",
          label: t("menu.editQuickAlias"),
          icon: <EditIcon />,
          onSelect: () => startEditAlias(entry.path),
        });
      }
      items.push(
        {
          id: "new-subfolder",
          label: t("menu.newSubfolder"),
          icon: <FolderPlusIcon />,
          onSelect: () => void handleCreateSubfolder(entry.path),
        },
        { id: "sep-2", type: "sep" },
        {
          id: "rename",
          label: t("menu.rename"),
          icon: <EditIcon />,
          shortcut: "F2",
          onSelect: () => startRename(entry),
        },
        {
          id: "delete",
          label: t("menu.delete"),
          icon: <TrashIcon />,
          shortcut: "Del",
          destructive: true,
          onSelect: () => requestDelete(entry),
        }
      );
      setContextMenu({ x, y, items });
      return;
    }

    const currentOverride = formatOverrides[entry.path] ?? null;
    const viewAsSubmenu: ContextMenuEntry[] = [
      {
        id: "view-auto",
        label: t("menu.viewAsAuto"),
        checked: currentOverride === null,
        onSelect: () => onSetFormatOverride(entry, null),
      },
      { id: "view-sep-1", type: "sep" },
      {
        id: "view-hex",
        label: t("menu.viewAsHex"),
        checked: currentOverride === "hex",
        onSelect: () => onSetFormatOverride(entry, "hex"),
      },
      {
        id: "view-text",
        label: t("viewer.text"),
        checked: currentOverride === "text",
        onSelect: () => onSetFormatOverride(entry, "text"),
      },
      {
        id: "view-md",
        label: "Markdown",
        checked: currentOverride === "md",
        onSelect: () => onSetFormatOverride(entry, "md"),
      },
      {
        id: "view-csv",
        label: "CSV",
        checked: currentOverride === "csv",
        onSelect: () => onSetFormatOverride(entry, "csv"),
      },
      {
        id: "view-pdf",
        label: "PDF",
        checked: currentOverride === "pdf",
        onSelect: () => onSetFormatOverride(entry, "pdf"),
      },
      {
        id: "view-zip",
        label: "ZIP",
        checked: currentOverride === "zip",
        onSelect: () => onSetFormatOverride(entry, "zip"),
      },
      { id: "view-sep-office", type: "sep" },
      {
        id: "view-office-label",
        type: "label",
        label: t("menu.viewAsOffice"),
      },
    ];
    for (const fmt of OFFICE_FORMATS) {
      viewAsSubmenu.push({
        id: `view-${fmt}`,
        label: getFormatDisplayName(fmt, t),
        checked: currentOverride === fmt,
        onSelect: () => onSetFormatOverride(entry, fmt),
      });
    }
    viewAsSubmenu.push(
      { id: "view-sep-2", type: "sep" },
      {
        id: "view-images-label",
        type: "label",
        label: t("menu.viewAsImages"),
      }
    );
    for (const fmt of IMAGE_FORMATS) {
      viewAsSubmenu.push({
        id: `view-${fmt}`,
        label: getFormatDisplayName(fmt, t),
        checked: currentOverride === fmt,
        onSelect: () => onSetFormatOverride(entry, fmt),
      });
    }

    const items: ContextMenuEntry[] = [
      {
        id: "smart-preview",
        label: t("menu.smartPreview"),
        icon: <LayersIcon />,
        onSelect: () => onSetFormatOverride(entry, null),
      },
      {
        id: "view-as",
        label: t("menu.viewAs"),
        icon: <EyeIcon />,
        submenu: viewAsSubmenu,
      },
      { id: "sep-1", type: "sep" },
      {
        id: "rename",
        label: t("menu.rename"),
        icon: <EditIcon />,
        shortcut: "F2",
        onSelect: () => startRename(entry),
      },
      {
        id: "delete",
        label: t("menu.delete"),
        icon: <TrashIcon />,
        shortcut: "Del",
        destructive: true,
        onSelect: () => requestDelete(entry),
      },
    ];
    setContextMenu({ x, y, items });
  };

  const columnCount =
    1 +
    Number(columns.size) +
    Number(columns.type) +
    Number(columns.modified) +
    Number(columns.magic);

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
          <button
            type="button"
            className="btn btn-icon"
            onClick={onHome}
            aria-label={t("nav.homeAria")}
            title={
              homePath
                ? t("nav.homeTitle", {
                    name: homePath.split(/[\\/]+/).filter(Boolean).pop() ?? homePath,
                  })
                : t("nav.home")
            }
          >
            <HomeIcon />
          </button>
        </div>

        {driveOptions.length > 0 && (
          <select
            className="drive-select"
            aria-label={t("nav.driveAria")}
            title={t("nav.driveAria")}
            disabled={!currentPath}
            value={rootCrumb?.path ?? ""}
            onChange={(e) => onSelectDrive(e.target.value)}
          >
            {driveOptions.map((opt) => (
              <option key={opt.path} value={opt.path}>
                {opt.name}
              </option>
            ))}
          </select>
        )}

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
          id="btn-pin-current"
          type="button"
          className="btn btn-icon"
          disabled={!currentPath}
          aria-pressed={isCurrentFavorite}
          aria-label={isCurrentFavorite ? t("nav.unpinCurrent") : t("nav.pinCurrent")}
          title={isCurrentFavorite ? t("nav.unpinCurrent") : t("nav.pinCurrent")}
          onClick={() => currentPath && onToggleFavorite(currentPath)}
        >
          {isCurrentFavorite ? <StarFilledIcon /> : <StarOutlineIcon />}
        </button>

        <button
          type="button"
          className="btn btn-icon"
          disabled={!currentPath}
          onClick={() => {
            if (currentPath) void handleCreateSubfolder(currentPath);
          }}
          aria-label={t("nav.newFolder")}
          title={t("nav.newFolderTitle")}
        >
          <FolderPlusIcon />
        </button>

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

        <div className="search-wrap">
          <span className="search-icon" aria-hidden="true">
            <SearchIcon />
          </span>
          <input
            id="filter-input"
            className="input search-input"
            type="text"
            value={filterQuery}
            placeholder={t("nav.filterPlaceholder")}
            aria-label={t("nav.filterAria")}
            autoComplete="off"
            onChange={(e) => setFilterQuery(e.target.value)}
          />
          {filterQuery && (
            <button
              id="filter-clear"
              className="search-clear"
              type="button"
              aria-label={t("nav.filterClear")}
              title={t("nav.filterClear")}
              onClick={() => setFilterQuery("")}
            >
              <CloseSmallIcon />
            </button>
          )}
        </div>
      </div>

      <div className="explorer-body">
        <aside className="favorites-sidebar" aria-label={t("qa.ariaLabel")}>
          <div className="qa-list" role="list">
            {favorites.length === 0 && (
              <span className="qa-empty">{t("qa.empty")}</span>
            )}
            {favorites.map((fav) => {
              const folderName = getFolderDisplayName(fav.path);
              const displayName = fav.alias || folderName;
              const isActive =
                currentPath !== null && isSamePath(currentPath, fav.path);
              const isEditing =
                editingAliasPath !== null &&
                isSamePath(editingAliasPath, fav.path);
              const tooltip = fav.alias
                ? `${fav.alias} (${fav.path})`
                : fav.path;
              const chipIcon =
                iconTheme === "badge" ? (
                  <span className="ext-chip is-dir">DIR</span>
                ) : (
                  <span className="node-icon is-folder qa-chip-icon">
                    <FolderIcon />
                  </span>
                );

              return (
                <div
                  key={fav.path}
                  className={`qa-chip${isActive ? " is-active" : ""}${isEditing ? " is-editing" : ""}`}
                  role="listitem"
                  onContextMenu={(e) => {
                    if (isEditing) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      items: [
                        {
                          id: "open",
                          label: t("menu.openFolder"),
                          icon: <FolderOpenIcon />,
                          onSelect: () => onNavigateFavorite(fav.path),
                        },
                        {
                          id: "alias",
                          label: t("qa.editAlias"),
                          icon: <EditIcon />,
                          onSelect: () => startEditAlias(fav.path),
                        },
                        { id: "sep-1", type: "sep" },
                        {
                          id: "unpin",
                          label: t("menu.unpin"),
                          icon: <CloseSmallIcon />,
                          onSelect: () => onRemoveFavorite(fav.path),
                        },
                      ],
                    });
                  }}
                >
                  {isEditing ? (
                    <span className="qa-chip-main">
                      {chipIcon}
                      <input
                        ref={aliasInputRef}
                        type="text"
                        className="qa-alias-input"
                        value={aliasDraft}
                        placeholder={folderName}
                        aria-label={t("qa.editAliasAria")}
                        onChange={(e) => setAliasDraft(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitEditAlias(fav.path, e.currentTarget.value);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelEditAlias();
                          }
                        }}
                        onBlur={(e) =>
                          commitEditAlias(fav.path, e.currentTarget.value)
                        }
                      />
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="qa-chip-main"
                        title={tooltip}
                        aria-current={isActive ? "location" : undefined}
                        onClick={() => onNavigateFavorite(fav.path)}
                      >
                        {chipIcon}
                        <span className="qa-chip-label">{displayName}</span>
                      </button>
                      <button
                        type="button"
                        className="qa-chip-remove"
                        aria-label={t("qa.unpinAria", { name: displayName })}
                        title={t("qa.unpinAria", { name: displayName })}
                        onClick={() => onRemoveFavorite(fav.path)}
                      >
                        <CloseSmallIcon />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="favorites-footer">
            <button
              type="button"
              className="btn btn-icon favorites-open-btn"
              onClick={onOpenDirectory}
              aria-label={t("header.rootDirAria")}
              title={
                currentPath
                  ? t("header.rootDirTitle", { path: currentPath })
                  : t("header.rootDirAria")
              }
            >
              <FolderSwitchIcon />
            </button>
            <button
              ref={settingsButtonRef}
              id="btn-settings"
              type="button"
              className="btn favorites-settings-btn"
              onClick={onOpenSettings}
              aria-label={t("header.settings")}
              title={t("header.settings")}
              aria-haspopup="dialog"
              aria-controls="settings-dialog"
            >
              <SettingsIcon />
              <span>{t("header.settings")}</span>
            </button>
          </div>
        </aside>

        <div className="explorer-main">
          <div
            ref={tableWrapRef}
            className="tree-table-wrap"
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onContextMenu={(e) => {
              const target = e.target as HTMLElement | null;
              if (target?.closest('tr[role="row"]') || target?.closest("th")) return;
              e.preventDefault();
              e.stopPropagation();
              const x = e.clientX;
              const y = e.clientY;
              const items: ContextMenuEntry[] = [
                {
                  id: "new-folder",
                  label: t("menu.newFolder"),
                  icon: <FolderPlusIcon />,
                  disabled: !currentPath,
                  onSelect: () => {
                    if (currentPath) void handleCreateSubfolder(currentPath);
                  },
                },
                { id: "sep-empty", type: "sep" },
                {
                  id: "config-columns",
                  label: t("menu.configColumns"),
                  icon: <ColumnsIcon />,
                  keepOpen: true,
                  onSelect: () => openColumnConfigMenu(x, y),
                },
              ];
              setContextMenu({ x, y, items });
            }}
            onScroll={() => {
              if (contextMenu) setContextMenu(null);
            }}
          >
            <table className="tree-table" role="treegrid" aria-label={t("tree.ariaLabel")}>
              <thead>
                <tr>
                  <th
                    className="col-name"
                    title={t("tree.colHint")}
                    onClick={() => onSortChange("name")}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      openColumnConfigMenu(e.clientX, e.clientY);
                    }}
                  >
                    <span className="th-inner">
                      <span>{t("tree.colName")}</span>
                      {renderSortIcon("name")}
                    </span>
                  </th>
                  {columns.size && (
                    <th
                      className="col-size"
                      title={t("tree.colHint")}
                      onClick={() => onSortChange("size")}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openColumnConfigMenu(e.clientX, e.clientY);
                      }}
                    >
                      <span className="th-inner">
                        <span>{t("tree.colSize")}</span>
                        {renderSortIcon("size")}
                      </span>
                    </th>
                  )}
                  {columns.type && (
                    <th
                      className="col-type"
                      title={t("tree.colHint")}
                      onClick={() => onSortChange("type")}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openColumnConfigMenu(e.clientX, e.clientY);
                      }}
                    >
                      <span className="th-inner">
                        <span>{t("tree.colType")}</span>
                        {renderSortIcon("type")}
                      </span>
                    </th>
                  )}
                  {columns.modified && (
                    <th
                      className="col-modified"
                      title={t("tree.colHint")}
                      onClick={() => onSortChange("modified")}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openColumnConfigMenu(e.clientX, e.clientY);
                      }}
                    >
                      <span className="th-inner">
                        <span>{t("tree.colModified")}</span>
                        {renderSortIcon("modified")}
                      </span>
                    </th>
                  )}
                  {columns.magic && (
                    <th
                      className="col-magic"
                      title={t("tree.colHint")}
                      onClick={() => onSortChange("magic")}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openColumnConfigMenu(e.clientX, e.clientY);
                      }}
                    >
                      <span className="th-inner">
                        <span>{t("tree.colMagic")}</span>
                        {renderSortIcon("magic")}
                      </span>
                    </th>
                  )}
                </tr>
              </thead>

              <tbody>
                {!currentPath ? (
                  <tr>
                    <td colSpan={columnCount} className="tree-empty-cell">
                      <button type="button" className="btn btn-outline" onClick={onOpenDirectory}>
                        {t("header.rootDirAria")}
                      </button>
                    </td>
                  </tr>
                ) : isLoadingCurrent && visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={columnCount} className="tree-empty-cell">
                      {t("tree.loadingDir")}
                    </td>
                  </tr>
                ) : visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={columnCount} className="tree-empty-cell">
                      {filterQuery.trim() ? t("tree.noMatch") : t("tree.emptyFolder")}
                    </td>
                  </tr>
                ) : (
                  visibleRows.map(({ entry, depth, isExpanded }) => {
                    const isSelected =
                      selectedEntry !== null && isSamePath(selectedEntry.path, entry.path);
                    const isFolder = entry.kind === "folder";
                    const isLoadingChild = loadingPaths.has(entry.path);
                    const isRenaming =
                      renamingPath !== null && isSamePath(renamingPath, entry.path);
                    const currentOverride =
                      !isFolder && formatOverrides[entry.path]
                        ? formatOverrides[entry.path]
                        : null;

                    return (
                      <tr
                        key={entry.path}
                        role="row"
                        aria-level={depth + 1}
                        aria-selected={isSelected}
                        aria-expanded={isFolder ? isExpanded : undefined}
                        onClick={(e) => {
                          if (e.detail === 1) {
                            lastRowClickPathRef.current = entry.path;
                          }
                          onSelectEntry(entry);
                        }}
                        onDoubleClick={(e) => {
                          if (!isFolder) return;
                          if ((e.target as HTMLElement | null)?.closest(".tree-chevron")) {
                            return;
                          }
                          if (
                            !lastRowClickPathRef.current ||
                            !isSamePath(lastRowClickPathRef.current, entry.path)
                          ) {
                            return;
                          }
                          lastRowClickPathRef.current = null;
                          onNavigateFolder(entry.path);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openRowContextMenu(entry, isExpanded, e.clientX, e.clientY);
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
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  lastRowClickPathRef.current = null;
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  lastRowClickPathRef.current = null;
                                  onToggleExpand(entry.path);
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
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

                            {isRenaming ? (
                              <input
                                ref={renameInputRef}
                                type="text"
                                className="input rename-input"
                                value={renameDraft}
                                placeholder={entry.name}
                                aria-label={t("tree.renameAria")}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                onDoubleClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => {
                                  e.stopPropagation();
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    commitRename(entry, e.currentTarget.value);
                                  } else if (e.key === "Escape") {
                                    e.preventDefault();
                                    cancelRename();
                                  }
                                }}
                                onBlur={(e) =>
                                  commitRename(entry, e.currentTarget.value)
                                }
                              />
                            ) : (
                              <>
                                <span className="node-name" title={entry.name}>
                                  {entry.name}
                                  {isLoadingChild ? " …" : ""}
                                </span>
                                {currentOverride && (
                                  <span
                                    className="row-override-pill"
                                    title={t("override.rowTitle", {
                                      format: getFormatDisplayName(currentOverride, t),
                                    })}
                                  >
                                    → {getFormatDisplayName(currentOverride, t)}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                        {columns.size && (
                          <td className="col-size">
                            {isFolder ? "—" : formatBytes(entry.size)}
                          </td>
                        )}
                        {columns.type && (
                          <td className="col-type">{getFileTypeLabel(entry, t)}</td>
                        )}
                        {columns.modified && (
                          <td className="col-modified">
                            {formatModified(entry.modifiedMs)}
                          </td>
                        )}
                        {columns.magic && (
                          <td className="col-magic">
                            {isFolder ? "—" : entry.magicLabel || "—"}
                          </td>
                        )}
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
        </div>
      </div>

      <ContextMenu menu={contextMenu} onClose={closeContextMenu} />
    </section>
  );
}
