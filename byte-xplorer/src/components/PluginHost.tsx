import { useEffect, useRef, useState } from "react";
import { useI18n, type AppLocale } from "../i18n";
import { loadPluginModule } from "../services/pluginLoader";
import { readFileSlice } from "../services/tauriApi";
import type { FileMeta } from "../types/fs";
import type { PluginDescriptor, PreviewPluginContext } from "../types/plugin";

interface PluginHostProps {
  plugin: PluginDescriptor;
  fileMeta: FileMeta;
  resolvedTheme: "light" | "dark";
  accent: string;
  locale: AppLocale;
  payload?: unknown;
  onOpenViewer: (viewerId: string, payload?: unknown) => void;
  onShowToast: (message: string) => void;
}

export function PluginHost({
  plugin,
  fileMeta,
  resolvedTheme,
  accent,
  locale,
  payload,
  onOpenViewer,
  onShowToast,
}: PluginHostProps) {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const actionsRef = useRef({ openViewer: onOpenViewer, showToast: onShowToast });
  actionsRef.current = { openViewer: onOpenViewer, showToast: onShowToast };

  const themeRef = useRef({ mode: resolvedTheme, accent });
  const localeRef = useRef<AppLocale>(locale);
  const themeListenersRef = useRef(
    new Set<(theme: { mode: "light" | "dark"; accent: string }) => void>()
  );
  const localeListenersRef = useRef(new Set<(nextLocale: AppLocale) => void>());

  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (
      themeRef.current.mode === resolvedTheme &&
      themeRef.current.accent === accent
    ) {
      return;
    }
    const next = { mode: resolvedTheme, accent };
    themeRef.current = next;
    themeListenersRef.current.forEach((cb) => cb(next));
  }, [resolvedTheme, accent]);

  useEffect(() => {
    if (localeRef.current === locale) return;
    localeRef.current = locale;
    localeListenersRef.current.forEach((cb) => cb(locale));
  }, [locale]);

  useEffect(() => {
    const hostEl = hostRef.current;
    if (!hostEl) return;

    let cancelled = false;
    let unmountPlugin: (() => void) | null = null;

    setLoadError(null);

    const shadow = hostEl.shadowRoot ?? hostEl.attachShadow({ mode: "open" });
    shadow.innerHTML = "";

    if (plugin.styleUrl) {
      const styleLink = document.createElement("link");
      styleLink.rel = "stylesheet";
      styleLink.href = plugin.styleUrl;
      shadow.appendChild(styleLink);
    }

    const mountTarget = document.createElement("div");
    mountTarget.style.display = "flex";
    mountTarget.style.flexDirection = "column";
    mountTarget.style.flex = "1";
    mountTarget.style.minHeight = "0";
    mountTarget.style.height = "100%";
    shadow.appendChild(mountTarget);

    const themeListeners = themeListenersRef.current;
    const localeListeners = localeListenersRef.current;

    const ctx: PreviewPluginContext = {
      file: {
        path: fileMeta.path,
        name: fileMeta.name,
        ext: fileMeta.ext,
        size: fileMeta.size,
        magicLabel: fileMeta.magicLabel,
        readSlice(offset: number, length: number) {
          return readFileSlice(fileMeta.path, offset, length);
        },
      },
      actions: {
        openViewer(viewerId: string, nextPayload?: unknown) {
          actionsRef.current.openViewer(viewerId, nextPayload);
        },
        showToast(message: string) {
          actionsRef.current.showToast(message);
        },
      },
      theme: {
        mode: themeRef.current.mode,
        accent: themeRef.current.accent,
        onChange(cb) {
          themeListeners.add(cb);
          return () => {
            themeListeners.delete(cb);
          };
        },
      },
      locale: {
        current: localeRef.current,
        onChange(cb) {
          localeListeners.add(cb);
          return () => {
            localeListeners.delete(cb);
          };
        },
      },
      payload,
    };

    loadPluginModule(plugin.entryUrl)
      .then((mod) => {
        if (cancelled) return;
        const cleanup = mod.mount(mountTarget, ctx);
        if (cancelled) {
          if (typeof cleanup === "function") cleanup();
          return;
        }
        unmountPlugin = typeof cleanup === "function" ? cleanup : null;
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setLoadError(msg);
      });

    return () => {
      cancelled = true;
      themeListeners.clear();
      localeListeners.clear();
      if (unmountPlugin) {
        try {
          unmountPlugin();
        } catch {
          // Ignore plugin cleanup error on teardown
        }
      }
      shadow.innerHTML = "";
    };
  }, [plugin.id, plugin.entryUrl, plugin.styleUrl, fileMeta.path, fileMeta.size, payload]);

  if (loadError) {
    return (
      <div className="preview-empty">
        <span>{t("preview.pluginLoadError", { name: plugin.name, error: loadError })}</span>
      </div>
    );
  }

  return <div ref={hostRef} className="preview-plugin-host" />;
}
