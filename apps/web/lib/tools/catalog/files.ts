import type { ToolCatalogEntry } from "../tool-catalog-types";

export const filesTools = [
  {
    slug: "file-inspector",
    category: "files",
    name: "File Inspector",
    description: "Type, signature, metadata, and a hex view of any file",
    keywords: ["file type detector", "magic bytes", "hex viewer", "hex dump", "mime"],
    alsoIn: ["developer"],
    width: "wide",
  },
  {
    slug: "zip-tool",
    category: "files",
    name: "ZIP Tool",
    description: "Browse and extract ZIP files, or bundle files into one",
    keywords: [
      "unzip",
      "zip extractor",
      "zip browser",
      "zip creator",
      "create zip",
      "archive",
      "compress folder",
    ],
  },
  {
    slug: "folder-analyzer",
    category: "files",
    name: "Folder Analyzer",
    description: "See what takes up space in a folder and count files by type",
    keywords: ["file size analyzer", "folder inspector", "disk usage", "treemap"],
    width: "wide",
  },
  {
    slug: "batch-rename",
    category: "files",
    name: "Batch Rename",
    description: "Rename many files with patterns and download them as a ZIP",
    keywords: ["rename files", "bulk rename", "pattern"],
    width: "wide",
  },
  {
    slug: "duplicate-files",
    category: "files",
    name: "Duplicate Finder",
    description: "Find identical files by content and compare two files",
    keywords: ["duplicates", "file compare", "identical", "hash"],
  },
] as const satisfies readonly ToolCatalogEntry[];
