import {
  detectSystemLocale,
  isSupportedLocale,
  translate,
  type AppLocale,
} from "../i18n";

export type ThemeMode = "system" | "light" | "dark";
export type AccentColor = "zinc" | "slate" | "blue" | "emerald" | "amber";
export type IconTheme = "outline" | "duotone" | "filled" | "badge";

export interface AppSettings {
  language: AppLocale;
  themeMode: ThemeMode;
  accent: AccentColor;
  defaultFolderPath: string;
  iconTheme: IconTheme;
  plugins: Record<string, boolean>;
}

export const SETTINGS_STORAGE_KEY = "bytexplorer.settings.v1";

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
    defaultFolderPath: "",
    iconTheme: "outline",
    plugins: {},
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return defaults;
    }
    const obj = parsed as Record<string, unknown>;

    const language = isSupportedLocale(obj.language)
      ? obj.language
      : defaults.language;

    const themeMode =
      typeof obj.themeMode === "string" &&
      (THEME_MODES as readonly string[]).includes(obj.themeMode)
        ? (obj.themeMode as ThemeMode)
        : defaults.themeMode;

    const accent =
      typeof obj.accent === "string" &&
      (ACCENT_COLORS as readonly string[]).includes(obj.accent)
        ? (obj.accent as AccentColor)
        : defaults.accent;

    const iconTheme =
      typeof obj.iconTheme === "string" &&
      (ICON_THEMES as readonly string[]).includes(obj.iconTheme)
        ? (obj.iconTheme as IconTheme)
        : defaults.iconTheme;

    const defaultFolderPath =
      typeof obj.defaultFolderPath === "string" ? obj.defaultFolderPath : "";

    const plugins: Record<string, boolean> = {};
    if (obj.plugins && typeof obj.plugins === "object" && !Array.isArray(obj.plugins)) {
      for (const [id, val] of Object.entries(obj.plugins as Record<string, unknown>)) {
        if (typeof val === "boolean") {
          plugins[id] = val;
        }
      }
    }

    return {
      language,
      themeMode,
      accent,
      defaultFolderPath,
      iconTheme,
      plugins,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage restrictions
  }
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
  root.setAttribute("data-theme", resolvedTheme);
  root.setAttribute("data-accent", settings.accent);
  root.setAttribute("data-icon-theme", settings.iconTheme);
  root.lang = settings.language;
  document.title = translate(settings.language, "app.title");
}
