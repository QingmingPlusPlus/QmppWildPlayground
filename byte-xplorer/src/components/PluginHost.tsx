import { useEffect, useRef, useState } from "react";
import { loadPluginModule } from "../services/pluginLoader";
import { readFileSlice } from "../services/tauriApi";
import type { FileMeta } from "../types/fs";
import type { PluginDescriptor, PreviewPluginContext } from "../types/plugin";

interface PluginHostProps {
  plugin: PluginDescriptor;
  fileMeta: FileMeta;
  payload?: unknown;
  onOpenViewer: (viewerId: string, payload?: unknown) => void;
  onShowToast: (message: string) => void;
}

export function PluginHost({
  plugin,
  fileMeta,
  payload,
  onOpenViewer,
  onShowToast,
}: PluginHostProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const actionsRef = useRef({ openViewer: onOpenViewer, showToast: onShowToast });
  actionsRef.current = { openViewer: onOpenViewer, showToast: onShowToast };

  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const hostEl = hostRef.current;
    if (!hostEl) return;

    let cancelled = false;
    let unmountPlugin: (() => void) | null = null;
    let removeThemeListener: (() => void) | null = null;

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

    const mediaQuery = window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

    const getMode = (): "light" | "dark" =>
      mediaQuery && mediaQuery.matches ? "dark" : "light";

    const listeners = new Set<(theme: { mode: "light" | "dark"; accent: string }) => void>();
    const onMqChange = () => {
      const next = { mode: getMode(), accent: "zinc" };
      listeners.forEach((cb) => cb(next));
    };
    if (mediaQuery?.addEventListener) {
      mediaQuery.addEventListener("change", onMqChange);
      removeThemeListener = () => mediaQuery.removeEventListener("change", onMqChange);
    }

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
        mode: getMode(),
        accent: "zinc",
        onChange(cb) {
          listeners.add(cb);
          return () => {
            listeners.delete(cb);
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
      if (removeThemeListener) removeThemeListener();
      listeners.clear();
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
        <span>插件「{plugin.name}」加载失败: {loadError}</span>
      </div>
    );
  }

  return <div ref={hostRef} className="preview-plugin-host" />;
}
