import type { PickedFile } from "../shared/picked-file";

import { categorizeExtension, getExtension, type FileCategory } from "../shared/file-categories";

export interface AnalyzedFile {
  readonly category: FileCategory;
  readonly extension: string;
  readonly lastModified: number;
  readonly name: string;
  readonly path: string;
  readonly size: number;
}

export interface FolderNode {
  fileCount: number;
  readonly files: AnalyzedFile[];
  readonly folders: FolderNode[];
  readonly name: string;
  readonly path: string;
  size: number;
}

export interface FolderAnalysis {
  readonly emptyFolders: readonly string[];
  readonly files: readonly AnalyzedFile[];
  readonly folderCount: number;
  readonly root: FolderNode;
}

export function analyzeFolder(
  picked: readonly PickedFile[],
  emptyFolders: readonly string[],
): FolderAnalysis {
  const root = createNode("", "");
  const nodes = new Map<string, FolderNode>([["", root]]);
  let folderCount = 0;

  function ensureFolder(path: string): FolderNode {
    const existing = nodes.get(path);
    if (existing) return existing;
    const slashIndex = path.lastIndexOf("/");
    const parent = ensureFolder(slashIndex === -1 ? "" : path.slice(0, slashIndex));
    const node = createNode(path.slice(slashIndex + 1), path);
    parent.folders.push(node);
    nodes.set(path, node);
    folderCount += 1;
    return node;
  }

  const files = picked.map(function analyzeFile({ file, path }) {
    const extension = getExtension(path);
    return {
      category: categorizeExtension(extension),
      extension,
      lastModified: file.lastModified,
      name: path.slice(path.lastIndexOf("/") + 1),
      path,
      size: file.size,
    };
  });

  for (const file of files) {
    const slashIndex = file.path.lastIndexOf("/");
    const folder = ensureFolder(slashIndex === -1 ? "" : file.path.slice(0, slashIndex));
    folder.files.push(file);
  }
  for (const path of emptyFolders) ensureFolder(path);
  sumFolder(root);

  const onlyFolder =
    root.files.length === 0 && root.folders.length === 1 ? root.folders[0] : undefined;
  return {
    emptyFolders: [...emptyFolders],
    files,
    folderCount: onlyFolder ? folderCount - 1 : folderCount,
    root: onlyFolder ?? root,
  };
}

function createNode(name: string, path: string): FolderNode {
  return { fileCount: 0, files: [], folders: [], name, path, size: 0 };
}

function sumFolder<NodeType extends FolderNode>(node: NodeType): NodeType {
  let size = 0;
  let fileCount = node.files.length;
  for (const file of node.files) size += file.size;
  for (const child of node.folders) {
    sumFolder(child);
    size += child.size;
    fileCount += child.fileCount;
  }
  node.size = size;
  node.fileCount = fileCount;
  return node;
}

export interface ExtensionSummary {
  readonly category: FileCategory;
  count: number;
  readonly extension: string;
  size: number;
}

export function summarizeByExtension(files: readonly AnalyzedFile[]): ExtensionSummary[] {
  const summaries = new Map<string, ExtensionSummary>();
  for (const file of files) {
    const summary = summaries.get(file.extension) ?? {
      category: file.category,
      count: 0,
      extension: file.extension,
      size: 0,
    };
    summary.count += 1;
    summary.size += file.size;
    summaries.set(file.extension, summary);
  }
  return [...summaries.values()].toSorted(compareBySize);
}

export interface CategorySummary {
  readonly category: FileCategory;
  count: number;
  size: number;
}

export function summarizeByCategory(files: readonly AnalyzedFile[]): CategorySummary[] {
  const summaries = new Map<FileCategory, CategorySummary>();
  for (const file of files) {
    const summary = summaries.get(file.category) ?? { category: file.category, count: 0, size: 0 };
    summary.count += 1;
    summary.size += file.size;
    summaries.set(file.category, summary);
  }
  return [...summaries.values()].toSorted(compareBySize);
}

export function findLargestFiles(files: readonly AnalyzedFile[], count: number): AnalyzedFile[] {
  const largest: AnalyzedFile[] = [];
  for (const file of files) {
    if (largest.length === count && file.size <= (largest.at(-1)?.size ?? 0)) continue;
    const index = largest.findIndex(function isSmaller(candidate) {
      return candidate.size < file.size;
    });
    largest.splice(index === -1 ? largest.length : index, 0, file);
    if (largest.length > count) largest.pop();
  }
  return largest;
}

function compareBySize(left: { readonly size: number }, right: { readonly size: number }) {
  return right.size - left.size;
}
