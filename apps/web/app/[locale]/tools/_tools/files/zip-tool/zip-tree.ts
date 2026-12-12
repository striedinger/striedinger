import type { ZipEntry } from "./read-zip-directory";

export interface ZipFolder {
  fileCount: number;
  readonly files: ZipEntry[];
  readonly folders: string[];
  readonly path: string;
  size: number;
}

export function buildZipTree(entries: readonly ZipEntry[]): ReadonlyMap<string, ZipFolder> {
  const folders = new Map<string, ZipFolder>();
  function ensureFolder(path: string): ZipFolder {
    let folder = folders.get(path);
    if (!folder) {
      folder = { fileCount: 0, files: [], folders: [], path, size: 0 };
      folders.set(path, folder);
      if (path !== "") {
        const parent = ensureFolder(getParentPath(path));
        parent.folders.push(path);
      }
    }
    return folder;
  }
  ensureFolder("");
  for (const entry of entries) {
    if (entry.unsafe) continue;
    if (entry.isDirectory) {
      ensureFolder(entry.path);
      continue;
    }
    const parentPath = getParentPath(entry.path);
    ensureFolder(parentPath).files.push(entry);
    for (
      let path: string | null = parentPath;
      path !== null;
      path = path === "" ? null : getParentPath(path)
    ) {
      const folder = ensureFolder(path);
      folder.fileCount += 1;
      folder.size += entry.size;
    }
  }
  return folders;
}

function getParentPath(path: string) {
  const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
  const slashIndex = trimmed.lastIndexOf("/");
  return slashIndex === -1 ? "" : trimmed.slice(0, slashIndex + 1);
}

export function getPathName(path: string) {
  const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
  return trimmed.slice(trimmed.lastIndexOf("/") + 1);
}

export function listFilesBelow(
  tree: ReadonlyMap<string, ZipFolder>,
  folderPath: string,
): ZipEntry[] {
  const folder = tree.get(folderPath);
  if (!folder) return [];
  return [
    ...folder.files,
    ...folder.folders.flatMap(function listChild(childPath) {
      return listFilesBelow(tree, childPath);
    }),
  ];
}
