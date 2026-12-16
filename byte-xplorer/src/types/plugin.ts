export interface PluginMatch {
  extensions: string[];
  magicHex: string[];
  text?: boolean;
  fallback: boolean;
}

export interface PluginDescriptor {
  id: string;
  name: string;
  version: string;
  priority: number;
  icon: string | null;
  match: PluginMatch;
  entryUrl: string;
  styleUrl: string | null;
  source: "builtin" | "user" | string;
}

export interface PreviewFileHandle {
  path: string;
  name: string;
  ext: string;
  size: number;
  magicLabel: string;
  readSlice(offset: number, length: number): Promise<Uint8Array>;
}

export type PreviewLocale = "en" | "zh-CN" | "zh-TW";

export interface PreviewThemeState {
  mode: "light" | "dark";
  accent: string;
  onChange(cb: (theme: { mode: "light" | "dark"; accent: string }) => void): () => void;
}

export interface PreviewLocaleState {
  current: PreviewLocale;
  onChange(cb: (locale: PreviewLocale) => void): () => void;
}

export interface PreviewPluginContext {
  file: PreviewFileHandle;
  actions: {
    openViewer(viewerId: string, payload?: unknown): void;
    showToast(message: string): void;
  };
  theme: PreviewThemeState;
  locale?: PreviewLocaleState;
  payload?: unknown;
}

export interface PreviewPluginModule {
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void;
}
