import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Markdown Editor": "Markdown 编辑器",
  "Write Markdown with a live, sanitized preview and export HTML":
    "编写 Markdown，实时预览经过净化的效果并导出 HTML",
  "Markdown Toolkit": "Markdown 工具箱",
  "Tables of contents, link lists, formatting, and HTML to Markdown":
    "目录、链接列表、格式整理以及 HTML 转 Markdown",
  "Text Cleaner": "文本清理",
  "Trim, dedupe, sort, shuffle, number, and clean up lines":
    "修剪、去重、排序、打乱、编号并清理文本行",
  "Find and Replace": "查找和替换",
  "Replace text with plain or regex search": "使用普通搜索或正则表达式替换文本",
  "Word Counter": "字数统计",
  "Words, characters, sentences, reading time, and repeated words":
    "统计单词、字符、句子、阅读时间和重复词",
  "Text Extractor": "文本提取",
  "Pull URLs, emails, hashtags, mentions, numbers, or phone numbers out of text":
    "从文本中提取网址、电子邮件、话题标签、提及、数字或电话号码",
  "Lorem Ipsum": "Lorem Ipsum",
  "Placeholder paragraphs, sentences, or words": "占位段落、句子或单词",
  "Case Converter": "大小写转换",
  "UPPER, lower, Title, Sentence, camelCase, snake_case, slugs, and more":
    "大写、小写、标题、句首大写、camelCase、snake_case、slug 等",
  "Fancy Text": "花式文字",
  "Bold, italic, script, bubble, upside-down, and other Unicode styles":
    "粗体、斜体、手写体、气泡、颠倒及其他 Unicode 样式",
  "Text Redactor": "文本脱敏",
  "Black out emails, phone numbers, cards, and names": "遮盖电子邮件、电话号码、银行卡号和姓名",
  "Whitespace Visualizer": "空白字符查看器",
  "Reveal tabs, non-breaking spaces, and invisible characters":
    "显示制表符、不换行空格和不可见字符",
};
