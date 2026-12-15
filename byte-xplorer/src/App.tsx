import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "./components/AppHeader";
import { ExplorerPane } from "./components/ExplorerPane";
import { PreviewPane } from "./components/PreviewPane";
import { ToastRegion } from "./components/ToastRegion";
import { matchPluginsForFile } from "./services/pluginLoader";
import {
  getDefaultRootDir,
  getFileMeta,
  getFolderSummary,
  listPlugins,
  pickRootDirectory,
  readDirEntries,
  validateDir,
} from "./services/tauriApi";
import type {
  DirRootInfo,
  FileMeta,
  FolderSummary,
  FsEntry,
  SortColumn,
  SortDirection,
} from "./types/fs";
import type { PluginDescriptor } from "./types/plugin";
import { compareEntries, getParentWithinRoot, isSamePath } from "./utils/format";

const ROOT_DIR_STORAGE_KEY = "bytexplorer.rootDir.v1";

function App() {
  const [plugins, setPlugins] = useState<PluginDescriptor[]>([]);
  const [rootDir, setRootDir] = useState<DirRootInfo | null>(null);
  const [currentPath, setCurrentPath] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  const [dirCache, setDirCache] = useState<Record<string, FsEntry[]>>({});
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set());
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(() => new Set());

  const [selectedEntry, setSelectedEntry] = useState<FsEntry | null>(null);
  const [fileMeta, setFileMeta] = useState<FileMeta | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [folderSummary, setFolderSummary] = useState<FolderSummary | null>(null);

  const [activePluginId, setActivePluginId] = useState<string | null>(null);
  const [viewerPayload, setViewerPayload] = useState<unknown>(undefined);

  const [sortBy, setSortBy] = useState<SortColumn>("name");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [explorerWidthPct, setExplorerWidthPct] = useState(46);
  const [isResizing, setIsResizing] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const selectionTokenRef = useRef(0);
  const navTokenRef = useRef(0);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  const loadDirectory = useCallback(
    async (path: string, force = false): Promise<FsEntry[]> => {
      if (!force && dirCache[path]) {
        return dirCache[path];
      }
      setLoadingPaths((prev) => {
        const next = new Set(prev);
        next.add(path);
        return next;
      });
      try {
        const entries = await readDirEntries(path);
        setDirCache((prev) => ({ ...prev, [path]: entries }));
        return entries;
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
        return [];
      } finally {
        setLoadingPaths((prev) => {
          const next = new Set(prev);
          next.delete(path);
          return next;
        });
      }
    },
    [dirCache, showToast]
  );

  const selectEntry = useCallback(
    async (entry: FsEntry | null) => {
      const token = ++selectionTokenRef.current;
      setSelectedEntry(entry);
      setFileMeta(null);
      setFileError(null);
      setFolderSummary(null);
      setViewerPayload(undefined);

      if (!entry) return;

      if (entry.kind === "folder") {
        try {
          const summary = await getFolderSummary(entry.path);
          if (selectionTokenRef.current === token) {
            setFolderSummary(summary);
          }
        } catch (err) {
          if (selectionTokenRef.current === token) {
            showToast(err instanceof Error ? err.message : String(err));
          }
        }
        return;
      }

      try {
        const meta = await getFileMeta(entry.path);
        if (selectionTokenRef.current !== token) return;
        setFileMeta(meta);
        const matched = matchPluginsForFile(plugins, meta);
        setActivePluginId((prev) =>
          prev && matched.some((p) => p.id === prev) ? prev : (matched[0]?.id ?? null)
        );
      } catch (err) {
        if (selectionTokenRef.current !== token) return;
        setFileError(err instanceof Error ? err.message : String(err));
      }
    },
    [plugins, showToast]
  );

  const navigateToFolder = useCallback(
    async (path: string, pushHistory = true) => {
      const token = ++navTokenRef.current;
      if (pushHistory && (!currentPath || !isSamePath(currentPath, path))) {
        setHistory((prev) => [...prev.slice(0, historyIndex + 1), path]);
        setHistoryIndex((prev) => prev + 1);
      }
      setCurrentPath(path);

      const entries = await loadDirectory(path);
      if (navTokenRef.current !== token) return;

      const sorted = [...entries].sort((a, b) => compareEntries(a, b, sortBy, sortDir));
      const firstFile = sorted.find((e) => e.kind === "file") ?? sorted[0] ?? null;
      await selectEntry(firstFile);
    },
    [currentPath, historyIndex, loadDirectory, selectEntry, sortBy, sortDir]
  );

  const applyRootDirectory = useCallback(
    async (info: DirRootInfo) => {
      const token = ++navTokenRef.current;
      try {
        window.localStorage.setItem(ROOT_DIR_STORAGE_KEY, info.path);
      } catch {
        // Ignore storage errors
      }
      setRootDir(info);
      setDirCache({});
      setExpandedPaths(new Set());
      setHistory([info.path]);
      setHistoryIndex(0);
      setCurrentPath(info.path);
      setSelectedEntry(null);
      setFileMeta(null);
      setFolderSummary(null);

      setLoadingPaths((prev) => new Set(prev).add(info.path));
      try {
        const entries = await readDirEntries(info.path);
        if (navTokenRef.current !== token) return;
        setDirCache({ [info.path]: entries });
        const sorted = [...entries].sort((a, b) => compareEntries(a, b, sortBy, sortDir));
        const firstFile = sorted.find((e) => e.kind === "file") ?? sorted[0] ?? null;
        await selectEntry(firstFile);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingPaths((prev) => {
          const next = new Set(prev);
          next.delete(info.path);
          return next;
        });
      }
    },
    [selectEntry, showToast, sortBy, sortDir]
  );

  // Bootstrap plugins + initial root directory
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const loadedPlugins = await listPlugins();
        if (active) setPlugins(loadedPlugins);
      } catch (err) {
        if (active) showToast(`加载插件列表失败: ${String(err)}`);
      }

      let savedPath: string | null = null;
      try {
        savedPath = window.localStorage.getItem(ROOT_DIR_STORAGE_KEY);
      } catch {
        savedPath = null;
      }

      let resolvedRoot: DirRootInfo | null = null;
      if (savedPath) {
        try {
          resolvedRoot = await validateDir(savedPath);
        } catch {
          resolvedRoot = null;
        }
      }

      if (!resolvedRoot) {
        try {
          resolvedRoot = await getDefaultRootDir();
        } catch (err) {
          if (active) showToast(`获取默认目录失败: ${String(err)}`);
        }
      }

      if (active && resolvedRoot) {
        await applyRootDirectory(resolvedRoot);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-evaluate matched plugin when plugins list arrives after initial file selection
  useEffect(() => {
    if (!fileMeta) return;
    const matched = matchPluginsForFile(plugins, fileMeta);
    setActivePluginId((prev) =>
      prev && matched.some((p) => p.id === prev) ? prev : (matched[0]?.id ?? null)
    );
  }, [plugins, fileMeta]);

  const handlePickRootDir = useCallback(async () => {
    try {
      const picked = await pickRootDirectory(rootDir?.path);
      if (!picked) return;
      const validated = await validateDir(picked);
      await applyRootDirectory(validated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  }, [applyRootDirectory, rootDir?.path, showToast]);

  const handleBack = useCallback(() => {
    if (historyIndex <= 0) return;
    const targetIdx = historyIndex - 1;
    setHistoryIndex(targetIdx);
    void navigateToFolder(history[targetIdx], false);
  }, [history, historyIndex, navigateToFolder]);

  const handleForward = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const targetIdx = historyIndex + 1;
    setHistoryIndex(targetIdx);
    void navigateToFolder(history[targetIdx], false);
  }, [history, historyIndex, navigateToFolder]);

  const handleUp = useCallback(() => {
    if (!rootDir || !currentPath) return;
    const parent = getParentWithinRoot(rootDir.path, currentPath);
    if (parent) {
      void navigateToFolder(parent, true);
    }
  }, [currentPath, navigateToFolder, rootDir]);

  const handleRefresh = useCallback(async () => {
    if (!currentPath) return;
    const entries = await loadDirectory(currentPath, true);
    if (selectedEntry) {
      const refreshed = entries.find((e) => isSamePath(e.path, selectedEntry.path));
      if (refreshed) {
        await selectEntry(refreshed);
      }
    }
  }, [currentPath, loadDirectory, selectEntry, selectedEntry]);

  const handleToggleExpand = useCallback(
    async (folderPath: string) => {
      const isExpanded = expandedPaths.has(folderPath);
      setExpandedPaths((prev) => {
        const next = new Set(prev);
        if (isExpanded) next.delete(folderPath);
        else next.add(folderPath);
        return next;
      });
      if (!isExpanded && !dirCache[folderPath]) {
        await loadDirectory(folderPath);
      }
    },
    [dirCache, expandedPaths, loadDirectory]
  );

  const handleSortChange = useCallback(
    (col: SortColumn) => {
      if (sortBy === col) {
        setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setSortBy(col);
        setSortDir("asc");
      }
    },
    [sortBy]
  );

  const matchedPlugins = useMemo(() => {
    if (!fileMeta) return [];
    return matchPluginsForFile(plugins, fileMeta);
  }, [fileMeta, plugins]);

  const handleSelectPluginTab = useCallback((pluginId: string, payload?: unknown) => {
    setActivePluginId(pluginId);
    setViewerPayload(payload);
  }, []);

  // Resizable Split Pane
  useEffect(() => {
    if (!isResizing) return;
    document.body.style.cursor = "col-resize";

    const onMouseMove = (e: MouseEvent) => {
      const ws = workspaceRef.current;
      if (!ws) return;
      const rect = ws.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setExplorerWidthPct(Math.max(26, Math.min(72, pct)));
    };

    const onMouseUp = () => {
      setIsResizing(false);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isResizing]);

  // Global Alt+Left / Alt+Right navigation shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        handleBack();
      } else if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        handleForward();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleBack, handleForward]);

  const handleSplitKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setExplorerWidthPct((p) => Math.max(26, p - 3));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setExplorerWidthPct((p) => Math.min(72, p + 3));
    }
  };

  return (
    <div className="app-shell">
      <AppHeader rootDir={rootDir} onChangeRootDir={handlePickRootDir} />

      <main ref={workspaceRef} className="workspace">
        <ExplorerPane
          widthPct={explorerWidthPct}
          rootDir={rootDir}
          currentPath={currentPath}
          canGoBack={historyIndex > 0}
          canGoForward={historyIndex >= 0 && historyIndex < history.length - 1}
          dirCache={dirCache}
          expandedPaths={expandedPaths}
          loadingPaths={loadingPaths}
          selectedEntry={selectedEntry}
          sortBy={sortBy}
          sortDir={sortDir}
          onBack={handleBack}
          onForward={handleForward}
          onUp={handleUp}
          onNavigateFolder={(p) => void navigateToFolder(p, true)}
          onRefresh={() => void handleRefresh()}
          onToggleExpand={(p) => void handleToggleExpand(p)}
          onSelectEntry={(entry) => void selectEntry(entry)}
          onSortChange={handleSortChange}
          onPickRootDir={() => void handlePickRootDir()}
        />

        <div
          className={`split-handle${isResizing ? " is-dragging" : ""}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="调整左右分栏宽度"
          tabIndex={0}
          onMouseDown={(e) => {
            e.preventDefault();
            setIsResizing(true);
          }}
          onKeyDown={handleSplitKeyDown}
        >
          <span className="split-handle-grip" aria-hidden="true">
            <svg width="8" height="12" viewBox="0 0 8 12" fill="currentColor">
              <circle cx="2" cy="2" r="1" />
              <circle cx="6" cy="2" r="1" />
              <circle cx="2" cy="6" r="1" />
              <circle cx="6" cy="6" r="1" />
              <circle cx="2" cy="10" r="1" />
              <circle cx="6" cy="10" r="1" />
            </svg>
          </span>
        </div>

        <PreviewPane
          selectedEntry={selectedEntry}
          fileMeta={fileMeta}
          fileError={fileError}
          folderSummary={folderSummary}
          matchedPlugins={matchedPlugins}
          activePluginId={activePluginId}
          viewerPayload={viewerPayload}
          onSelectPluginTab={handleSelectPluginTab}
          onOpenFolder={(p) => void navigateToFolder(p, true)}
          onShowToast={showToast}
        />
      </main>

      <ToastRegion message={toastMessage} />
    </div>
  );
}

export default App;
