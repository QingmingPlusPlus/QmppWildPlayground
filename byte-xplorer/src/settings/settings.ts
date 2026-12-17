import {
  detectSystemLocale,
  isSupportedLocale,
  translate,
  type AppLocale,
} from "../i18n";
import { saveAppSettings, type StoredSettingsDto } from "../services/tauriApi";

export type ThemeMode = "system" | "light" | "dark";
export type AccentColor = "zinc" | "slate" | "blue" | "emerald" | "amber";
export type IconTheme = "outline" | "duotone" | "filled" | "badge";

export interface AppSettings {
  language: AppLocale;
  themeMode: ThemeMode;
  accent: AccentColor;
  fontSize: number;
  defaultFolderPath: string;
  iconTheme: IconTheme;
  plugins: Record<string, boolean>;
}

export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 24;
export const FONT_SIZE_DEFAULT = 13;

export function clampFontSize(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return FONT_SIZE_DEFAULT;
  return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(n)));
}

const THEME_MODES: readonly ThemeMode[] = ["system", "light", "dark"];
const ACCENT_COLORS: readonly AccentColor[] = [
  "zinc",
  "slate",
  "blue",
  "emerald",
  "amber",
];
const ICON_THEMES: readonly IconTheme[] = [
  "outline",
  "duotone",
  "filled",
  "badge",
];

export const ACCENT_OPTIONS: ReadonlyArray<{
  value: AccentColor;
  label: string;
  swatch: string;
}> = [
  { value: "zinc", label: "Zinc", swatch: "#18181b" },
  { value: "slate", label: "Slate", swatch: "#334155" },
  { value: "blue", label: "Blue", swatch: "#2563eb" },
  { value: "emerald", label: "Emerald", swatch: "#059669" },
  { value: "amber", label: "Amber", swatch: "#d97706" },
];

export function getDefaultSettings(): AppSettings {
  return {
    language: detectSystemLocale(),
    themeMode: "system",
    accent: "zinc",
    fontSize: FONT_SIZE_DEFAULT,
    defaultFolderPath: "",
    iconTheme: "outline",
    plugins: {},
  };
}

export function normalizeSettings(
  raw?: Partial<StoredSettingsDto> | null
): AppSettings {
  const defaults = getDefaultSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return defaults;
  }

  const language = isSupportedLocale(raw.language)
    ? raw.language
    : defaults.language;

  const themeMode =
    typeof raw.themeMode === "string" &&
    (THEME_MODES as readonly string[]).includes(raw.themeMode)
      ? (raw.themeMode as ThemeMode)
      : defaults.themeMode;

  const accent =
    typeof raw.accent === "string" &&
    (ACCENT_COLORS as readonly string[]).includes(raw.accent)
      ? (raw.accent as AccentColor)
      : defaults.accent;

  const iconTheme =
    typeof raw.iconTheme === "string" &&
    (ICON_THEMES as readonly string[]).includes(raw.iconTheme)
      ? (raw.iconTheme as IconTheme)
      : defaults.iconTheme;

  const fontSize = clampFontSize(raw.fontSize);

  const defaultFolderPath =
    typeof raw.defaultFolderPath === "string" ? raw.defaultFolderPath : "";

  const plugins: Record<string, boolean> = {};
  if (raw.plugins && typeof raw.plugins === "object" && !Array.isArray(raw.plugins)) {
    for (const [id, val] of Object.entries(raw.plugins as Record<string, unknown>)) {
      if (typeof val === "boolean") {
        plugins[id] = val;
      }
    }
  }

  return {
    language,
    themeMode,
    accent,
    fontSize,
    defaultFolderPath,
    iconTheme,
    plugins,
  };
}

let settingsWriteQueue: Promise<void> = Promise.resolve();

export function saveSettings(settings: AppSettings): Promise<void> {
  const snapshot: AppSettings = {
    ...settings,
    plugins: { ...settings.plugins },
  };
  const nextWrite = settingsWriteQueue
    .catch(() => undefined)
    .then(() => saveAppSettings(snapshot));
  settingsWriteQueue = nextWrite;
  return nextWrite;
}

export function resolveEffectiveTheme(
  themeMode: ThemeMode,
  systemDark?: boolean
): "light" | "dark" {
  if (themeMode === "light" || themeMode === "dark") {
    return themeMode;
  }
  if (typeof systemDark === "boolean") {
    return systemDark ? "dark" : "light";
  }
  const prefersDark =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  return prefersDark ? "dark" : "light";
}

export function applySettingsToDocument(
  settings: AppSettings,
  resolvedTheme: "light" | "dark"
): void {
  const root = document.documentElement;
  const fontSize = clampFontSize(settings.fontSize);
  root.setAttribute("data-theme", resolvedTheme);
  root.setAttribute("data-accent", settings.accent);
  root.setAttribute("data-icon-theme", settings.iconTheme);
  root.style.setProperty("--ui-font-size", `${fontSize}px`);
  root.style.setProperty("--ui-font-sm", `${Math.max(10, fontSize - 1)}px`);
  root.style.setProperty("--ui-font-xs", `${Math.max(9, fontSize - 2)}px`);
  root.lang = settings.language;
  document.title = translate(settings.language, "app.title");
}
