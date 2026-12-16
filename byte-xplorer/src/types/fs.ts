export interface DirRootInfo {
  path: string;
  name: string;
}

export interface DriveInfo {
  path: string;
  name: string;
}

export type EntryKind = "folder" | "file";

export interface FsEntry {
  path: string;
  name: string;
  kind: EntryKind;
  size: number;
  ext: string;
  modifiedMs: number | null;
  magicLabel: string;
}

export interface TrashRecord {
  trashPath: string;
  originalPath: string;
  name: string;
  kind: EntryKind;
}

export interface FileMeta {
  path: string;
  name: string;
  ext: string;
  size: number;
  headerHex: string;
  magicLabel: string;
  isText: boolean;
}

export interface FolderSummary {
  path: string;
  name: string;
  fileCount: number;
  folderCount: number;
  directBytes: number;
}

export type SortColumn = "name" | "size" | "type" | "modified" | "magic";
export type SortDirection = "asc" | "desc";
