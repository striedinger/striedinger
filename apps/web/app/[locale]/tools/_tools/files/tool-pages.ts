import type { ToolPageLoaders } from "../tool-page-types";

export const filesToolPages: ToolPageLoaders = {
  "file-inspector": function loadFileInspector() {
    return import("./file-inspector/file-inspector-page");
  },
  "zip-tool": function loadZipTool() {
    return import("./zip-tool/zip-tool-page");
  },
  "folder-analyzer": function loadFolderAnalyzer() {
    return import("./folder-analyzer/folder-analyzer-page");
  },
  "batch-rename": function loadBatchRename() {
    return import("./batch-rename/batch-rename-page");
  },
  "duplicate-files": function loadDuplicateFiles() {
    return import("./duplicate-files/duplicate-files-page");
  },
};
