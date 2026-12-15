import type React from "react";
import { useI18n } from "../i18n";
import type { DirRootInfo } from "../types/fs";
import { BrandIcon, FolderSwitchIcon, SettingsIcon } from "./Icons";

interface AppHeaderProps {
  rootDir: DirRootInfo | null;
  onChangeRootDir: () => void;
  onOpenSettings: () => void;
  settingsButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

export function AppHeader({
  rootDir,
  onChangeRootDir,
  onOpenSettings,
  settingsButtonRef,
}: AppHeaderProps) {
  const { t } = useI18n();

  return (
    <header className="app-header">
      <div className="app-brand">
        <span className="app-brand-mark" aria-hidden="true">
          <BrandIcon />
        </span>
        <span>ByteXplorer</span>
      </div>

      <div className="app-header-actions">
        <button
          type="button"
          className="btn btn-outline root-dir-btn"
          onClick={onChangeRootDir}
          aria-label={t("header.rootDirAria")}
          title={
            rootDir
              ? t("header.rootDirTitle", { path: rootDir.path })
              : t("header.rootDirAria")
          }
        >
          <FolderSwitchIcon />
          <span className="root-dir-path">
            {rootDir ? rootDir.path : t("header.selectRootDir")}
          </span>
        </button>

        <button
          ref={settingsButtonRef}
          id="btn-settings"
          type="button"
          className="btn btn-icon btn-outline"
          onClick={onOpenSettings}
          aria-label={t("header.settings")}
          title={t("header.settings")}
          aria-haspopup="dialog"
          aria-controls="settings-dialog"
        >
          <SettingsIcon />
        </button>
      </div>
    </header>
  );
}
