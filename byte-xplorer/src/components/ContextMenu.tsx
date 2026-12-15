import type React from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface ContextMenuItem {
  type?: "item";
  id: string;
  label: string;
  icon?: React.ReactNode;
  shortcut?: string;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface ContextMenuSeparator {
  type: "sep";
  id: string;
}

export type ContextMenuEntry = ContextMenuItem | ContextMenuSeparator;

export interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuEntry[];
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

export function ContextMenu({ menu, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: 8,
    top: 8,
  });

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const left = Math.max(
      8,
      Math.min(menu.x, window.innerWidth - rect.width - 8)
    );
    const top = Math.max(
      8,
      Math.min(menu.y, window.innerHeight - rect.height - 8)
    );
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;

    const frameId = requestAnimationFrame(() => {
      const container = menuRef.current;
      if (!container) return;
      const firstEnabled = container.querySelector<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)'
      );
      if (firstEnabled) {
        firstEnabled.focus({ preventScroll: true });
      } else {
        container.focus({ preventScroll: true });
      }
    });

    const onMouseDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        onClose();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      const container = menuRef.current;
      if (!container) return;
      const items = Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          '[role="menuitem"]:not(:disabled)'
        )
      );
      if (items.length === 0) return;

      const active = document.activeElement as HTMLElement | null;
      const insideMenu = active ? container.contains(active) : false;
      if (!insideMenu && e.key !== "ArrowDown" && e.key !== "ArrowUp") return;

      const curIdx = items.indexOf(active as HTMLButtonElement);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextIdx = curIdx >= 0 ? (curIdx + 1) % items.length : 0;
        items[nextIdx].focus({ preventScroll: true });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prevIdx =
          curIdx >= 0 ? (curIdx - 1 + items.length) % items.length : items.length - 1;
        items[prevIdx].focus({ preventScroll: true });
      } else if (e.key === "Home") {
        e.preventDefault();
        items[0].focus({ preventScroll: true });
      } else if (e.key === "End") {
        e.preventDefault();
        items[items.length - 1].focus({ preventScroll: true });
      }
    };

    const handleWindowDismiss = () => onClose();

    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", handleWindowDismiss);
    window.addEventListener("blur", handleWindowDismiss);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", handleWindowDismiss);
      window.removeEventListener("blur", handleWindowDismiss);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  return (
    <div
      ref={menuRef}
      className="context-menu is-open"
      role="menu"
      tabIndex={-1}
      style={{ left: pos.left, top: pos.top }}
    >
      {menu.items.map((entry) => {
        if (entry.type === "sep") {
          return <div key={entry.id} className="menu-sep" role="separator" />;
        }

        return (
          <button
            key={entry.id}
            type="button"
            className={`menu-item${entry.destructive ? " is-destructive" : ""}`}
            role="menuitem"
            disabled={entry.disabled}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              entry.onSelect();
            }}
          >
            <span className="menu-item-left">
              {entry.icon ?? null}
              <span>{entry.label}</span>
            </span>
            {entry.shortcut ? (
              <span className="menu-shortcut">{entry.shortcut}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
