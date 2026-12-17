import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppHeader } from "./components/AppHeader";
import { ExplorerPane } from "./components/ExplorerPane";
import { PreviewPane } from "./components/PreviewPane";
import { SettingsDialog } from "./components/SettingsDialog";
import { ToastRegion } from "./components/ToastRegion";
import { I18nProvider, translate, type AppLocale } from "./i18n";
import {
  isDefaultLockedPlugin,
  matchPluginsForFile,
  matchPluginsForFormat,
} from "./services/pluginLoader";
import {
  createFolder,
  deleteEntry,
  getDefaultRootDir,
  getFileMeta,
  getFolderSummary,
  listDrives,
  listPlugins,
  pickRootDirectory,
  readDirEntries,
  renameEntry,
  restoreDeleted,
  validateDir,
} from "./services/tauriApi";
import {
  getFolderDisplayName,
  saveFavorites,
  type FavoriteFolder,
} from "./settings/favorites";
import {
  getDefaultPersistedAppState,
  saveLastRootDirPersisted,
  type PersistedAppState,
} from "./settings/persistence";
import {
  applySettingsToDocument,
  clampFontSize,
  getDefaultSettings,
  resolveEffectiveTheme,
  saveSettings,
  type AccentColor,
  type AppSettings,
  type IconTheme,
  type ThemeMode,
} from "./settings/settings";
import type {
  DirRootInfo,
  DriveInfo,
  FileMeta,
  FolderSummary,
  FsEntry,
  SortColumn,
  SortDirection,
  TrashRecord,
} from "./types/fs";
import type { PluginDescriptor } from "./types/plugin";
import {
  buildBreadcrumbs,
  compareEntries,
  getFormatDisplayName,
  getParentPath,
  isSameOrDescendantPath,
  isSamePath,
  replacePathPrefix,
} from "./utils/format";

interface AppProps {
  initialState?: PersistedAppState;
}

interface ToastState {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface LastDeletedState {
  record: TrashRecord;
  parentPath: string | null;
  removedFavorites: FavoriteFolder[];
}

function App({ initialState }: AppProps) {
  const resolvedInitial = useMemo(
    () => initialState ?? getDefaultPersistedAppState(),
    [initialState]
  );
  const [settings, setSettings] = useState<AppSettings>(
    () => resolvedInitial.settings
  );
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [favorites, setFavorites] = useState<FavoriteFolder[]>(
    () => resolvedInitial.favorites
  );
  const initialLastRootDirRef = useRef<string | null>(resolvedInitial.lastRootDir);
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const favoritesRef = useRef<FavoriteFolder[]>(favorites);
  favoritesRef.current = favorites;

  const [plugins, setPlugins] = useState<PluginDescriptor[]>([]);
  const [drives, setDrives] = useState<DriveInfo[]>([]);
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
  const [formatOverrides, setFormatOverrides] = useState<Record<string, string>>(
    {}
  );

  const [sortBy, setSortBy] = useState<SortColumn>("name");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [explorerWidthPct, setExplorerWidthPct] = useState(46);
  const [isResizing, setIsResizing] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const settingsBtnRef = useRef<HTMLButtonElement | null>(null);
  const selectionTokenRef = useRef(0);
  const navTokenRef = useRef(0);

  const resolvedTheme = useMemo(
    () => resolveEffectiveTheme(settings.themeMode, systemDark),
    [settings.themeMode, systemDark]
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    if (mq.addEventListener) {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    return undefined;
  }, []);

  useLayoutEffect(() => {
    applySettingsToDocument(settings, resolvedTheme);
  }, [settings, resolvedTheme]);

  const showToast = useCallback(
    (
      message: string,
      options?: { actionLabel?: string; onAction?: () => void }
    ) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        message,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 5000);
    },
    []
  );

  const updateSettings = useCallback(
    (updater: AppSettings | ((prev: AppSettings) => AppSettings)) => {
      const next =
        typeof updater === "function" ? updater(settingsRef.current) : updater;
      settingsRef.current = next;
      setSettings(next);
      void saveSettings(next).catch((err) => {
        console.error("Failed to save settings to SQLite:", err);
        showToast(err instanceof Error ? err.message : String(err));
      });
    },
    [showToast]
  );

  const updateFavorites = useCallback(
    (updater: FavoriteFolder[] | ((prev: FavoriteFolder[]) => FavoriteFolder[])) => {
      const next =
        typeof updater === "function" ? updater(favoritesRef.current) : updater;
      favoritesRef.current = next;
      setFavorites(next);
      void saveFavorites(next).catch((err) => {
        console.error("Failed to save favorites to SQLite:", err);
        showToast(err instanceof Error ? err.message : String(err));
      });
    },
    [showToast]
  );

  const enabledPlugins = useMemo(
    () =>
      plugins.filter(
        (p) => isDefaultLockedPlugin(p) || settings.plugins[p.id] !== false
      ),
    [plugins, settings.plugins]
  );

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
        const matched = matchPluginsForFile(enabledPlugins, meta);
        setActivePluginId(matched[0]?.id ?? null);
      } catch (err) {
        if (selectionTokenRef.current !== token) return;
        setFileError(err instanceof Error ? err.message : String(err));
      }
    },
    [enabledPlugins, showToast]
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

  const applyInitialDirectory = useCallback(
    async (info: DirRootInfo) => {
      const token = ++navTokenRef.current;
      void saveLastRootDirPersisted(info.path).catch((err) => {
        console.error("Failed to save last root dir to SQLite:", err);
      });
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
      const initialLocale = settings.language;
      try {
        const loadedPlugins = await listPlugins();
        if (active) setPlugins(loadedPlugins);
      } catch (err) {
        if (active) {
          showToast(
            translate(initialLocale, "toast.listPluginsFailed", {
              error: String(err),
            })
          );
        }
      }

      let resolvedRoot: DirRootInfo | null = null;
      if (settings.defaultFolderPath) {
        try {
          resolvedRoot = await validateDir(settings.defaultFolderPath);
        } catch {
          resolvedRoot = null;
        }
      }

      if (!resolvedRoot && initialLastRootDirRef.current) {
        try {
          resolvedRoot = await validateDir(initialLastRootDirRef.current);
        } catch {
          resolvedRoot = null;
        }
      }

      if (!resolvedRoot) {
        try {
          resolvedRoot = await getDefaultRootDir();
        } catch (err) {
          if (active) {
            showToast(
              translate(initialLocale, "toast.defaultRootFailed", {
                error: String(err),
              })
            );
          }
        }
      }

      if (active && resolvedRoot) {
        await applyInitialDirectory(resolvedRoot);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Available drive roots for the drive switcher
  useEffect(() => {
    let active = true;

    void listDrives()
      .then((list) => {
        if (active) setDrives(list);
      })
      .catch((err) => {
        if (!active) return;
        console.error("Failed to list drives:", err);
        showToast(
          translate(settingsRef.current.language, "toast.listDrivesFailed", {
            error: String(err),
          })
        );
      });

    return () => {
      active = false;
    };
  }, [showToast]);

  const matchedPlugins = useMemo(() => {
    if (!fileMeta) return [];
    const override = formatOverrides[fileMeta.path];
    if (override) return matchPluginsForFormat(enabledPlugins, override);
    return matchPluginsForFile(enabledPlugins, fileMeta);
  }, [enabledPlugins, fileMeta, formatOverrides]);

  // Re-evaluate matched plugin when plugins or format override change after file selection
  useEffect(() => {
    if (!fileMeta) return;
    setActivePluginId((prev) =>
      prev && matchedPlugins.some((p) => p.id === prev)
        ? prev
        : (matchedPlugins[0]?.id ?? null)
    );
  }, [matchedPlugins, fileMeta]);

  const handlePickDirectory = useCallback(async () => {
    try {
      const picked = await pickRootDirectory(
        currentPath ?? undefined,
        translate(settings.language, "dialog.pickRootDirTitle")
      );
      if (!picked) return;
      const validated = await validateDir(picked);
      await applyInitialDirectory(validated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  }, [applyInitialDirectory, currentPath, settings.language, showToast]);

  const handlePickDefaultFolder = useCallback(async () => {
    try {
      const picked = await pickRootDirectory(
        settings.defaultFolderPath || currentPath || undefined,
        translate(settings.language, "dialog.pickDefaultDirTitle")
      );
      if (!picked) return;
      const validated = await validateDir(picked);
      updateSettings((prev) => ({
        ...prev,
        defaultFolderPath: validated.path,
      }));
      showToast(translate(settings.language, "toast.defaultFolderUpdated"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  }, [
    currentPath,
    settings.defaultFolderPath,
    settings.language,
    showToast,
    updateSettings,
  ]);

  const handleSetCurrentDefaultFolder = useCallback(() => {
    if (!currentPath) return;
    updateSettings((prev) => ({
      ...prev,
      defaultFolderPath: currentPath,
    }));
    const parts = currentPath.split(/[\\/]+/).filter(Boolean);
    const folderName = parts[parts.length - 1] ?? currentPath;
    showToast(
      translate(settings.language, "toast.defaultFolderSet", { name: folderName })
    );
  }, [currentPath, settings.language, showToast, updateSettings]);

  const handleTogglePlugins = useCallback(
    (pluginIds: string[], enabled: boolean) => {
      const toggleableIds = pluginIds.filter((id) => {
        const target = plugins.find((p) => p.id === id);
        return Boolean(target && !isDefaultLockedPlugin(target));
      });
      if (toggleableIds.length === 0) return;

      const nextPluginsMap: Record<string, boolean> = {
        ...settingsRef.current.plugins,
      };
      for (const id of toggleableIds) {
        nextPluginsMap[id] = enabled;
      }

      updateSettings((prev) => ({
        ...prev,
        plugins: nextPluginsMap,
      }));

      if (enabled && fileMeta) {
        const currentActive = plugins.find((p) => p.id === activePluginId);
        if (!currentActive || isDefaultLockedPlugin(currentActive)) {
          const nextEnabledList = plugins.filter(
            (p) => isDefaultLockedPlugin(p) || nextPluginsMap[p.id] !== false
          );
          const matched = matchPluginsForFile(nextEnabledList, fileMeta);
          if (matched.length > 0 && !isDefaultLockedPlugin(matched[0])) {
            setActivePluginId(matched[0].id);
          }
        }
      }
    },
    [activePluginId, fileMeta, plugins, updateSettings]
  );

  const handleChangeFontSize = useCallback(
    (value: number) => {
      updateSettings((prev) => ({
        ...prev,
        fontSize: clampFontSize(value),
      }));
    },
    [updateSettings]
  );

  const handleResetSettings = useCallback(() => {
    const defaults = getDefaultSettings();
    updateSettings(defaults);
    showToast(translate(defaults.language, "toast.settingsReset"));
  }, [showToast, updateSettings]);

  const handleCloseSettings = useCallback(() => {
    setIsSettingsOpen(false);
    requestAnimationFrame(() => {
      settingsBtnRef.current?.focus();
    });
  }, []);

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
    if (!currentPath) return;
    const parent = getParentPath(currentPath);
    if (parent) {
      void navigateToFolder(parent, true);
    }
  }, [currentPath, navigateToFolder]);

  const handleHome = useCallback(async () => {
    const configured = settingsRef.current.defaultFolderPath;
    try {
      if (configured) {
        const validated = await validateDir(configured);
        await navigateToFolder(validated.path, true);
        return;
      }
      const fallback = await getDefaultRootDir();
      await navigateToFolder(fallback.path, true);
    } catch (err) {
      if (configured) {
        try {
          const fallback = await getDefaultRootDir();
          await navigateToFolder(fallback.path, true);
          return;
        } catch {
          // fall through to toast
        }
      }
      showToast(err instanceof Error ? err.message : String(err));
    }
  }, [navigateToFolder, showToast]);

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

  const handleToggleFavorite = useCallback(
    (path: string) => {
      updateFavorites((prev) => {
        if (prev.some((f) => isSamePath(f.path, path))) {
          return prev.filter((f) => !isSamePath(f.path, path));
        }
        return [...prev, { path, alias: "" }];
      });
    },
    [updateFavorites]
  );

  const handleRemoveFavorite = useCallback(
    (path: string) => {
      updateFavorites((prev) => prev.filter((f) => !isSamePath(f.path, path)));
    },
    [updateFavorites]
  );

  const handleUpdateFavoriteAlias = useCallback(
    (path: string, rawAlias: string) => {
      const trimmed = rawAlias.trim();
      updateFavorites((prev) =>
        prev.map((fav) => {
          if (!isSamePath(fav.path, path)) return fav;
          const defaultName = getFolderDisplayName(fav.path);
          const nextAlias = trimmed && trimmed !== defaultName ? trimmed : "";
          return { ...fav, alias: nextAlias };
        })
      );
    },
    [updateFavorites]
  );

  const handleNavigateFavorite = useCallback(
    async (path: string) => {
      const fav = favorites.find((f) => isSamePath(f.path, path));
      const displayName = fav?.alias || getFolderDisplayName(path);
      try {
        const validated = await validateDir(path);
        await navigateToFolder(validated.path, true);
      } catch (err) {
        showToast(
          translate(settings.language, "toast.favoriteUnavailable", {
            name: displayName,
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    },
    [favorites, navigateToFolder, settings.language, showToast]
  );

  const handleSelectDrive = useCallback(
    async (path: string) => {
      const name = buildBreadcrumbs(path)[0]?.name ?? path;
      try {
        const validated = await validateDir(path);
        await navigateToFolder(validated.path, true);
      } catch (err) {
        showToast(
          translate(settings.language, "toast.driveUnavailable", {
            name,
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    },
    [navigateToFolder, settings.language, showToast]
  );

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

  const handleSetFormatOverride = useCallback(
    (entry: FsEntry, format: string | null) => {
      if (entry.kind !== "file") return;
      const locale = settingsRef.current.language;
      const existing = formatOverrides[entry.path];
      if (!format) {
        if (existing) {
          setFormatOverrides((prev) => {
            if (!(entry.path in prev)) return prev;
            const next = { ...prev };
            delete next[entry.path];
            return next;
          });
          showToast(translate(locale, "override.restored"));
        }
      } else {
        setFormatOverrides((prev) => ({ ...prev, [entry.path]: format }));
        const label = getFormatDisplayName(format, (key, vars) =>
          translate(locale, key, vars)
        );
        showToast(
          translate(locale, "override.applied", { format: label })
        );
      }
      setActivePluginId(null);
      setViewerPayload(undefined);
    },
    [formatOverrides, showToast]
  );

  const handleCreateFolder = useCallback(
    async (parentPath: string): Promise<FsEntry | null> => {
      try {
        let existing = dirCache[parentPath];
        if (!existing) {
          existing = await readDirEntries(parentPath);
        }
        const base = translate(
          settingsRef.current.language,
          "fs.newFolderDefault"
        );
        const taken = new Set(existing.map((e) => e.name.toLowerCase()));
        let name = base;
        let suffix = 2;
        while (taken.has(name.toLowerCase())) {
          name = `${base} (${suffix++})`;
        }
        const entry = await createFolder(parentPath, name);
        await loadDirectory(parentPath, true);
        if (!currentPath || !isSamePath(parentPath, currentPath)) {
          setExpandedPaths((prev) => {
            const next = new Set(prev);
            next.add(parentPath);
            return next;
          });
        }
        await selectEntry(entry);
        return entry;
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [currentPath, dirCache, loadDirectory, selectEntry, showToast]
  );

  const handleRenameEntry = useCallback(
    async (entry: FsEntry, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed || trimmed === entry.name) return;
      const locale = settingsRef.current.language;
      const oldPath = entry.path;
      const parentPath = getParentPath(oldPath) ?? currentPath;

      if (parentPath) {
        const siblings = dirCache[parentPath] ?? [];
        if (
          siblings.some(
            (sibling) =>
              !isSamePath(sibling.path, oldPath) &&
              sibling.name.toLowerCase() === trimmed.toLowerCase()
          )
        ) {
          showToast(translate(locale, "toast.nameExists", { name: trimmed }));
          return;
        }
      }

      try {
        const updated = await renameEntry(oldPath, trimmed);
        const newPath = updated.path;

        setDirCache((prev) => {
          const next: Record<string, FsEntry[]> = {};
          for (const [dirPath, entries] of Object.entries(prev)) {
            const mappedDir = replacePathPrefix(dirPath, oldPath, newPath);
            next[mappedDir] = entries.map((item) => {
              if (!isSameOrDescendantPath(item.path, oldPath)) return item;
              if (isSamePath(item.path, oldPath)) return updated;
              return {
                ...item,
                path: replacePathPrefix(item.path, oldPath, newPath),
              };
            });
          }
          return next;
        });
        setExpandedPaths((prev) => {
          const next = new Set<string>();
          for (const p of prev) {
            next.add(replacePathPrefix(p, oldPath, newPath));
          }
          return next;
        });
        setFormatOverrides((prev) => {
          const next: Record<string, string> = {};
          for (const [p, value] of Object.entries(prev)) {
            next[replacePathPrefix(p, oldPath, newPath)] = value;
          }
          return next;
        });
        setHistory((prev) =>
          prev.map((p) => replacePathPrefix(p, oldPath, newPath))
        );
        setCurrentPath((prev) =>
          prev ? replacePathPrefix(prev, oldPath, newPath) : prev
        );

        const nextFavorites = favoritesRef.current.map((fav) => {
          const mapped = replacePathPrefix(fav.path, oldPath, newPath);
          return mapped === fav.path ? fav : { ...fav, path: mapped };
        });
        if (
          nextFavorites.some(
            (fav, idx) =>
              fav.path !== favoritesRef.current[idx].path
          )
        ) {
          updateFavorites(nextFavorites);
        }

        if (parentPath) {
          await loadDirectory(parentPath, true);
        }

        if (
          selectedEntry &&
          isSameOrDescendantPath(selectedEntry.path, oldPath)
        ) {
          const nextSelected = isSamePath(selectedEntry.path, oldPath)
            ? updated
            : {
                ...selectedEntry,
                path: replacePathPrefix(selectedEntry.path, oldPath, newPath),
              };
          await selectEntry(nextSelected);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    },
    [
      currentPath,
      dirCache,
      loadDirectory,
      selectEntry,
      selectedEntry,
      showToast,
      updateFavorites,
    ]
  );

  const restoreDeletedEntry = useCallback(
    async (deleted: LastDeletedState) => {
      try {
        const restored = await restoreDeleted(
          deleted.record.trashPath,
          deleted.record.originalPath
        );
        if (deleted.parentPath) {
          await loadDirectory(deleted.parentPath, true);
        }
        if (deleted.removedFavorites.length > 0) {
          updateFavorites((prev) => {
            const additions = deleted.removedFavorites.filter(
              (fav) =>
                !prev.some((existing) => isSamePath(existing.path, fav.path))
            );
            return additions.length > 0 ? [...prev, ...additions] : prev;
          });
        }
        await selectEntry(restored);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    },
    [loadDirectory, selectEntry, showToast, updateFavorites]
  );

  const handleDeleteEntry = useCallback(
    async (entry: FsEntry) => {
      try {
        const parentPath = getParentPath(entry.path) ?? currentPath;
        const oldSorted = parentPath
          ? [...(dirCache[parentPath] ?? [])].sort((a, b) =>
              compareEntries(a, b, sortBy, sortDir)
            )
          : [];
        const oldIndex = oldSorted.findIndex((item) =>
          isSamePath(item.path, entry.path)
        );

        const record = await deleteEntry(entry.path);

        setDirCache((prev) => {
          const next: Record<string, FsEntry[]> = {};
          for (const [dirPath, entries] of Object.entries(prev)) {
            if (isSameOrDescendantPath(dirPath, entry.path)) continue;
            next[dirPath] = entries.filter(
              (item) => !isSameOrDescendantPath(item.path, entry.path)
            );
          }
          return next;
        });
        setExpandedPaths((prev) => {
          const next = new Set<string>();
          for (const p of prev) {
            if (!isSameOrDescendantPath(p, entry.path)) next.add(p);
          }
          return next;
        });
        setFormatOverrides((prev) => {
          let changed = false;
          const next: Record<string, string> = {};
          for (const [p, value] of Object.entries(prev)) {
            if (isSameOrDescendantPath(p, entry.path)) {
              changed = true;
              continue;
            }
            next[p] = value;
          }
          return changed ? next : prev;
        });

        const removedFavorites = favoritesRef.current.filter((fav) =>
          isSameOrDescendantPath(fav.path, entry.path)
        );
        if (removedFavorites.length > 0) {
          updateFavorites((prev) =>
            prev.filter(
              (fav) => !isSameOrDescendantPath(fav.path, entry.path)
            )
          );
        }

        let refreshed: FsEntry[] = [];
        if (parentPath) {
          refreshed = await loadDirectory(parentPath, true);
        }

        if (
          selectedEntry &&
          isSameOrDescendantPath(selectedEntry.path, entry.path)
        ) {
          const sorted = [...refreshed].sort((a, b) =>
            compareEntries(a, b, sortBy, sortDir)
          );
          const nextEntry =
            sorted.length > 0
              ? sorted[Math.min(oldIndex >= 0 ? oldIndex : 0, sorted.length - 1)]
              : null;
          await selectEntry(nextEntry);
        }

        const deletedState: LastDeletedState = {
          record,
          parentPath,
          removedFavorites,
        };
        const locale = settingsRef.current.language;
        showToast(translate(locale, "toast.deleted", { name: entry.name }), {
          actionLabel: translate(locale, "toast.undo"),
          onAction: () => {
            if (toastTimerRef.current !== null) {
              window.clearTimeout(toastTimerRef.current);
              toastTimerRef.current = null;
            }
            setToast(null);
            void restoreDeletedEntry(deletedState);
          },
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    },
    [
      currentPath,
      dirCache,
      loadDirectory,
      restoreDeletedEntry,
      selectEntry,
      selectedEntry,
      showToast,
      sortBy,
      sortDir,
      updateFavorites,
    ]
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
      if (isSettingsOpen) return;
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
  }, [handleBack, handleForward, isSettingsOpen]);

  const handleSplitKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setExplorerWidthPct((p) => Math.max(26, p - 3));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setExplorerWidthPct((p) => Math.min(72, p + 3));
    }
  };

  const activeFormatOverride = fileMeta
    ? formatOverrides[fileMeta.path] ?? null
    : null;

  return (
    <I18nProvider locale={settings.language}>
      <div className="app-shell">
        <AppHeader
          currentPath={currentPath}
          onOpenDirectory={() => void handlePickDirectory()}
          onOpenSettings={() => setIsSettingsOpen(true)}
          settingsButtonRef={settingsBtnRef}
        />

        <main ref={workspaceRef} className="workspace">
          <ExplorerPane
            widthPct={explorerWidthPct}
            iconTheme={settings.iconTheme}
            currentPath={currentPath}
            canGoBack={historyIndex > 0}
            canGoForward={historyIndex >= 0 && historyIndex < history.length - 1}
            dirCache={dirCache}
            expandedPaths={expandedPaths}
            loadingPaths={loadingPaths}
            selectedEntry={selectedEntry}
            sortBy={sortBy}
            sortDir={sortDir}
            favorites={favorites}
            drives={drives}
            formatOverrides={formatOverrides}
            isSettingsOpen={isSettingsOpen}
            onBack={handleBack}
            onForward={handleForward}
            onUp={handleUp}
            onHome={() => void handleHome()}
            homePath={settings.defaultFolderPath || null}
            onNavigateFolder={(p) => void navigateToFolder(p, true)}
            onRefresh={() => void handleRefresh()}
            onToggleExpand={(p) => void handleToggleExpand(p)}
            onSelectEntry={(entry) => void selectEntry(entry)}
            onSortChange={handleSortChange}
            onOpenDirectory={() => void handlePickDirectory()}
            onToggleFavorite={handleToggleFavorite}
            onRemoveFavorite={handleRemoveFavorite}
            onUpdateFavoriteAlias={handleUpdateFavoriteAlias}
            onNavigateFavorite={(p) => void handleNavigateFavorite(p)}
            onSelectDrive={(p) => void handleSelectDrive(p)}
            onCreateFolder={handleCreateFolder}
            onRenameEntry={handleRenameEntry}
            onDeleteEntry={handleDeleteEntry}
            onSetFormatOverride={handleSetFormatOverride}
          />

          <div
            className={`split-handle${isResizing ? " is-dragging" : ""}`}
            role="separator"
            aria-orientation="vertical"
            aria-label={translate(settings.language, "layout.splitAria")}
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
            iconTheme={settings.iconTheme}
            resolvedTheme={resolvedTheme}
            accent={settings.accent}
            formatOverride={activeFormatOverride}
            onClearFormatOverride={() => {
              if (selectedEntry) handleSetFormatOverride(selectedEntry, null);
            }}
            onSelectPluginTab={handleSelectPluginTab}
            onOpenFolder={(p) => void navigateToFolder(p, true)}
            onShowToast={showToast}
          />
        </main>

        <ToastRegion
          message={toast?.message ?? null}
          actionLabel={toast?.actionLabel}
          action={toast?.onAction}
        />

        <SettingsDialog
          open={isSettingsOpen}
          settings={settings}
          plugins={plugins}
          currentPath={currentPath}
          onClose={handleCloseSettings}
          onChangeLanguage={(language: AppLocale) =>
            updateSettings((prev) => ({ ...prev, language }))
          }
          onChangeThemeMode={(themeMode: ThemeMode) =>
            updateSettings((prev) => ({ ...prev, themeMode }))
          }
          onChangeAccent={(accent: AccentColor) =>
            updateSettings((prev) => ({ ...prev, accent }))
          }
          onChangeFontSize={handleChangeFontSize}
          onChangeIconTheme={(iconTheme: IconTheme) =>
            updateSettings((prev) => ({ ...prev, iconTheme }))
          }
          onPickDefaultFolder={() => void handlePickDefaultFolder()}
          onSetCurrentDefaultFolder={handleSetCurrentDefaultFolder}
          onTogglePlugins={handleTogglePlugins}
          onReset={handleResetSettings}
        />
      </div>
    </I18nProvider>
  );
}

export default App;
