/** A file together with its path relative to the folder it was picked or dropped from. */
export interface PickedFile {
  file: File;
  path: string;
}

/** The files a drop or folder pick produced, with folders that contained nothing. */
export interface PickedTree {
  emptyFolders: string[];
  files: PickedFile[];
}

/** Keeps the relative path a folder picker reports, falling back to the file name. */
export function toPickedFiles(files: readonly File[]): PickedFile[] {
  return files.map(function pickFile(file) {
    return { file, path: file.webkitRelativePath || file.name };
  });
}
