import type { DirRootInfo } from "../types/fs";
import { BrandIcon, FolderSwitchIcon } from "./Icons";

interface AppHeaderProps {
  rootDir: DirRootInfo | null;
  onChangeRootDir: () => void;
}

export function AppHeader({ rootDir, onChangeRootDir }: AppHeaderProps) {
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
          aria-label="设置根工作目录"
          title={rootDir ? `根工作目录: ${rootDir.path}` : "设置根工作目录"}
        >
          <FolderSwitchIcon />
          <span className="root-dir-path">
            {rootDir ? rootDir.path : "选择根工作目录"}
          </span>
        </button>
      </div>
    </header>
  );
}
