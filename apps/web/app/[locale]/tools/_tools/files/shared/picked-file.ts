export interface PickedFile {
  readonly file: File;
  readonly path: string;
}

export interface PickedTree {
  readonly emptyFolders: string[];
  readonly files: PickedFile[];
}

export function toPickedFiles(files: readonly File[]): PickedFile[] {
  return files.map(function pickFile(file) {
    return { file, path: file.webkitRelativePath || file.name };
  });
}
