import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "File Inspector": "文件检查器",
  "Type, signature, metadata, and a hex view of any file":
    "任意文件的类型、签名、元数据和十六进制视图",
  "ZIP Tool": "ZIP 工具",
  "Browse and extract ZIP files, or bundle files into one": "浏览和解压 ZIP 文件，或将多个文件打包",
  "Folder Analyzer": "文件夹分析器",
  "See what takes up space in a folder and count files by type":
    "查看文件夹中占用空间的内容，并按类型统计文件",
  "Batch Rename": "批量重命名",
  "Rename many files with patterns and download them as a ZIP":
    "用模式重命名多个文件，并打包为 ZIP 下载",
  "Duplicate Finder": "重复文件查找",
  "Find identical files by content and compare two files": "按内容查找相同文件并比较两个文件",
};
