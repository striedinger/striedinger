import type { PickedFile, PickedTree } from "./picked-file";

import { processBatch } from "../../../../../../lib/batch";

export function readDroppedItems<DataTransferType extends DataTransfer>(
  dataTransfer: Readonly<DataTransferType>,
): Promise<PickedTree> {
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
  for await (const entry of processBatch(entries)) {
    await visitEntry(entry, entry.name, tree);
  }
  return tree;
}

async function visitEntry<TreeType extends PickedTree>(
  entry: FileSystemEntry,
  path: string,
  tree: Readonly<TreeType>,
) {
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
  for await (const child of processBatch(children)) {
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

function readDirectory(entry: FileSystemDirectoryEntry) {
  const reader = entry.createReader();
  return new Promise<FileSystemEntry[]>(function collectEntries(resolve, reject) {
    const children: FileSystemEntry[] = [];
    function addBatch(batch: readonly Readonly<FileSystemEntry>[]) {
      if (batch.length === 0) {
        resolve(children);
        return;
      }
      children.push(...batch);
      reader.readEntries(addBatch, reject);
    }
    reader.readEntries(addBatch, reject);
  });
}
