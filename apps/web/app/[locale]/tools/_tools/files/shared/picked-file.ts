export interface PickedFile {
  file: File;
  path: string;
}

export interface PickedTree {
  emptyFolders: string[];
  files: PickedFile[];
}

export function toPickedFiles(files: readonly File[]): PickedFile[] {
  return files.map(function pickFile(file) {
    return { file, path: file.webkitRelativePath || file.name };
  });
}
