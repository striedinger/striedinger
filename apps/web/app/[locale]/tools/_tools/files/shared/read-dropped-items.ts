import type { PickedFile, PickedTree } from "./picked-file";

/**
 * Reads everything dropped onto the page, walking into dropped folders so files keep their
 * paths and empty folders are reported. The entries are taken synchronously, because the
 * browser clears the drop's items once the event handler returns.
 */
export function readDroppedItems(dataTransfer: DataTransfer): Promise<PickedTree> {
  const entries: FileSystemEntry[] = [];
  const looseFiles: File[] = [];
  for (const item of Array.from(dataTransfer.items)) {
    if (item.kind !== "file") continue;
    const entry = item.webkitGetAsEntry();
    if (entry) entries.push(entry);
    else {
      const file = item.getAsFile();
      if (file) looseFiles.push(file);
    }
  }
  if (entries.length === 0) {
    const files = looseFiles.length > 0 ? looseFiles : Array.from(dataTransfer.files);
    return Promise.resolve({
      emptyFolders: [],
      files: files.map(function pickFile(file) {
        return { file, path: file.name };
      }),
    });
  }
  return readEntries(entries);
}

async function readEntries(entries: readonly FileSystemEntry[]): Promise<PickedTree> {
  const tree: PickedTree = { emptyFolders: [], files: [] };
  for (const entry of entries) {
    // oxlint-disable-next-line no-await-in-loop -- Folders are walked one at a time to keep the file order stable.
    await visitEntry(entry, entry.name, tree);
  }
  return tree;
}

async function visitEntry(entry: FileSystemEntry, path: string, tree: PickedTree) {
  if (isFileEntry(entry)) {
    const file = await readFileEntry(entry);
    tree.files.push({ file, path } satisfies PickedFile);
    return;
  }
  if (!isDirectoryEntry(entry)) return;
  const children = await readDirectory(entry);
  if (children.length === 0) {
    tree.emptyFolders.push(path);
    return;
  }
  for (const child of children) {
    // oxlint-disable-next-line no-await-in-loop -- Folders are walked one at a time to keep the file order stable.
    await visitEntry(child, `${path}/${child.name}`, tree);
  }
}

function isFileEntry(entry: FileSystemEntry): entry is FileSystemFileEntry {
  return entry.isFile;
}

function isDirectoryEntry(entry: FileSystemEntry): entry is FileSystemDirectoryEntry {
  return entry.isDirectory;
}

function readFileEntry(entry: FileSystemFileEntry) {
  return new Promise<File>(function readFile(resolve, reject) {
    entry.file(resolve, reject);
  });
}

async function readDirectory(entry: FileSystemDirectoryEntry) {
  const reader = entry.createReader();
  const children: FileSystemEntry[] = [];
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- A directory reader returns its entries in consecutive batches.
    const batch = await new Promise<FileSystemEntry[]>(function readBatch(resolve, reject) {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) return children;
    children.push(...batch);
  }
}
