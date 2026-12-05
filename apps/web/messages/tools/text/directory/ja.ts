import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Markdown Editor": "Markdown エディタ",
  "Write Markdown with a live, sanitized preview and export HTML":
    "サニタイズ済みのライブプレビューで Markdown を書き、HTML を書き出す",
  "Markdown Toolkit": "Markdown ツールキット",
  "Tables of contents, link lists, formatting, and HTML to Markdown":
    "目次、リンク一覧、書式整形、HTML から Markdown への変換",
  "Text Cleaner": "テキストクリーナー",
  "Trim, dedupe, sort, shuffle, number, and clean up lines":
    "行のトリム、重複削除、並べ替え、シャッフル、番号付け、整形",
  "Find and Replace": "検索と置換",
  "Replace text with plain or regex search": "通常検索または正規表現でテキストを置換",
  "Word Counter": "文字数カウンター",
  "Words, characters, sentences, reading time, and repeated words":
    "単語数、文字数、文数、読了時間、繰り返し語",
  "Text Extractor": "テキスト抽出",
  "Pull URLs, emails, hashtags, mentions, numbers, or phone numbers out of text":
    "テキストから URL、メール、ハッシュタグ、メンション、数値、電話番号を抽出",
  "Lorem Ipsum": "Lorem Ipsum",
  "Placeholder paragraphs, sentences, or words": "ダミーの段落、文、単語",
  "Case Converter": "大文字小文字変換",
  "UPPER, lower, Title, Sentence, camelCase, snake_case, slugs, and more":
    "大文字、小文字、タイトル、文頭、camelCase、snake_case、スラッグなど",
  "Fancy Text": "装飾テキスト",
  "Bold, italic, script, bubble, upside-down, and other Unicode styles":
    "太字、斜体、筆記体、丸囲み、上下逆さまなどの Unicode スタイル",
  "Text Redactor": "テキスト墨消し",
  "Black out emails, phone numbers, cards, and names": "メール、電話番号、カード番号、名前を黒塗り",
  "Whitespace Visualizer": "空白文字ビューア",
  "Reveal tabs, non-breaking spaces, and invisible characters":
    "タブ、ノーブレークスペース、不可視文字を表示",
};
