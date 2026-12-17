import type { FileMeta } from "../types/fs";
import type { PluginDescriptor, PreviewPluginModule } from "../types/plugin";

const moduleCache = new Map<string, Promise<PreviewPluginModule>>();

export function isDefaultLockedPlugin(plugin: PluginDescriptor): boolean {
  return Boolean(plugin.match.fallback || plugin.match.text);
}

export function matchesMagicHex(headerHex: string, pattern: string): boolean {
  const normalized = pattern.replace(/\s+/g, "").toUpperCase();
  if (normalized.length === 0 || headerHex.length < normalized.length) {
    return false;
  }
  let hasConcreteNibble = false;
  for (let i = 0; i < normalized.length; i++) {
    const expected = normalized[i];
    if (expected === "?") continue;
    hasConcreteNibble = true;
    if (headerHex[i] !== expected) return false;
  }
  return hasConcreteNibble;
}

export function matchPluginsForFile(
  plugins: PluginDescriptor[],
  fileMeta: FileMeta
): PluginDescriptor[] {
  const ext = fileMeta.ext.toLowerCase();
  const headerHex = fileMeta.headerHex.replace(/\s+/g, "").toUpperCase();

  return plugins
    .filter((plugin) => {
      const m = plugin.match;
      if (m.fallback) return true;
      if (m.text && fileMeta.isText) return true;
      const extMatch =
        ext.length > 0 &&
        Array.isArray(m.extensions) &&
        m.extensions.some((e) => e.toLowerCase().replace(/^\./, "") === ext);
      const magicMatch =
        Array.isArray(m.magicHex) &&
        m.magicHex.some((sig) => matchesMagicHex(headerHex, sig));
      return extMatch || magicMatch;
    })
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
}

export function matchPluginsForFormat(
  plugins: PluginDescriptor[],
  format: string
): PluginDescriptor[] {
  if (format === "hex") {
    return plugins.filter((p) => p.match.fallback);
  }

  const matches = plugins.filter(
    (p) => p.id === format || p.id.startsWith(`${format}-`)
  );
  if (format === "svg" || format === "md" || format === "csv") {
    const textViewer = plugins.find((p) => p.id === "text-viewer");
    if (textViewer && !matches.includes(textViewer)) matches.push(textViewer);
  }
  const fallbacks = plugins.filter(
    (p) => p.match.fallback && !matches.includes(p)
  );
  return [...matches, ...fallbacks].sort(
    (a, b) => b.priority - a.priority || a.id.localeCompare(b.id)
  );
}

export function loadPluginModule(entryUrl: string): Promise<PreviewPluginModule> {
  const cached = moduleCache.get(entryUrl);
  if (cached) return cached;

  const promise = import(/* @vite-ignore */ entryUrl)
    .then((mod) => {
      const candidate = mod?.default as PreviewPluginModule | undefined;
      if (!candidate || typeof candidate.mount !== "function") {
        throw new Error(`Invalid plugin entry (missing default.mount()): ${entryUrl}`);
      }
      return candidate;
    })
    .catch((err) => {
      moduleCache.delete(entryUrl);
      throw err;
    });

  moduleCache.set(entryUrl, promise);
  return promise;
}
