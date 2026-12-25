import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Shared Drawing Canvas": "共享绘画画布",
  "Draw with everyone else on one shared canvas and watch their pens move live.":
    "与所有人在同一块画布上作画，实时观看他们的画笔移动。",
  "Shared drawing area": "共享绘画区域",
  "The saved drawing could not be loaded.": "无法加载已保存的画作。",
  "Other people here: {count}": "这里的其他人：{count}",
  "Not saved yet. Trying again…": "尚未保存，正在重试…",
  Canvas: "画布",
  Size: "大小",
  You: "你",
};
