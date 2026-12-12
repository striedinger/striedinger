import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "File Inspector": "ファイルインスペクタ",
  "Type, signature, metadata, and a hex view of any file":
    "あらゆるファイルの種類、シグネチャ、メタデータ、16 進表示",
  "ZIP Tool": "ZIP ツール",
  "Browse and extract ZIP files, or bundle files into one":
    "ZIP ファイルを閲覧・展開、または複数のファイルをまとめる",
  "Folder Analyzer": "フォルダアナライザ",
  "See what takes up space in a folder and count files by type":
    "フォルダ内で容量を占めるものを確認し、種類別にファイルを数える",
  "Batch Rename": "一括リネーム",
  "Rename many files with patterns and download them as a ZIP":
    "パターンで多数のファイル名を変更し、ZIP でダウンロード",
  "Duplicate Finder": "重複ファイル検索",
  "Find identical files by content and compare two files":
    "内容が同じファイルを探し、2 つのファイルを比較",
};
