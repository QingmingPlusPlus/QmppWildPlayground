import type React from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckIcon, ChevronRightIcon } from "./Icons";

export interface ContextMenuItem {
  type?: "item";
  id: string;
  label: string;
  icon?: React.ReactNode;
  shortcut?: string;
  destructive?: boolean;
  disabled?: boolean;
  checked?: boolean;
  keepOpen?: boolean;
  submenu?: ContextMenuEntry[];
  onSelect?: () => void;
}

export interface ContextMenuSeparator {
  type: "sep";
  id: string;
}

export interface ContextMenuLabel {
  type: "label";
  id: string;
  label: string;
}

export type ContextMenuEntry =
  | ContextMenuItem
  | ContextMenuSeparator
  | ContextMenuLabel;

export interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuEntry[];
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

function isSeparator(entry: ContextMenuEntry): entry is ContextMenuSeparator {
  return entry.type === "sep";
}

function isLabel(entry: ContextMenuEntry): entry is ContextMenuLabel {
  return entry.type === "label";
}

function getEnabledButtons(menuEl: HTMLElement): HTMLButtonElement[] {
  const buttons: HTMLButtonElement[] = [];
  for (const child of Array.from(menuEl.children)) {
    if (child.tagName === "BUTTON") {
      const role = child.getAttribute("role");
      const button = child as HTMLButtonElement;
      if (
        (role === "menuitem" || role === "menuitemcheckbox") &&
        !button.disabled
      ) {
        buttons.push(button);
      }
    } else if (child.classList.contains("menu-sub-wrap")) {
      const button = child.querySelector<HTMLButtonElement>(":scope > button");
      if (button && !button.disabled) {
        buttons.push(button);
      }
    }
  }
  return buttons;
}

export function ContextMenu({ menu, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: 8,
    top: 8,
  });
  const [openSubId, setOpenSubId] = useState<string | null>(null);
  const [subMenuPos, setSubMenuPos] = useState<{
    flipLeft: boolean;
    top: number;
  }>({ flipLeft: false, top: -4 });
  const openSubIdRef = useRef<string | null>(null);
  openSubIdRef.current = openSubId;

  const menuOpen = menu !== null;

  useEffect(() => {
    if (!menu) {
      setOpenSubId(null);
      setSubMenuPos({ flipLeft: false, top: -4 });
    }
  }, [menu]);

  useLayoutEffect(() => {
    if (!menu) return;
    const container = menuRef.current;
    if (!container) return;
    if (container.contains(document.activeElement)) return;
    const firstEnabled = container.querySelector<HTMLButtonElement>(
      ':scope > button[role="menuitem"]:not(:disabled), :scope > button[role="menuitemcheckbox"]:not(:disabled), :scope > .menu-sub-wrap > button:not(:disabled)'
    );
    if (firstEnabled) {
      firstEnabled.focus({ preventScroll: true });
    } else {
      container.focus({ preventScroll: true });
    }
  }, [menu]);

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
    setPos((prev) =>
      prev.left === left && prev.top === top ? prev : { left, top }
    );
  }, [menu]);

  useLayoutEffect(() => {
    if (!openSubId || !menuRef.current) return;
    const sub = menuRef.current.querySelector<HTMLElement>(
      ".context-submenu.is-open"
    );
    if (!sub) return;
    const rect = sub.getBoundingClientRect();
    const flipLeft = rect.right > window.innerWidth - 8;
    let top = -4;
    if (rect.bottom > window.innerHeight - 8) {
      const shift = Math.min(
        rect.bottom - window.innerHeight + 12,
        Math.max(0, rect.top - 8)
      );
      top = -4 - shift;
    }
    setSubMenuPos((prev) =>
      prev.flipLeft === flipLeft && prev.top === top ? prev : { flipLeft, top }
    );
  }, [openSubId, menu]);

  useEffect(() => {
    if (!menu) return;

    const frameId = requestAnimationFrame(() => {
      const container = menuRef.current;
      if (!container) return;
      const firstEnabled = container.querySelector<HTMLButtonElement>(
        ':scope > button[role="menuitem"]:not(:disabled), :scope > button[role="menuitemcheckbox"]:not(:disabled), :scope > .menu-sub-wrap > button:not(:disabled)'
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
      const container = menuRef.current;
      if (!container) return;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        const currentSub = openSubIdRef.current;
        if (currentSub) {
          setOpenSubId(null);
          const trigger = Array.from(
            container.querySelectorAll<HTMLButtonElement>("[data-sub-id]")
          ).find((btn) => btn.dataset.subId === currentSub);
          trigger?.focus({ preventScroll: true });
        } else {
          onClose();
        }
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      if (!active || !container.contains(active)) return;

      if (e.key === "ArrowRight") {
        if (active.dataset.subId) {
          e.preventDefault();
          const subId = active.dataset.subId;
          setOpenSubId(subId);
          requestAnimationFrame(() => {
            const sub = menuRef.current?.querySelector<HTMLElement>(
              ".context-submenu.is-open"
            );
            const first = sub?.querySelector<HTMLButtonElement>(
              'button[role^="menuitem"]:not(:disabled)'
            );
            first?.focus({ preventScroll: true });
          });
        }
        return;
      }

      if (e.key === "ArrowLeft") {
        const subEl = active.closest<HTMLElement>(".context-submenu");
        if (subEl) {
          e.preventDefault();
          const wrap = subEl.closest<HTMLElement>(".menu-sub-wrap");
          const trigger = wrap?.querySelector<HTMLButtonElement>(
            ":scope > button"
          );
          setOpenSubId(null);
          trigger?.focus({ preventScroll: true });
        }
        return;
      }

      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "Home" ||
        e.key === "End"
      ) {
        const subEl = active.closest<HTMLElement>(".context-submenu.is-open");
        const activeMenu = subEl ?? container;
        const buttons = getEnabledButtons(activeMenu);
        if (buttons.length === 0) return;
        e.preventDefault();
        const curIdx = buttons.indexOf(active as HTMLButtonElement);
        let nextIdx = 0;
        if (e.key === "ArrowDown") {
          nextIdx = curIdx >= 0 ? (curIdx + 1) % buttons.length : 0;
        } else if (e.key === "ArrowUp") {
          nextIdx =
            curIdx >= 0
              ? (curIdx - 1 + buttons.length) % buttons.length
              : buttons.length - 1;
        } else if (e.key === "Home") {
          nextIdx = 0;
        } else {
          nextIdx = buttons.length - 1;
        }
        buttons[nextIdx].focus({ preventScroll: true });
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
  }, [menuOpen, onClose]);

  if (!menu) return null;

  const renderItemButton = (entry: ContextMenuItem) => {
    const role = entry.checked !== undefined ? "menuitemcheckbox" : "menuitem";
    return (
      <button
        key={entry.id}
        type="button"
        className={`menu-item${entry.destructive ? " is-destructive" : ""}`}
        role={role}
        aria-checked={
          entry.checked !== undefined ? Boolean(entry.checked) : undefined
        }
        disabled={entry.disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!entry.keepOpen) onClose();
          entry.onSelect?.();
        }}
      >
        <span className="menu-item-left">
          {entry.checked !== undefined ? (
            <span className="menu-check" aria-hidden="true">
              {entry.checked ? <CheckIcon /> : null}
            </span>
          ) : (
            entry.icon ?? null
          )}
          <span>{entry.label}</span>
        </span>
        {entry.shortcut ? (
          <span className="menu-shortcut">{entry.shortcut}</span>
        ) : null}
      </button>
    );
  };

  const renderSimpleEntry = (entry: ContextMenuEntry) => {
    if (isSeparator(entry)) {
      return <div key={entry.id} className="menu-sep" role="separator" />;
    }
    if (isLabel(entry)) {
      return (
        <div key={entry.id} className="menu-label">
          {entry.label}
        </div>
      );
    }
    return renderItemButton(entry);
  };

  const renderRootEntry = (entry: ContextMenuEntry) => {
    if (isSeparator(entry)) {
      return <div key={entry.id} className="menu-sep" role="separator" />;
    }
    if (isLabel(entry)) {
      return (
        <div key={entry.id} className="menu-label">
          {entry.label}
        </div>
      );
    }

    if (entry.submenu) {
      const isSubOpen = openSubId === entry.id;
      return (
        <div
          key={entry.id}
          className="menu-sub-wrap"
          onMouseEnter={() => {
            if (!entry.disabled) setOpenSubId(entry.id);
          }}
          onMouseLeave={() => {
            setOpenSubId((prev) => (prev === entry.id ? null : prev));
          }}
        >
          <button
            type="button"
            className={`menu-item${isSubOpen ? " is-sub-open" : ""}`}
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={isSubOpen}
            disabled={entry.disabled}
            data-sub-id={entry.id}
            onClick={(e) => {
              e.stopPropagation();
              setOpenSubId((prev) => (prev === entry.id ? null : entry.id));
            }}
          >
            <span className="menu-item-left">
              {entry.icon ?? null}
              <span>{entry.label}</span>
            </span>
            <span className="menu-chevron">
              <ChevronRightIcon />
            </span>
          </button>
          {isSubOpen ? (
            <div
              className={`context-submenu is-open${subMenuPos.flipLeft ? " is-flip-left" : ""}`}
              role="menu"
              style={{ top: subMenuPos.top }}
            >
              {entry.submenu.map(renderSimpleEntry)}
            </div>
          ) : null}
        </div>
      );
    }

    return renderItemButton(entry);
  };

  return (
    <div
      ref={menuRef}
      className="context-menu is-open"
      role="menu"
      tabIndex={-1}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map(renderRootEntry)}
    </div>
  );
}
