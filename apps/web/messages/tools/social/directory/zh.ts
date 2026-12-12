import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Social Image Maker": "社交图片制作",
  "Post images, banners, thumbnails, and Open Graph images for every platform":
    "为各平台制作帖子图片、横幅、缩略图和 Open Graph 图片",
  "Social Image Resizer": "社交图片尺寸调整",
  "Fit a photo to any platform size, or make a profile picture":
    "将照片适配到任意平台尺寸，或制作头像",
  "Character Counter": "字数统计",
  "Live limits for X, Instagram, LinkedIn, TikTok, YouTube, SEO, and SMS":
    "实时显示 X、Instagram、LinkedIn、TikTok、YouTube、SEO 和短信的字数上限",
  "Caption Formatter": "配文格式化",
  "Line breaks that stick and tidy hashtags": "保留换行并整理话题标签",
  "Thread Splitter": "长帖拆分",
  "Split long text into numbered posts": "将长文拆分为带编号的帖子",
  "Open Graph Preview": "Open Graph 预览",
  "Preview how links look when shared": "预览链接分享后的样子",
};
