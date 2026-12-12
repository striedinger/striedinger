import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Social Image Maker": "SNS 画像メーカー",
  "Post images, banners, thumbnails, and Open Graph images for every platform":
    "あらゆるプラットフォーム向けの投稿画像、バナー、サムネイル、Open Graph 画像",
  "Social Image Resizer": "SNS 画像リサイザー",
  "Fit a photo to any platform size, or make a profile picture":
    "写真を各プラットフォームのサイズに合わせたり、プロフィール写真を作成",
  "Character Counter": "文字数カウンター",
  "Live limits for X, Instagram, LinkedIn, TikTok, YouTube, SEO, and SMS":
    "X、Instagram、LinkedIn、TikTok、YouTube、SEO、SMS の上限をリアルタイム表示",
  "Caption Formatter": "キャプション整形",
  "Line breaks that stick and tidy hashtags": "消えない改行と整ったハッシュタグ",
  "Thread Splitter": "スレッド分割",
  "Split long text into numbered posts": "長文を番号付きの投稿に分割",
  "Open Graph Preview": "Open Graph プレビュー",
  "Preview how links look when shared": "共有したときのリンクの表示をプレビュー",
};
