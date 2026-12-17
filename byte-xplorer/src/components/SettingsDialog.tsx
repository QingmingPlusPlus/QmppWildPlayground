import React, { useEffect, useMemo, useRef, useState } from "react";
import { LOCALE_OPTIONS, useI18n, type AppLocale, type MessageKey } from "../i18n";
import { isDefaultLockedPlugin } from "../services/pluginLoader";
import {
  ACCENT_OPTIONS,
  clampFontSize,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  type AccentColor,
  type AppSettings,
  type IconTheme,
  type ThemeMode,
} from "../settings/settings";
import type { PluginDescriptor } from "../types/plugin";
import {
  ChevronRightIcon,
  CloseIcon,
  FolderIcon,
  ImageIcon,
  LockIcon,
  PluginTabIcon,
  SlidesIcon,
} from "./Icons";

interface SettingsDialogProps {
  open: boolean;
  settings: AppSettings;
  plugins: PluginDescriptor[];
  currentPath: string | null;
  onClose: () => void;
  onChangeLanguage: (locale: AppLocale) => void;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onChangeAccent: (accent: AccentColor) => void;
  onChangeFontSize: (fontSize: number) => void;
  onChangeIconTheme: (iconTheme: IconTheme) => void;
  onPickDefaultFolder: () => void;
  onSetCurrentDefaultFolder: () => void;
  onTogglePlugins: (pluginIds: string[], enabled: boolean) => void;
  onReset: () => void;
}

const BUILTIN_PLUGIN_NAME_KEYS: Record<string, MessageKey> = {
  "hex-viewer": "plugins.hex",
  "text-viewer": "plugins.text",
  "png-chunks": "plugins.pngChunks",
  "png-image": "plugins.pngImage",
};

interface ImageFormatGroupDef {
  key: string;
  nameKey: MessageKey;
  extBadge: string;
  pluginIds: readonly string[];
}

const IMAGE_FORMAT_GROUPS: readonly ImageFormatGroupDef[] = [
  { key: "png", nameKey: "plugins.png", extBadge: ".png", pluginIds: ["png-image", "png-chunks"] },
  { key: "jpeg", nameKey: "plugins.jpeg", extBadge: ".jpg", pluginIds: ["jpeg-image", "jpeg-segments"] },
  { key: "gif", nameKey: "plugins.gif", extBadge: ".gif", pluginIds: ["gif-image", "gif-blocks"] },
  { key: "webp", nameKey: "plugins.webp", extBadge: ".webp", pluginIds: ["webp-image", "webp-chunks"] },
  { key: "bmp", nameKey: "plugins.bmp", extBadge: ".bmp", pluginIds: ["bmp-image", "bmp-layout"] },
  { key: "ico", nameKey: "plugins.ico", extBadge: ".ico", pluginIds: ["ico-image", "ico-directory"] },
  { key: "svg", nameKey: "plugins.svg", extBadge: ".svg", pluginIds: ["svg-image", "svg-structure"] },
];

interface FormatGroupDef {
  key: string;
  nameKey: MessageKey;
  extBadge: string;
  pluginIds: readonly string[];
}

const OFFICE_FORMAT_GROUPS: readonly FormatGroupDef[] = [
  {
    key: "docx",
    nameKey: "plugins.docx",
    extBadge: ".docx",
    pluginIds: ["docx-doc", "docx-assets", "docx-package"],
  },
  {
    key: "xlsx",
    nameKey: "plugins.xlsx",
    extBadge: ".xlsx",
    pluginIds: ["xlsx-sheets", "xlsx-package"],
  },
  {
    key: "pptx",
    nameKey: "plugins.pptx",
    extBadge: ".pptx",
    pluginIds: ["pptx-slides", "pptx-outline", "pptx-assets", "pptx-package"],
  },
];

const SINGLE_PLUGIN_GROUPS: readonly FormatGroupDef[] = [
  {
    key: "pdf",
    nameKey: "plugins.pdf",
    extBadge: ".pdf",
    pluginIds: ["pdf-pages", "pdf-objects"],
  },
  {
    key: "md",
    nameKey: "plugins.md",
    extBadge: ".md",
    pluginIds: ["md-doc"],
  },
  {
    key: "csv",
    nameKey: "plugins.csv",
    extBadge: ".csv",
    pluginIds: ["csv-table"],
  },
  {
    key: "zip",
    nameKey: "plugins.zip",
    extBadge: ".zip",
    pluginIds: ["zip-files", "zip-structure"],
  },
];

const LOCKED_PLUGIN_ORDER: Record<string, number> = {
  "hex-viewer": 0,
  "text-viewer": 1,
};

function formatPluginExtBadge(plugin: PluginDescriptor): string {
  if (plugin.match.fallback) return "*";
  if (plugin.match.text) return "text/*";
  const exts = plugin.match.extensions
    .map((e) => `.${e.replace(/^\./, "").toLowerCase()}`)
    .filter(Boolean);
  if (exts.length > 0) return exts.slice(0, 3).join(", ");
  if (plugin.match.magicHex.length > 0) return "magic";
  return "*";
}

export function SettingsDialog({
  open,
  settings,
  plugins,
  currentPath,
  onClose,
  onChangeLanguage,
  onChangeThemeMode,
  onChangeAccent,
  onChangeFontSize,
  onChangeIconTheme,
  onPickDefaultFolder,
  onSetCurrentDefaultFolder,
  onTogglePlugins,
  onReset,
}: SettingsDialogProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const languageSelectRef = useRef<HTMLSelectElement | null>(null);
  const [imageGroupOpen, setImageGroupOpen] = useState(true);
  const [officeGroupOpen, setOfficeGroupOpen] = useState(true);
  const [fontSizeInput, setFontSizeInput] = useState(String(settings.fontSize));

  useEffect(() => {
    setFontSizeInput(String(settings.fontSize));
  }, [settings.fontSize]);

  const groupedPlugins = useMemo(() => {
    const byId = new Map(plugins.map((p) => [p.id, p]));
    const consumed = new Set<string>();

    const locked = plugins
      .filter((p) => isDefaultLockedPlugin(p))
      .sort((a, b) => {
        const oa = LOCKED_PLUGIN_ORDER[a.id] ?? 99;
        const ob = LOCKED_PLUGIN_ORDER[b.id] ?? 99;
        return oa - ob || a.id.localeCompare(b.id);
      });
    for (const p of locked) consumed.add(p.id);

    const imageFormats = IMAGE_FORMAT_GROUPS.map((fmt) => {
      const presentIds = fmt.pluginIds.filter((id) => byId.has(id));
      for (const id of presentIds) consumed.add(id);
      return { ...fmt, presentIds };
    }).filter((fmt) => fmt.presentIds.length > 0);

    const officeFormats = OFFICE_FORMAT_GROUPS.map((fmt) => {
      const presentIds = fmt.pluginIds.filter((id) => byId.has(id));
      for (const id of presentIds) consumed.add(id);
      return { ...fmt, presentIds };
    }).filter((fmt) => fmt.presentIds.length > 0);

    const singleGroups = SINGLE_PLUGIN_GROUPS.map((grp) => {
      const presentIds = grp.pluginIds.filter((id) => byId.has(id));
      for (const id of presentIds) consumed.add(id);
      return { ...grp, presentIds };
    }).filter((grp) => grp.presentIds.length > 0);

    const others = plugins.filter((p) => !consumed.has(p.id));

    return { locked, imageFormats, officeFormats, singleGroups, others };
  }, [plugins]);

  useEffect(() => {
    if (!open) return;

    const frameId = requestAnimationFrame(() => {
      languageSelectRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), select:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  const themeOptions: ReadonlyArray<{ mode: ThemeMode; label: string }> = [
    { mode: "system", label: t("settings.themeSystem") },
    { mode: "light", label: t("settings.themeLight") },
    { mode: "dark", label: t("settings.themeDark") },
  ];

  const handleBackdropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const commitFontSize = (rawValue: string | number) => {
    const next = clampFontSize(rawValue);
    setFontSizeInput(String(next));
    onChangeFontSize(next);
  };

  return (
    <div
      id="settings-backdrop"
      className="dialog-backdrop"
      onMouseDown={handleBackdropMouseDown}
    >
      <div
        ref={dialogRef}
        id="settings-dialog"
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
      >
        <div className="dialog-header">
          <span id="settings-dialog-title" className="dialog-title">
            {t("settings.title")}
          </span>
          <button
            id="btn-settings-close"
            className="btn btn-icon-sm"
            type="button"
            aria-label={t("settings.close")}
            title={t("settings.close")}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="dialog-body">
          <div className="dialog-col">
          {/* Language */}
          <div className="setting-row">
            <label className="setting-label" htmlFor="setting-language">
              {t("settings.language")}
            </label>
            <select
              ref={languageSelectRef}
              id="setting-language"
              className="select"
              value={settings.language}
              onChange={(e) => onChangeLanguage(e.target.value as AppLocale)}
            >
              {LOCALE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Theme Mode */}
          <div className="setting-row">
            <label className="setting-label" id="label-setting-theme">
              {t("settings.theme")}
            </label>
            <div
              id="setting-theme-group"
              className="tabs-list setting-control-seg"
              role="group"
              aria-labelledby="label-setting-theme"
            >
              {themeOptions.map((opt) => (
                <button
                  key={opt.mode}
                  type="button"
                  className="tab-trigger"
                  aria-pressed={settings.themeMode === opt.mode}
                  onClick={() => onChangeThemeMode(opt.mode)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Color Palette */}
          <div className="setting-row">
            <label className="setting-label" id="label-setting-accent">
              {t("settings.accent")}
            </label>
            <div
              id="setting-accent-group"
              className="swatch-group"
              role="group"
              aria-labelledby="label-setting-accent"
            >
              {ACCENT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="swatch-btn"
                  aria-pressed={settings.accent === opt.value}
                  onClick={() => onChangeAccent(opt.value)}
                >
                  <span
                    className="swatch-dot"
                    style={{ background: opt.swatch }}
                    aria-hidden="true"
                  />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Font Size */}
          <div className="setting-row">
            <label className="setting-label" htmlFor="setting-font-size">
              {t("settings.fontSize")}
            </label>
            <div className="setting-number-control">
              <div className="setting-number-input-wrap">
                <input
                  id="setting-font-size"
                  className="input setting-number-input"
                  type="number"
                  min={FONT_SIZE_MIN}
                  max={FONT_SIZE_MAX}
                  step={1}
                  inputMode="numeric"
                  aria-label={t("settings.fontSizeAria")}
                  value={fontSizeInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setFontSizeInput(raw);
                    if (raw.trim() === "") return;
                    const n = Number(raw);
                    if (
                      Number.isFinite(n) &&
                      n >= FONT_SIZE_MIN &&
                      n <= FONT_SIZE_MAX
                    ) {
                      onChangeFontSize(Math.round(n));
                    }
                  }}
                  onBlur={(e) => commitFontSize(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.currentTarget.blur();
                    }
                  }}
                />
                <span className="setting-number-unit" aria-hidden="true">
                  px
                </span>
              </div>
              <button
                id="btn-font-size-dec"
                className="btn btn-icon btn-outline"
                type="button"
                aria-label={t("settings.fontSizeDec")}
                title={t("settings.fontSizeDec")}
                disabled={settings.fontSize <= FONT_SIZE_MIN}
                onClick={() => commitFontSize(clampFontSize(settings.fontSize) - 1)}
              >
                −
              </button>
              <button
                id="btn-font-size-inc"
                className="btn btn-icon btn-outline"
                type="button"
                aria-label={t("settings.fontSizeInc")}
                title={t("settings.fontSizeInc")}
                disabled={settings.fontSize >= FONT_SIZE_MAX}
                onClick={() => commitFontSize(clampFontSize(settings.fontSize) + 1)}
              >
                +
              </button>
            </div>
          </div>

          {/* Default Startup Folder */}
          <div className="setting-row">
            <label className="setting-label" htmlFor="setting-default-folder">
              {t("settings.defaultFolder")}
            </label>
            <div className="setting-folder-control">
              <input
                id="setting-default-folder"
                type="text"
                readOnly
                className="input setting-folder-input"
                value={settings.defaultFolderPath}
                placeholder={t("settings.defaultFolderAuto")}
                title={settings.defaultFolderPath || t("settings.defaultFolderAuto")}
              />
              <button
                type="button"
                className="btn btn-icon btn-outline"
                aria-label={t("settings.browseFolder")}
                title={t("settings.browseFolder")}
                onClick={onPickDefaultFolder}
              >
                <FolderIcon />
              </button>
              <button
                id="btn-set-current-default"
                type="button"
                className="btn btn-outline"
                disabled={!currentPath}
                title={t("settings.setCurrentTitle")}
                onClick={onSetCurrentDefaultFolder}
              >
                {t("settings.setCurrent")}
              </button>
            </div>
          </div>

          {/* Icon Theme */}
          <div className="setting-row">
            <label className="setting-label" id="label-setting-icons">
              {t("settings.iconTheme")}
            </label>
            <div
              id="setting-icon-group"
              className="icon-theme-grid"
              role="group"
              aria-labelledby="label-setting-icons"
            >
              <button
                type="button"
                className="icon-theme-card"
                aria-pressed={settings.iconTheme === "outline"}
                onClick={() => onChangeIconTheme("outline")}
              >
                <span className="icon-theme-sample" aria-hidden="true">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                  </svg>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                  </svg>
                </span>
                <span>{t("settings.iconOutline")}</span>
              </button>

              <button
                type="button"
                className="icon-theme-card"
                aria-pressed={settings.iconTheme === "duotone"}
                onClick={() => onChangeIconTheme("duotone")}
              >
                <span className="icon-theme-sample" aria-hidden="true">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    fillOpacity="0.18"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                  </svg>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    fillOpacity="0.14"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                  </svg>
                </span>
                <span>{t("settings.iconDuotone")}</span>
              </button>

              <button
                type="button"
                className="icon-theme-card"
                aria-pressed={settings.iconTheme === "filled"}
                onClick={() => onChangeIconTheme("filled")}
              >
                <span className="icon-theme-sample" aria-hidden="true">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    stroke="none"
                  >
                    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                  </svg>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    stroke="none"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  </svg>
                </span>
                <span>{t("settings.iconFilled")}</span>
              </button>

              <button
                type="button"
                className="icon-theme-card"
                aria-pressed={settings.iconTheme === "badge"}
                onClick={() => onChangeIconTheme("badge")}
              >
                <span className="icon-theme-sample" aria-hidden="true">
                  <span className="ext-chip is-dir">DIR</span>
                  <span className="ext-chip">PNG</span>
                </span>
                <span>{t("settings.iconBadge")}</span>
              </button>
            </div>
          </div>

          </div>

          <div className="dialog-col dialog-col-plugins">
          {/* Preview Plugins */}
          <div className="setting-row setting-row-stack">
            <label className="setting-label" id="label-setting-plugins">
              {t("settings.plugins")}
            </label>
            <div
              id="setting-plugin-list"
              className="plugin-list"
              role="group"
              aria-labelledby="label-setting-plugins"
            >
              {plugins.length === 0 ? (
                <div className="plugin-empty">{t("plugins.empty")}</div>
              ) : (
                <>
                  {/* Default locked plugins (Hex, Text) */}
                  {groupedPlugins.locked.map((plugin) => {
                    const nameKey = BUILTIN_PLUGIN_NAME_KEYS[plugin.id];
                    const displayName = nameKey ? t(nameKey) : plugin.name;
                    const extBadge = formatPluginExtBadge(plugin);

                    return (
                      <div key={plugin.id} className="plugin-item">
                        <div className="plugin-item-info">
                          <span className="plugin-item-icon" aria-hidden="true">
                            <PluginTabIcon icon={plugin.icon} />
                          </span>
                          <span className="plugin-item-name" title={displayName}>
                            {displayName}
                          </span>
                          <span className="plugin-item-tags">
                            <span className="badge badge-mono">{extBadge}</span>
                            <span className="badge badge-outline plugin-lock-badge">
                              <LockIcon />
                              <span>{t("plugins.defaultBadge")}</span>
                            </span>
                          </span>
                        </div>

                        <button
                          type="button"
                          className="switch"
                          role="switch"
                          aria-checked={true}
                          aria-label={t("plugins.toggleAria", { name: displayName })}
                          disabled={true}
                          title={t("plugins.lockedHint")}
                        >
                          <span className="switch-thumb" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}

                  {/* Collapsible Image Preview Group */}
                  {groupedPlugins.imageFormats.length > 0 && (() => {
                    const formats = groupedPlugins.imageFormats.map((fmt) => ({
                      ...fmt,
                      enabled: fmt.presentIds.some((id) => settings.plugins[id] !== false),
                    }));
                    const enabledCount = formats.filter((f) => f.enabled).length;
                    const anyEnabled = enabledCount > 0;
                    const allImageIds = formats.flatMap((f) => f.presentIds);

                    return (
                      <div
                        className={`plugin-group${imageGroupOpen ? " is-open" : ""}${
                          anyEnabled ? "" : " is-off"
                        }`}
                      >
                        <div className="plugin-group-header">
                          <button
                            type="button"
                            className="plugin-group-trigger"
                            aria-expanded={imageGroupOpen}
                            aria-label={t("plugins.groupExpandAria")}
                            onClick={() => setImageGroupOpen((prev) => !prev)}
                          >
                            <span className="plugin-group-chevron" aria-hidden="true">
                              <ChevronRightIcon />
                            </span>
                            <span className="plugin-item-icon" aria-hidden="true">
                              <ImageIcon />
                            </span>
                            <span className="plugin-item-name">
                              {t("plugins.imageGroup")}
                            </span>
                            <span className="plugin-item-tags">
                              <span className="badge badge-mono">
                                {enabledCount}/{formats.length}
                              </span>
                            </span>
                          </button>

                          <button
                            type="button"
                            className="switch"
                            role="switch"
                            aria-checked={anyEnabled}
                            aria-label={t("plugins.groupToggleAria")}
                            onClick={() => onTogglePlugins(allImageIds, !anyEnabled)}
                          >
                            <span className="switch-thumb" aria-hidden="true" />
                          </button>
                        </div>

                        {imageGroupOpen && (
                          <div className="plugin-group-body">
                            <div className="plugin-sub-grid">
                              {formats.map((fmt) => {
                                const subName = t(fmt.nameKey);
                                return (
                                  <div
                                    key={fmt.key}
                                    className={`plugin-sub-item${fmt.enabled ? "" : " is-off"}`}
                                  >
                                    <span className="plugin-sub-left">
                                      <span className="plugin-sub-name">{subName}</span>
                                      <span className="badge badge-mono badge-outline">
                                        {fmt.extBadge}
                                      </span>
                                    </span>

                                    <button
                                      type="button"
                                      className="switch switch-sm"
                                      role="switch"
                                      aria-checked={fmt.enabled}
                                      aria-label={t("plugins.toggleAria", { name: subName })}
                                      onClick={() =>
                                        onTogglePlugins(fmt.presentIds, !fmt.enabled)
                                      }
                                    >
                                      <span className="switch-thumb" aria-hidden="true" />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Collapsible Office Preview Group */}
                  {groupedPlugins.officeFormats.length > 0 && (() => {
                    const formats = groupedPlugins.officeFormats.map((fmt) => ({
                      ...fmt,
                      enabled: fmt.presentIds.some((id) => settings.plugins[id] !== false),
                    }));
                    const enabledCount = formats.filter((f) => f.enabled).length;
                    const anyEnabled = enabledCount > 0;
                    const allOfficeIds = formats.flatMap((f) => f.presentIds);

                    return (
                      <div
                        className={`plugin-group${officeGroupOpen ? " is-open" : ""}${
                          anyEnabled ? "" : " is-off"
                        }`}
                      >
                        <div className="plugin-group-header">
                          <button
                            type="button"
                            className="plugin-group-trigger"
                            aria-expanded={officeGroupOpen}
                            aria-label={t("plugins.officeGroupExpandAria")}
                            onClick={() => setOfficeGroupOpen((prev) => !prev)}
                          >
                            <span className="plugin-group-chevron" aria-hidden="true">
                              <ChevronRightIcon />
                            </span>
                            <span className="plugin-item-icon" aria-hidden="true">
                              <SlidesIcon />
                            </span>
                            <span className="plugin-item-name">
                              {t("plugins.officeGroup")}
                            </span>
                            <span className="plugin-item-tags">
                              <span className="badge badge-mono">
                                {enabledCount}/{formats.length}
                              </span>
                            </span>
                          </button>

                          <button
                            type="button"
                            className="switch"
                            role="switch"
                            aria-checked={anyEnabled}
                            aria-label={t("plugins.officeGroupToggleAria")}
                            onClick={() => onTogglePlugins(allOfficeIds, !anyEnabled)}
                          >
                            <span className="switch-thumb" aria-hidden="true" />
                          </button>
                        </div>

                        {officeGroupOpen && (
                          <div className="plugin-group-body">
                            <div className="plugin-sub-grid">
                              {formats.map((fmt) => {
                                const subName = t(fmt.nameKey);
                                return (
                                  <div
                                    key={fmt.key}
                                    className={`plugin-sub-item${fmt.enabled ? "" : " is-off"}`}
                                  >
                                    <span className="plugin-sub-left">
                                      <span className="plugin-sub-name">{subName}</span>
                                      <span className="badge badge-mono badge-outline">
                                        {fmt.extBadge}
                                      </span>
                                    </span>

                                    <button
                                      type="button"
                                      className="switch switch-sm"
                                      role="switch"
                                      aria-checked={fmt.enabled}
                                      aria-label={t("plugins.toggleAria", { name: subName })}
                                      onClick={() =>
                                        onTogglePlugins(fmt.presentIds, !fmt.enabled)
                                      }
                                    >
                                      <span className="switch-thumb" aria-hidden="true" />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Single-row Document Preview Plugins */}
                  {groupedPlugins.singleGroups.map((grp) => {
                    const enabled = grp.presentIds.some(
                      (id) => settings.plugins[id] !== false
                    );
                    const displayName = t(grp.nameKey);
                    const iconName =
                      grp.key === "pdf"
                        ? "pdf"
                        : grp.key === "md"
                        ? "markdown"
                        : grp.key === "csv"
                        ? "table"
                        : "archive";
                    return (
                      <div
                        key={grp.key}
                        className={`plugin-item${enabled ? "" : " is-off"}`}
                      >
                        <div className="plugin-item-info">
                          <span className="plugin-item-icon" aria-hidden="true">
                            <PluginTabIcon icon={iconName} />
                          </span>
                          <span className="plugin-item-name" title={displayName}>
                            {displayName}
                          </span>
                          <span className="plugin-item-tags">
                            <span className="badge badge-mono">{grp.extBadge}</span>
                          </span>
                        </div>

                        <button
                          type="button"
                          className="switch"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={t("plugins.toggleAria", { name: displayName })}
                          onClick={() => onTogglePlugins(grp.presentIds, !enabled)}
                        >
                          <span className="switch-thumb" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}

                  {/* Other / User-installed plugins */}
                  {groupedPlugins.others.map((plugin) => {
                    const enabled = settings.plugins[plugin.id] !== false;
                    const nameKey = BUILTIN_PLUGIN_NAME_KEYS[plugin.id];
                    const displayName = nameKey ? t(nameKey) : plugin.name;
                    const extBadge = formatPluginExtBadge(plugin);

                    return (
                      <div
                        key={plugin.id}
                        className={`plugin-item${enabled ? "" : " is-off"}`}
                      >
                        <div className="plugin-item-info">
                          <span className="plugin-item-icon" aria-hidden="true">
                            <PluginTabIcon icon={plugin.icon} />
                          </span>
                          <span className="plugin-item-name" title={displayName}>
                            {displayName}
                          </span>
                          <span className="plugin-item-tags">
                            <span className="badge badge-mono">{extBadge}</span>
                          </span>
                        </div>

                        <button
                          type="button"
                          className="switch"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={t("plugins.toggleAria", { name: displayName })}
                          onClick={() => onTogglePlugins([plugin.id], !enabled)}
                        >
                          <span className="switch-thumb" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
          </div>
        </div>

        <div className="dialog-footer">
          <button
            id="btn-settings-reset"
            className="btn"
            type="button"
            onClick={onReset}
          >
            {t("settings.reset")}
          </button>
          <button
            id="btn-settings-done"
            className="btn btn-primary"
            type="button"
            onClick={onClose}
          >
            {t("settings.done")}
          </button>
        </div>
      </div>
    </div>
  );
}
